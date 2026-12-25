#!/usr/bin/env python3
"""Bổ sung danh mục và phiên mẫu qua API, giữ nguyên dữ liệu hiện có."""
import argparse
import json
import os
from pathlib import Path
import secrets
import time
import urllib.error
import urllib.request
from item_images import image_for

ROOT = Path(__file__).resolve().parents[1]
CATALOG = [
    ("Góc máy ảnh", "Máy ảnh và ống kính dành cho người sưu tầm.", False, [
        ("Nikon FM2", "Máy film cơ, kèm ống kính 50mm và dây đeo.", "Máy ảnh", 3200000, 7200000),
        ("Canon EOS M50", "Máy ảnh không gương lật, kèm pin và sạc.", "Máy ảnh", 4900000, 8900000),
    ]),
    ("Công nghệ chọn lọc", "Thiết bị làm việc và đồ công nghệ đã kiểm tra.", False, [
        ("Mac mini M2", "Máy 8 GB RAM, SSD 256 GB, kèm dây nguồn.", "Công nghệ", 6500000, 10500000),
        ("Dell UltraSharp U2723QE", "Màn hình 27 inch 4K, kèm chân đế.", "Công nghệ", 5200000, 9000000),
        ("Keychron K8 Pro", "Bàn phím cơ không dây, layout TKL.", "Công nghệ", 850000, 1650000),
        ("Logitech MX Master 3S", "Chuột làm việc, kèm bộ nhận USB.", "Công nghệ", 750000, 1500000),
    ]),
    ("Âm thanh hi-fi", "Tai nghe, loa và thiết bị nghe nhạc tại nhà.", False, [
        ("Sony WH-1000XM5", "Tai nghe chống ồn, có hộp và dây nối.", "Âm thanh", 3500000, 6000000),
        ("Audio-Technica AT-LP60X", "Mâm đĩa than tự động, đã thử phát.", "Âm thanh", 2100000, 4600000),
        ("Edifier R1700BT", "Cặp loa bookshelf Bluetooth, kèm dây.", "Âm thanh", 1300000, 2600000),
        ("Sennheiser HD 560S", "Tai nghe có dây dạng open-back.", "Âm thanh", 1900000, 3500000),
    ]),
    ("Đồng hồ cơ tuyển chọn", "Đồng hồ cơ và đồng hồ cổ điển.", False, [
        ("Seiko 5 Sports", "Đồng hồ tự động, dây thép không gỉ.", "Đồng hồ", 1800000, 3800000),
        ("Orient Bambino", "Đồng hồ cơ mặt kem, dây da nâu.", "Đồng hồ", 2400000, 4600000),
        ("Casio A168", "Đồng hồ điện tử vintage, dây kim loại.", "Đồng hồ", 250000, 700000),
        ("Citizen Eco-Drive", "Đồng hồ năng lượng ánh sáng, có hộp.", "Đồng hồ", 2200000, 4200000),
    ]),
    ("Sưu tầm và trang trí", "Đồ sưu tầm, sách và vật trang trí minh họa.", False, [
        ("Mô hình Vespa cổ", "Mô hình kim loại tỉ lệ 1:12, màu xanh.", "Sưu tầm", 180000, 450000),
        ("Bộ bưu thiếp Hà Nội", "Bộ 12 bưu thiếp in tranh phong cảnh.", "Sưu tầm", 90000, 250000),
        ("Đèn bàn gốm", "Đèn trang trí gốm men trắng, đã thử sáng.", "Sưu tầm", 350000, 850000),
        ("Sách ảnh kiến trúc", "Sách bìa cứng, tình trạng tốt.", "Sưu tầm", 220000, 550000),
    ]),
    ("Phiên riêng thiết bị ảnh", "Phòng riêng dùng thử luồng tham gia bằng mật khẩu.", True, [
        ("Ống kính Sigma 30mm", "Ống kính prime dành cho máy crop.", "Máy ảnh", 1400000, 2900000),
        ("Tripod carbon", "Chân máy ảnh gấp gọn, kèm túi.", "Máy ảnh", 650000, 1400000),
        ("Đèn flash Godox", "Đèn flash TTL kèm chân đế.", "Máy ảnh", 850000, 1900000),
    ]),
]
HISTORY_ROOM = "Kết quả đấu giá mẫu"
HISTORY_MARKER = "Phòng dữ liệu mẫu tự động để minh họa kết quả đã chốt."
HISTORY_ITEMS = [
    ("Máy ảnh phiên mẫu", "Ví dụ đặt giá rồi mua ngay.", "Máy ảnh", 900000, 1500000, 300),
    ("Tai nghe phiên mẫu", "Ví dụ mua ngay thành công.", "Âm thanh", 500000, 850000, 300),
    ("Đồng hồ phiên mẫu", "Ví dụ hết giờ không có người đặt giá.", "Đồng hồ", 200000, 450000, 3),
]
LIVE_ROOM = "Phiên trực tiếp mẫu"
LIVE_MARKER = "Phòng dữ liệu mẫu tự động để thử đặt giá và mua ngay."
LIVE_ITEMS = [
    ("Máy ảnh Fujifilm phiên trực tiếp", "Máy ảnh minh họa cho lượt đặt giá.", "Máy ảnh", 1500000, 3500000, 3600),
    ("Tai nghe phiên trực tiếp", "Vật phẩm tiếp theo trong hàng đợi.", "Âm thanh", 600000, 1400000, 600),
    ("Đồng hồ phiên trực tiếp", "Vật phẩm thứ ba trong hàng đợi.", "Đồng hồ", 400000, 900000, 600),
]


