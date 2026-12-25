"""Ảnh minh họa dùng cho bộ dữ liệu đấu giá mẫu."""
import unicodedata


def image_for(name, category=""):
    text = "".join(c for c in unicodedata.normalize("NFD", name.lower())
                   if unicodedata.category(c) != "Mn").replace("đ", "d")
    rules = [
        ("fujifilm", "fujifilm-x100"), ("canon fd", "canon-fd"),
        ("olympus", "olympus-trip"), ("nikon", "nikon-fm2"),
        ("canon eos", "canon-eos-m50"), ("sigma", "canon-fd"),
        ("tripod", "tripod-real"), ("flash", "camera2"),
        ("mac mini", "computer"), ("dell", "monitor"), ("keychron", "keyboard"),
        ("logitech", "mouse"), ("sony", "headphones2"), ("audio-technica", "turntable-real"),
        ("edifier", "speaker"), ("sennheiser", "headphones"),
        ("seiko", "watch2"), ("orient", "watch2"), ("casio", "watch"),
        ("citizen", "watch3"), ("vespa", "scooter"), ("buu thiep", "postcard"),
        ("den ban", "lamp"), ("sach", "book"),
        ("tai nghe", "headphones2"), ("dong ho", "watch2"), ("may anh", "camera"),
    ]
    for phrase, key in rules:
        if phrase in text:
            return key
    return {"Máy ảnh": "camera", "Âm thanh": "headphones2", "Đồng hồ": "watch2",
            "Công nghệ": "monitor"}.get(category, "book")
