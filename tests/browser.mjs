// Optional browser regression: npm install --no-save --prefix /tmp/auction-browser playwright
// PLAYWRIGHT_MODULE=/tmp/auction-browser/node_modules/playwright/index.mjs node tests/browser.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'node:net';
import { once } from 'node:events';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = resolve(import.meta.dirname, '..');
const temp = await mkdtemp(join(tmpdir(), 'auction-browser-'));
const freePort = async () => {
  const s = createServer(); s.listen(0, '127.0.0.1'); await once(s, 'listening');
  const port = s.address().port; await new Promise(r => s.close(r)); return port;
};
const http = await freePort(), tcp = await freePort(), bridge = await freePort(), web = await freePort();
const children = [];
let browser;
const errors = [];
const websocketUrls = [];
let browserActionHttpRequests = 0;
const timeout = setTimeout(() => { for (const child of children) child.kill('SIGTERM'); }, 90000);
async function ready(url, expectedStatus = 200) {
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(url)).status === expectedStatus) return; } catch {}
    await new Promise(r => setTimeout(r, 100));
  }
  throw Error(`Startup timeout: ${url}`);
}
try {
  children.push(spawn(join(root, 'server/auction-server'), [String(http), String(tcp), join(temp, 'test.db')], {
    env: { ...process.env, AUCTION_ADMIN_USERNAME: 'browser_admin', AUCTION_ADMIN_PASSWORD: 'Browser@12345' }, stdio: 'ignore',
  }));
  await ready(`http://127.0.0.1:${http}/api/health`);
  children.push(spawn(process.execPath, [join(root, 'server/tcp-ws-bridge.js')], {
    cwd: root,
    env: { ...process.env, AUCTION_TCP_HOST: '127.0.0.1', AUCTION_TCP_PORT: String(tcp), AUCTION_BRIDGE_PORT: String(bridge) },
    stdio: 'ignore',
  }));
  // The bridge returns 404 at /; that response proves its HTTP/WS listener is ready.
  await ready(`http://127.0.0.1:${bridge}/`, 404);
  children.push(spawn(process.execPath, [join(root, 'frontend/node_modules/vite/bin/vite.js'), '--host', '127.0.0.1', '--port', String(web), '--strictPort'], {
    cwd: join(root, 'frontend'),
    env: { ...process.env, AUCTION_API_TARGET: `http://127.0.0.1:${http}`, AUCTION_BRIDGE_TARGET: `ws://127.0.0.1:${bridge}` },
    stdio: 'ignore',
  }));
  await ready(`http://127.0.0.1:${web}`);
  const api = async (action, params = {}) => {
    const result = await (await fetch(`http://127.0.0.1:${http}/api/action`, {
      method: 'POST', body: JSON.stringify({ action, ...params }),
    })).json();
    assert.equal(result.ok, true, JSON.stringify(result)); return result.data;
  };
  const admin = (await api('login', { username: 'browser_admin', password: 'Browser@12345' })).token;
  const publicRoom = (await api('create_room', { token: admin, name: 'Phòng xem công khai' })).id;
  await api('create_item', { token: admin, room_id: publicRoom, name: 'Vật phẩm công khai',
    start_price: 100000, buy_now: 500000, duration: 120 });
  await api('start_room', { token: admin, room_id: publicRoom });
  const room = (await api('create_room', { token: admin, name: 'Phòng kiểm tra', password: 'secret' })).id;
  const item = (await api('create_item', { token: admin, room_id: room, name: 'Vật phẩm riêng tư', start_price: 100000, buy_now: 500000, duration: 120 })).id;
  await api('start_room', { token: admin, room_id: room });
  await api('register', { username: 'browser_buyer', display_name: 'Người kiểm tra', password: 'Browser@12345', spending_limit: 500000 });
  const buyer = (await api('login', { username: 'browser_buyer', password: 'Browser@12345' })).token;
  await api('join', { token: buyer, room_id: room, password: 'secret' });
  browser = await chromium.launch({ headless: true, ...(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : {}) });
  const guestContext = await browser.newContext();
  const guestPage = await guestContext.newPage();
  await guestPage.goto(`http://127.0.0.1:${web}`);
  await guestPage.locator('article').filter({ hasText: 'Phòng xem công khai' })
    .getByRole('button', { name: 'Vào phòng' }).click();
  await guestPage.getByRole('heading', { name: 'Vật phẩm công khai' }).waitFor();
  await guestPage.getByRole('button', { name: 'Tham gia phòng' }).click();
  await guestPage.getByRole('dialog').waitFor();
  await guestContext.close();
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  page.on('websocket', socket => websocketUrls.push(socket.url()));
  page.on('request', request => {
    if (new URL(request.url()).pathname === '/api/action') browserActionHttpRequests++;
  });
  await page.addInitScript(token => sessionStorage.setItem('auction-token', token), buyer);
  await page.goto(`http://127.0.0.1:${web}`);
  await page.getByRole('button', { name: 'Vào lại phòng' }).click();
  await page.getByRole('heading', { name: 'Vật phẩm riêng tư' }).waitFor();
  await page.getByRole('button', { name: 'Lịch sử đấu giá' }).click();
  await page.getByText('Chưa đặt giá', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Khám phá phòng' }).click();
  await page.getByRole('button', { name: 'Vào lại phòng' }).click();
  await page.getByRole('heading', { name: 'Vật phẩm riêng tư' }).waitFor();
  assert.equal(await page.getByRole('button', { name: /Đăng bán/ }).count(), 0);
  await api('bid', { token: buyer, item_id: item, amount: 110000 });
  await page.getByRole('button', { name: /^Rời phòng$/ }).and(page.locator(':disabled')).waitFor();
  await mkdir(join(root, 'output/audit'), { recursive: true });
  await page.screenshot({ path: join(root, 'output/audit/desktop.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: join(root, 'output/audit/mobile.png'), fullPage: true });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'Mobile horizontal overflow');
  await page.setViewportSize({ width: 1440, height: 1000 });
  // Logging out clears private data even though the app communicates through WebSocket.
  await page.getByRole('button', { name: 'Tài khoản của tôi' }).click();
  await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).first().waitFor();
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  assert.equal(await page.getByText('Vật phẩm riêng tư', { exact: true }).count(), 0);
  assert.equal(await page.evaluate(() => sessionStorage.getItem('auction-token')), null);
  // A separate admin session has management controls, without joining the room.
  const adminContext = await browser.newContext();
  await adminContext.addInitScript(token => sessionStorage.setItem('auction-token', token), admin);
  const adminPage = await adminContext.newPage();
  adminPage.on('pageerror', e => errors.push(e.message));
  await adminPage.goto(`http://127.0.0.1:${web}`);
  await adminPage.getByRole('button', { name: 'Tạo phòng đấu giá', exact: true }).waitFor();
  await adminPage.goto(`http://127.0.0.1:${web}/rooms/0`);
  const adminOverview = adminPage.getByRole('heading', { name: 'Tổng quan quản trị' });
  await adminOverview.waitFor();
  assert.equal(await adminPage.locator('.room-heading .eyebrow').count(), 0, 'Invalid room ID must not render a room detail over the list');
  await adminPage.locator('article').filter({ hasText: 'Phòng kiểm tra' })
    .getByRole('button', { name: 'Vào phòng', exact: true }).click();
  await adminPage.getByRole('button', { name: 'Đăng bán', exact: true }).waitFor();
  await adminPage.getByRole('button', { name: 'Tạm dừng', exact: true }).waitFor();
  await adminOverview.waitFor({ state: 'hidden' });
  for (const label of ['Danh sách vật phẩm', 'Lịch sử hoạt động', 'Quản lý người dùng', 'Tài khoản của tôi']) {
    await adminPage.getByRole('button', { name: label, exact: true }).click();
    await adminOverview.waitFor({ state: 'hidden' });
    assert.equal(await adminOverview.count(), 0, `Admin overview must not remain on ${label}`);
  }
  await adminPage.getByRole('button', { name: 'Quản trị phòng', exact: true }).click();
  await adminOverview.waitFor();
  await adminContext.close();
  assert(websocketUrls.some(url => new URL(url).pathname === '/tcp'), 'Browser actions must open the /tcp WebSocket gateway');
  assert.equal(browserActionHttpRequests, 0, 'Browser must not send actions through HTTP /api/action');
  assert.deepEqual(errors, []);
  console.log('Browser PASS: admin/participant ACL, live room, mobile layout, WebSocket/TCP gateway, logout privacy; no page errors.');
} finally {
  clearTimeout(timeout);
  if (browser) await browser.close();
  for (const child of children) { child.kill('SIGTERM'); }
  await Promise.all(children.map(child => child.exitCode === null && child.signalCode === null ? once(child, 'exit') : null));
  await rm(temp, { recursive: true, force: true });
}
