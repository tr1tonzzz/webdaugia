# Tài liệu học bảo vệ BTL — Bùi Huy Hoàng

## 1. Học phần nào?

Hoàng phụ trách các mục 1, 2, 3, 4, 5, 10, 13 trong bảng mới. Tập trung nhất vào TCP, socket, tài khoản, phiên và tham gia phòng. Hoàng cũng phụ trách màn hình tài khoản, tìm kiếm và thống kê theo phân công nhóm cũ. Mục kiểm tra kết quả do hai người phối hợp.

Mục tiêu sau khi học

- Vẽ được đường đi của một yêu cầu từ client tới SQLite và trở về.
- Giải thích vì sao TCP cần đóng khung và vì sao dùng poll().
- Nói được dữ liệu nào thuộc tài khoản, dữ liệu nào thuộc kết nối.
- Mở đúng hàm khi thầy yêu cầu và demo được một trường hợp thành công, một trường hợp bị từ chối.

## 2. Bức tranh chung

```text
Browser React → HTTP → Vite/nginx → C server
Browser       ← SSE thông báo thay đổi ← C server
Client C      ↔ TCP [4 byte độ dài][JSON] ↔ C server
                                      |
                                  action()
                                      |
                                    SQLite
```

HTTP và SSE trong triển khai này đi qua TCP. Client C dùng giao thức ứng dụng đóng khung riêng. JSON là định dạng dữ liệu. SQLite lưu dữ liệu trong file. Server dùng poll() để theo dõi socket và xử lý nghiệp vụ tuần tự. Khi thay đổi dữ liệu, SSE báo để trình duyệt lấy snapshot mới.

**Tự nói trong 30 giây** — Khi người dùng đặt giá, giao diện gửi yêu cầu HTTP. Server đọc yêu cầu, xác định tài khoản và kiểm tra trạng thái phòng, giá, thời hạn và hạn mức. Nếu hợp lệ, server cập nhật SQLite rồi thông báo qua SSE để các màn hình làm mới.

## 3. TCP và truyền dòng — mục 1

### Hiểu nguyên lý

TCP cung cấp luồng byte có thứ tự trên một kết nối. Một lần send() có thể chỉ gửi một phần; một lần recv() có thể trả một phần bản tin hoặc nhiều bản tin liền nhau. Vì vậy ứng dụng cần biết ranh giới bản tin.

Giao thức client C dùng 4 byte độ dài theo thứ tự big-endian, tiếp theo là N byte JSON UTF-8. N là độ dài phần JSON, tối đa 65.536 byte. Ví dụ `{"action":"rooms"}` dài 18 byte ASCII, tiền tố là `00 00 00 12` ở hệ 16.

Giả sử frame có 4 byte đầu và 18 byte nội dung. Lần đọc đầu nhận 2 byte, server giữ lại. Lần sau nhận 10 byte, đã có header nhưng chưa đủ nội dung. Khi đủ 22 byte, server mới chuyển JSON cho action(). Nếu còn dữ liệu, server tiếp tục đọc frame kế tiếp.

Khi gửi, lưu buffer và vị trí đã gửi. Nếu send() chỉ gửi 7 trên 22 byte, lần sau gửi 15 byte còn lại. Khi kết nối đóng, giải phóng tài nguyên của kết nối đó.

### Demo và vị trí đọc

- Chạy `make -C client`, mở `./client/auction-client 127.0.0.1 9090` khi server mặc định đang chạy.
- Nhập `{"action":"rooms"}` và đọc danh sách trả về.
- Mở client/main.c để xem gửi và nhận đủ byte. Mở server/main.c, hàm process(), consume(), queue() để chỉ ra cách giữ và tiêu thụ buffer.
- Một lần demo bình thường chưa chứng minh được trường hợp chia nhỏ bản tin. Có thể chỉ ra các nhóm kiểm thử stream trong tests/integration.py và kết quả đã lưu trong docs/AUDIT-20261206.md.

### Câu hỏi luyện trả lời

