# Kịch bản demo và bảo vệ

## Demo 8–12 phút

1. Chạy `./start.sh`. Mở http://localhost:5174, giới thiệu kiến trúc C socket + React bằng tài liệu **docs/ARCHITECTURE.md** và giao thức bằng **docs/PROTOCOL.md**.
2. Trình duyệt A đăng nhập admin đã được thiết lập theo README; trình duyệt B đăng ký một participant với hạn mức đủ cho dữ liệu demo rồi đăng nhập. Có thể dùng TCP CLI làm client thứ ba.
3. A tạo phòng và thêm 3 vật phẩm (hoặc nhập `server/starter-data.sql` theo README); giới thiệu FIFO và thành viên. B vào lại cùng phòng. A bấm **Bắt đầu**, cả hai thấy cùng món live và countdown.
4. B đặt giá +10.000đ; A thấy giá/người dẫn đầu cập nhật qua SSE. Dùng CLI đặt bằng giá hiện tại để chứng minh server từ chối, dù bỏ qua HTML validation.
5. Bấm mua ngay ở B, xác nhận; món chốt `sold`, người thắng hiển thị, vật phẩm tiếp theo tự lên sàn. Màn Lịch sử ở B hiển thị kết quả.
6. A tạo thêm một vật phẩm duration **35 giây**, giá đầu 10.000đ, mua ngay 1.000.000đ. Các món trước vẫn nằm trước trong FIFO; có thể dùng B mua ngay để chuyển hoặc tạo phòng demo mới cho phần timer. Khi còn 30s, mở thông báo trong phòng. B đặt giá khi còn khoảng 5–10s; countdown lên lại 30s. Lặp nếu cần, rồi chờ chốt.
7. B đặt hạn mức trong Tài khoản; thử bid/mua vượt hạn mức và kiểm server từ chối. Bid hợp lệ không đổi đã sử dụng; sau mua thành công, đã sử dụng tăng đúng giá mua. Khi đang dẫn đầu, thử Rời phòng: bị chặn cả sau logout/login. Sau khi bị vượt giá/chốt kết quả mới được rời. B thử vào phòng khác: bị chặn vì đang là thành viên phòng hiện tại. Vào Tài khoản → Rời phòng, rồi tham gia phòng mới.
8. A tạo phòng riêng có mật khẩu. B thử password sai và đúng. Người chưa tham gia không đọc được room detail; tìm kiếm không rò nội dung phòng riêng.
9. A đăng bán rồi xóa một món queued; không xóa được live. Tạm dừng hàng đợi để chứng minh món live vẫn tiếp tục và món sau không tự bắt đầu.
10. Mở nhật ký và lịch sử. Restart C server rồi đăng nhập/vào lại: tài khoản, thành viên, giá và kết quả vẫn lưu.
11. Mở `docs/PERFORMANCE.md` và dữ liệu gốc để giải thích số người dùng, số socket, độ trễ phản hồi và SSE riêng. Có thể chạy `python3 tools/load_test.py --users 10 30 --rounds 6` để minh họa. Chạy `npm test` để trình bày test phân mảnh/gộp TCP và hai giá đồng thời. DB test/cổng test hoàn toàn riêng.

Dữ liệu demo không khởi chạy phiên tự động để tránh hết giờ trước buổi thuyết trình. Nếu muốn dữ liệu mới, chạy server với một **file DB mới**; không xóa DB chứa dữ liệu cần giữ.

## Bản tin TCP minh họa

```text
make -C client
./client/auction-client 127.0.0.1 9090
{"action":"login","username":"tai_khoan_da_tao","password":"mat_khau_da_chon"}
{"action":"rooms"}
{"action":"room","room_id":3}
{"action":"bid","item_id":5,"amount":2010000}
```

Lấy ID/giá thực từ response. CLI tự giữ token sau login. Giá lỗi có thể do item chưa live, không ở đúng phòng, hoặc có người vừa đặt giá trước đó.

## Gợi ý bắt gói

Trên macOS (loopback `lo0`), Linux thường là `lo`:

```bash
sudo tcpdump -i lo0 -n -X 'tcp port 9090'
# Hoặc xem HTTP/SSE (tránh dùng tài khoản thật vì chưa TLS):
sudo tcpdump -i lo0 -n -A 'tcp port 8080'
```

