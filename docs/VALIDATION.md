# Kiểm chứng bản cập nhật theo nhận xét giảng viên

**Kết quả hiện hành 06/12/2026:** xem [AUDIT-20261206.md](AUDIT-20261206.md): 14 nhóm integration, build frontend, browser regression và đo tải mới. Nội dung bên dưới là lịch sử kiểm chứng 27/10/2026; không dùng kịch bản seed/demo cũ để khởi tạo hiện tại.

Ngày kiểm tra: **27/10/2026**, macOS arm64, Apple clang 17, Node 24, Python 3.14. Server C liên kết SQLite và CommonCrypto từ SDK.

## Kết quả bản cập nhật

- Build C với `-std=c11 -O2 -Wall -Wextra -Wpedantic`: thành công, không cảnh báo.
- `npm run build`: TypeScript/Vite production build thành công.
- `npm test`: **11 nhóm integration test đạt**, server thật, DB/cổng tạm; không dùng DB demo. Bao gồm auth, một admin/ACL trên HTTP/TCP, hạn mức/kiểu dữ liệu, bid chưa trừ tiền, outbid/leave, logout/relogin, timeout kiểm lại hạn mức, mua đồng thời đúng một lần, restart giữ khoản mua/hạn mức, migration schema cũ, FIFO, SSE, phân mảnh/gộp frame và HTTP/parser limits.
- `bash -n start.sh`, Python compile cho integration/seed/load test: thành công.
- Seed qua API thật trên DB tạm: tạo một admin, hai participant có hạn mức demo 20 triệu, ba phòng và bảy item.
- Browser trên DB tạm: admin thấy tạo phòng/đăng bán/bắt đầu FIFO; participant không thấy nút quản trị. Minh Anh đổi hạn mức về 3 triệu, không thể mua ngay món 6,5 triệu; bid 2,01 triệu vẫn giữ 3 triệu còn lại và khóa Rời phòng. Đổi hạn mức 7 triệu, mua ngay 6,5 triệu thành công; Tài khoản hiển thị đã dùng 6,5 triệu, còn 500 nghìn và mở lại Rời phòng. Ảnh: `kiem-tra-han-muc.png`.
- Load test: request và SSE đo riêng, có kiểm tra giữ đồng thời 2 socket/người ở các mức 10,30,60,100,120,128,129. Chi tiết/môi trường/số lỗi/độ trễ: `PERFORMANCE.md`; dữ liệu gốc: `load-test-results.json`.

- Đã sao lưu và nâng cấp DB dự án thật, `admin` là admin duy nhất. Đối chiếu DB trước/sau: giữ nguyên số tài khoản/phòng/item/bid và toàn bộ trạng thái/giá/người thắng/thời điểm chốt. `integrity_check` đạt, không có lỗi foreign key. Đã mở lại GUI tại `http://localhost:5174`. Bản sao lưu: `output/backups/auction-before-feedback-20261027-3028e1db.db`.

## Giới hạn kiểm chứng

- Load test chạy ngắn trên loopback, dataset nhỏ, không đo năng lực login KDF, LAN/Internet, proxy, nhiều phòng hoặc lịch sử lớn. Không suy ra SLA/production từ kết quả này.
- Chưa chạy Docker/nginx, soak test dài, fuzz test diện rộng, TLS hoặc thanh toán. Chưa thực hiện ma trận trình duyệt/kích thước đầy đủ; kiểm tra browser lần này dùng cửa sổ hẹp khoảng 590px.
- Thử sanitizer trong bản cũ (18/10/2026) chưa khởi động được ở môi trường macOS; không coi sanitizer đã đạt trong bản này.
- PDF/slide và ảnh demo cũ là tài liệu xuất ở các lần trước; tài liệu Markdown hiện hành mô tả đúng bản cập nhật.

## Kiểm tra trước đây (18/10/2026)

Bản cũ có 7 nhóm test, từng kiểm tra đặt giá/mua ngay và responsive; ảnh `demo-bid.jpg`, `demo-buy-now.jpg`, `preview.jpg` là bằng chứng lịch sử. Các kết quả đó không thay thế kiểm chứng chức năng admin/hạn mức mới ở trên.

## Cập nhật tên quản trị và tên ứng dụng

Đã đổi cả username và display_name của quản trị viên thành `admin`, giữ nguyên ID, mật khẩu và các quan hệ dữ liệu. Bỏ tên thương hiệu cũ khỏi mã nguồn, giao diện, client mẫu và tài liệu chính; demo mới dùng `admin`. Đã build frontend, kiểm tra đăng nhập admin trên trình duyệt và chạy lại 11 nhóm integration test. Ảnh xác nhận: `kiem-tra-admin.png`.