**Vì sao dùng TCP và không dùng UDP?** Lệnh đấu giá cần truyền dữ liệu tin cậy và đúng thứ tự trên từng kết nối. UDP có thể mất hoặc đảo thứ tự datagram. Nếu dùng UDP, ứng dụng phải tự bổ sung cơ chế phù hợp để đạt yêu cầu đó. TCP có thể đáp ứng tốc độ cần thiết, còn độ trễ phụ thuộc mạng và thời gian xử lý.

**TCP đã có thứ tự, sao còn cần 4 byte?** Thứ tự byte không cho biết ranh giới JSON. Tiền tố giúp tách các bản tin khi dữ liệu bị chia hoặc gộp trong các lần đọc.

**TCP ACK có nghĩa giá đã được chấp nhận không?** Không. ACK thuộc tầng vận chuyển. Phải đọc phản hồi nghiệp vụ để biết server đã chấp nhận và ghi giá hay chưa.

**Mất kết nối sau khi gửi giá thì sao?** Có thể server đã ghi giá nhưng client chưa nhận được phản hồi. Đọc lại phòng hoặc lịch sử để xác định kết quả trước khi thử lại.

## 4. Socket và poll() — mục 2

### Luồng hoạt động

1. Server tạo socket, bind(), listen() trên các cổng HTTP và TCP riêng.
2. poll() theo dõi các socket lắng nghe và socket client.
3. Khi listener sẵn sàng, accept() tạo kết nối client. Socket client được đặt ở chế độ không chặn.
4. Khi có dữ liệu, recv() đọc byte vào buffer. process() xác định yêu cầu đã đủ chưa.
5. action() xử lý nghiệp vụ. Kết quả được đưa vào hàng đợi gửi; khi socket sẵn sàng ghi, server tiếp tục send().
6. Vòng lặp cũng gọi tick() theo thời gian để xử lý phiên đấu giá. Kết nối đóng hoặc lỗi được dọn tài nguyên.

POLLIN báo sẵn sàng đọc, POLLOUT báo sẵn sàng ghi. EAGAIN cho biết hiện chưa thể tiếp tục thao tác ngay. Server quay lại vòng lặp để phục vụ các kết nối khác. poll() giúp ghép kênh I/O, không tự tạo một thread cho mỗi client.

### Thiết kế giao thức cần trình bày

- Web dùng HTTP request/response và SSE cho thông báo. TCP CLI dùng JSON có tiền tố độ dài.
- Hai đường đều đưa lệnh nghiệp vụ vào action(). Một thao tác qua web và qua CLI tuân theo cùng quy tắc.
- Phản hồi JSON cho biết kết quả nghiệp vụ. HTTP thành công ở tầng giao thức chưa chắc thao tác đấu giá thành công.
- Đọc docs/PROTOCOL.md để biết các trường lệnh và phản hồi. Mở main(), listen_on(), process(), queue() và close_client() trong server/main.c.

### Câu hỏi luyện trả lời

**Vì sao không dùng recv() chặn?** Một client gửi chậm có thể làm vòng lặp chờ. Socket không chặn cho phép tiếp tục phục vụ client khác.

**poll() có làm mọi việc chạy song song không?** Không. Trong bản này, I/O được ghép kênh và logic nghiệp vụ chạy tuần tự. Công việc đồng bộ lâu vẫn có thể làm các yêu cầu khác chờ.

**Vì sao poll() có timeout?** Server cần kiểm tra thời gian phiên ngay cả khi không có client gửi dữ liệu. Timeout cho phép vòng lặp tiếp tục kiểm tra timer.

## 5. Đo số người và độ trễ

Số liệu đã lưu trong docs/AUDIT-20261206.md và docs/load-test-results-20261206.json. Máy Apple M1, server và bộ tạo tải cùng máy qua loopback, một phòng và một vật phẩm. Mỗi client giữ một SSE và gửi HTTP snapshot với nhịp mục tiêu 3 yêu cầu/giây, 12 lượt mỗi client. Có pha riêng giữ 2 socket/client.

