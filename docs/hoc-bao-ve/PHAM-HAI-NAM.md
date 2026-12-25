# Tài liệu học bảo vệ BTL — Phạm Hải Nam

## 1. Học phần nào?

Nam phụ trách mục 6, 7, 8, 9, 11, 12, 14 trong bảng mới. Nam phụ trách giao diện chung, màn hình phòng, vật phẩm, đấu giá và logic hàng đợi theo phân công nhóm hiện có. Hai người cùng kiểm tra kết quả. Hoàng phụ trách màn hình tài khoản, tìm kiếm và thống kê.

Mục tiêu sau khi học

- Kể được vòng đời của một vật phẩm từ lúc tạo đến khi chốt.
- Giải thích cách server xử lý hai lượt giá gần nhau và đồng hồ cuối phiên.
- Demo tạo phòng, thêm món, đặt giá, mua ngay và quan sát hàng đợi.
- Mở được phần giao diện và nghiệp vụ tương ứng trong mã nguồn.

## 2. Bức tranh chung

```text
Browser React → HTTP → Vite/nginx → C server → SQLite
Browser       ← SSE báo thay đổi ← C server
Client C      ↔ TCP JSON có tiền tố độ dài ↔ C server
```

Giao diện nhận thao tác, gửi yêu cầu và hiển thị dữ liệu. Server C xử lý quy tắc đấu giá, lưu SQLite và báo thay đổi qua SSE. Trình duyệt nhận thông báo rồi tải lại dữ liệu. Client TCP C dùng chung logic nghiệp vụ với web.

**Tự nói trong 30 giây** — Quản trị viên tạo phòng và đưa vật phẩm vào hàng đợi. Khi phòng bắt đầu, server cho một món lên sàn. Người mua tham gia, đặt giá hoặc mua ngay. Server kiểm tra điều kiện, lưu kết quả và chuyển sang món tiếp theo khi phù hợp.

## 3. Vòng đời vật phẩm

```text
queued → live → sold
              → unsold
```

- queued là đang chờ. Quản trị viên có thể xóa món ở trạng thái này.
- live là đang đấu giá. Mỗi phòng chỉ có một món live.
- sold là đã bán cho người thắng hoặc người mua ngay.
- unsold là phiên kết thúc mà không bán được.

Hàng đợi theo thứ tự đăng. Khi quản trị viên tạm dừng hàng đợi, phiên đang live vẫn tiếp tục. Món tiếp theo chờ đến khi hàng đợi được bật lại.

**Ví dụ** — Phòng có máy ảnh và tai nghe. Máy ảnh đăng trước nên được đưa lên sàn trước. Sau khi máy ảnh chốt, tai nghe có thể lên sàn nếu hàng đợi đang chạy và đã đến lịch.

## 4. Tạo và liệt kê phòng — mục 6, 7

### Luồng tạo

1. Quản trị viên nhập tên và mô tả.
2. Giao diện gửi yêu cầu create_room.
3. Server kiểm tra điều kiện, lưu phòng trong SQLite.
4. Giao diện tải lại danh sách và hiển thị phòng mới.

### Luồng liệt kê

Giao diện gửi rooms và nhận danh sách cùng trạng thái phòng, vật phẩm hiện tại. Khi có thay đổi, SSE báo để giao diện làm mới.

**Demo** — Tạo phòng tên Máy ảnh, quay lại danh sách và chọn phòng vừa tạo. Giải thích vì sao phòng mới có thể chưa chạy.

**Thầy hỏi vì sao cần lưu DB?** Phòng và trạng thái cần tồn tại khi người dùng tải lại trang hoặc server khởi động lại.

**Đọc mã** — server/main.c, action(), các nhánh create_room và rooms. Giao diện nằm trong frontend/src/main.tsx.

## 5. Tạo và xóa vật phẩm — mục 8, 9

### Tạo

Quản trị viên nhập tên, mô tả, giá khởi điểm, giá mua ngay, thời lượng và lịch nếu có. Server kiểm tra dữ liệu rồi lưu vật phẩm queued. Khi phòng chạy và đủ điều kiện, server chuyển món đầu hàng đợi sang live.

### Xóa

Giao diện gửi delete_item với ID vật phẩm. Server chỉ cho xóa món còn queued. Sau khi xóa, danh sách chờ được tải lại.

**Demo** — Tạo hai món, xóa một món đang chờ rồi bắt đầu món còn lại. Nếu món đã live, giải thích vì sao không thể xóa theo thao tác này.

**Thầy hỏi vì sao cần phân biệt queued và live?** Để giữ diễn biến phiên đang diễn ra và kiểm soát thứ tự các món.

**Đọc mã** — action() với create_item và delete_item, advance_room() trong server/main.c.

## 6. Tố giá — mục 11

### Luồng xử lý

1. Người mua vào phòng và chọn giá mới.
2. Giao diện gửi bid cùng item_id và amount.
3. Server kiểm tra người tham gia, món live, thời hạn, hạn mức và bước giá.
4. Nếu hợp lệ, server ghi lượt giá, cập nhật giá hiện tại và người dẫn đầu.
5. Nếu còn không quá 30 giây, server đặt lại mốc kết thúc.
6. SSE báo thay đổi, các giao diện tải lại thông tin.

### Ví dụ tính giá

