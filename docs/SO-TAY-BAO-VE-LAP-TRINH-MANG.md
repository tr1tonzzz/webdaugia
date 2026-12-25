# Sổ tay học và bảo vệ đồ án Đấu giá trực tuyến

Tài liệu dành cho cả nhóm. Sau khi học, mỗi bạn cần giải thích được một lượt đặt giá từ trình duyệt đến SQLite, tự chạy demo và phân biệt số kết nối TCP với số người dùng web. Các số đo trong tài liệu là kết quả thử trên máy phát triển, chưa phải cam kết hiệu năng khi chạy Internet.

## 1. Hệ thống giải quyết bài toán gì?

Một phòng có nhiều vật phẩm chờ đấu giá. Tại một thời điểm, mỗi phòng có tối đa một vật phẩm đang diễn ra. Người mua tham gia phòng, đặt giá cao hơn hoặc mua ngay. Khi phiên kết thúc, hệ thống lưu kết quả và có thể tự chuyển sang vật phẩm tiếp theo.

| Vai trò | Việc có thể làm |
|---|---|
| Quản trị viên | Tạo phòng công khai hoặc có mật khẩu, đăng vật phẩm, xóa món còn chờ, bắt đầu hoặc tạm dừng hàng đợi, xem nhật ký |
| Người mua | Đăng ký, đăng nhập, chọn hạn mức, tham gia một phòng, đặt giá, mua ngay, xem lịch sử và cập nhật tài khoản |
| Người chưa đăng nhập | Xem danh sách phòng công khai và tìm kiếm nội dung được phép xem |

Hệ thống chỉ có một quản trị viên. Quản trị viên không đặt giá. Người mua đang dẫn đầu không được rời phòng cho đến khi bị vượt giá hoặc phiên chốt. Hạn mức đã sử dụng chỉ tăng khi mua thành công. Mua ngay chốt kết quả trong hệ thống, chưa tích hợp thanh toán hay giao hàng thực tế.

## 2. Công nghệ và vai trò

| Thành phần | Công nghệ | Dùng để làm gì |
|---|---|---|
| Giao diện | React, TypeScript, Vite | Hiển thị phòng, form, giá và đồng hồ; gọi API |
| Backend | C, POSIX sockets | Mở cổng, nhận kết nối, xử lý HTTP và TCP, kiểm quyền và thực hiện nghiệp vụ |
| I/O | Nonblocking socket, poll | Theo dõi nhiều socket trong một vòng lặp |
| Cập nhật | HTTP, SSE | Gửi lệnh bằng HTTP, báo giao diện lấy dữ liệu mới qua luồng SSE khi kết nối trực tiếp |
| Lưu trữ | SQLite | Lưu người dùng, phiên, phòng, vật phẩm, giá và nhật ký |
| Xác thực | PBKDF2-HMAC-SHA256, salt, token ngẫu nhiên | Bảo vệ mật khẩu và nhận diện phiên đăng nhập |
| Triển khai | Docker Compose, Nginx, Cloudflare Tunnel | Chạy container, phục vụ web và đưa bản demo ra Internet |

Backend C không dùng Express. Nginx chuyển tiếp đường dẫn /api đến server C. Ở bản demo public, Cloudflare Quick Tunnel cấp tên miền tạm và giao diện lấy snapshot mỗi 3 giây vì Quick Tunnel không hỗ trợ SSE. Khi truy cập trực tiếp qua Nginx hoặc Vite, giao diện dùng SSE. Máy local, Docker và tunnel phải hoạt động để link demo truy cập được.

## 3. Sơ đồ đường đi của dữ liệu

~~~
Trình duyệt
  | HTTPS đến Cloudflare (bản demo public)
  v
Cloudflare Tunnel -> Nginx -> HTTP :8080 -> Server C
  ^                    ^                       |
  |                    |                       v
  +---- cập nhật ------+                    SQLite