| Client | Socket cần | HTTP trung bình | HTTP tối đa | SSE trung bình | SSE tối đa | Lỗi giữ socket |
|---:|---:|---:|---:|---:|---:|---:|
| 30 | 60 | 6,141 ms | 16,039 ms | 1,598 ms | 1,866 ms | 0 |
| 100 | 200 | 21,216 ms | 49,840 ms | 4,657 ms | 5,477 ms | 0 |
| 128 | 256 | 28,294 ms | 55,237 ms | 4,968 ms | 5,802 ms | 0 |
| 129 | 258 | 26,564 ms | 54,903 ms | 8,530 ms | 9,737 ms | 2 |

128 là mức cao nhất vượt qua toàn bộ bài thử đã lưu. Mục tiêu demo có dự phòng là 100 người. Đây là client mô phỏng, chưa xác nhận 100 trình duyệt thật. HTTP đo đến lúc đọc đủ JSON. SSE đo đến lúc nhận đủ thông báo sau bid, chưa gồm thời gian render GUI. Kết quả không bao gồm tải đăng nhập đồng thời hay mạng Internet.

**Nếu thầy hỏi server tối đa bao nhiêu người?** Dạ, cấu hình có 256 slot kết nối. Bài thử 2 socket mỗi client đạt 128 client, 129 có hai lỗi ở pha giữ kết nối. Nhóm chọn mục tiêu demo 100 người để có dư địa. Khả năng thực tế còn tùy kiểu tải.

## 6. Tài khoản và phiên — mục 3, 4

### Đăng ký

Người dùng nhập tên đăng nhập, thông tin cá nhân và hạn mức. Server kiểm tra dữ liệu, tên trùng rồi lưu tài khoản. Người dùng có thể cập nhật thông tin hiển thị và hạn mức. Mở nhánh register trong action() và màn hình tài khoản ở frontend/src/main.tsx.

### Đăng nhập và đăng xuất

Đăng nhập thành công tạo phiên gắn với tài khoản. Các yêu cầu tiếp theo mang thông tin phiên để server biết người thực hiện. Đăng xuất kết thúc phiên tương ứng. Trạng thái tham gia phòng được lưu theo tài khoản nên đóng tab hoặc đăng xuất không tự rời phòng.

**Demo** — Đăng ký người mua mới, đăng nhập, đổi tên hiển thị, đăng xuất rồi đăng nhập lại. Thử đăng ký trùng tên để giải thích phản hồi.

**Vì sao tách phiên khỏi socket?** Trình duyệt có thể mở nhiều kết nối HTTP và SSE. Danh tính người dùng cần tồn tại qua các kết nối đó.

## 7. Quyền phòng và tham gia phòng — mục 5, 10

Quản trị viên quản lý phòng và vật phẩm. Người tham gia vào phòng rồi đặt giá. Mỗi tài khoản chỉ có một phòng tại một thời điểm. Khi đang dẫn đầu, tài khoản không được rời phòng cho tới khi bị vượt giá hoặc vật phẩm được chốt. Server kiểm tra điều kiện khi nhận thao tác.

**Luồng** — Chọn phòng → gửi join → server kiểm tra trạng thái → lưu quan hệ phòng với tài khoản → giao diện tải lại. Khi leave, server kiểm tra người dùng còn dẫn đầu hay không rồi cập nhật quan hệ nếu được phép.

**Demo** — Người mua A vào phòng và đặt giá. Thử rời phòng khi đang dẫn đầu. Người mua B đặt giá cao hơn; A có thể rời phòng. Mở nhánh join và leave trong action() để giải thích.

**Vì sao không cho rời khi dẫn đầu?** Hạn mức là cam kết nghiệp vụ trong phiên. Quy tắc này giữ người dẫn đầu gắn với phòng cho đến khi bị vượt hoặc chốt. Đăng xuất không thay đổi quan hệ đã lưu.

## 8. Nhật ký, tìm kiếm và thống kê — mục 13, 17, 18

Nhật ký lưu người thực hiện, thời điểm, hành động và chi tiết. Mở hàm audit() trong server/main.c và màn hình Nhật ký để đối chiếu một thao tác vừa demo.

