#!/usr/bin/env python3
"""Run an isolated, persistent local demonstration using the production frontend."""
import json
import os
from pathlib import Path
import secrets
import signal
import socket
import sqlite3
import subprocess
import sys
import time
import urllib.error
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
STATE = ROOT / ".local" / "demo"
HTTP, TCP, BRIDGE, WEB = 18080, 19090, 18082, 15175


def request(url, data=None):
    body = None if data is None else json.dumps(data).encode()
    req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=2) as response:
        return response.read()


def wait_ready(process, url):
    for _ in range(150):
        if process.poll() is not None:
            raise RuntimeError(f"Tiến trình đã dừng khi khởi động: {url}")
        try:
            request(url)
            return
        except (OSError, urllib.error.URLError):
            time.sleep(.1)
    raise RuntimeError(f"Hết thời gian chờ: {url}")


def main():
    os.chdir(ROOT)
    for port in (HTTP, TCP, WEB):
        with socket.socket() as check:
            check.bind(("127.0.0.1", port))
    STATE.mkdir(parents=True, exist_ok=True, mode=0o700)
    credentials = STATE / "credentials.json"
    if not credentials.exists():
        accounts = {name: {"username": name, "password": "12345678"}
                    for name in ("demo_admin", "demo_buyer", "demo_buyer2")}
        fd = os.open(credentials, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "w") as f:
            json.dump(accounts, f, ensure_ascii=False, indent=2)
    accounts = json.loads(credentials.read_text())
    if not (ROOT / "frontend/node_modules").is_dir():
        subprocess.run(["npm", "--prefix", "frontend", "ci"], check=True)
    subprocess.run(["make", "-C", "server"], check=True)
    subprocess.run(["make", "-C", "client"], check=True)
    subprocess.run(["npm", "run", "build"], check=True)
    env = os.environ.copy()
    env.update(AUCTION_ADMIN_USERNAME=accounts["demo_admin"]["username"],
               AUCTION_ADMIN_PASSWORD=accounts["demo_admin"]["password"],
               AUCTION_BIND="127.0.0.1",
               AUCTION_API_TARGET=f"http://127.0.0.1:{HTTP}",
               AUCTION_BRIDGE_TARGET=f"ws://127.0.0.1:{BRIDGE}")
    children = []
    seed_catalog = False
    try:
        server = subprocess.Popen(["./server/auction-server", str(HTTP), str(TCP),
                                   str(STATE / "auction.db")], env=env)
        children.append(server)
        bridge_env = env.copy()
        bridge_env.update(AUCTION_TCP_HOST="127.0.0.1", AUCTION_TCP_PORT=str(TCP),
                          AUCTION_BRIDGE_PORT=str(BRIDGE))
        bridge = subprocess.Popen(["node", "server/tcp-ws-bridge.js"], cwd=ROOT,
                                  env=bridge_env)
        children.append(bridge)
        base = f"http://127.0.0.1:{HTTP}"
        wait_ready(server, base + "/api/health")
        with sqlite3.connect(STATE / "auction.db", timeout=5) as db:
            seeded = db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='starter_catalog'").fetchone()
            if not seeded:
                seed_catalog = db.execute("SELECT count(*) FROM rooms").fetchone()[0] == 0
                if seed_catalog:
                    db.executescript((ROOT / "server/starter-data.sql").read_text())
            for name, display in (("demo_buyer", "Người mua 1"), ("demo_buyer2", "Người mua 2")):
                account = accounts[name]
                exists = db.execute("SELECT 1 FROM users WHERE username=? COLLATE NOCASE",
                                    (account["username"],)).fetchone()
                if not exists:
                    result = json.loads(request(base + "/api/action", {
                        "action": "register", **account, "display_name": display,
                        "spending_limit": 10000000}))
                    if not result.get("ok"):
                        raise RuntimeError(f"Không tạo được tài khoản demo: {result}")
        if seed_catalog:
            subprocess.run([sys.executable, "scripts/seed-catalog.py", "--url", base,
                            "--state", str(STATE / "catalog.json"), "--history", "--start-live"],
                           check=True, env=env)
        subprocess.run([sys.executable, "scripts/seed-item-images.py", "--url", base],
                       check=True, env=env)
        web = subprocess.Popen(["node", "node_modules/vite/bin/vite.js", "preview",
                                "--host", "127.0.0.1", "--port", str(WEB), "--strictPort"],
                               cwd=ROOT / "frontend", env=env)
        children.append(web)
        wait_ready(web, f"http://127.0.0.1:{WEB}/api/health")
        print(f"\nMở http://127.0.0.1:{WEB} ở các cửa sổ trình duyệt riêng.", flush=True)
        print(f"TCP: 127.0.0.1:{TCP} | WebSocket bridge: 127.0.0.1:{BRIDGE} | Tài khoản demo: {credentials}", flush=True)
        for name, account in accounts.items():
            print(f"  {name}: {account['password']}", flush=True)
        print("Ctrl+C để dừng. Dữ liệu demo được giữ trong .local/demo.", flush=True)
        while all(p.poll() is None for p in children):
            time.sleep(1)
        raise RuntimeError("Một tiến trình demo đã dừng ngoài dự kiến.")
    finally:
        for child in reversed(children):
            if child.poll() is None:
                child.terminate()
        for child in reversed(children):
            try:
                child.wait(timeout=5)
            except subprocess.TimeoutExpired:
                child.kill()
                child.wait()


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
    except (OSError, RuntimeError, subprocess.CalledProcessError, sqlite3.Error) as error:
        print(f"Lỗi demo: {error}", file=sys.stderr)
        sys.exit(1)