Client C -> TCP :9090 -> Server C -> cùng bộ xử lý nghiệp vụ
~~~

Ở môi trường Docker, cổng 8080 và 9090 là cổng bên trong backend. Cổng TCP được ánh xạ ra máy local theo cấu hình Compose. Bản public demo dùng 19091 trên máy. Client C gửi trực tiếp tới cổng đó trên máy triển khai. Trình duyệt public đi qua HTTPS của Cloudflare và đường hầm tới Nginx.

Một lượt đặt giá

1. Người mua đăng nhập. Server kiểm mật khẩu và trả token của phiên.
2. Người mua tham gia phòng. Server lưu membership theo tài khoản.
3. Giao diện gửi action bid cùng token, item_id và amount.
4. Server kiểm token, vai trò, phòng, trạng thái live, thời hạn, bước giá và hạn mức.
5. Server ghi giá trong giao dịch SQLite và trả kết quả.
6. Server phát sự kiện refresh cho các kết nối SSE. Giao diện lấy snapshot mới. Trên Quick Tunnel, giao diện lấy snapshot định kỳ.

## 4. Kiến thức mạng nền tảng

### Địa chỉ, cổng và socket

IP xác định địa chỉ mạng của máy. Cổng giúp hệ điều hành chuyển dữ liệu đến ứng dụng đang lắng nghe. Socket là đầu mút giao tiếp của ứng dụng. Một kết nối TCP thường được phân biệt bằng IP và cổng của cả hai đầu.

127.0.0.1 là loopback của chính máy đang truy cập. Khi thầy mở link public trên điện thoại, 127.0.0.1 trên điện thoại trỏ về điện thoại. DNS phân giải tên miền public thành địa chỉ của dịch vụ Cloudflare. Tunnel tạo kết nối đi ra từ máy triển khai nên bản demo không cần mở cổng TCP backend ra Internet.

### TCP và UDP

TCP cung cấp luồng byte có thứ tự, truyền lại khi cần và kiểm tra lỗi. TCP không giữ ranh giới bản tin ứng dụng. UDP gửi datagram, không bảo đảm thứ tự hoặc truyền lại. Đồ án chọn TCP vì lệnh đặt giá cần được nhận theo luồng tin cậy. Server vẫn cần xác nhận nghiệp vụ bằng response.

Khi thiết lập kết nối TCP thông thường, hai đầu trao đổi SYN, SYN-ACK và ACK. Sau đó ứng dụng mới trao đổi byte. Khi kết nối bị ngắt, client có thể chưa biết lệnh đã được commit hay chưa. Hãy đọc lại phòng hoặc lịch sử trước khi gửi lại một lệnh có tác động.

### HTTP, HTTPS và JSON

HTTP là giao thức tầng ứng dụng. Request có phương thức, đường dẫn, header và có thể có body. Backend nhận POST /api/action với JSON UTF-8. HTTPS dùng TLS để bảo vệ dữ liệu trên đoạn kết nối HTTPS. Tunnel public kết thúc HTTPS tại hạ tầng Cloudflare; đường nội bộ từ Nginx tới backend dùng HTTP.

Ví dụ body đặt giá, thay ID và token bằng giá trị của phiên đang dùng

~~~json
{"action":"bid","token":"<token>","item_id":5,"amount":2010000}
~~~

Phản hồi nghiệp vụ có trường ok. Một request HTTP hợp lệ có thể nhận HTTP 200 với ok bằng false khi giá không hợp lệ. Hãy đọc mã lỗi nghiệp vụ trong JSON.

### Mô hình phân tầng

Có thể trình bày theo TCP/IP. Ethernet hoặc Wi-Fi vận chuyển dữ liệu trên liên kết; IP định tuyến giữa các mạng; TCP cung cấp luồng giữa các đầu cuối; HTTP và giao thức JSON đóng khung là phần ứng dụng. TLS bảo vệ kết nối HTTPS. JSON là định dạng dữ liệu, SQLite là hệ quản trị dữ liệu nhúng.