Giá hiện tại 2.000.000đ thì giá tối thiểu tiếp theo là 2.010.000đ. Nếu An đặt 2.010.000đ thành công, Bình cần đặt ít nhất 2.020.000đ. Giá đặt phải thấp hơn giá mua ngay.

### Tình huống gần đồng thời

An và Bình cùng gửi 2.010.000đ. Server xử lý tuần tự. Sau khi lượt đầu được ghi, lượt sau không còn đạt bước giá tối thiểu nên bị từ chối.

**Demo** — Mở cửa sổ quản trị và cửa sổ người mua. Đặt giá ở người mua, quan sát giá mới bên quản trị. Thử nhập giá thiếu bước để giải thích điều kiện.

**Thầy hỏi ai quyết định giá hợp lệ?** Server kiểm tra theo giá đã lưu. Giao diện hỗ trợ nhập liệu và hiển thị kết quả.

**Đọc mã** — action() với nhánh bid trong server/main.c. Theo dõi phần cập nhật items và bids.

## 7. Mua ngay — mục 12

### Luồng xử lý

Người mua chọn mua ngay và xác nhận. Server lấy giá mua ngay từ vật phẩm đã lưu, kiểm tra điều kiện và hạn mức, sau đó chốt sold với người mua. Nếu hàng đợi đang chạy, món tiếp theo có thể được đưa lên sàn.

Hạn mức tự chọn chỉ tăng phần đã sử dụng khi mua thành công hoặc thắng phiên. Việc đặt giá chưa làm tăng phần đã sử dụng. Ứng dụng chưa tích hợp thanh toán tiền thật.

**Demo** — Mua ngay một món đang live. Mở lịch sử và tài khoản để đối chiếu người mua, giá chốt và hạn mức đã sử dụng.

**Thầy hỏi hai người cùng mua ngay?** Server xử lý lần lượt. Sau khi món đã sold, yêu cầu sau không còn thỏa điều kiện live.

**Đọc mã** — action() với buy_now, phần chốt trạng thái và advance_room().

## 8. Cảnh báo và đặt lại thời gian — mục 14

Server lưu mốc ends_at và kiểm tra thời gian bằng tick(). Khi còn 30 giây, hệ thống phát cảnh báo. Nếu có lượt giá hợp lệ trong 30 giây cuối, mốc kết thúc mới bằng thời gian server hiện tại cộng 30 giây.

Ví dụ còn 7 giây, người mua đặt giá hợp lệ. Thời gian còn lại trở về 30 giây. Một lượt giá không hợp lệ không làm thay đổi mốc.

**Demo** — Chuẩn bị món có thời lượng khoảng 45–60 giây. Khi còn 5–10 giây, đặt giá hợp lệ và quan sát đồng hồ. Để phiên hết giờ và xem kết quả.

**Thầy hỏi có cộng thêm 30 giây vào thời gian cũ không?** Mốc mới được đặt bằng giờ server hiện tại cộng 30 giây.

**Thầy hỏi chỉnh đồng hồ máy người mua có thay đổi hạn không?** Server dùng thời gian của mình để quyết định. Đồng hồ giao diện phục vụ hiển thị.

**Đọc mã** — tick() và advance_room() trong server/main.c, nhánh bid trong action().

## 9. Giao diện và phối hợp

frontend/src/main.tsx chứa các màn hình phòng, vật phẩm, đấu giá và các hàm gọi API. Khi người dùng thao tác, giao diện gửi HTTP. EventSource nhận thông báo SSE để tải lại snapshot.

Hoàng phụ trách các màn hình tài khoản, tìm kiếm và thống kê. Khi thầy hỏi phần đó, hai người có thể phối hợp giải thích luồng chuyển từ kết quả tìm kiếm tới phòng đấu giá.

**Thầy hỏi vì sao dùng SSE?** Server cần báo khi dữ liệu thay đổi. SSE phù hợp cho thông báo một chiều từ server tới trình duyệt. Các lệnh của người dùng được gửi qua HTTP.

**Thầy hỏi mất kết nối lúc mua ngay?** Có thể server đã chốt mà client chưa nhận phản hồi. Mở lại phòng hoặc lịch sử để biết kết quả trước khi thử lại.

## 10. Luyện demo và vấn đáp

1. Vẽ vòng đời queued, live, sold và unsold.
2. Tự giải thích bước giá 10.000đ bằng ví dụ số.
3. Mở phòng, tạo hai món và bắt đầu hàng đợi.
4. Đặt giá, mua ngay, xem lịch sử và món tiếp theo.
5. Dùng một phiên riêng để demo cảnh báo 30 giây và gia hạn.
6. Nhờ Hoàng hỏi về TCP, poll(), SSE và trường hợp hai người đặt giá cùng lúc.

Hai người cùng xem docs/AUDIT-20261206.md để hiểu kết quả kiểm thử đã lưu. Báo cáo ghi 14/14 nhóm integration đạt tại lần kiểm tra đó. Khi trình bày, mở tests/integration.py để tìm trường hợp tương ứng.

### Tài liệu tra cứu

- [Kiến trúc](../ARCHITECTURE.md)
- [Đặc tả giao thức](../PROTOCOL.md)
- [Kịch bản demo](../DEFENSE.md)
- [Hướng dẫn học toàn hệ thống](../HUONG-DAN-HOC-HE-THONG.md)
