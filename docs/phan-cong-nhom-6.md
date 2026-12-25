# Phân công nhóm 6

- Bùi Huy Hoàng: 20235719
- Phạm Hải Nam: 20235791

Đề tài: Xây dựng ứng dụng đấu giá trực tuyến.

| STT | Tính năng | Điểm tối đa | Người thực hiện | Mô tả |
|---|---|---|---|---|
| 1 | Xử lý truyền dòng TCP | 1 | Bùi Huy Hoàng | Đóng khung bản tin bằng độ dài; tích lũy dữ liệu nhận và gửi tiếp phần còn lại. |
| 2 | Cơ chế vào/ra socket trên server | 2 | Bùi Huy Hoàng | Dùng poll() và socket không chặn để quản lý nhiều kết nối, bộ đệm và ngắt kết nối. |
| 3 | Đăng ký và quản lý tài khoản | 2 | Bùi Huy Hoàng | Tạo tài khoản, kiểm tra tên trùng, lưu mật khẩu đã băm và cập nhật thông tin cá nhân. |
| 4 | Đăng nhập và quản lý phiên | 2 | Bùi Huy Hoàng | Kiểm tra thông tin đăng nhập, quản lý phiên và kết thúc phiên khi đăng xuất. |
| 5 | Kiểm soát quyền truy cập phòng | 1 | Bùi Huy Hoàng | Kiểm tra role một admin/người tham gia, thành viên và hạn mức tại server; ngăn admin đặt giá. |
| 6 | Tạo phòng đấu giá | 1 | Phạm Hải Nam | Chỉ admin tạo phòng có tên và mô tả; ghi nhận trạng thái phòng trong cơ sở dữ liệu. |
| 7 | Liệt kê phòng đấu giá | 1 | Phạm Hải Nam | Trả danh sách phòng, trạng thái và vật phẩm hiện tại để người dùng lựa chọn. |
| 8 | Tạo vật phẩm đấu giá | 2 | Phạm Hải Nam | Nhập thông tin, giá khởi điểm, thời lượng, giá bán ngay; thêm vật phẩm vào hàng đợi. |
| 9 | Xóa vật phẩm trong phòng | 1 | Phạm Hải Nam | Chỉ admin được xóa vật phẩm chưa bắt đầu đấu giá; cập nhật lại hàng đợi. |
| 10 | Tham gia phòng đấu giá | 2 | Bùi Huy Hoàng | Tham gia/rời một phòng theo tài khoản; chặn rời khi dẫn đầu kể cả sau logout/reconnect. |
| 11 | Tố giá | 2 | Phạm Hải Nam | Kiểm tra giá mới cao hơn giá hiện tại ít nhất 10.000 đồng, ghi nhận và thông báo giá mới. |
| 12 | Mua trực tiếp theo giá bán ngay | 1 | Phạm Hải Nam | Kiểm tra yêu cầu mua ngay, chốt người mua theo giá đã lưu và kết thúc đấu giá vật phẩm. |
| 13 | Ghi log hoạt động | 1 | Bùi Huy Hoàng | Lưu người thực hiện, thời điểm, hành động và kết quả của các thao tác quan trọng. |
| 14 | Thông báo gần hết giờ và đặt lại thời gian | 2 | Phạm Hải Nam | Cảnh báo khi còn 30 giây; có giá hợp lệ trong 30 giây cuối thì đặt thời gian còn lại về 30 giây. |

## Yêu cầu bổ sung

| Tính năng | Căn cứ | Phụ trách | Mô tả |
|---|---|---|---|
| Giao diện đồ họa | 3 điểm | Phạm Hải Nam | Phụ trách giao diện chung, các màn hình phòng, vật phẩm và đấu giá. Hoàng thực hiện các màn hình tài khoản, tìm kiếm và thống kê. |
| Hàng đợi vật phẩm | Theo mô tả đề bài | Phạm Hải Nam | Tổ chức FIFO: vật phẩm đăng trước được giới thiệu trước; chuyển sang vật phẩm tiếp theo sau khi chốt kết quả. |
| Tìm kiếm vật phẩm | Theo mô tả đề bài | Bùi Huy Hoàng | Tìm theo thông tin hoặc khung giờ; trả phòng liên quan để người dùng tham gia và chờ hoặc đấu giá. |
| Thống kê phiên đã tham gia | Theo mô tả đề bài | Bùi Huy Hoàng | Truy vấn lịch sử theo tài khoản, tổng hợp số phiên tham gia và kết quả; hiển thị trên GUI. |
| Chức năng nâng cao khác | 2–10 điểm | Bùi Huy Hoàng / Phạm Hải Nam | Cùng lựa chọn sau khi chốt phạm vi, ví dụ phòng riêng có mật khẩu. Không tính các yêu cầu bắt buộc trên thành chức năng nâng cao. |

## Bổ sung theo nhận xét giảng viên (27/10/2026)

| Hạng mục | Phụ trách | Phạm vi cập nhật |
|---|---|---|
| Một admin, phiên và quyền | Bùi Huy Hoàng | Provision admin, migration DB, unique index, kiểm từng lệnh trên HTTP/TCP. |
| Hạn mức tự chọn | Bùi Huy Hoàng / Phạm Hải Nam | Hoàng: đăng ký/đổi hạn mức và GUI tài khoản. Nam: kiểm bid/buy, chốt timeout và sổ món đã mua trong transaction. |
| Đặc tả giao thức | Bùi Huy Hoàng | Framing, kiểu/giới hạn, danh sách lệnh, trạng thái, mã lỗi, SSE và xử lý stream. |
| Đo tải và độ trễ | Bùi Huy Hoàng / Phạm Hải Nam | Kịch bản nhiều user và 2 socket/user, request/SSE riêng, mean/p95/max; lưu môi trường, số lỗi và dữ liệu gốc. |
| Kiểm thử hồi quy | Cả hai | Auth/ACL, hạn mức, outbid/leave, reconnect, đồng thời, timeout, restart và DB cũ. |