### Phân tầng và đường đi của gói tin

| Tầng theo TCP/IP | Ví dụ trong hệ thống |
|---|---|
| Ứng dụng | HTTP, SSE, JSON đóng khung TCP, các lệnh bid và rooms |
| Vận chuyển | TCP quản lý thứ tự byte, truyền lại và điều khiển luồng |
| Internet | IP chuyển gói qua các mạng tới địa chỉ đích |
| Liên kết | Ethernet hoặc Wi-Fi chuyển dữ liệu trên từng liên kết |

Nếu thầy hỏi mô hình OSI, có thể ánh xạ ứng dụng, trình bày và phiên vào nhóm ứng dụng của mô hình TCP/IP. TCP tương ứng tầng vận chuyển, IP tương ứng tầng mạng. Ethernet và Wi-Fi liên quan tầng liên kết dữ liệu và vật lý. JSON là định dạng dữ liệu, SQLite là hệ quản trị dữ liệu nhúng.

### Bắt tay TCP và độ tin cậy

Trong trường hợp thông thường, client gửi SYN, server trả SYN-ACK và client gửi ACK. Kết nối hình thành trước khi ứng dụng trao đổi byte. TCP dùng số thứ tự, xác nhận và truyền lại để cung cấp luồng có thứ tự. Khi mạng nghẽn, điều khiển tắc nghẽn có thể giảm tốc độ gửi. Điều khiển luồng giúp tránh gửi vượt khả năng nhận của phía bên kia.

ACK của TCP xác nhận dữ liệu ở tầng vận chuyển. Để biết một lượt giá đã được chấp nhận và lưu, client cần đọc phản hồi nghiệp vụ của server. Nếu mất kết nối sau khi gửi, hãy xem lại phòng hoặc lịch sử trước khi thử lại.

### HTTP và HTTPS trong bản deploy

Ví dụ request HTTP đơn giản

~~~http
POST /api/action HTTP/1.1
Host: localhost
Content-Type: application/json
Content-Length: 18

{"action":"rooms"}
~~~

Content-Length là số byte của body. Khi body có tiếng Việt, hãy đếm byte UTF-8, không đếm số ký tự hiển thị. Server đọc đủ header và body trước khi xử lý. HTTP 200 cho biết đã nhận phản hồi HTTP; trường ok trong JSON cho biết lệnh có thành công hay không.

HTTPS dùng TLS để bảo vệ dữ liệu trên kết nối HTTPS. Ở bản public, trình duyệt kết nối HTTPS đến Cloudflare, tunnel nối về máy chạy dịch vụ và Nginx chuyển tiếp HTTP nội bộ tới backend. Client TCP riêng trên localhost chưa có TLS tích hợp. Không mở trực tiếp cổng TCP đó ra Internet.

## 5. Socket C và xử lý truyền dòng

Server tạo socket, bind vào địa chỉ/cổng, listen rồi accept kết nối. Mỗi lần accept thành công tạo một socket client riêng. Server đặt socket ở chế độ nonblocking và đưa các descriptor vào poll.

- POLLIN báo có thể đọc hoặc cần xử lý trạng thái đóng.
- POLLOUT báo có thể tiếp tục ghi.
- recv trả số byte thực nhận. Giá trị 0 biểu thị peer đóng chiều gửi.
- send có thể ghi ít hơn số byte yêu cầu. Server lưu phần chưa gửi và offset.
- EAGAIN hoặc EWOULDBLOCK báo thao tác chưa thể tiến hành ngay; vòng lặp chờ readiness tiếp theo.

Server có hai listener, một cho HTTP và một cho TCP đóng khung. Vòng lặp dùng poll với timeout 200 ms. Bộ tick kiểm thời gian phiên mỗi giây. Việc dùng poll không tự tạo thread cho mỗi client. Nghiệp vụ và truy cập SQLite chạy tuần tự trong reactor nên truy vấn chậm hoặc PBKDF2 có thể làm các client khác chờ.

