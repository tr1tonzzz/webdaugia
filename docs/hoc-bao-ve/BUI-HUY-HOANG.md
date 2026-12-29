# Tài liệu học bảo vệ BTL — Bùi Huy Hoàng

## 1. Học phần nào?

Hoàng phụ trách các mục **1, 2, 3, 4, 5, 10, 13** trong bảng phân công: truyền dòng TCP, socket/poll, tài khoản, đăng nhập/phiên, kiểm soát quyền, tham gia phòng và ghi log. Theo phần việc bổ sung, Hoàng trình bày thêm tìm kiếm vật phẩm theo thông tin/khung giờ và thống kê các phiên đã tham gia. Nam trực tiếp demo quản lý phòng, vật phẩm, hàng đợi, bid, mua ngay, cảnh báo 30 giây và xóa phòng an toàn; Hoàng không nhận thay phần đó.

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
- Mở `client/main.c` để xem client gửi/nhận đủ byte. Mở `server/transport.c`, các hàm `process()`, `consume()`, `queue()` và `close_client()` để chỉ ra cách server tích lũy frame, giữ phần gửi còn lại và dọn kết nối. Vòng lặp `poll()` nằm trong `server/main.c`.
- Một lần demo bình thường chưa chứng minh được trường hợp chia nhỏ bản tin. Dùng `tests/integration.py`, nhóm kiểm thử stream fragmentation/coalescing, làm bằng chứng; `npm test` hiện chạy 17 nhóm integration. Tài liệu audit cũ là kết quả lịch sử, không đại diện cho lần chạy hiện tại.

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
- Đọc `docs/PROTOCOL.md` để biết trường lệnh và phản hồi. Mở `main()` ở `server/main.c`; `listen_on()`, `process()`, `queue()`, `close_client()` ở `server/transport.c`.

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

Người dùng nhập tên đăng nhập, thông tin cá nhân và hạn mức. Server kiểm tra dữ liệu, tên trùng rồi lưu tài khoản. Người dùng có thể cập nhật thông tin hiển thị và hạn mức. Mở nhánh `register` trong `server/actions.c`, lưu tài khoản/mật khẩu trong `server/storage.c`, và giao diện tài khoản trong `frontend/src/components/AppPages.tsx` cùng form trong `frontend/src/components/ModalHost.tsx`.

### Đăng nhập và đăng xuất

Đăng nhập thành công tạo phiên gắn với tài khoản. Các yêu cầu tiếp theo mang thông tin phiên để server biết người thực hiện. Đăng xuất kết thúc phiên tương ứng. Trạng thái tham gia phòng được lưu theo tài khoản nên đóng tab hoặc đăng xuất không tự rời phòng.

**Demo** — Đăng ký người mua mới, đăng nhập, đổi tên hiển thị, đăng xuất rồi đăng nhập lại. Thử đăng ký trùng tên để giải thích phản hồi.

**Vì sao tách phiên khỏi socket?** Trình duyệt có thể mở nhiều kết nối HTTP và SSE. Danh tính người dùng cần tồn tại qua các kết nối đó.

## 7. Quyền phòng và tham gia phòng — mục 5, 10

Quản trị viên quản lý phòng và vật phẩm. Người tham gia vào phòng rồi đặt giá. Mỗi tài khoản chỉ có một phòng tại một thời điểm. Khi đang dẫn đầu, tài khoản không được rời phòng cho tới khi bị vượt giá hoặc vật phẩm được chốt. Server kiểm tra điều kiện khi nhận thao tác.

**Luồng** — Chọn phòng → gửi join → server kiểm tra trạng thái → lưu quan hệ phòng với tài khoản → giao diện tải lại. Khi leave, server kiểm tra người dùng còn dẫn đầu hay không rồi cập nhật quan hệ nếu được phép.

**Demo** — Người mua A vào phòng và đặt giá. Thử rời phòng khi đang dẫn đầu. Người mua B đặt giá cao hơn; A có thể rời phòng. Mở nhánh join và leave trong action() để giải thích.

**Vì sao không cho rời khi dẫn đầu?** Hạn mức là cam kết nghiệp vụ trong phiên. Quy tắc này giữ người dẫn đầu gắn với phòng cho đến khi bị vượt hoặc chốt. Đăng xuất không thay đổi quan hệ đã lưu.

## 8. Nhật ký, tìm kiếm và thống kê — mục 13 và phần việc bổ sung

Nhật ký lưu người thực hiện, thời điểm, hành động và chi tiết. Mở `audit()` ở `server/storage.c` và trang nhật ký trong `frontend/src/components/AppPages.tsx` để đối chiếu actor, thời điểm, hành động và chi tiết.

Tìm kiếm theo nội dung hoặc thời gian trả vật phẩm và phòng liên quan. Người dùng chọn phòng từ kết quả để tiếp tục. Thống kê lấy lịch sử theo tài khoản và tổng hợp các phiên đã tham gia. Đọc các nhánh `search`, `history`, `logs` trong `server/actions.c`; truy vấn và ghi log trong `server/storage.c`; màn hình tương ứng trong `frontend/src/components/AppPages.tsx`.

**Tự luyện** — Tìm một món theo tên, mở phòng liên quan, đặt giá rồi xem lịch sử và nhật ký. Phân biệt lịch sử đấu giá với nhật ký thao tác.

## 9. Cách đáp ứng yêu cầu bảo vệ của thầy

Giảng viên có thể chọn một chức năng bất kỳ trong phần Hoàng. Hoàng cần trực tiếp demo phần được phân công, kể thao tác bằng ngôn ngữ thường, rồi chỉ đúng file/hàm. Không cần đọc từng dòng code; cần nói được dữ liệu đi từ đâu, server kiểm gì, lưu gì và giao diện nhận kết quả thế nào.