def read_env(path):
    values = dict(os.environ)
    if path:
        for line in path.read_text().splitlines():
            if "=" in line and not line.lstrip().startswith("#"):
                k, v = line.split("=", 1)
                values[k.strip()] = v.strip()
    return values


def load_state(path):
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    if not path.exists():
        state = {"room_password": secrets.token_urlsafe(12),
                 "buyers": [{"username": "seed_" + secrets.token_hex(6),
                             "password": secrets.token_urlsafe(18)} for _ in range(2)]}
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "w") as f:
            json.dump(state, f, indent=2)
    return json.loads(path.read_text())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:8080")
    parser.add_argument("--env-file", type=Path)
    parser.add_argument("--state", type=Path, default=ROOT / ".local/catalog-seed.json")
    parser.add_argument("--history", action="store_true", help="Tạo phiên đã chốt bằng API thật")
    parser.add_argument("--start-live", action="store_true", help="Bắt đầu phòng trực tiếp mẫu khi vừa tạo")
    args = parser.parse_args()
    env = read_env(args.env_file)

    def api(action, token="", **params):
        body = dict(action=action, **params)
        if token:
            body["token"] = token
        req = urllib.request.Request(args.url.rstrip("/") + "/api/action",
            data=json.dumps(body, ensure_ascii=False).encode(),
            headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=15) as response:
            result = json.load(response)
        if not result.get("ok"):
            raise RuntimeError(f"{action}: {result.get('code')}: {result.get('error')}")
        return result["data"]

    username, password = env.get("AUCTION_ADMIN_USERNAME"), env.get("AUCTION_ADMIN_PASSWORD")
    if not username or not password:
        parser.error("Cần AUCTION_ADMIN_USERNAME và AUCTION_ADMIN_PASSWORD hoặc --env-file")
    state = load_state(args.state)
    admin = api("login", username=username, password=password)["token"]
    try:
        if api("me", admin)[0]["role"] != "admin":
            raise RuntimeError("Tài khoản cần có quyền admin")
        rooms = api("rooms", admin)

        def ensure_room(name, description, private=False):
            found = [r for r in rooms if r["name"] == name]
            if len(found) > 1:
                raise RuntimeError(f"Nhiều phòng cùng tên {name}; hãy xử lý trùng tên trước")
            if found:
                if bool(found[0]["private"]) != private:
                    raise RuntimeError(f"Quyền truy cập phòng {name} khác cấu hình mẫu")
                return found[0]["id"]
            room = api("create_room", admin, name=name, description=description,
                       password=state["room_password"] if private else "")["id"]
            rooms.append({"id": room, "name": name, "description": description, "private": int(private)})
            return room

        def ensure_items(room, items):
            existing = {i["name"] for i in api("room", admin, room_id=room)["items"]}
            for name, description, category, start, buy, *duration in items:
                if name not in existing:
                    api("create_item", admin, room_id=room, name=name, description=description,
                        category=category, image_key=image_for(name, category), start_price=start, buy_now=buy,
                        duration=duration[0] if duration else 600)
                    existing.add(name)

        for name, description, private, items in CATALOG:
            room = ensure_room(name, description, private)
            ensure_items(room, items)
            print(f"Đã bổ sung: {name}")

        if args.start_live:
            existed = any(r["name"] == LIVE_ROOM for r in rooms)
            room = ensure_room(LIVE_ROOM, LIVE_MARKER)
            actual = next(r for r in api("rooms", admin) if r["id"] == room)
            if actual["description"] != LIVE_MARKER:
                raise RuntimeError("Phòng trực tiếp trùng tên với dữ liệu khác")
            ensure_items(room, LIVE_ITEMS)
            if not existed:
                api("start_room", admin, room_id=room)
            print("Đã kiểm tra phòng trực tiếp mẫu")

        if args.history:
            room = ensure_room(HISTORY_ROOM, HISTORY_MARKER)
            info = api("room", admin, room_id=room)
            actual_room = next(r for r in api("rooms", admin) if r["id"] == room)
            if actual_room["description"] != HISTORY_MARKER:
                raise RuntimeError("Phòng lịch sử trùng tên với dữ liệu khác; không thay đổi")
            ensure_items(room, HISTORY_ITEMS)
            info = api("room", admin, room_id=room)
            names = {i["name"] for i in info["items"]}
            if names != {item[0] for item in HISTORY_ITEMS}:
                raise RuntimeError("Phòng lịch sử có vật phẩm ngoài bộ mẫu; dừng tạo lịch sử")
            if any(i["status"] != "sold" for i in info["items"][:2]):
                buyers = []
                for account in state["buyers"]:
                    try:
                        login = api("login", **account)
                    except RuntimeError as exc:
                        if "INVALID_CREDENTIALS" not in str(exc):
                            raise
                        api("register", **account, display_name="Người mua mẫu",
                            spending_limit=100000000)
                        login = api("login", **account)
                    token = login["token"]
                    if login["user"][0]["room_id"] not in (None, room):
                        raise RuntimeError("Người mua mẫu đang ở phòng khác; không tự chuyển phòng")
                    api("join", token, room_id=room)
                    buyers.append(token)
                api("start_room", admin, room_id=room)
                for idx, name in enumerate(item[0] for item in HISTORY_ITEMS[:2]):
                    item = next(i for i in api("room", admin, room_id=room)["items"] if i["name"] == name)
                    if item["status"] == "live":
                        if idx == 0 and item["current_price"] == item["start_price"]:
                            api("bid", buyers[idx], item_id=item["id"], amount=item["start_price"] + 10000)
                        api("buy_now", buyers[idx], item_id=item["id"])
                for _ in range(100):
                    items = api("room", admin, room_id=room)["items"]
                    if all(i["status"] in ("sold", "unsold") for i in items):
                        break
                    time.sleep(.2)
                else:
                    raise RuntimeError("Phiên mẫu chưa kết thúc trong thời gian chờ")
                for token in buyers:
                    api("leave", token)
                    api("logout", token)
                api("pause_room", admin, room_id=room)
            print("Đã kiểm tra các phiên lịch sử mẫu")
    finally:
        api("logout", admin)
    print("Hoàn tất. Mật khẩu phòng riêng và tài khoản tạo mẫu nằm trong file state riêng.")


if __name__ == "__main__":
    main()
