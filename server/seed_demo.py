#!/usr/bin/env python3
"""Opt-in demo fixture created through the REAL C HTTP API. Never resets a database."""
import argparse
import http.client
import json
import os


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=8080)
    args = parser.parse_args()
    password = 'Demo@12345'

    def api(action, token='', **kw):
        c = http.client.HTTPConnection('127.0.0.1', args.port, timeout=15)
        c.request('POST', '/api/action', json.dumps(dict(action=action, token=token, **kw),ensure_ascii=False).encode(), {'Content-Type':'application/json'})
        result = json.loads(c.getresponse().read()); c.close()
        if not result['ok']: raise RuntimeError(result['error'])
        return result['data']

    existing = api('rooms')
    if existing:
        print('Đã có phòng. Bỏ qua seed để bảo toàn dữ liệu hiện tại.')
        return
    admin_name = os.environ.get('AUCTION_ADMIN_USERNAME', 'admin')
    admin_password = os.environ.get('AUCTION_ADMIN_PASSWORD', password)
    tokens = {'admin': api('login', username=admin_name, password=admin_password)['token']}
    for username, name in [('minhanh','Minh Anh'),('hoangnam','Hoàng Nam')]:
        try:
            api('register', username=username, display_name=name, password=password, spending_limit=20000000)
        except RuntimeError as e:
            if 'tồn tại' not in str(e): raise
        tokens[username] = api('login', username=username, password=password)['token']
    admin = tokens['admin']
    # Room order is DESC in the UI. Create the camera collection last.
    collections = [
        ('Cỗ máy thời gian','Đồng hồ & những thiết kế vượt qua năm tháng.', 'Đồng hồ',[
            ('Seiko 5 Automatic','Máy cơ Nhật, mặt xanh lá, dây thép nguyên bản. Tình trạng tốt.',1500000,3800000),
            ('Casio Vintage A168','Thiết kế cổ điển, đủ hộp và giấy bảo hành.',250000,700000)]),
        ('Một chút âm thanh','Tìm chất âm của riêng bạn qua từng món đồ.', 'Âm thanh',[
            ('Sony WH-1000XM4','Tai nghe chống ồn, đầy đủ hộp và phụ kiện. Hoạt động ổn định.',1200000,3500000),
            ('Audio-Technica AT-LP60X','Mâm đĩa than tự động, màu đen, đã kiểm tra kim và dây curoa.',2000000,4500000)]),
        ('Góc máy ảnh & ống kính','Lưu giữ khoảnh khắc. Trao lại những câu chuyện.', 'Máy ảnh',[
            ('Fujifilm X100 — Silver','Thiết kế hoài cổ, cảm biến APS-C, ống kính 23mm f/2. Kèm pin, sạc và dây đeo. Dữ liệu minh họa cho đồ án.',2000000,6500000),
            ('Ống kính Canon FD 50mm f/1.8','Ống kính lấy nét tay, kính trong, không mốc. Kèm nắp trước và sau.',400000,1200000),
            ('Máy ảnh film Olympus Trip 35','Máy film 35mm nhỏ gọn, đo sáng selenium. Đã kiểm tra màn trập.',700000,1900000)])
    ]
    room_ids=[]
    for name,description,category,items in collections:
        room=api('create_room',admin,name=name,description=description)['id']; room_ids.append(room)
        api('leave',admin);api('join',admin,room_id=room)
        for item_name,desc,start,buy in items:
            api('create_item',admin,room_id=room,name=item_name,description=desc,category=category,start_price=start,buy_now=buy,duration=600)
    api('join',tokens['minhanh'],room_id=room_ids[-1])
    api('join',tokens['hoangnam'],room_id=room_ids[1])
    # Start explicitly in the UI so that demo timers never expire before the presentation.
    print('Đã tạo 3 phòng và 7 vật phẩm; hàng đợi đang chờ quản trị viên bắt đầu.')
    print('Admin: '+admin_name+' | Người tham gia: minhanh / hoangnam (mật khẩu demo: '+password+')')
    print('Admin quản lý và đăng bán; minhanh đặt giá ở phòng máy ảnh; hoangnam ở phòng âm thanh.')


if __name__ == '__main__':
    main()