### Vì sao cần framing?

Giả sử hai JSON dài 20 và 30 byte được gửi liên tiếp. Một recv có thể trả 5 byte, rồi 49 byte. Server cần biết ranh giới thông điệp.

Giao thức TCP của đồ án dùng 4 byte uint32 big-endian chứa độ dài N, tiếp theo là N byte JSON UTF-8. N nằm trong khoảng 1 đến 65.536. Bốn byte đầu không tính vào N.

~~~text
[4 byte độ dài N] [N byte JSON]
~~~

Server tích lũy byte vào buffer. Khi có đủ 4 byte, đọc độ dài bằng ntohl. Khi đủ 4 + N byte, xử lý một frame, bỏ phần đã dùng và tiếp tục kiểm frame sau. Nếu thiếu, giữ buffer để lần recv sau nối tiếp. Client C dùng htonl khi gửi và đọc đủ từng phần khi nhận.

HTTP dùng header kết thúc bằng CRLF CRLF và Content-Length để xác định body. Backend giới hạn header 8 KiB và body 64 KiB. HTTP do server C phục vụ chỉ xử lý một request mỗi kết nối. Xem [đặc tả giao thức](PROTOCOL.md) và [client C](../client/main.c).

### Ví dụ chia và gộp frame

Giả sử JSON có 18 byte. Header big-endian là 00 00 00 12 theo hệ hexadecimal. Nếu lần recv đầu chỉ nhận 00 00, server giữ hai byte trong buffer. Lần tiếp theo nhận 00 12 và 7 byte body thì vẫn phải chờ 11 byte còn lại. Khi nhận đủ, parser lấy đúng 18 byte JSON. Nếu buffer còn header của frame sau, parser tiếp tục xử lý frame đó.

Client C dùng htonl để chuyển độ dài sang thứ tự byte mạng khi gửi. Server dùng ntohl khi đọc. Khi gửi thiếu, lưu offset và tiếp tục gửi phần còn lại lúc socket sẵn sàng. Kết quả recv bằng 0 cho biết phía bên kia đóng chiều gửi; server có thể hoàn tất phản hồi đang chờ trước khi đóng.

### Câu lệnh đọc code nhanh

~~~bash
rg -n 'listen_on|poll\(|accept\(|recv\(|send\(' server/main.c
rg -n 'process\(|ntohl|htonl|queue\(' server/main.c client/main.c
rg -n 'action\(|auth\(|tick\(|advance_room\(' server/main.c
~~~

Dùng kết quả tìm kiếm để mở đúng dòng khi thầy hỏi. Trong vòng poll, server theo dõi listener và các client FD. Khi hết slot, server đóng kết nối mới. Poll báo khả năng I/O, còn logic ứng dụng quyết định xử lý bản tin nào.

## 6. SSE và cập nhật giao diện

SSE là luồng sự kiện một chiều từ server đến browser qua HTTP. EventSource giữ kết nối và tự kết nối lại khi phù hợp. Lệnh đặt giá vẫn đi qua POST. Server gửi connected khi mở luồng và refresh khi trạng thái thay đổi. Heartbeat được gửi khoảng 15 giây một lần.

Sự kiện refresh chỉ báo dữ liệu có thể đã thay đổi. Browser gọi API để lấy lại snapshot, server kiểm quyền khi trả dữ liệu. Cách này cho phép người vừa kết nối lại lấy trạng thái hiện tại. Server chưa lưu lịch sử sự kiện để phát lại theo ID.

WebSocket hỗ trợ hai chiều trên một kết nối. Đồ án chọn SSE kết hợp HTTP vì lệnh gửi lên đã có HTTP. TCP CLI dùng request-response theo thứ tự và không nhận push SSE.

