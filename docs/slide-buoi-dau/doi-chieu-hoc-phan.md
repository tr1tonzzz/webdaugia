# Đối chiếu kiến thức lập trình mạng

Nguồn: bộ 8 PDF trong `OneDrive_1_10-26-2026.zip` do người dùng cung cấp. Số trang dưới đây là số trang PDF, tính từ 1.

## Kết luận

C, TCP socket, thiết kế giao thức ứng dụng, đóng khung bản tin theo độ dài, `poll()` và non-blocking I/O đều có trong bộ bài giảng. Không cần đổi `poll()` sang phương án khác chỉ vì lo ngoài chương trình.

HTTP có được nhắc như ví dụ giao thức dạng văn bản, nhưng bộ tài liệu chưa hướng dẫn triển khai HTTP server. Không tìm thấy nội dung SSE hoặc WebSocket trong phần văn bản của cả 8 PDF. Vì vậy không trình bày HTTP/SSE như kiến thức đã được dạy chi tiết trong bộ tài liệu này.

## Bảng đối chiếu

| Nội dung | Căn cứ trong bài giảng | Điều chỉnh đề xuất |
|---|---|---|
| Lập trình socket bằng C | Lec01, trang 3 và 7 | Giữ làm nền tảng |
| Mô hình client–server | Lec02, trang 10–11; Lec03, trang 6 | Giữ |
| TCP và truyền dữ liệu có thứ tự | Lec02, trang 20 và 26; Lec03, trang 4–5 | Chọn TCP cho trao đổi lệnh đấu giá |
| Socket API cho client và server | Lec03, trang 6, 8–10; Lec04, trang 26 và 32–38 | Cả client và server C dùng Socket API |
| Ranh giới bản tin trong luồng byte | Lec04, trang 44–49 | Dùng độ dài bản tin; không giả định một lần nhận là một bản tin |
| Byte order | Lec03, trang 14–16 | Có cơ sở cho việc mã hóa trường độ dài dạng số |
| Thiết kế giao thức ứng dụng | Lec02, trang 17; Lec04, trang 52–69 | Tự thiết kế lệnh, tham số, phản hồi và thông báo |
| Server đa tiến trình / đa luồng | Lec05, trang 15–39 | Có trong tài liệu, nhưng không bắt buộc dùng mọi mô hình |
| select() / poll() | Lec06, trang 2, 4–26; riêng poll() ở trang 22–26 | Giữ poll() để phục vụ nhiều kết nối |
| Non-blocking I/O | Lec07.AdvancedIO, trang 4–8; bản short, trang 5–9 | Giữ socket không chặn |
| HTTP | Lec02, trang 3; Lec04, trang 63 | Chỉ thấy nhắc làm ví dụ; không dùng HTTP server làm kiến thức lõi đã học |
| SSE / WebSocket | Không tìm thấy trong 8 PDF được cung cấp | Bỏ khỏi phương án chính |
| React / TypeScript / SQLite | Không được trình bày như nội dung giảng dạy trong bộ PDF | GUI là yêu cầu đề bài; công nghệ GUI sẽ chọn khi triển khai; SQLite dùng làm cơ sở dữ liệu |

## Phương án theo đề bài đấu giá được cung cấp

- Client có giao diện đồ họa. Phần giao tiếp mạng phía client dùng C/TCP socket; thư viện GUI sẽ được lựa chọn khi triển khai. Không xem GUI là chức năng mở rộng.
- Server C dùng poll() và I/O không chặn, SQLite là hệ quản trị cơ sở dữ liệu nhúng.
- Giao thức ứng dụng quy định yêu cầu, phản hồi và thông báo; trường độ dài 4 byte giúp tách bản tin trên TCP.
- Hàng đợi FIFO, tìm kiếm theo thông tin/khung giờ, thống kê kết quả và log thuộc phạm vi chính.
- Bước giá tối thiểu 10.000 đồng; cảnh báo còn 30 giây; giá hợp lệ trong 30 giây cuối đặt lại thời gian còn 30 giây; có mua ngay.
- Bộ slide gồm 9 trang, giữ cách trình bày ý tưởng ban đầu; không có slide trạng thái phiên, không thêm phần kiểm thử.

Các nội dung trong bài giảng có thể được vận dụng để xây dựng giao thức này; bảng đối chiếu không có nghĩa bộ bài giảng đã dạy thư viện GUI hay SQLite. Đề bài yêu cầu ứng dụng có GUI, không bắt buộc giao diện web.
