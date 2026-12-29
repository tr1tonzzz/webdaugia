// Browser WebSocket to the auction server's 4-byte length-prefixed TCP protocol.
// WebSocket carries one JSON request per message; the bridge forwards it as a
// framed TCP request and returns the framed JSON response as one WS message.
const http = require('node:http');
const net = require('node:net');
const crypto = require('node:crypto');

const PORT = Number(process.env.AUCTION_BRIDGE_PORT || 8082);
const BIND = process.env.AUCTION_BRIDGE_BIND || '127.0.0.1';
const TCP_HOST = process.env.AUCTION_TCP_HOST || '127.0.0.1';
const TCP_PORT = Number(process.env.AUCTION_TCP_PORT || 9090);
const MAX_REQUEST = 65536;
const MAX_RESPONSE = 1024 * 1024;
const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

function wsFrame(opcode, payload = Buffer.alloc(0)) {
  payload = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
  let head;
  if (payload.length < 126) {
    head = Buffer.from([0x80 | opcode, payload.length]);
  } else if (payload.length <= 0xffff) {
    head = Buffer.alloc(4);
    head[0] = 0x80 | opcode;
    head[1] = 126;
    head.writeUInt16BE(payload.length, 2);
  } else {
    head = Buffer.alloc(10);
    head[0] = 0x80 | opcode;
    head[1] = 127;
    head.writeBigUInt64BE(BigInt(payload.length), 2);
  }
  return Buffer.concat([head, payload]);
}

const httpServer = http.createServer((_req, res) => {
  res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
});

httpServer.on('upgrade', (req, browser, head) => {
  const key = req.headers['sec-websocket-key'];
  const connection = req.headers.connection?.toLowerCase().split(',').map((part) => part.trim());
  const origin = req.headers.origin;
  let sameOrigin = true;
  if (origin) {
    try {
      sameOrigin = new URL(origin).host === req.headers.host;
    } catch {
      sameOrigin = false;
    }
  }
  if (req.url !== '/tcp' || req.headers.upgrade?.toLowerCase() !== 'websocket' ||
      !connection?.includes('upgrade') || req.headers['sec-websocket-version'] !== '13' ||
      !key || !sameOrigin) {
    browser.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
    return;
  }
  const accept = crypto.createHash('sha1').update(key + GUID).digest('base64');
  browser.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${accept}\r\n\r\n`);

  const tcp = net.createConnection({ host: TCP_HOST, port: TCP_PORT });
  let wsBuffer = head.length ? head : Buffer.alloc(0);
  let tcpBuffer = Buffer.alloc(0);
  let expectedResponse = null;
  let closed = false;
  let busy = false;
  const close = (payload = Buffer.alloc(0)) => {
    if (closed) return;
    closed = true;
    tcp.destroy();
    if (!browser.destroyed) {
      browser.write(wsFrame(8, payload));
      browser.end();
    }
  };
  const fail = (message) => {
    if (!browser.destroyed) browser.write(wsFrame(1, JSON.stringify({ ok: false, error: message })));
    close();
  };

  function processWs() {
    while (!closed && wsBuffer.length >= 2) {
      const fin = (wsBuffer[0] & 0x80) !== 0;
      const opcode = wsBuffer[0] & 0x0f;
      const masked = (wsBuffer[1] & 0x80) !== 0;
      let length = wsBuffer[1] & 0x7f;
      let offset = 2;
      if (length === 126) {
        if (wsBuffer.length < 4) return;
        length = wsBuffer.readUInt16BE(2); offset = 4;
      } else if (length === 127) {
        if (wsBuffer.length < 10) return;
        const longLength = wsBuffer.readBigUInt64BE(2);
        if (longLength > BigInt(MAX_REQUEST)) return fail('Request exceeds 64 KiB');
        length = Number(longLength); offset = 10;
      }
      if (!masked || !fin) return fail('Invalid WebSocket frame');
      if (length > MAX_REQUEST || wsBuffer.length < offset + 4 + length) {
        if (length > MAX_REQUEST) return fail('Request exceeds 64 KiB');
        return;
      }
      const mask = wsBuffer.subarray(offset, offset + 4);
      offset += 4;
      const payload = Buffer.from(wsBuffer.subarray(offset, offset + length));
      wsBuffer = wsBuffer.subarray(offset + length);
      for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
      if (opcode === 8) return close(payload);
      if (opcode === 9) { browser.write(wsFrame(10, payload)); continue; }
      if (opcode !== 1 || busy) return fail('Expected one JSON request at a time');
      busy = true;
      const header = Buffer.alloc(4);
      header.writeUInt32BE(payload.length);
      tcp.write(Buffer.concat([header, payload]));
    }
  }

  browser.on('data', (chunk) => { wsBuffer = Buffer.concat([wsBuffer, chunk]); processWs(); });
  browser.on('error', close);
  browser.on('close', close);
  tcp.on('error', () => fail('TCP auction server is unavailable'));
  tcp.on('close', () => { if (!closed && !browser.destroyed) close(); });
  tcp.on('data', (chunk) => {
    tcpBuffer = Buffer.concat([tcpBuffer, chunk]);
    while (!closed) {
      if (expectedResponse === null) {
        if (tcpBuffer.length < 4) return;
        expectedResponse = tcpBuffer.readUInt32BE(0);
        tcpBuffer = tcpBuffer.subarray(4);
        if (!expectedResponse || expectedResponse > MAX_RESPONSE) return fail('Invalid TCP response length');
      }
      if (tcpBuffer.length < expectedResponse) return;
      const response = tcpBuffer.subarray(0, expectedResponse);
      tcpBuffer = tcpBuffer.subarray(expectedResponse);
      expectedResponse = null;
      busy = false;
      browser.write(wsFrame(1, response));
    }
  });
});

httpServer.listen(PORT, BIND, () => {
  console.log(`TCP/WebSocket bridge listening on ${BIND}:${PORT} -> ${TCP_HOST}:${TCP_PORT}`);
});