## 7. Nghiệp vụ và tính nhất quán

Trạng thái vật phẩm đi từ queued sang live rồi sold hoặc unsold. Hàng đợi lấy theo thứ tự đăng. Nếu món đầu chưa tới lịch, các món sau chờ. Tạm dừng ngăn chọn món tiếp theo, phiên live vẫn đếm giờ.

Ví dụ giá hiện tại 2.000.000đ, bước tối thiểu 10.000đ. Giá tiếp theo tối thiểu 2.010.000đ và phải thấp hơn giá mua ngay. Server dùng số nguyên VND. Trong 30 giây cuối, một lượt giá hợp lệ đặt lại deadline về thời điểm server hiện tại cộng 30 giây.

Giả sử hạn mức tổng 10.000.000đ và đã mua thành công 2.000.000đ. Hạn mức còn 8.000.000đ. Đặt giá 3.000.000đ chưa làm thay đổi số còn lại. Nếu mua thành công ở giá 3.000.000đ, còn 5.000.000đ. Server kiểm lại hạn mức khi chốt.

Hai người gửi cùng mức giá có thể đến gần như cùng lúc. Reactor xử lý từng lệnh theo thứ tự nhận. Lệnh sau đọc giá đã cập nhật và có thể bị từ chối. Transaction SQLite bao quanh kiểm tra và cập nhật để tránh trạng thái ghi dở. Unique index bảo đảm tối đa một item live trong mỗi phòng. Test tích hợp kiểm tra cả đặt giá và mua ngay đồng thời.

## 8. Database và bảo mật

SQLite lưu dữ liệu trong file. Docker Volume giữ file /data/auction.db qua lần khởi động lại container. Lệnh xóa volume có thể xóa dữ liệu. Khi chuyển máy, cần sao lưu nhất quán bằng SQLite backup hoặc dừng ứng dụng trước khi sao chép database.

Các bảng chính là users, sessions, rooms, items, bids và logs. Mật khẩu được băm PBKDF2-HMAC-SHA256 với salt riêng và 120.000 vòng. Token ngẫu nhiên dùng để tìm phiên, có thời hạn 24 giờ. Logout thu hồi token tương ứng. Server kiểm vai trò và membership trên mỗi lệnh liên quan.

Token SSE nằm trong query URL do EventSource của ứng dụng dùng cách này. Nginx đã cấu hình access log bỏ query; các lớp proxy khác cũng cần bảo vệ log. Bản demo dùng mật khẩu đơn giản để thuận tiện trình bày. Khi triển khai thật cần mật khẩu mạnh, quản lý bí mật, giới hạn đăng nhập, HTTPS và kiểm tra bảo mật. Hiện chưa có rate limiting hoàn chỉnh, phân trang đầy đủ hay thanh toán.

## 9. Hệ thống chịu được bao nhiêu?

Phải nêu rõ đơn vị đo. Một client TCP có thể giữ một socket. Một người dùng web thường có một SSE và thêm các HTTP request ngắn. Một socket TCP được handshake thành công chưa chắc được server ứng dụng nhận xử lý.

### Test TCP mới

Bài thử trên macOS ARM64, loopback, dùng database riêng. Mỗi client giữ kết nối TCP đóng khung và gửi lệnh rooms đồng thời trong 5 vòng. Kết quả được lưu trong [JSON](tcp-concurrency-results.json).

| Client yêu cầu | Thành công đủ 5 vòng | Lỗi | Độ trễ trung bình ms | Tối đa ms |
|---:|---:|---:|---:|---:|
| 30 | 30 | 0 | 6,797 | 20,056 |
| 100 | 100 | 0 | 4,953 | 10,647 |
| 200 | 200 | 0 | 13,254 | 29,674 |
| 256 | 256 | 0 | 11,899 | 24,841 |
| 257 | 256 | 1 | 12,550 | 27,445 |
| 300 | 256 | 44 | 11,763 | 23,165 |

