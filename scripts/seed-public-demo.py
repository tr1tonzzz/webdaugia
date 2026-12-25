#!/usr/bin/env python3
"""Seed the isolated public demo through the same API used by the web UI."""
import json
from pathlib import Path
import secrets
import urllib.request
from item_images import image_for

state = Path(__file__).resolve().parents[1] / ".local" / "public-demo"
state.mkdir(parents=True, exist_ok=True, mode=0o700)
env_file = state / "deploy.env"
if not env_file.exists():
    import os
    fd = os.open(env_file, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w") as f:
        f.write("AUCTION_ADMIN_USERNAME=demo_admin\n")
        f.write("AUCTION_ADMIN_PASSWORD=" + "12345678\n")
        f.write("AUCTION_WEB_BIND=127.0.0.1\nAUCTION_WEB_PORT=15175\nAUCTION_TCP_PORT=19091\n")
env = dict(line.split("=", 1) for line in env_file.read_text().splitlines() if "=" in line)
if __name__ == "__main__" and __import__("sys").argv[1:] == ["--init"]:
    print(env_file)
    raise SystemExit(0)


def api(action, **params):
    req = urllib.request.Request("http://127.0.0.1:15175/api/action",
        data=json.dumps({"action": action, **params}).encode(),
        headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=10) as response:
        result = json.load(response)
    if not result.get("ok"):
        raise RuntimeError(result)
    return result["data"]


token = api("login", username=env["AUCTION_ADMIN_USERNAME"],
            password=env["AUCTION_ADMIN_PASSWORD"])["token"]
if not api("rooms"):
    room = api("create_room", token=token, name="Góc máy ảnh",
               description="Phòng demo đấu giá máy ảnh và ống kính.")["id"]
    for name, price, buy in [("Fujifilm X100 Silver", 2000000, 6500000),
                             ("Ống kính Canon FD 50mm", 400000, 1200000),
                             ("Olympus Trip 35", 700000, 1900000)]:
        api("create_item", token=token, room_id=room, name=name, category="Máy ảnh",
            description="Vật phẩm minh họa cho đồ án.", image_key=image_for(name, "Máy ảnh"), start_price=price,
            buy_now=buy, duration=600)
print("Đã kiểm tra dữ liệu phòng demo.")
for username, display_name in [("demo_buyer", "Người mua 1"), ("demo_buyer2", "Người mua 2")]:
    try:
        api("login", username=username, password="12345678")
    except RuntimeError:
        api("register", username=username, password="12345678", display_name=display_name,
            spending_limit=10000000)