Tìm kiếm theo nội dung hoặc thời gian trả vật phẩm và phòng liên quan. Người dùng chọn phòng từ kết quả để tiếp tục. Thống kê lấy lịch sử theo tài khoản và tổng hợp các phiên đã tham gia. Đọc các nhánh search, history, logs trong action() và các màn hình tương ứng trong frontend/src/main.tsx.

**Tự luyện** — Tìm một món theo tên, mở phòng liên quan, đặt giá rồi xem lịch sử và nhật ký. Phân biệt lịch sử đấu giá với nhật ký thao tác.

## 9. Kiểm tra kết quả và luyện trước buổi bảo vệ

Hai người cùng đối chiếu kết quả đã lưu 14/14 nhóm integration trong docs/AUDIT-20261206.md. Đây là kết quả của lần kiểm tra đã ghi nhận. Đọc tests/integration.py để biết từng nhóm kiểm tra gì.

Thứ tự luyện gợi ý

1. Vẽ kiến trúc và nói trong 1 phút.
2. Demo client C, giải thích frame và poll() trong 2 phút.
3. Demo đăng ký, đăng nhập, tham gia và nhật ký trong 3 phút.
4. Nhờ Nam hỏi về số liệu tải, TCP/UDP, mất kết nối và trạng thái phòng.

Chạy demo theo README.md. Mở sẵn server/main.c, client/main.c, frontend/src/main.tsx, docs/PROTOCOL.md và docs/AUDIT-20261206.md. Thời gian bảo vệ thực tế theo yêu cầu giảng viên.

## 10. Tự luyện trước khi gặp thầy

1. Nói lại sự khác nhau giữa socket, kết nối TCP, bản tin JSON và phiên đăng nhập.
2. Vẽ buffer khi nhận 2 byte header, 2 byte header còn lại và một phần body.
3. Giải thích vì sao send() có thể chưa gửi hết và server cần giữ offset.
4. Mở server/main.c, tìm main(), process(), action(), audit() và tick(). Chỉ ra nhiệm vụ của từng hàm.
5. Demo đăng ký, đăng nhập, vào phòng và xem nhật ký. Sau đó giải thích chuyện gì xảy ra nếu đóng tab khi đang dẫn đầu.

### Thầy có thể hỏi thêm

**HTTP cũng dùng TCP à?** Có, trong triển khai này HTTP và SSE chạy trên TCP. Cổng TCP riêng dùng định dạng bản tin tự đóng khung cho client C.

**Vì sao dùng poll() thay vì mỗi client một luồng?** Với quy mô đồ án, một vòng lặp dễ theo dõi trạng thái kết nối và thứ tự xử lý nghiệp vụ. Nếu một thao tác xử lý lâu, các yêu cầu khác vẫn có thể phải chờ.

**Giới hạn 256 có nghĩa là 256 người dùng?** Đây là số slot kết nối client. Một người có thể dùng nhiều kết nối HTTP và SSE. Bài thử giữ hai socket mỗi client nên 128 là mức cao nhất đạt trong bài thử đó.

**Vì sao đăng xuất rồi vẫn ở phòng?** Quan hệ phòng lưu theo tài khoản. Đăng xuất kết thúc phiên tương ứng. Người đang dẫn đầu cần chờ bị vượt giá hoặc phiên chốt trước khi rời phòng.

**Tìm kiếm và thống kê khác nhau thế nào?** Tìm kiếm giúp tìm món và phòng theo điều kiện. Thống kê lấy lịch sử của tài khoản để tổng hợp các phiên đã tham gia và kết quả.

**Nhật ký có thay thế lịch sử không?** Nhật ký ghi thao tác và thời điểm. Lịch sử đấu giá cho biết các vật phẩm đã tham gia và kết quả liên quan.

### Tài liệu tra cứu

- [Kiến trúc](../ARCHITECTURE.md)
- [Đặc tả giao thức](../PROTOCOL.md)
- [Số liệu đo tải ngày 06/12](../AUDIT-20261206.md)
- [Hướng dẫn học toàn hệ thống](../HUONG-DAN-HOC-HE-THONG.md)