Giới hạn cấu hình là 256 socket client dùng chung cho HTTP, SSE và TCP. Ở mức 257 và 300, một số client không nhận được frame ứng dụng dù handshake TCP có thể hoàn tất. Mức cao nhất vượt qua toàn bộ bài thử này là 256 client TCP. Bài thử ngắn, chỉ đọc rooms, chưa đo tải đăng nhập, ghi giá liên tục hoặc Internet.

### Test HTTP/SSE đã lưu

Phép đo ngày 06/12 dùng một SSE và một HTTP đồng thời mỗi người trong pha kiểm tra giữ socket. Mỗi người gửi 12 request đọc với nhịp mục tiêu 3 request/giây. Môi trường Apple M1, RAM 8 GiB, localhost. Tài khoản được chuẩn bị trước khi đo.

| Người dùng mô phỏng | Socket ở đỉnh | HTTP trung bình ms | HTTP tối đa ms | Lỗi giữ socket |
|---:|---:|---:|---:|---:|
| 30 | 60 | 6,141 | 16,039 | 0 |
| 100 | 200 | 21,216 | 49,840 | 0 |
| 128 | 256 | 28,294 | 55,237 | 0 |
| 129 | 258 | 26,564 | 54,903 | 2 |

Độ trễ HTTP tính từ lúc gửi đến khi đọc đủ response. Mean là trung bình, p95 là mốc mà khoảng 95% mẫu không vượt qua, max là mẫu chậm nhất. Độ trễ SSE được đo riêng từ lúc gửi bid đến khi đọc đủ sự kiện refresh. Chưa gồm thời gian render và fetch lại của UI.

Có thể chọn mục tiêu demo 100 người hoạt động để dự phòng socket, nhưng phép đo mô phỏng chưa chứng minh 100 trình duyệt thật trên Internet. Kết quả thay đổi theo máy, tải ghi, kích thước dữ liệu và số kết nối. Xem [điều kiện đo HTTP/SSE](PERFORMANCE.md) và [kết quả TCP](TCP-CONCURRENCY.md).

## 10. Bài thực hành trước buổi bảo vệ

Tại thư mục dự án, chạy từng lệnh

~~~bash
npm test
npm run build
npm run test:tcp-load
python3 tools/load_test.py --users 30 100 128 129 --rounds 12 --output /tmp/auction-http-load.json
~~~

Test tải tự tạo server, DB và cổng tạm. Không chạy load test lên đường dẫn public trong buổi demo. Lần đo HTTP có bước tạo tài khoản qua PBKDF2 nên có thể mất thời gian.

Để demo web, chạy script triển khai public khi cần

~~~bash
./scripts/start-public-demo.sh
~~~

Dùng tài khoản demo_admin và demo_buyer trong hai phiên trình duyệt riêng. Xem thông tin đăng nhập trong file môi trường riêng trên máy triển khai. Chỉ dùng với dữ liệu giả và đóng tunnel sau buổi trình bày. Xem [kịch bản web](KICH-BAN-THUYET-TRINH-WEB.md) để biết lời thoại và thao tác.

Đọc code theo thứ tự sau

1. Server: tìm hàm main, listen_on, vòng poll, recv và send trong [server/main.c](../server/main.c).
2. Parser: tìm process, ntohl, consume và queue. Vẽ buffer khi một frame đến làm hai lần recv.
3. Nghiệp vụ: tìm action, nhánh bid, buy_now, auth, remaining_for và tick trong cùng file.
4. Browser: tìm hàm refresh, EventSource và nhánh trycloudflare trong [frontend/src/main.tsx](../frontend/src/main.tsx).
5. Client: đọc transfer, htonl và ntohl trong [client/main.c](../client/main.c).
6. Kiểm thử: xem test_03 về giá đồng thời, test_04 về truyền dòng trong [tests/integration.py](../tests/integration.py).

