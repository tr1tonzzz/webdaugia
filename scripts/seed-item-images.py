#!/usr/bin/env python3
"""Gắn ảnh cho vật phẩm chưa có ảnh, giữ nguyên lựa chọn đã lưu."""
import argparse
import json
import os
from pathlib import Path
import urllib.request
from item_images import image_for

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--url", required=True)
parser.add_argument("--env-file", type=Path)
args = parser.parse_args()
env = dict(os.environ)
if args.env_file:
    env.update(line.split("=", 1) for line in args.env_file.read_text().splitlines()
               if "=" in line and not line.startswith("#"))


def api(action, **params):
    req = urllib.request.Request(args.url.rstrip("/") + "/api/action",
        data=json.dumps(dict(action=action, **params)).encode(),
        headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=15) as response:
        result = json.load(response)
    if not result.get("ok"):
        raise RuntimeError(f"{action}: {result.get('error')}")
    return result["data"]


token = api("login", username=env["AUCTION_ADMIN_USERNAME"],
            password=env["AUCTION_ADMIN_PASSWORD"])["token"]
count = 0
try:
    if api("me", token=token)[0]["role"] != "admin":
        raise RuntimeError("Cần tài khoản quản trị viên")
    for room in api("rooms", token=token):
        for item in api("room", token=token, room_id=room["id"])["items"]:
            if not item.get("image_key"):
                api("set_item_image", token=token, item_id=item["id"],
                    image_key=image_for(item["name"], item["category"]))
                count += 1
finally:
    api("logout", token=token)
print(f"Đã gắn ảnh minh họa cho {count} vật phẩm.")
