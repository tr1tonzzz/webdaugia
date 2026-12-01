-- Run with sqlite3 -bail after the app has initialized a fresh database.
PRAGMA foreign_keys = ON;
BEGIN IMMEDIATE;

CREATE TABLE IF NOT EXISTS starter_catalog (applied_at INTEGER NOT NULL);
CREATE TEMP TABLE seed_guard (
    has_admin INTEGER CONSTRAINT admin_required CHECK (has_admin = 1),
    is_empty INTEGER CONSTRAINT empty_catalog_required CHECK (is_empty = 1),
    first_import INTEGER CONSTRAINT starter_catalog_already_imported CHECK (first_import = 1)
);
INSERT INTO seed_guard VALUES (
    (SELECT count(*) FROM users WHERE role = 'admin'),
    NOT EXISTS (SELECT 1 FROM rooms) AND NOT EXISTS (SELECT 1 FROM items),
    NOT EXISTS (SELECT 1 FROM starter_catalog)
);

INSERT INTO rooms (name, description, owner_id, created_at)
SELECT 'Cỗ máy thời gian', 'Đồng hồ & những thiết kế vượt qua năm tháng.', id, unixepoch()
FROM users WHERE role = 'admin';

INSERT INTO items (room_id, seller_id, name, description, category,
                   start_price, current_price, buy_now, duration, created_at)
WITH catalog (name, description, category, start_price, buy_now, duration) AS (
    VALUES
        ('Seiko 5 Automatic', 'Máy cơ Nhật, mặt xanh lá, dây thép nguyên bản. Tình trạng tốt.', 'Đồng hồ', 1500000, 3800000, 600),
        ('Casio Vintage A168', 'Thiết kế cổ điển, đủ hộp và giấy bảo hành.', 'Đồng hồ', 250000, 700000, 600)
)
SELECT seed_room.id, users.id, catalog.name, catalog.description, category,
       start_price, start_price, buy_now, duration, unixepoch()
FROM catalog CROSS JOIN users CROSS JOIN rooms AS seed_room
WHERE users.role = 'admin' AND seed_room.name = 'Cỗ máy thời gian';

INSERT INTO rooms (name, description, owner_id, created_at)
SELECT 'Một chút âm thanh', 'Tìm chất âm của riêng bạn qua từng món đồ.', id, unixepoch()
FROM users WHERE role = 'admin';

INSERT INTO items (room_id, seller_id, name, description, category,
                   start_price, current_price, buy_now, duration, created_at)
WITH catalog (name, description, category, start_price, buy_now, duration) AS (
    VALUES
        ('Sony WH-1000XM4', 'Tai nghe chống ồn, đầy đủ hộp và phụ kiện. Hoạt động ổn định.', 'Âm thanh', 1200000, 3500000, 600),
        ('Audio-Technica AT-LP60X', 'Mâm đĩa than tự động, màu đen, đã kiểm tra kim và dây curoa.', 'Âm thanh', 2000000, 4500000, 600)
)
SELECT seed_room.id, users.id, catalog.name, catalog.description, category,
       start_price, start_price, buy_now, duration, unixepoch()
FROM catalog CROSS JOIN users CROSS JOIN rooms AS seed_room
WHERE users.role = 'admin' AND seed_room.name = 'Một chút âm thanh';

INSERT INTO rooms (name, description, owner_id, created_at)
SELECT 'Góc máy ảnh & ống kính', 'Lưu giữ khoảnh khắc. Trao lại những câu chuyện.', id, unixepoch()
FROM users WHERE role = 'admin';

INSERT INTO items (room_id, seller_id, name, description, category,
                   start_price, current_price, buy_now, duration, created_at)
WITH catalog (name, description, category, start_price, buy_now, duration) AS (
    VALUES
        ('Fujifilm X100 — Silver', 'Thiết kế hoài cổ, cảm biến APS-C, ống kính 23mm f/2. Kèm pin, sạc và dây đeo. Dữ liệu minh họa cho đồ án.', 'Máy ảnh', 2000000, 6500000, 600),
        ('Ống kính Canon FD 50mm f/1.8', 'Ống kính lấy nét tay, kính trong, không mốc. Kèm nắp trước và sau.', 'Máy ảnh', 400000, 1200000, 600),
        ('Máy ảnh film Olympus Trip 35', 'Máy film 35mm nhỏ gọn, đo sáng selenium. Đã kiểm tra màn trập.', 'Máy ảnh', 700000, 1900000, 600)
)
SELECT seed_room.id, users.id, catalog.name, catalog.description, category,
       start_price, start_price, buy_now, duration, unixepoch()
FROM catalog CROSS JOIN users CROSS JOIN rooms AS seed_room
WHERE users.role = 'admin' AND seed_room.name = 'Góc máy ảnh & ống kính';

INSERT INTO starter_catalog VALUES (unixepoch());
DROP TABLE seed_guard;
COMMIT;