## 11. Câu hỏi luyện bảo vệ

**Một recv có nhận đủ JSON không?**  
Không có bảo đảm. TCP cung cấp luồng byte. Parser chờ đủ header và payload theo độ dài.

**Nonblocking khác poll ở đâu?**  
Nonblocking cho phép lời gọi trả về khi chưa sẵn sàng. Poll báo socket nào có thể làm việc. Server dùng cả hai để tránh chờ một client chậm.

**Tại sao không dùng một thread cho mỗi client?**  
Reactor giúp theo dõi nhiều socket với một luồng xử lý I/O. Công việc CPU hoặc database đồng bộ vẫn có thể chặn vòng lặp. Có thể tách tác vụ nặng sang worker khi cần.

**Vì sao TCP handshake thành công vẫn có lỗi trong test 257?**  
Hệ điều hành có thể hoàn tất handshake trước khi ứng dụng accept. Server đã đủ 256 slot nên đóng socket mới. Test đếm phản hồi ứng dụng.

**256 client TCP có nghĩa là 256 người dùng web không?**  
Chưa thể kết luận. Mỗi người web có thể dùng nhiều socket, và tải đăng nhập hoặc đặt giá khác tải đọc rooms.

**Hai người đặt cùng giá thì sao?**  
Server kiểm giá trong giao dịch. Lệnh xử lý sau thấy giá mới và bị từ chối nếu không đủ bước tăng.

**Nếu mất mạng sau khi bấm mua?**  
Mở lại lịch sử hoặc phòng để kiểm tra kết quả. Server lưu giao dịch đã commit. Hệ thống chưa có idempotency key tổng quát cho mọi lệnh.

**Vì sao web public cập nhật chậm hơn local?**  
Quick Tunnel không hỗ trợ SSE nên bản demo lấy snapshot mỗi 3 giây. Bản truy cập trực tiếp dùng SSE.

**Tắt máy có mất dữ liệu không?**  
Web và tunnel dừng. SQLite trong Docker Volume vẫn được giữ nếu volume chưa bị xóa. Cần sao lưu để phòng mất ổ đĩa hoặc xóa nhầm.

**Điểm cần cải tiến là gì?**  
Bổ sung giới hạn đăng nhập, quản lý phiên an toàn hơn, phân trang, đo tải ghi và tải kéo dài. Có thể dùng worker cho việc tốn CPU và triển khai lên máy chủ luôn hoạt động.

## 12. Phân chia buổi trình bày

- Bạn 1 giới thiệu bài toán và vai trò, mở web và đăng nhập admin.
- Bạn 2 thao tác đặt giá, mua ngay, giải thích quy tắc hạn mức.
- Bạn 3 trình bày socket, framing, poll và cho xem một đoạn code.
- Bạn 4 giải thích kết quả đo, triển khai Docker và giới hạn hệ thống.

Nếu nhóm có ít người hơn, gộp các phần liền nhau. Mỗi thành viên nên tự giải thích được đường đi của một request và cách đọc bảng kết quả. Dùng [slide](bao-ve.pptx) và [kịch bản web](KICH-BAN-THUYET-TRINH-WEB.md) để luyện tập.

### Bài tự kiểm tra

1. Vẽ đường đi của một lệnh bid từ browser đến SQLite.
2. Giải thích cách xử lý khi chỉ nhận 2 byte đầu của header TCP.
3. Tính hạn mức còn lại sau một lần mua thành công.
4. Giải thích vì sao 129 người mô phỏng có thể vượt 256 socket.
5. Chỉ ra điểm khác nhau giữa chạy trên Docker local và một máy chủ cloud.

Tài liệu đọc thêm trong dự án: [kiến trúc](ARCHITECTURE.md), [giao thức](PROTOCOL.md), [hướng dẫn học chi tiết theo code](HUONG-DAN-HOC-HE-THONG.md), [triển khai](DEPLOY.md).
