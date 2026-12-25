# Đối chiếu luồng đấu giá và dữ liệu mẫu

Nguồn đối chiếu là [đề xuất ban đầu](slide-buoi-dau/doi-chieu-de-bai.md), [nhận xét giảng viên](nhan-xet-giang-vien.md), đặc tả [giao thức](PROTOCOL.md) và mã nguồn hiện tại.

## Luồng đã kiểm tra

| Yêu cầu | Cách thực hiện và kiểm chứng |
|---|---|
| Đăng ký, đăng nhập, phiên | API tạo người tham gia; token 24 giờ, logout thu hồi token đó. Test 01, 06, 08 |
| Một admin, phân quyền | Unique index cho admin; server kiểm quyền tạo phòng, đăng/xóa món, điều khiển FIFO. Test 01, 08 |
| Xem phòng và vật phẩm | Phòng công khai cho phép khách xem trước món đang chạy, đang chờ và kết quả. Xem trước không thay đổi phòng đang tham gia. Phòng riêng cần mật khẩu khi tham gia. Test 01, 05, 15 |
| Tham gia một phòng | Server lưu membership theo tài khoản. Người dẫn đầu phải chờ chốt hoặc bị vượt giá trước khi rời. Test 08 |
| Tạo và xóa vật phẩm | Admin nhập tên, mô tả, danh mục, giá đầu, giá mua ngay, thời lượng, lịch sớm nhất. Chỉ xóa món còn chờ. Test 02, 13 |
| FIFO và lịch | Bắt đầu lấy món đầu đủ lịch; món sau không vượt hàng. Tạm dừng giữ phiên live tiếp tục và ngừng lấy món mới. Test 02, 06, 13 |
| Đặt giá | Giá mới tối thiểu giá hiện tại cộng 10.000đ, nhỏ hơn giá mua ngay. Server kiểm thời gian, thành viên và hạn mức. Test 02, 03, 08 |
| Cảnh báo và gia hạn | Còn tối đa 30 giây ghi cảnh báo. Giá hợp lệ trong 30 giây cuối đặt lại thời gian về 30 giây. Test 02 |
| Mua ngay và hết giờ | Mua ngay chốt giá mua; hết giờ có người dẫn đầu đủ hạn mức thì sold, không có thì unsold. Món kế tiếp tự chạy khi hàng đợi bật. Test 02, 06, 09 |
| Hạn mức | Chỉ tính đã sử dụng khi sold; kiểm lại khi chốt và khi chỉnh hạn mức. Test 08, 09 |
| Tìm kiếm và lịch sử | Tìm theo tên, mô tả, thời điểm hẹn hoặc tạo; mở phòng từ kết quả. Lịch sử hiển thị các món đã tham gia, kể cả chưa đặt giá, hoặc đăng bán và tổng kết. Test 05, 12, 16 |
| Nhật ký và thông báo | Lưu thao tác vào SQLite; SSE báo refresh ở kết nối trực tiếp. Quick Tunnel lấy snapshot mỗi 3 giây. Test 05 và browser |
| Socket và truyền dòng | C dùng poll, nonblocking I/O, buffer và frame 4 byte. Test 04, 07, 13, 14 |
| Lưu bền vững | SQLite trong volume Docker; restart giữ dữ liệu. Test 06, 11, 12 |

Chạy lại bằng npm test, npm run build. Test trình duyệt ở [tests/browser.mjs](../tests/browser.mjs) kiểm giao diện, quyền và xem trước phòng công khai. Các test dùng DB/cổng tạm.

## Dữ liệu đã bổ sung

Bản demo public có các phòng sau đây. Trạng thái live thay đổi theo đồng hồ server và thao tác người dùng.

- Góc máy ảnh, Công nghệ chọn lọc, Âm thanh hi-fi, Đồng hồ cơ tuyển chọn, Sưu tầm và trang trí.
- Phiên riêng thiết bị ảnh để thử mật khẩu phòng.
- Kết quả đấu giá mẫu chứa hai món đã bán và một món hết giờ chưa bán.
- Phiên trực tiếp mẫu có một món live lúc khởi tạo và hai món chờ. Phiên đầu chạy 3.600 giây, sau đó FIFO tiếp tục.

Lịch sử tham gia mới được ghi khi món lên sàn và khi người mua vào phòng đang chạy. Lúc nâng cấp, hệ thống khôi phục lượt có giá và thành viên phòng đang live; lượt tham gia không đặt giá từ trước không thể khôi phục đầy đủ.

Dữ liệu lịch sử mẫu được tạo bằng lệnh đặt giá và mua ngay qua API thật trên các tài khoản mẫu. Không có giao dịch tiền thật. Mật khẩu phòng riêng nằm trong trường room_password của .local/public-demo/catalog.json trên máy triển khai. Bản local dùng .local/demo/catalog.json. Giữ các file này riêng tư.

## Thêm hoặc bổ sung dữ liệu

Quản trị viên có thể tạo phòng, đặt mật khẩu tùy chọn, đăng vật phẩm và bấm Bắt đầu trong giao diện. Người mua xem phòng công khai rồi chọn Tham gia phòng trước khi đặt giá.

Để bổ sung danh mục mẫu vào bản public đang chạy

~~~bash
python3 scripts/seed-catalog.py --url http://127.0.0.1:15175 \
  --env-file .local/public-demo/deploy.env \
  --state .local/public-demo/catalog.json --history --start-live
~~~

Script dùng API, bỏ qua vật phẩm cùng tên trong từng phòng và không xóa dữ liệu. Phòng lịch sử và phòng trực tiếp có mô tả đánh dấu để tránh tác động nhầm phòng trùng tên. Phòng trực tiếp chỉ tự bắt đầu khi vừa được tạo. Nếu đã kết thúc, quản trị viên có thể đăng thêm món và bấm Bắt đầu. Bỏ --history hoặc --start-live nếu không muốn tạo phần tương ứng. Script khởi động demo local và public đã gọi bước bổ sung này.

## Giới hạn cần trình bày

- GUI hiện là React/TypeScript gọi HTTP/SSE; client TCP C là chương trình dòng lệnh riêng. Nếu tiêu chí chấm yêu cầu chính GUI phải dùng C/TCP ở phía client, bản hiện tại chưa đáp ứng phần đó.
- Một lần đo 256 client TCP đọc rooms khác với số người dùng web. Xem [kết quả TCP](TCP-CONCURRENCY.md) và [HTTP/SSE](PERFORMANCE.md).
- Chưa có thanh toán thật, giao vận, hủy phiên live, chỉnh sửa phòng hoặc vật phẩm đã đăng, và chưa có phân trang đầy đủ. Mật khẩu demo và tunnel public chỉ phù hợp trình bày ngắn; đóng tunnel sau buổi demo.