Wireshark: chọn loopback, filter `tcp.port == 9090`, Follow TCP Stream. Giải thích 4 byte đầu network byte order là độ dài JSON; ranh giới TCP segment không phải ranh giới message. Không kết luận framing chỉ dựa vào một gói; test gửi từng byte/gộp frame mới chứng minh parser đúng.

## Câu hỏi thường gặp

**Vì sao không dùng một recv cho một JSON?** TCP chỉ đảm bảo stream có thứ tự; frame có thể bị chia nhỏ hoặc dồn chung. Phải giữ buffer và đợi đủ độ dài.

**Vì sao nonblocking và poll?** Một client gửi chậm không giữ server trong read chờ. poll báo readiness của nhiều FD; send có thể partial nên phải giữ offset.

**Server có đa luồng không?** Không. Multiplexing I/O không đồng nghĩa multithreading. Một reactor tuần tự và SQLite transaction đủ bảo toàn giá ở quy mô đồ án. PBKDF2/DB đồng bộ là hạn chế cần nêu rõ.

**Hai người mua ngay cùng lúc?** Request đầu được reactor xử lý chốt trạng thái sold; request sau kiểm status/deadline và bị từ chối. Tương tự hai bid bằng nhau.

**Reset 30s là cộng thêm 30s?** Không. Khi còn ≤30s, đặt deadline = giờ server hiện tại +30s. Ngoài khoảng cuối không đổi deadline.

**Client sửa đồng hồ hoặc JavaScript để tăng tiền được không?** Server không tin UI: tự kiểm session, role, membership, current price, buy_now, deadline và hạn mức. UI đồng hồ chỉ để hiển thị.

**SSE khác WebSocket thế nào trong đồ án?** SSE là server → browser trên HTTP; client → server dùng POST. Đấu giá không bắt buộc kênh hai chiều trên cùng một socket. CLI dùng TCP frame request-response; không được nói CLI đã nhận push tự động.

**Vì sao không UDP?** Lệnh giá và kết quả cần tin cậy/thứ tự. UDP sẽ phải tự thêm xác nhận, retransmission và chống trùng; không cần cho đề này.

**Mất kết nối có mất lượt giá không?** Không. DB đã commit thì kết quả tồn tại. Thành viên gắn tài khoản; khi reconnect fetch lại snapshot. Nếu client không nhận response thì đọc lại room/history trước khi quyết định gửi lại; hiện chưa có idempotency key tổng quát.

**Restart khi đã hết giờ?** Tick sau restart chốt món quá hạn rồi khởi động món tiếp theo đủ duration. Không giả lập các phiên diễn ra trong downtime.

**Có thanh toán thật không?** Không. Mua ngay là nghiệp vụ chốt vật phẩm trong đề; chưa tích hợp ví, cổng thanh toán hay giao vận.

**Điểm nâng cao có gì để trình bày?** Phòng riêng có password, lịch hẹn/FIFO, dữ liệu bền vững, SSE reconnect, client TCP độc lập, tìm theo thời gian, thống kê cá nhân, test concurrent/fragmented stream, Docker/nginx.

## Hướng mở rộng có chủ đích

Worker pool cho PBKDF2/DB, epoll/kqueue, rate limit và phân trang, HTTPS/TLS TCP, session cookie HttpOnly qua reverse proxy, idempotency key, event subscription theo phòng, thanh toán thực tế và upload ảnh. Các mục này chưa được tính là chức năng đã hoàn thành.

**Tại sao không trừ hạn mức khi đặt giá?** Đây là hạn mức tự quản lý theo lựa chọn đã chốt: chỉ cộng vào đã sử dụng khi item sold. Khi dẫn đầu, cấm leave/chuyển phòng và cấm giảm hạn mức dưới đã dùng+giá dẫn đầu. Server kiểm lại khi chốt. Không có ví hoặc tạm giữ tiền.

**Ai tạo admin?** Operator chỉ định username khi khởi tạo/nâng cấp DB. API đăng ký chỉ tạo participant; unique index bảo đảm tối đa một admin và startup bảo đảm tồn tại một admin trước khi mở socket.