### Kịch bản thuộc phần Hoàng

1. **TCP/socket:** chạy client C và gửi `rooms`; giải thích 4 byte độ dài, cách xử lý dữ liệu bị chia/gộp và cách poll phục vụ socket. Để chứng minh phân mảnh, mở kiểm thử `test_04_stream_fragmentation_and_coalescing` trong `tests/integration.py`.
2. **Tài khoản/phiên:** đăng nhập ở một cửa sổ, thử sai mật khẩu hoặc tài khoản không tồn tại, đăng xuất rồi kiểm tra token đó không dùng lại được. Không chiếu mật khẩu thật.
3. **Quyền/tham gia:** dùng participant vào phòng; thử gọi một lệnh admin bằng participant để thấy `FORBIDDEN`; giải thích một tài khoản chỉ ở một phòng và người đang dẫn đầu không thể rời.
4. **Tìm kiếm/thống kê:** tìm item theo từ khóa và khoảng thời gian, mở phòng từ kết quả; sau khi tham gia/đấu giá, mở lịch sử và giải thích các kết quả được tổng hợp theo tài khoản.
5. **Audit log:** thực hiện một thao tác được phân công, mở nhật ký và chỉ ra người thực hiện, thời điểm, hành động và chi tiết.

### Khi tính năng không hiện hết trên giao diện

Mở DevTools → Network để chỉ `POST /api/action`, JSON action/response và kết nối `events` SSE. Không chiếu token trong URL/headers. Với TCP, dùng client C và kiểm thử stream; nếu giảng viên yêu cầu quan sát gói, có thể mở Wireshark trên loopback và lọc đúng cổng local. Một HTTP 200 chỉ chứng minh request được xử lý ở tầng HTTP; trường JSON `ok` mới cho biết nghiệp vụ thành công hay bị từ chối.

### Câu trả lời theo các chủ đề vấn đáp

- **Flow:** kể bằng lời thường trước, ví dụ “trình duyệt gửi lệnh, server xác định tài khoản, kiểm tra phòng, lưu kết quả rồi trả phản hồi”. Sau đó mới gọi tên HTTP, token, transaction hoặc SSE.
- **Phối hợp thành phần:** React hiển thị và gửi request; C server kiểm quyền/nghiệp vụ; SQLite lưu; SSE báo trình duyệt tải snapshot mới; Nginx chỉ phục vụ/proxy khi deploy.
- **Lý do chọn:** TCP cho luồng tin cậy; length prefix để phân ranh JSON; poll cho nhiều socket không chặn; token tách phiên đăng nhập khỏi một socket; SQLite phù hợp quy mô đồ án.
- **Ngoại lệ:** nêu một tình huống sai, mã lỗi/response, và nói dữ liệu nào không bị thay đổi.
- **Khó khăn và vận dụng kiến thức:** dùng ví dụ TCP partial I/O, reconnect, quyền ở backend, request gần đồng thời và giới hạn slot socket. Chỉ kể việc nhóm đã thật sự triển khai/đo được.

## 10. Kiểm tra kết quả và luyện trước buổi bảo vệ

Lần xác minh code sau khi tách module chạy `npm test`: 17/17 nhóm integration đạt. Bộ test kiểm tra HTTP/TCP, quyền, bid đồng thời, SSE, restart, giới hạn parser, migration, tìm kiếm và ảnh vật phẩm. Kết quả này là lần chạy local cụ thể, không chứng minh tải cloud. Xem `tests/integration.py` để biết từng nhóm kiểm tra gì.

Thứ tự luyện gợi ý

1. Vẽ kiến trúc và nói trong 1 phút.
2. Demo client C, giải thích frame và poll() trong 2 phút.
3. Demo đăng ký, đăng nhập, tham gia và nhật ký trong 3 phút.
4. Nhờ Nam hỏi về số liệu tải, TCP/UDP, mất kết nối và trạng thái phòng.

Chạy demo theo `README.md`. Mở sẵn `client/main.c`, `server/transport.c`, `server/main.c`, `server/storage.c`, `frontend/src/components/AppPages.tsx`, `docs/PROTOCOL.md` và `tests/integration.py`. Thời gian bảo vệ thực tế theo yêu cầu giảng viên.

Demo public hiện chạy trên Railway. Frontend production được nginx phục vụ; nginx proxy HTTP/SSE đến C server trong cùng container. SQLite ở `/data/auction.db` trên persistent volume nên deploy lại không làm mất user, room và item. Railway public port là HTTP; đừng nói rằng TCP client cổng 9090 cũng được public trong deploy này. Số tải trong báo cáo là phép đo loopback cũ, không phải benchmark Railway.

## 11. Tự luyện trước khi gặp thầy

1. Nói lại sự khác nhau giữa socket, kết nối TCP, bản tin JSON và phiên đăng nhập.
2. Vẽ buffer khi nhận 2 byte header, 2 byte header còn lại và một phần body.
3. Giải thích vì sao send() có thể chưa gửi hết và server cần giữ offset.
4. Mở `server/main.c` tìm `main()`; `server/transport.c` tìm `process()`; `server/actions.c` tìm `action()`; `server/storage.c` tìm `audit()`; `server/scheduler.c` tìm `tick()`. Chỉ ra nhiệm vụ của từng hàm.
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
- [Kết quả integration test](../../tests/integration.py) (chạy lại bằng `npm test`; không dùng audit cũ làm kết quả hiện tại)
- [Hướng dẫn học toàn hệ thống](../HUONG-DAN-HOC-HE-THONG.md)
- [Phân công nhóm](../phan-cong-nhom-6.md)
- [API thực hành](../API-THUC-HANH.md)
