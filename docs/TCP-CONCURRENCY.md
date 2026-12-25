# Kiểm thử client TCP đồng thời

Chạy từ thư mục gốc dự án.

```bash
npm run test:tcp-load
# Hoặc chọn số client và số vòng
python3 tools/tcp_concurrency_test.py --clients 30 100 200 256 257 300 --rounds 5
```

Script tạo server C, database và cổng tạm trên loopback. Mỗi client mở một socket TCP, giữ kết nối và gửi bản tin `rooms` đóng khung 4 byte độ dài + JSON. Mỗi vòng gửi đồng thời, sau đó đợi đủ phản hồi trước vòng tiếp theo. Độ trễ tính từ lúc ghi request đến khi đọc đủ response. Kết quả lưu tại [tcp-concurrency-results.json](tcp-concurrency-results.json).

## Kết quả lần chạy

| Client yêu cầu | Client thành công cả 5 vòng | Client lỗi | Mean (ms) | Max (ms) |
|---:|---:|---:|---:|---:|
| 30 | 30 | 0 | 6,797 | 20,056 |
| 100 | 100 | 0 | 4,953 | 10,647 |
| 200 | 200 | 0 | 13,254 | 29,674 |
| 256 | 256 | 0 | 11,899 | 24,841 |
| 257 | 256 | 1 | 12,550 | 27,445 |
| 300 | 256 | 44 | 11,763 | 23,165 |

Server cấu hình tối đa 256 socket cho cả HTTP, SSE và TCP. Ở mức 257 và 300, một số socket hoàn thành TCP handshake nhưng không nhận được phản hồi ứng dụng. Mức cao nhất vượt qua toàn bộ bài thử là 256 client TCP với tải đọc `rooms` ngắn trên máy đo.

Kết quả phụ thuộc máy và lịch chạy. Bài thử chưa đo đăng nhập PBKDF2, ghi giá đồng thời, tải kéo dài, mạng Internet hoặc số trình duyệt GUI. GUI có thể dùng nhiều socket cho một người. Xem thêm [PERFORMANCE.md](PERFORMANCE.md) và chạy `npm run test:load` để đo HTTP/SSE.

## Nói khi bảo vệ

“Nhóm em mở đồng thời 256 client TCP và gửi 5 vòng yêu cầu đọc. Tất cả nhận phản hồi. Khi tăng lên 257, một client không nhận được phản hồi do giới hạn 256 socket. Kết quả áp dụng cho tải đọc trên localhost; số người dùng GUI cần đo theo tải HTTP/SSE riêng.”
