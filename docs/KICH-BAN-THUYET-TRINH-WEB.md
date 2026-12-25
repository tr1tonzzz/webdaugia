# Kịch bản trình bày web đấu giá

Thời lượng khoảng 8–10 phút. Chuẩn bị hai cửa sổ riêng biệt, một cửa sổ quản trị và một cửa sổ riêng tư cho người mua. Lấy tài khoản quản trị từ file `.local/public-demo/deploy.env` trên máy triển khai. Không chiếu mật khẩu lên màn hình.

## 1. Giới thiệu (45 giây)

**Thao tác** Mở trang khám phá phòng đấu giá.

**Nói** “Nhóm em xây dựng hệ thống đấu giá trực tuyến cho môn Lập trình mạng. Quản trị viên tạo phòng và đăng vật phẩm. Người mua tham gia phòng, đặt giá và có thể mua ngay. Backend viết bằng C dùng socket, còn giao diện dùng React và TypeScript.”

## 2. Quản trị phòng (1 phút)

**Thao tác** Đăng nhập quản trị, mở phòng Góc máy ảnh, xem danh sách vật phẩm. Bấm Bắt đầu nếu hàng đợi chưa chạy.

**Nói** “Mỗi phòng chỉ có một vật phẩm đang đấu giá. Khi quản trị bật hàng đợi, server lấy vật phẩm theo thứ tự đăng. Đồng hồ và trạng thái do server quyết định.”

## 3. Người mua đặt giá (2 phút)

**Thao tác** Ở cửa sổ riêng tư, đăng ký tài khoản người mua với hạn mức 10.000.000đ, đăng nhập rồi vào cùng phòng. Với món Fujifilm giá đầu 2.000.000đ, nhập 2.010.000đ nếu chưa có ai đặt giá. Bấm Đặt giá. Quan sát cửa sổ quản trị cập nhật.

**Nói** “Server kiểm tra phiên đăng nhập, thành viên phòng, bước giá tối thiểu 10.000đ và hạn mức còn lại. Giao diện nhận thay đổi qua SSE khi kết nối trực tiếp. Đường dẫn demo qua Cloudflare Quick Tunnel cập nhật snapshot mỗi 3 giây.”

Nếu giá đã thay đổi, dùng giá hiện tại cộng ít nhất 10.000đ và thấp hơn giá mua ngay.

## 4. Hạn mức và mua ngay (1–2 phút)

**Thao tác** Khi người mua đang dẫn đầu, thử rời phòng. Mở Tài khoản xem hạn mức đã sử dụng. Quay lại phòng, bấm Mua ngay và xác nhận nếu đủ hạn mức. Mở Lịch sử đấu giá.

**Nói** “Đặt giá chưa làm tăng số tiền đã sử dụng. Người đang dẫn đầu cần ở lại phòng cho đến khi bị vượt giá hoặc phiên kết thúc. Khi mua thành công, server ghi nhận giá mua vào hạn mức đã sử dụng và chuyển sang món tiếp theo. Đây là kết quả nghiệp vụ, hệ thống chưa thu tiền thật.”

## 5. Quyền và hàng đợi (1 phút)

**Thao tác** Ở cửa sổ quản trị, xem hàng đợi, thử Tạm dừng. Nếu còn thời gian, mở form tạo phòng riêng có mật khẩu.

**Nói** “Chỉ quản trị viên được tạo phòng và đăng hoặc xóa món đang chờ. Tạm dừng ngăn lấy món tiếp theo, còn phiên đang chạy vẫn tiếp tục. Phòng riêng yêu cầu mật khẩu khi tham gia.”

## 6. Giải thích mạng và kiểm thử (2 phút)

**Thao tác** Mở slide kiến trúc và giao thức trong `docs/bao-ve.pptx`. Nếu thầy muốn xem TCP, chạy `make -C client` rồi `./client/auction-client 127.0.0.1 19091` khi bản Docker demo đang chạy. Nhập `{"action":"rooms"}`.

**Nói** “TCP truyền luồng byte, vì vậy client C và server dùng 4 byte độ dài big-endian trước JSON. Server giữ buffer để xử lý dữ liệu thiếu hoặc gộp. Một vòng lặp poll theo dõi socket không chặn. Trình duyệt dùng HTTP và SSE; client C dùng giao thức đóng khung riêng.”

**Nói thêm** “Bộ integration có 14 nhóm. Phép đo ngày 06/12 trên localhost dùng một SSE và một HTTP đồng thời mỗi người. 128 người vượt qua phép thử 256 socket, còn 129 người có hai lỗi giữ kết nối. Với 100 người, HTTP trung bình 21,216 ms và tối đa 49,840 ms. Kết quả chưa bao gồm tải đăng nhập hay Internet.”

## 7. Kết thúc (30 giây)

**Nói** “Dữ liệu lưu trong SQLite và triển khai bằng Docker Compose với Nginx phục vụ giao diện. Hệ thống đã kiểm thử các trường hợp đặt giá đồng thời, mua ngay và dữ liệu TCP bị chia nhỏ. Hướng phát triển là giới hạn tần suất đăng nhập, bảo vệ phiên tốt hơn và triển khai HTTPS ổn định trên máy chủ.”

## Khi demo có trục trặc

- Nếu đường dẫn công khai ngừng hoạt động, dùng bản local `http://127.0.0.1:15174` với `python3 scripts/demo.py` hoặc chạy lại tunnel.
- Nếu món đã bán, chọn món tiếp theo hoặc tạo phòng mới bằng tài khoản quản trị.
- Nếu người mua hết hạn mức, chỉnh trong Tài khoản trước khi mua.
- Nếu thầy hỏi về giới hạn, xem `docs/PERFORMANCE.md` và `docs/PROTOCOL.md`.
