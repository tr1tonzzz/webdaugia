# Đối chiếu đề xuất với đề bài đấu giá

Nguồn: mô tả và tiêu chí chấm điểm do người dùng cung cấp trong cuộc trò chuyện. Đây là đối chiếu phạm vi dự kiến, không phải xác nhận đã hiện thực hay đạt điểm.

| Yêu cầu | Nội dung trong đề xuất | Slide |
|---|---|---|
| Đăng ký, quản lý tài khoản | Chức năng tài khoản | 3 |
| Đăng nhập, quản lý phiên | Chức năng phiên đăng nhập | 3 |
| Kiểm soát quyền truy cập phòng | Kiểm tra quyền ở server | 3, 8 |
| Tạo, liệt kê phòng | Chức năng phòng | 3 |
| Tham gia phòng, mỗi người một phòng tại một thời điểm | Quy tắc quản lý tham gia | 3 |
| Tạo, xóa vật phẩm | Chức năng vật phẩm | 4 |
| Thông tin vật phẩm, giá đầu, thời lượng, giá bán ngay | Trường dữ liệu vật phẩm | 4 |
| Xem vật phẩm đã/đang/sẽ đấu giá | Xem theo phòng | 3 |
| Tìm theo khung giờ hoặc thông tin; tham gia phòng từ kết quả | Tra cứu và tham gia/chờ phiên | 4 |
| Thống kê các phiên đã tham gia và kết quả | Chức năng thống kê | 4 |
| Hàng đợi, giới thiệu theo thứ tự đăng bán | FIFO | 4, 5 |
| Đặt giá cao hơn hiện tại ít nhất 10.000 đồng | Quy tắc server kiểm tra | 5, 8 |
| Thông báo giá mới | Server gửi tới các client trong phòng | 5, 7, 8 |
| Cảnh báo khi còn 30 giây | Quản lý thời gian phía server | 5 |
| Giá hợp lệ trong 30 giây cuối: thời gian còn lại về 30 giây | Đặt lại thời gian, không cộng thêm 30 giây | 5 |
| Mua trực tiếp theo giá bán ngay | Chốt bán ngay | 5 |
| Ghi log hoạt động | Nhật ký người dùng và phiên đấu giá | 4 |
| Xử lý truyền dòng | Trường độ dài, bộ đệm, xử lý gửi/nhận chưa hết dữ liệu | 7, 9 |
| Cơ chế vào/ra socket trên server | poll() và I/O không chặn | 6, 9 |
| Giao diện đồ họa | Client có GUI, phần mạng bằng C/TCP socket | 2, 6 |
| Chức năng nâng cao | Sẽ lựa chọn sau khi thống nhất với giảng viên | Chưa đưa vào nội dung trình bày |

## Những điểm đã sửa so với bản trước

Bản trước chưa bao phủ đủ yêu cầu: thiếu quy tắc một người/một phòng, ngưỡng 10.000 đồng, cảnh báo và đặt lại 30 giây; đồng thời xếp hàng đợi, tìm kiếm và GUI thành mở rộng. Bản hiện tại đưa các mục này vào phạm vi chính, bổ sung thống kê và log.

GUI được yêu cầu nhưng đề bài không chỉ định thư viện. Bản đề xuất chưa chốt thư viện giao diện; ưu tiên giữ phần mạng bằng C và Socket API theo các bài giảng được cung cấp.
