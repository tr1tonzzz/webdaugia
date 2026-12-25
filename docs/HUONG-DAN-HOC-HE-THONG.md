# Học và demo hệ thống đấu giá — Lập trình mạng

**Dành cho:** người cần tự chạy, đọc hiểu code và giải thích được hệ thống.  
**Bám theo:** mã nguồn hiện có ngày 06/12/2026.  
**Cách dùng:** vừa đọc vừa mở web, DevTools và `server/main.c`. Không cần học thuộc toàn bộ file C.

Tài liệu này giải thích từ một thao tác trên web xuống các byte trên socket. Ví dụ tiền dùng đơn vị VND. Những đoạn ghi **mã rút gọn** chỉ giữ ý chính để học; phần tên hàm và hành vi đã được đối chiếu với code thật.

## Lộ trình đọc

| Bạn đang cần gì? | Đọc phần nào? | Sau đó tự làm gì? |
|---|---|---|
| Chạy và demo được ngay | [1–4: Chạy và demo](#chuong-1) | Mở ba phiên trình duyệt, hoàn thành bảng demo |
| Hiểu phần môn Lập trình mạng | [5–9: Mạng và giao thức](#chuong-5) | Giải thích framing, `poll`, partial I/O và SSE |
| Hiểu quy tắc đấu giá và dữ liệu | [10–12: Nghiệp vụ và dữ liệu](#chuong-10) | Tính hạn mức, mô phỏng hai người gửi giá cùng lúc |
| Biết code nằm ở đâu | [13: Bản đồ code](#chuong-13) | Lần theo một request `bid` bằng tên hàm |
| Luyện giải thích và xử lý lỗi | [14–16: Thực hành và tự kiểm tra](#chuong-14) | Trả lời câu hỏi trước khi xem đáp án |
| Tra cứu tham số và thử API | [API-THUC-HANH.md](API-THUC-HANH.md) | Gọi từng action bằng curl hoặc client C |

Có thể chia thành ba buổi: buổi 1 chạy/demo; buổi 2 socket/giao thức; buổi 3 nghiệp vụ, đọc code và tự kiểm tra. Không cần đọc tuần tự mọi bảng API trong lần đầu.

<a id="chuong-1"></a>

## 1. Trước hết, web này thực hiện việc gì?

Một admin tạo phòng và xếp vật phẩm vào hàng đợi. Mỗi phòng đưa ra đấu giá một vật phẩm tại một thời điểm. Participant tham gia phòng, đặt giá hoặc mua ngay. Server quyết định giá hợp lệ, người đang dẫn đầu, thời điểm kết thúc và kết quả.

Ví dụ dễ nhớ:

- Admin đăng một máy ảnh: giá đầu 100.000đ, mua ngay 500.000đ, thời lượng 120 giây.
- An tham gia và đặt 110.000đ. An dẫn đầu nhưng **chưa bị ghi nhận đã chi tiền**.
- Bình đặt 120.000đ. Bình dẫn đầu, An có thể rời phòng.
- An mua ngay 500.000đ. Món đó thành `sold`, An là người mua, đã sử dụng tăng 500.000đ.
- Nếu FIFO đang bật, món tiếp theo đủ lịch được đưa lên sàn.

Hạn mức là số tiền người dùng tự đặt để kiểm soát việc mua trong ứng dụng. Đây chưa phải ví tiền, không có nạp tiền, chuyển khoản hoặc thanh toán thực tế.

### Các vai trò

| Vai trò | Được làm gì? | Điều cần nhớ |
|---|---|---|
| Chưa đăng nhập | Đăng ký, đăng nhập, xem danh sách phòng, tìm món công khai | Không xem chi tiết phòng bằng action `room` |
| Participant | Tham gia/rời phòng, đặt giá, mua ngay, sửa hồ sơ/hạn mức, xem lịch sử/log của mình | Chỉ ở một phòng; không được rời khi còn dẫn đầu |
| Admin | Tạo phòng, đăng/xóa món chờ, bật/tạm dừng hàng đợi, xem các phòng mình quản lý | Chỉ một admin; admin không đặt giá hoặc mua |

Ẩn nút trên giao diện giúp người dùng thao tác đúng. **Kiểm quyền thật nằm ở server.** Gọi API thủ công vẫn bị kiểm tra như bấm nút trên web.

<a id="chuong-2"></a>

## 2. Bức tranh kiến trúc

Hãy tách ba câu hỏi: ai vẽ giao diện, ai nhận socket và ai quyết định kết quả đấu giá.

```text
Browser: React + TypeScript
    |
    | HTTP POST /api/action      Lệnh và kết quả
    | GET /api/events            Kết nối SSE nhận báo cập nhật
    v
Vite :5174 khi phát triển / nginx khi dùng Docker
    |
    | proxy /api
    v
C server :8080  ------------------------+
                                       |
Client TCP C ---- length + JSON :9090 --+--> action()
                                             |
                                    quyền + nghiệp vụ
                                             |
                                      SQLite + logs
```

| Thành phần | Nhiệm vụ thực tế | Không nên nhầm |
|---|---|---|
| React | Render màn hình, nhận form, Fetch, EventSource, hiển thị đồng hồ | Không quyết định một bid hợp lệ hay không |
| Vite | Phục vụ frontend khi phát triển và chuyển `/api` đến C | Không phải backend xử lý đấu giá |
| nginx | Phục vụ frontend đã build và proxy API trong cấu hình Docker | Không quản lý người thắng |
| C server | Socket, HTTP/TCP parser, xác thực, timer, đấu giá, truy cập DB | Không phục vụ file React trực tiếp |
| C client | Gửi JSON có length prefix, nhận response; giữ token sau login | Là CLI; không phải GUI React |
| SQLite | Lưu tài khoản, phòng, món, bid, phiên, log | Là thư viện DB nhúng, không có DB server riêng |

**Phân biệt đúng khi giải thích môn học:** socket phía server và client TCP minh họa viết bằng C/POSIX. GUI web dùng Fetch/EventSource của trình duyệt. Không nói rằng JavaScript của React đang trực tiếp gọi `socket()` của C.

### Vì sao có cả HTTP và TCP riêng?

Trình duyệt thuận tiện với HTTP/SSE. Cổng TCP riêng giúp thấy trực tiếp cách tự thiết kế framing và gửi/nhận bằng C. Hai đường cùng gọi `action()`, vì vậy dùng chung quy tắc nghiệp vụ. Một bid qua GUI và một bid qua C client đều phải qua các kiểm tra quyền, giá, thời hạn và hạn mức.

HTTP cũng chạy trên TCP trong triển khai này. “Cổng TCP riêng” ở đây có nghĩa là **giao thức ứng dụng tự đóng khung**, thay vì cú pháp HTTP.

<a id="chuong-3"></a>

## 3. Chuẩn bị môi trường học riêng

Bạn có thể dùng `./start.sh` theo README để mở dữ liệu dự án. Khi luyện nhiều lần, nên dùng database riêng theo các bước dưới đây.

### 3.1. Khởi chạy backend với database học

Cần C compiler, make, SQLite có JSON functions, Node/npm và Python 3 cho bộ kiểm thử. Cách cài theo hệ điều hành nằm trong README.

Terminal A, tại thư mục gốc dự án:

```bash
make -C server
make -C client
mkdir -p output/learning-demo
AUCTION_ADMIN_USERNAME=study_admin AUCTION_ADMIN_PASSWORD=StudyDemo123 \
  ./server/auction-server 18080 19090 output/learning-demo/auction.db
```

`study_admin` và `StudyDemo123` là **tài khoản minh họa của database học mới**, không phải mật khẩu admin của database dự án. Nếu database học đã tồn tại và đã có admin, server dùng lại admin đó; đặt biến môi trường không đổi mật khẩu cũ.

Các số trên là cổng học riêng: HTTP 18080, TCP 19090. Không chạy hai server cùng quản lý một file DB.

### 3.2. Khởi chạy frontend

Terminal B, cũng ở thư mục gốc:

```bash
npm --prefix frontend ci
AUCTION_API_TARGET=http://127.0.0.1:18080 \
  npm --prefix frontend run dev -- --port 5175
```

Mở `http://localhost:5175`. Proxy của Vite sẽ gửi `/api` tới HTTP 18080. Cổng 5175 được chọn để không đụng phiên mặc định 5174.

Kiểm tra backend độc lập với giao diện:

```bash
curl http://127.0.0.1:18080/api/health
```

Health thành công cho biết backend đang đáp ứng HTTP, không thay thế việc kiểm thử mọi chức năng.

### 3.3. Chuẩn bị ba người quan sát

- Cửa sổ A: đăng nhập `study_admin`.
- Cửa sổ B: đăng ký `study_an`, tên An, mật khẩu `StudyDemo123`, hạn mức 1.000.000đ.
- Cửa sổ C: đăng ký `study_binh`, tên Bình, cùng mật khẩu minh họa, hạn mức 1.000.000đ.

Dùng cửa sổ/profile riêng, hoặc đăng nhập rõ ràng ở mỗi phiên. Token được lưu trong `sessionStorage`; tab nhân bản có thể nhận bản sao sessionStorage tùy cách trình duyệt tạo tab, vì vậy đừng chỉ mở thêm tab rồi giả định đó là tài khoản khác.

Trong DevTools → Network, bật giữ log nếu muốn quan sát qua các lần chuyển màn hình. Với `/api/action`, xem tab Payload để đọc `action`; nhiều chức năng dùng chung URL này.

### 3.4. Dữ liệu dùng xuyên suốt

Admin tạo **Phòng học mạng**, không đặt mật khẩu, rồi đăng ba món theo thứ tự:

| Món | Giá đầu | Mua ngay | Thời lượng | Lịch hẹn |
|---|---:|---:|---:|---|
| Máy ảnh A | 100.000 | 500.000 | 600 giây | Bỏ trống |
| Tai nghe B | 100.000 | 500.000 | 35 giây | Bỏ trống |
| Món để xóa | 100.000 | 500.000 | 120 giây | Bỏ trống |

Món đầu dùng 600 giây để bạn có thời gian đọc và thao tác; có thể mua ngay để chuyển món mà không phải đợi hết 10 phút. Bản này cho phép thời lượng tính bằng giây. Đừng bấm Bắt đầu cho đến khi hai participant đã vào cùng phòng. Nếu luyện lại trên DB cũ, ID và trạng thái sẽ khác; có thể tạo một phòng mới cho lượt học mới.

<a id="chuong-4"></a>

## 4. Kịch bản demo chức năng theo từng bước

Mỗi dòng có ba việc: thao tác, quan sát và giải thích. Nên nói được cột cuối trước khi chuyển sang phần tiếp theo.

| Bước | Thao tác | Kết quả cần nhìn thấy | API / giải thích |
|---|---|---|---|
| 1 | Đăng ký An với hạn mức 1 triệu | Tạo tài khoản rồi đăng nhập riêng | `register` không tự login và luôn tạo participant |
| 2 | Admin tạo Phòng học mạng | Phòng xuất hiện ở danh sách | `create_room`; tạo phòng không tự join |
| 3 | An và Bình vào phòng | Danh sách thành viên thay đổi | `join`; membership lưu theo tài khoản |
| 4 | Admin đăng ba món | Cả ba nằm trong hàng đợi | `create_item`; chưa được đặt giá khi `queued` |
| 5 | Admin xóa Món để xóa | Món biến mất khỏi hàng đợi | `delete_item`; chỉ xóa queued |
| 6 | Admin bấm Bắt đầu | Máy ảnh A chuyển live, bắt đầu countdown | `start_room` gọi `advance_room()` |
| 7 | An đặt 110.000đ | An dẫn đầu; Bình thấy giá mới | `bid` → commit → SSE refresh → API snapshot |
| 8 | An xem hạn mức rồi thử rời | Đã dùng vẫn 0; Rời phòng bị khóa | Bid chưa trừ; server chặn `LEADING_BID` |
| 9 | Bình đặt 120.000đ | Bình dẫn đầu; An được rời | Giá cao nhất và winner tạm thời thay đổi |
| 10 | An rời rồi vào lại phòng | Vẫn thấy phiên đang live | `leave`/`join`; việc rời không xóa bid đã ghi |
| 11 | An mua ngay Máy ảnh A | Món sold giá 500.000; An đã dùng 500.000 | `buy_now` lấy giá mua ngay từ DB |
| 12 | Quan sát Tai nghe B | Món tiếp theo tự live | FIFO đang bật nên `advance_room()` chạy sau mua |
| [13: Bản đồ code](#chuong-13) | Chờ còn dưới 30s, Bình đặt 110.000 | Countdown về khoảng 30s; có cảnh báo | `ends_at = now + 30`; không phải cộng 30s |
| 14 | Admin bấm Tạm dừng khi B đang live | B vẫn chạy; món kế tiếp không tự lên | `pause_room` chỉ dừng lấy món tiếp theo |
| 15 | Không đặt thêm; đợi B hết giờ | B sold cho Bình ở 110.000 | Tick chốt người dẫn đầu, kiểm lại hạn mức |
| 16 | Xem Lịch sử và Nhật ký | Có bid/kết quả/giá giao dịch | `history`, `logs`; admin thấy log phòng quản lý |

### Các bài demo bổ sung, làm riêng để không rối chuỗi chính

**A. Thử vượt hạn mức:** tạo phòng/món mới, An đặt hạn mức còn lại thấp hơn giá mua ngay. GUI có thể vô hiệu nút mua; dùng API hoặc C client để chứng minh server cũng từ chối `LIMIT_EXCEEDED`. Đừng hạ hạn mức dưới khoản đã mua hoặc giá đang dẫn đầu, vì `set_limit` sẽ từ chối trước.

**B. Một người chỉ một phòng:** khi An đang là thành viên phòng thứ nhất, thử vào phòng thứ hai. Kết quả `ALREADY_IN_ROOM`. Nếu An còn dẫn đầu, lệnh rời phòng thứ nhất bị `LEADING_BID`; logout rồi login không bỏ được ràng buộc này.

**C. Phòng riêng:** admin tạo phòng có mật khẩu và một món tên dễ tìm. Người ngoài chỉ thấy metadata của phòng trong danh sách, không thấy món đó qua search. Thử sai mật khẩu, đúng mật khẩu rồi tìm lại.

**D. FIFO có lịch:** tại phòng mới, xếp món đầu có lịch vài phút sau, món thứ hai không hẹn. Bấm Bắt đầu: cả hai vẫn queued. Món thứ hai không được vượt món đầu.

**E. Không có ai đặt giá:** tạo phòng mới có một món 10 giây, bấm Bắt đầu và không bid. Hết giờ món thành `unsold`; không ai bị tính tiền.

**F. Dữ liệu qua restart:** sau khi đã mua một món, dừng backend ở Terminal A bằng Ctrl+C rồi chạy lại đúng lệnh/DB. Reload GUI: tài khoản, phiên còn hạn, membership, bid và kết quả mua vẫn có. Một item live đã quá hạn khi server tắt sẽ được chốt sau restart; không phát lại hàng loạt phiên trong thời gian server tắt.

**G. Quyền quản trị:** đăng nhập An ở C client rồi gọi `create_room` hoặc `start_room`. Server trả `FORBIDDEN`, dù bạn đã bỏ qua GUI.

### Mở DevTools để nhìn đúng bằng chứng

1. Lọc Network theo `action`; bấm vào request, đọc Payload và Response.
2. Với bid thành công, nhìn `ok:true`; sau đó nhìn request `room` chứa giá mới.
3. Tìm request `events?token=...`; nó có thể hiện Pending trong thời gian dài vì SSE giữ kết nối mở.
4. Sau một bid, xem event `refresh`, rồi các request tải dữ liệu phát sinh.
5. Nếu UI chặn một nút từ trước, có thể **không có request lỗi** được gửi. Muốn chứng minh kiểm tra tại server, gọi API trực tiếp theo tài liệu thực hành.

Token trong URL SSE là thông tin phiên; khi dùng ảnh minh họa hoặc chia sẻ log, nên che giá trị token.

<a id="chuong-5"></a>

## 5. Lần theo một lượt đặt giá từ đầu đến cuối

Giả sử An đã login, đã join và đang xem Máy ảnh A.

```text
An bấm Đặt giá
  → React gọi api("bid", {item_id, amount})
  → fetch POST /api/action, JSON có token
  → Vite proxy sang cổng HTTP của C
  → poll báo socket có dữ liệu
  → recv đưa byte vào buffer của Client
  → process đợi đủ HTTP header + body
  → action đọc JSON và xác thực token
  → kiểm quyền, phòng, trạng thái, giờ, bước giá, hạn mức
  → cập nhật items + INSERT bids + ghi log
  → COMMIT, đánh dấu changed
  → xếp HTTP response vào output queue
  → send có thể gửi nhiều lần
  → broadcast gửi refresh cho các SSE
  → React debounce 100ms, gọi refresh()
  → tải rooms/me/room rồi render giá mới
```

**Ai có thẩm quyền?** `action()` và dữ liệu server. Nếu người dùng sửa JavaScript, đổi đồng hồ máy hoặc gửi giá bằng curl, server vẫn kiểm tra lại.

### Đọc wrapper API ở frontend

`frontend/src/main.tsx`, hàm `api`:

```tsx
const response = await fetch("/api/action", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ action, token, ...params }),
});
```

`JSON.stringify` tạo nội dung JSON. Trình duyệt và proxy lo cú pháp HTTP trên đường truyền. Phía C nhận HTTP từ proxy, không nhận trực tiếp một object JavaScript.

Sau đó frontend kiểm hai tầng:

```tsx
if (!response.ok) throw new Error("...");
const body = await response.json();
if (!body.ok) throw new ApiError(body.error, body.code);
```

`response.ok` liên quan HTTP status. `body.ok` liên quan kết quả nghiệp vụ. Một bid bị từ chối vẫn có thể đi trong HTTP 200, với `body.ok=false`.

### Vì sao kết quả hiển thị có thể đến sau response bid?

Response bid chỉ có `data:{}`. Nó không chứa toàn bộ phòng. Người gửi nhận thông báo thành công, còn dữ liệu mới được lấy qua refresh; những người khác được đánh thức bằng SSE rồi cũng tải snapshot. Vì vậy không mô tả SSE hiện tại như một bản tin đã chứa đầy đủ giá và danh sách bid.

<a id="chuong-6"></a>

## 6. Giao thức: hiểu ba lớp khác nhau

| Lớp cần phân biệt | Ví dụ trong dự án | Bạn cần trả lời được |
|---|---|---|
| Transport | TCP | Làm sao các byte đi tin cậy, có thứ tự? |
| Đóng khung/giao thức kết nối | HTTP hoặc 4-byte length prefix | Bên nhận biết một bản tin kết thúc ở đâu? |
| Nội dung nghiệp vụ | JSON có `action`, `token`, `item_id` | Đây là lệnh gì, ai được làm, kết quả ra sao? |

TCP không biết `bid` là gì. JSON tự nó không giải quyết việc nhận thiếu/gộp trên TCP. SQLite không giải quyết việc một `recv()` trả về bao nhiêu byte.

### 6.1. HTTP request–response

Các URL phía C:

| Method và URL | Mục đích |
|---|---|
| `GET /api/health` | Kiểm backend đang đáp ứng; thông tin SQLite/giới hạn socket |
| `POST /api/action` | Tất cả action nghiệp vụ |
| `GET /api/events?token=...` | Mở luồng SSE |

Không có route `/api/bid`, `/api/login` hoặc `/api/rooms` trong bản này. Thay vào đó, `POST /api/action` dùng trường `action` để chọn chức năng.

HTTP request ví dụ bằng ASCII, body chính xác **18 byte**:

```http
POST /api/action HTTP/1.1
Host: 127.0.0.1:18080
Content-Type: application/json
Content-Length: 18

{"action":"rooms"}
```

Trên dây, mỗi dòng header kết thúc bằng CRLF (`\r\n`); kết thúc header là `\r\n\r\n`. Phần hiển thị trên chỉ để đọc, không thể hiện trực quan hai byte CR và LF.

Server tích lũy cho tới đủ header và đủ `Content-Length` byte body. Một lần nhận có thể mới chứa nửa header hoặc nửa body. UTF-8 tiếng Việt có số byte khác số ký tự, nên Content-Length phải tính byte.

HTTP response nghiệp vụ dùng `Connection: close`. SSE là trường hợp giữ kết nối lâu. Bản server này không hỗ trợ chunked request hoặc HTTP pipelining.

### 6.2. TCP riêng: length prefix

```text
+----------------------------+---------------------------+
| N: uint32, 4 byte big-endian| N byte nội dung JSON UTF-8|
+----------------------------+---------------------------+
```

Ví dụ JSON `{"action":"rooms"}` có 18 byte ASCII. Frame là:

```text
00 00 00 12 | 7B 22 61 63 74 69 6F 6E 22 3A 22 72 6F 6F 6D 73 22 7D
  N = 18   | {  "  a  c  t  i  o  n  "  :  "  r  o  o  m  s  "  }
```

`0x12 = 18` trong hệ thập phân. Không gửi thêm byte NUL ở cuối body. Newline bạn gõ trong CLI là cách CLI nhận đầu vào từng dòng, **không phải** dấu phân cách frame trên socket.

**Big-endian** đặt byte có trọng số cao trước. Dùng `htonl()` trước gửi và `ntohl()` sau nhận để hai máy thống nhất biểu diễn N. Không áp dụng `htonl()` cho từng chữ số trong chuỗi JSON; các chữ số đó đã là byte văn bản.

### 6.3. Request và response nghiệp vụ

```json
{"action":"bid","token":"TOKEN_THAT","item_id":1,"amount":110000}
```

Thành công:

```json
{"ok":true,"data":{},"server_time":1800000000}
```

Thất bại:

```json
{"ok":false,"code":"INVALID_BID","error":"Giá mới phải cao hơn ít nhất 10.000đ và thấp hơn giá mua ngay"}
```

`TOKEN_THAT`, ID và thời gian trong các ví dụ là minh họa. Token thật lấy từ login; ID thật lấy từ create/rooms/room. Danh sách 20 action và ví dụ đầy đủ nằm trong [tài liệu API](API-THUC-HANH.md).

TCP trả response theo thứ tự request trên cùng kết nối. Không có request ID. Nếu mất kết nối sau khi gửi mua ngay, không kết luận ngay là mua thất bại; có thể server đã commit nhưng response chưa đến. Đọc lại trạng thái trước khi quyết định gửi lại.

<a id="chuong-7"></a>

## 7. Xử lý truyền dòng: phần rất nên hiểu kỹ

### 7.1. Vì sao một send không tương ứng một recv?

TCP cung cấp một dòng byte, không giữ ranh giới lời gọi của ứng dụng.

```text
Ứng dụng gửi:        [frame A] [frame B]
Bên nhận có thể thấy: [nửa A] [phần còn lại A + một phần B] [phần còn lại B]
Hoặc:                [toàn bộ A + toàn bộ B trong một recv]
```

Phân mảnh/gộp ở đây nói về những gì lời gọi nhận của ứng dụng nhìn thấy; không cần giả định mỗi đoạn đó là đúng một TCP packet.

### 7.2. Cách parser TCP hoạt động

Mã rút gọn từ `process()` trong `server/main.c`:

```c
while (c->in_n >= 4) {
    uint32_t size;
    memcpy(&size, c->in, 4);
    size = ntohl(size);
    /* Code thật kiểm size trong 1..MAX_FRAME tại đây. */
    if (c->in_n < size + 4)
        return;
    /* Đủ frame: lấy body, gọi action(), xếp response. */
    consume(c, size + 4);
}
```

Đọc từng ý:

1. Chưa đủ 4 byte thì chưa thể biết N.
2. Đủ header nhưng chưa đủ `4+N` thì giữ nguyên dữ liệu và quay lại event loop.
3. Đủ frame thì xử lý đúng N byte, không ăn nhầm frame sau.
4. `consume()` dồn phần còn lại về đầu buffer.
5. `while` xử lý tiếp nếu một lần nhận chứa nhiều frame.

`return` khi thiếu dữ liệu không làm mất buffer. `in` và `in_n` nằm trong `Client`, được giữ qua các vòng `poll()`.

**Bài tập:** buffer có 4 byte header ghi N=100 và mới có 40 byte body. `in_n=44`. Server chưa gọi `action()` vì cần ít nhất 104 byte. Khi nhận thêm 60 byte, frame mới hoàn chỉnh.

### 7.3. Gửi thiếu: sent là gì?

`send(fd, data, 1000, 0)` có thể chỉ nhận 300 byte vào bộ đệm gửi của hệ điều hành. Chưa được xóa 700 byte còn lại.

```text
out.n = 1000, sent = 0
send trả 300 → sent = 300
send tiếp từ out.p + 300, dài 700
send trả 700 → sent = 1000 → giải phóng output buffer
```

Code thật dùng:

```c
send(c->fd, c->out.p + c->sent, c->out.n - c->sent, 0);
```

Server đăng ký `POLLOUT` khi còn dữ liệu chờ. Queue giới hạn để một client đọc chậm không khiến bộ nhớ tăng vô hạn. TCP tin cậy không có nghĩa ứng dụng có thể bỏ qua số byte `send()` trả về.

### 7.4. Các giá trị trả về cần nhớ

| Tình huống | Cách hiểu | Xử lý trong thiết kế |
|---|---|---|
| `recv > 0` | Nhận được ngần ấy byte | Cộng vào buffer rồi parse |
| `recv == 0` | Peer đóng nửa gửi hoặc kết thúc luồng gửi | Giữ response đang chờ để gửi nốt, rồi đóng khi phù hợp |
| `recv/send == -1`, EAGAIN/EWOULDBLOCK | Hiện chưa đọc/ghi thêm được trên socket nonblocking | Chờ readiness, không coi là mất kết nối |
| EINTR | Bị ngắt bởi signal | Không coi ngay là hỏng kết nối; vòng xử lý tiếp tục |
| Lỗi kết nối khác | Không tiếp tục I/O bình thường được | Đóng, giải phóng trạng thái socket |

`send()` thành công chỉ nói kernel đã nhận byte để gửi, không chứng minh nghiệp vụ đã được bên kia xử lý. Muốn biết mua thành công phải đọc response hoặc kiểm lại snapshot.

<a id="chuong-8"></a>

## 8. Server phục vụ nhiều kết nối bằng poll như thế nào?

### 8.1. Từ socket lắng nghe đến socket client

Trong `listen_on()`:

```text
socket(AF_INET, SOCK_STREAM, 0)
   → setsockopt(SO_REUSEADDR)
   → bind(địa chỉ IPv4, port)
   → listen(backlog 128)
   → fcntl(O_NONBLOCK)
```

- `socket()` tạo endpoint giao tiếp.
- `bind()` gắn socket với địa chỉ/cổng local.
- `listen()` chuyển sang vai trò nhận kết nối mới.
- `accept()` tạo **socket mới** cho một kết nối. Listening socket tiếp tục nhận người khác.
- `SO_REUSEADDR` hỗ trợ việc bind lại khi khởi động, không phải quyền chạy tùy ý hai server cùng cổng.

Hai listener HTTP/TCP cùng được theo dõi bằng `poll`. Socket sau `accept` cũng được đặt nonblocking.

### 8.2. Nonblocking khác với poll

**Nonblocking:** một lời gọi đọc/ghi không đứng chờ vô hạn khi chưa thể thực hiện. **poll:** chờ và thông báo những FD nào có readiness để ứng dụng thử I/O. Dùng cả hai giúp tránh một client gửi dở làm server đứng chờ client đó.

`POLLIN` không đảm bảo đã có đủ một HTTP request hoặc JSON frame. Nó chỉ giúp biết có thể thử đọc; parser vẫn phải giữ buffer và kiểm độ dài.

### 8.3. Một vòng reactor

Reactor là cách tổ chức event loop: chờ sự kiện I/O, nhận diện kết nối sẵn sàng rồi gọi phần xử lý tương ứng.

Mã giả tương ứng cấu trúc `main()`:

```text
khi server còn running:
    tạo danh sách pollfd: hai listener + các client
    poll(timeout tối đa 200ms)
    accept các kết nối mới
    với từng client:
        xử lý lỗi socket
        nếu có POLLIN: recv, tích lũy, process
        nếu còn output: thử send, tăng sent
        nếu đã gửi hết và close_after: đóng
        xử lý heartbeat SSE / timeout / HUP
    nếu epoch giây đã thay đổi: tick
    nếu changed: broadcast
```

Code hiện tại cũng thử `send` khi output còn pending trong lượt xử lý; `POLLOUT` giúp `poll` thức dậy khi socket có thể ghi tiếp. Đừng diễn giải thành “mọi send chỉ được gọi duy nhất trong nhánh POLLOUT”.

### 8.4. Vì sao nhiều người hoạt động nhưng không cần một thread/người?

Ở một thời điểm, đa số socket đang chờ byte hoặc chờ có dữ liệu để gửi. Reactor dành lượt xử lý cho socket sẵn sàng rồi chuyển sang socket khác. Nhiều kết nối có thể cùng tồn tại, còn code nghiệp vụ được chạy tuần tự trong một thread.

Điều đó giúp dễ giữ nhất quán giá, nhưng không làm công việc CPU/DB tự nhiên chạy song song. PBKDF2 khi login và SQLite query chạy đồng bộ; thao tác lâu có thể làm các client khác chậm theo. `poll` không phải giải pháp tự động cho mọi loại tải.

### 8.5. Mỗi client lưu những gì?

Xem struct `Client` trong `server/main.c`:

| Trường | Ý nghĩa học nhanh |
|---|---|
| `fd` | Socket của kết nối; -1 là slot trống |
| `raw` | Phân biệt TCP framing và HTTP |
| `sse` | Kết nối đã chuyển sang chế độ event stream |
| `close_after` | Gửi hết response thì đóng |
| `in`, `in_n` | Byte đã nhận nhưng chưa xử lý hết |
| `out`, `sent` | Byte cần gửi và phần đã gửi |
| `activity` | Lần nhận dữ liệu gần nhất để tính idle |
| `heartbeat` | Lần gửi heartbeat SSE |
| `token` | Token để kiểm lại quyền duy trì SSE |

### 8.6. Timer có chạy nếu không ai gửi request?

Có. `poll()` có timeout tối đa 200ms, nên event loop vẫn thức dậy để kiểm giờ. Khi epoch giây đổi, `tick()` chạy. Đây không phải một thread timer riêng và cũng không phải browser gửi request mỗi giây để chốt phiên.

Thời gian thực tế có thể trễ nếu event loop đang bận. Không nên hứa “chốt chính xác từng mili giây” từ thiết kế dùng epoch giây và công việc đồng bộ này.

<a id="chuong-9"></a>

## 9. SSE và cách giao diện cập nhật

### 9.1. SSE làm gì?

Browser đăng nhập mở:

```http
GET /api/events?token=TOKEN_THAT
```

Server trả `Content-Type: text/event-stream` và giữ kết nối mở. Một event kết thúc bằng dòng trống:

```text
event: connected
data: {}

event: refresh
data: {"server_time":1800000000}

: heartbeat

```

- `connected`: frontend lấy lại snapshot.
- `refresh`: dữ liệu có thể thay đổi, hãy tải lại.
- Dòng bắt đầu `:` là comment heartbeat, không phải một action nghiệp vụ.

SSE là hướng **server → browser**. Browser vẫn dùng POST để bid/mua. Không dùng WebSocket trong bản này.

### 9.2. Giá mới đến người khác bằng cách nào?

Snapshot là bộ dữ liệu trạng thái tại thời điểm API đọc, chẳng hạn danh sách item, giá, thành viên và bid trong response room.

```text
An bid
  → server cập nhật DB, changed=1
  → broadcast event refresh
  → EventSource ở Bình nhận refresh
  → debounce 100ms
  → refresh(): rooms → me → room
  → React render giá mới
```

SSE hiện broadcast invalidation đến mọi SSE đang kết nối; không chỉ socket thuộc phòng vừa thay đổi. Event không mang dữ liệu riêng của phòng. Khi client tải lại dữ liệu, API `room` cho xem phòng công khai, còn phòng riêng kiểm membership/admin trước khi trả.

Server không replay event theo `Last-Event-ID`. Khi kết nối lại, client tải snapshot để bắt kịp trạng thái hiện tại. C client TCP riêng không nhận event này; người dùng CLI phải gọi `room` để xem trạng thái mới.

### 9.3. Heartbeat và cập nhật dự phòng

Server gửi heartbeat khoảng 15 giây/lần, đồng thời kiểm lại token SSE. Token sai/hết hạn thì đóng stream. Do kiểm theo heartbeat, socket SSE không nhất thiết bị đóng ngay trong đúng lời gọi logout; dữ liệu nhạy cảm vẫn phải lấy qua API có xác thực.

Frontend còn tự refresh mỗi 15 giây. Vì vậy có hai cơ chế cùng tồn tại: SSE để phản ứng sớm và polling định kỳ làm dự phòng. Không nói rằng giao diện hoàn toàn không polling.

### 9.4. Đồng hồ trên web có quyết định thắng/thua không?

Frontend nhận `server_time` và ước lượng:

```text
offset = giờ server - giờ client
now_hiển_thị = giờ client + offset
remaining = max(0, ends_at - now_hiển_thị)
```

Client cập nhật clock hiển thị mỗi 250ms. Sai số mạng vẫn có thể xảy ra. Server tự kiểm `ends_at <= now` khi nhận bid/mua; dù UI còn hiện một giây, request đến server quá hạn vẫn bị từ chối.

### 9.5. Tránh phản hồi cũ ghi đè màn hình mới

Trong `refresh()`, frontend ghi nhận số phiên bản lượt tải và ngữ cảnh gồm token/phòng/trang. Sau khi await API, chỉ cập nhật state nếu lượt tải còn hiện hành.

Ví dụ: đang tải phòng A → người dùng chuyển Tài khoản → response A mới đến. Dữ liệu A không được ghi lại vào màn hình mới. Logout cũng xóa detail, history, logs, results và token. Đây là xử lý bất đồng bộ ở UI; nó bổ sung cho kiểm quyền tại server, không thay thế kiểm quyền.

<a id="chuong-10"></a>

## 10. Các quy tắc nghiệp vụ cần tự tính được

### 10.1. Trạng thái vật phẩm

```text
queued -- được lấy từ đầu FIFO, đã tới lịch --> live
queued -- admin xóa ------------------------> bị xóa khỏi DB
live   -- mua ngay -------------------------> sold
live   -- hết giờ, có người đủ hạn mức ------> sold
live   -- hết giờ, không có người đặt -------> unsold
live   -- chốt nhưng người dẫn thiếu hạn mức -> unsold
```

Trường hợp thiếu hạn mức khi chốt có `reason=limit_exceeded` và xóa winner. Khi hoạt động qua các API hợp lệ bình thường, ràng buộc hạn mức/phòng đã ngăn phần lớn tình huống này; kiểm lại khi chốt là lớp bảo vệ cuối.

`winner_id` khi live là người **đang dẫn đầu**, chưa phải món đã bán. Chỉ nhìn winner_id mà bỏ qua status sẽ tính sai chi tiêu.

### 10.2. FIFO và lịch hẹn

`advance_room(room)` thực hiện ý chính:

1. Phòng phải đang bật `running`.
2. Không được có món live trong phòng.
3. Chọn queued có ID nhỏ nhất.
4. Nếu món đầu chưa đến `scheduled_at`, dừng; không chọn món sau.
5. Đổi món đó thành live, đặt `ends_at = giờ server + duration`.

Unique partial index là lớp bảo vệ ở DB:

```sql
CREATE UNIQUE INDEX one_live_per_room
ON items(room_id) WHERE status='live';
```

`scheduled_at` là **thời điểm sớm nhất được lên sàn**, không phải lịch bắt đầu tuyệt đối. Món trước có thể được gia hạn nhiều lần. Tìm theo thời gian dựa vào `scheduled_at`, nếu không hẹn thì dùng `created_at`; không phải dự báo giờ FIFO chính xác.

### 10.3. Bước giá và mua ngay

Với `current_price=100000`, `buy_now=500000`:

| amount gửi qua `bid` | Kết quả về giá |
|---:|---|
| 100.000 | Không đủ bước |
| 109.999 | Không đủ bước |
| 110.000 | Đủ bước; còn phải qua kiểm phòng/giờ/hạn mức |
| 499.999 | Đủ điều kiện giá |
| 500.000 | Bị từ chối qua bid vì chạm mua ngay |

Muốn mua ngay dùng action `buy_now`, không dùng `bid` bằng giá mua ngay. Request mua không cần truyền amount; server lấy giá thật từ DB, tránh tin giá do client tự gửi.

Tiền được lưu bằng số nguyên VND. Không dùng `float` để cộng tiền. Giới hạn tiền 1.000 tỷ vẫn nằm trong vùng số nguyên an toàn của JavaScript Number, còn C/SQLite dùng int64 cho các phép tính này.

### 10.4. Gia hạn cuối phiên

```text
Nếu bid hợp lệ và ends_at - now <= 30:
    ends_at = now + 30
```

Ví dụ đang còn 5 giây, bid hợp lệ sẽ đưa về khoảng 30 giây, tăng thực tế khoảng 25 giây. Nếu cộng thêm 30 giây vào deadline cũ, thời gian sẽ thành 35 giây, không đúng quy tắc đang triển khai.

`warned` bảo đảm log `ENDING_SOON` được ghi một lần cho một vật phẩm. Giá mới có thể tiếp tục đưa deadline về 30 giây nhiều lần; log cảnh báo không nhất thiết được ghi lại sau mỗi bid.

### 10.5. Hạn mức: bài tính nhỏ

```text
spent = tổng current_price của item sold có winner_id là mình
remaining_limit = spending_limit - spent
```

| Tình huống của An | Hạn mức tổng | Đã dùng | Còn lại |
|---|---:|---:|---:|
| Vừa đăng ký | 1.000.000 | 0 | 1.000.000 |
| Dẫn đầu món giá 110.000 | 1.000.000 | 0 | 1.000.000 |
| Bị vượt giá | 1.000.000 | 0 | 1.000.000 |
| Mua ngay thành công 500.000 | 1.000.000 | 500.000 | 500.000 |
| Đổi hạn mức tổng thành 800.000 | 800.000 | 500.000 | 300.000 |

Server kiểm `amount <= remaining_limit` cho bid/mua. Khi giảm hạn mức, còn kiểm:

```text
hạn mức mới >= đã dùng + giá đang dẫn đầu
```

Vì mỗi người chỉ ở một phòng và mỗi phòng chỉ có một món live, trong trạng thái bình thường một người chỉ dẫn đầu tối đa một món. Cấm rời phòng khi dẫn đầu giúp người đó không mang cam kết còn hiệu lực sang phòng khác.

`spent` được tính từ item sold, không phải một cột ví bị trừ sau mỗi request. Retry mua món đã sold sẽ bị từ chối trước khi có khoản mua thứ hai. Tuy nhiên, hệ thống không có idempotency key tổng quát cho mọi action như tạo món/tạo phòng.

### 10.6. Pause không đóng băng đồng hồ

`pause_room` đặt cờ `running=0`. Nó không thay đổi deadline của món live. Món live vẫn kết thúc bình thường; món queued sau đó chờ đến khi admin bật hàng đợi lại.

<a id="chuong-11"></a>

## 11. Đăng nhập, phiên và phân quyền

### 11.1. Mật khẩu đi qua những bước nào?

Khi tạo tài khoản, server tạo salt riêng rồi tính PBKDF2-HMAC-SHA256 với 120.000 vòng. DB lưu salt và hash, không lưu mật khẩu dạng rõ. Khi login, server tính lại hash bằng salt đã lưu và so sánh.

PBKDF2 là hàm dẫn xuất khóa làm việc thử mật khẩu tốn chi phí hơn; đây không phải “mã hóa mật khẩu rồi giải mã lại khi login”. Dữ liệu trên HTTP demo chưa có TLS tích hợp, nên hash tốt trong DB không có nghĩa mật khẩu truyền trên mạng đã được mã hóa.

macOS dùng CommonCrypto; nhánh Linux dùng OpenSSL. Không phải server dùng Node để hash.

### 11.2. Token và membership khác nhau

| Khái niệm | Nơi lưu | Ý nghĩa |
|---|---|---|
| Token | `sessions` và sessionStorage frontend | Chứng minh phiên đăng nhập |
| `users.room_id` | DB | Tài khoản đang là thành viên phòng nào |
| `items.winner_id` khi live | DB | Ai đang dẫn đầu |

Token được tạo từ 32 byte ngẫu nhiên, biểu diễn thành 64 ký tự hex; thời hạn 24 giờ. Đây là token opaque, không phải JWT. Action thông thường nhận token trong JSON, không dùng Authorization Bearer ở bản hiện tại. SSE nhận token trong query URL.

Một lần login tạo một token mới. Logout thu hồi token được gửi trong request, không đăng xuất mọi thiết bị. Mất socket, đóng tab hoặc logout không tự rời phòng và không xóa bid.

### 11.3. Một admin được tạo bằng cách nào?

Khi DB chưa có admin, operator chỉ định `AUCTION_ADMIN_USERNAME`, thêm password nếu đó là tài khoản mới. Startup thiết lập admin trước khi mở listener. Public register không cho tạo admin. Unique index `one_admin` ngăn hai hàng role admin.

Admin quản lý phòng mà không phải join từng phòng. Participant phải join mới được `room`, bid và mua ở đó. Sửa role trong JSON request không cấp thêm quyền.

<a id="chuong-12"></a>

## 12. SQLite, transaction và hai người mua cùng lúc

### 12.1. Sáu bảng chính

| Bảng | Một hàng thể hiện điều gì? | Trường đáng nhớ |
|---|---|---|
| `users` | Một tài khoản | id, username, hash/salt, role, room_id, spending_limit |
| `sessions` | Một phiên login | token, user_id, expires_at |
| `rooms` | Một phòng | owner_id, password hash/salt, running |
| `items` | Một vật phẩm/phiên bán món đó | room_id, current_price, status, ends_at, winner_id |
| `bids` | Một lượt bid hoặc mua ngay | item_id, user_id, amount, kind |
| `logs` | Một sự kiện hoạt động | user_id, room_id, action, detail, created_at |

`members` trong danh sách phòng là số tài khoản có room_id tương ứng, không phải số socket đang online. Người logout vẫn có thể được tính là thành viên.

`history` trả các món mình từng bid hoặc đăng bán. Vào xem một phòng mà không đặt giá không tự tạo một dòng lịch sử tham gia vật phẩm. Một phòng có nhiều món, nên “số phiên đã tham gia” trên UI là số món có hoạt động tương ứng, không nhất thiết số phòng khác nhau.

### 12.2. Transaction bao quanh kiểm tra và ghi dữ liệu

Mã giả cho action mua:

```text
BEGIN IMMEDIATE
    đọc item và người dùng
    kiểm quyền, membership, status, deadline, hạn mức
    nếu không đạt: ROLLBACK, trả code lỗi
    nếu đạt:
        UPDATE items thành sold
        INSERT bids kind=buy_now
        ghi log
        lấy món kế tiếp nếu phòng chạy
COMMIT
```

Code thực tế đưa phần xử lý action vào transaction, kể cả nhiều action đọc cũng đi qua `BEGIN IMMEDIATE`. `tick()` có transaction riêng. Không mô tả transaction như chỉ xuất hiện trong riêng nhánh buy_now.

### 12.3. Vì sao hai người không cùng thắng một món?

Reactor chạy `action()` tuần tự. Request A thấy live và mua thành công; sau đó request B đọc lại thấy sold nên bị từ chối. Transaction giữ các cập nhật liên quan đi cùng nhau. Không phải cả A và B đều được đọc live, tự tính ngoài server rồi gửi “tôi đã thắng”.

Hai người cùng gửi bid 110.000 cũng tương tự: request được xử lý trước nâng giá lên 110.000; request sau phải tối thiểu 120.000 nên bị từ chối.

WAL hỗ trợ cách truy cập DB, không có nghĩa dự án hỗ trợ nhiều tiến trình server cùng quản lý một DB. Không demo đồng thời hai server trên cùng file dữ liệu.

### 12.4. Prepared statement giúp gì?

```c
sqlite3_stmt *q = prepare("SELECT user_id FROM sessions WHERE token=? AND expires_at>unixepoch()");
bindstr(q, 1, token);
```

SQL và giá trị được truyền riêng. Token/tên chứa ký tự đặc biệt không được ghép thành cú pháp SQL. Tránh diễn giải rằng prepared statement tự kiểm mọi quy tắc nghiệp vụ: quyền, hạn mức và trạng thái vẫn phải có code kiểm riêng.

<a id="chuong-13"></a>

## 13. Bản đồ đọc code: mở file nào, tìm hàm nào?

Đọc theo đường đi của dữ liệu thay vì đọc từ dòng đầu đến dòng cuối. Trong editor, tìm theo tên hàm; số dòng có thể đổi khi tiếp tục phát triển.

| File / hàm | Câu hỏi được giải đáp | Điểm nên chú ý |
|---|---|---|
| `start.sh` | Hai tiến trình được chạy/dừng thế nào? | Build, readiness health, trap cleanup; không có `--demo` |
| `frontend/vite.config.ts` | Request `/api` đi tới đâu? | Proxy target mặc định 8080 hoặc AUCTION_API_TARGET |
| `server/main.c` → `main()` | Server sống và phục vụ thế nào? | Listener, pollfd, accept/recv/send, tick/broadcast |
| `listen_on()` | Socket server được tạo ra sao? | AF_INET, SOCK_STREAM, bind/listen, O_NONBLOCK |
| `Client` | Dữ liệu của một kết nối nằm ở đâu? | Input buffer, output offset, mode HTTP/TCP/SSE |
| `process()` | Byte trở thành request khi nào? | Nhánh TCP prefix; nhánh HTTP header + body |
| `action()` | JSON được biến thành hành động gì? | Parse/kiểm kiểu, auth, nhánh action, COMMIT/ROLLBACK |
| `auth()`, `is_admin()` | Token và quyền được xác nhận ở đâu? | Session còn hạn và role từ DB |
| `hashpass()`, `randomhex()` | Password và token được tạo thế nào? | PBKDF2, salt, nguồn ngẫu nhiên |
| `spent_by()`, `remaining_for()`, `leading_price()` | Kiểm hạn mức ra sao? | Sold mới tính đã dùng; leading dùng khi giảm hạn mức |
| `advance_room()` | Vì sao món tiếp theo lên sàn? | Running, một live, đầu FIFO, lịch sớm nhất |
| `tick()` | Hết giờ/cảnh báo xảy ra ở đâu? | Chốt, kiểm lại hạn mức, warned, chạy phòng |
| `queue()`, `pending()`, `consume()` | Xử lý bộ đệm thế nào? | Output limit, sent offset, giữ phần input còn dư |
| `response()` | C tạo HTTP response thế nào? | Content-Length, Connection: close |
| `broadcast()` | Ai gửi SSE refresh? | Invalidation đến các client SSE |
| `audit()` | Log được ghi ở đâu? | INSERT logs và stdout |
| `initialize()` | Schema/admin/migration ở đâu? | Tạo bảng, index, nâng DB cũ, một admin |
| `frontend/src/main.tsx` → `api()` | GUI gọi backend ra sao? | Fetch JSON, token, hai tầng lỗi |
| `refresh()` và effect EventSource | GUI cập nhật và bỏ response cũ ra sao? | Lượt tải hiện hành, debounce, polling dự phòng |
| `submit()`, `mutate()`, `openRoom()` | Form/nút nào gọi action nào? | Login/create/join/bid/buy; busy chống bấm lặp ở UI |
| `client/main.c` → `transfer()` | Client C gửi/đọc đủ byte thế nào? | Vòng lặp, EINTR, lỗi/EOF |
| `client/main.c` → `main()` | Một CLI TCP hoạt động thế nào? | connect, gắn token, htonl, đọc prefix/body |
| `tests/integration.py` | Tính đúng được chứng minh ra sao? | Server thật, DB tạm, HTTP/TCP, race, restart |

### Bài đọc code 15 phút: chỉ cần lần theo 6 chỗ

1. Tìm `socket(AF_INET` trong `listen_on()`.
2. Tìm `poll(p,` trong `main()`.
3. Tìm `recv(c->fd` rồi lần sang `process(c)`.
4. Trong `process`, tìm `action(j, &b)`.
5. Trong `action`, tìm `!strcmp(a, "bid")`, `INVALID_BID`, `LIMIT_EXCEEDED` và câu UPDATE items.
6. Quay ra `main` tìm `broadcast()`, rồi sang frontend tìm EventSource và `refresh`.

Sau bài này, hãy tự kể lại đường đi của bid mà không mở tài liệu. Nếu bị vướng “byte được tách ở đâu”, quay lại `process`; nếu vướng “ai được làm”, quay lại `action`/`auth`.

### Đọc C client: transfer giải quyết vấn đề nào?

Đoạn ý chính của hàm:

```c
while (size) {
    ssize_t n = sending ? send(fd, p, size, 0) : recv(fd, p, size, 0);
    if (n < 0 && errno == EINTR) continue;
    if (n <= 0) return 0;
    p += n;
    size -= (size_t)n;
}
```

Client này dùng socket blocking có timeout gửi/nhận 10 giây; nó chỉ phục vụ một kết nối tương tác nên không dùng poll reactor như server. Mỗi lần nhận response: đọc đủ 4 byte → đổi N sang host order → cấp bộ nhớ có giới hạn → đọc đủ N byte → in JSON.

SQLite ở C client là database `:memory:` để dùng JSON functions đọc/gắn token. Nó không mở database đấu giá của server và không ghi trực tiếp vào dữ liệu server.

<a id="chuong-14"></a>

## 14. Thực hành giao thức bằng terminal

### 14.1. Dùng C client

Với backend học đang ở TCP 19090:

```bash
./client/auction-client 127.0.0.1 19090
```

Gõ từng dòng JSON, xem response trước khi gõ dòng tiếp theo:

```json
{"action":"login","username":"study_an","password":"StudyDemo123"}
```

```json
{"action":"me"}
```

```json
{"action":"rooms"}
```

Client tự lấy `data.token` sau login và gắn vào các dòng tiếp theo nếu bạn không cung cấp token. Không cần chép token thủ công khi dùng CLI. Chọn ID thật từ response; nếu room ID là 1 thì thử:

```json
{"action":"room","room_id":1}
```

Nếu tài khoản chưa join, hãy gọi join trước. Room có mật khẩu cần thêm password. Tắt CLI bằng Ctrl+D. Idle trên 60 giây có thể khiến server đóng TCP; mở lại CLI và login khi cần. Token phiên không tự mất chỉ vì kết nối CLI cũ đóng.

### 14.2. Dùng curl để hiểu HTTP

Không cần login cho action rooms:

```bash
curl -sS http://127.0.0.1:18080/api/action \
  -H 'Content-Type: application/json' \
  --data '{"action":"rooms"}'
```

Login để lấy token:

```bash
curl -sS http://127.0.0.1:18080/api/action \
  -H 'Content-Type: application/json' \
  --data '{"action":"login","username":"study_an","password":"StudyDemo123"}'
```

Ở curl, bạn phải lấy token trả về và chèn vào JSON của các action cần đăng nhập. Xem mẫu cụ thể trong API-THUC-HANH.md. Curl tự tính Content-Length; không tự điền một số ước chừng khi body có tiếng Việt.

### 14.3. Tự gửi frame thiếu và hai frame gộp

Đây là Python **chỉ làm công cụ thử socket**, không phải backend của ứng dụng. Chạy khi backend học còn mở:

```bash
python3 - <<'PY'
import json, socket, struct

def frame(value):
    body = json.dumps(value).encode('utf-8')
    return struct.pack('!I', len(body)) + body

def exact(sock, size):
    data = b''
    while len(data) < size:
        part = sock.recv(size - len(data))
        if not part:
            raise EOFError('Peer closed mid-frame')
        data += part
    return data

def receive(sock):
    size = struct.unpack('!I', exact(sock, 4))[0]
    return json.loads(exact(sock, size))

with socket.create_connection(('127.0.0.1', 19090), timeout=5) as sock:
    packet = frame({'action': 'rooms'})
    sock.sendall(packet[:2])  # Mới gửi 2 byte prefix, server phải chờ.
    sock.sendall(packet[2:])
    print('Frame thứ nhất:', receive(sock))
    sock.sendall(frame({'action': 'rooms'}) + frame({'action': 'search', 'query': 'Máy'}))
    print('Response A:', receive(sock))
    print('Response B:', receive(sock))
PY
```

Việc tách hai lần send không ép hệ điều hành thực hiện đúng hai lần recv ở server. Bài này minh họa tính đúng của framing với cách gửi khác nhau; bộ integration còn thử gửi từng byte và nhiều tình huống parser hơn.

### 14.4. Quan sát bằng Wireshark nếu đã cài

Chọn interface loopback: thường `lo0` trên macOS, `lo` trên Linux. Filter cho buổi học: `tcp.port == 19090` hoặc `tcp.port == 18080`. Dùng Follow TCP Stream để xem chuỗi byte đã ghép lại.

Với TCP riêng, nhìn 4 byte độ dài trước JSON. Với HTTP, nhìn request line/header/body. Không kết luận mỗi packet là một frame ứng dụng. Nếu quan sát cổng 5175, có thể thấy thêm traffic dev server/HMR của Vite; đó không phải cơ chế cập nhật đấu giá của backend.

<a id="chuong-15"></a>

## 15. Kiểm thử, giới hạn và cách tìm lỗi

### 15.1. Các lệnh kiểm chứng sẵn có

```bash
npm test
npm run build
make -C client
```

`npm test` chạy 14 nhóm integration trên server thật với DB/cổng tạm. Nó không dùng DB bạn đang demo. `npm run build` kiểm TypeScript và build frontend; build đạt chưa chứng minh toàn bộ nghiệp vụ đúng.

| Test | Ý nghĩa nên học |
|---|---|
| 01 | Auth, quyền, phòng riêng, profile, logout |
| 02 | Bid, buy-now, FIFO, cảnh báo và reset 30s |
| 03 | Hai người cùng đặt một mức, chỉ một thành công |
| 04 | TCP thiếu/gộp frame và HTTP bị chia nhỏ |
| 05 | SSE và không lộ kết quả search phòng riêng |
| 06 | Hết giờ, lịch hẹn, restart và session hết hạn |
| 07 | JSON/HTTP lỗi, giới hạn và một peer gửi dở |
| 08 | Role, hạn mức, khóa phòng khi dẫn đầu |
| 09 | Kiểm lại hạn mức khi chốt và hai lần mua đồng thời |
| 10 | Kiểu dữ liệu nghiêm ngặt, khóa JSON trùng, hạn mức 0 |
| 11 | Migration DB cũ |
| 12 | Search bounds, log ID/giá và tên admin qua restart |
| [13: Bản đồ code](#chuong-13) | FIFO chờ lịch và TCP half-close |
| 14 | Client C login/me/rooms/logout qua TCP thật |

Browser regression riêng nằm trong `tests/browser.mjs`; cần Playwright/Chromium theo README. Nó kiểm GUI, viewport mobile và response cũ sau logout. Không coi viewport giả lập là đã thử trên điện thoại vật lý.

### 15.2. Các con số phải nói đúng

| Giới hạn cấu hình | Giá trị | Cách giải thích |
|---|---:|---|
| Client socket đang được server quản lý | 256 | Tổng HTTP/SSE/TCP, không phải 256 tài khoản |
| JSON request | 64 KiB | Frame TCP/body HTTP; response có thể lớn hơn |
| HTTP header | 8 KiB | Tránh nhận header quá lớn |
| Output chờ mỗi socket | 1 MiB | Vượt thì đóng kết nối |
| Idle không-SSE | Hơn 60s không nhận thêm dữ liệu | Không phải deadline tổng cho toàn bộ một request |
| Heartbeat SSE | Khoảng 15s | Giữ stream và kiểm lại phiên |
| Poll timeout | Tối đa 200ms | Chờ readiness, còn kiểm timer |
| Độ phân giải deadline | Epoch giây | Không dùng đồng hồ client để chốt |

Lần đo 06/12/2026: mức cao nhất vượt toàn bộ kịch bản là 128 client; pha giữ 2 socket/client dùng đủ 256 slot. Mức 129 cần 258 socket, hai kết nối bị từ chối. Đây là benchmark localhost với dataset nhỏ, **không phải** chứng minh 128 GUI thật hoặc năng lực tối đa tuyệt đối.

Muốn xem đầy đủ latency, môi trường và giới hạn phép đo, đọc AUDIT-20261206.md và load-test-results-20261206.json. Không dùng độ trễ HTTP để nói thay độ trễ từ bid tới render ở mọi trình duyệt.

### 15.3. Bảng tìm lỗi khi demo

| Hiện tượng | Kiểm tra đầu tiên | Giải thích thường gặp |
|---|---|---|
| Không mở web | Terminal Vite và đúng cổng 5175/5174 | Frontend chưa chạy/cổng bận |
| Web mở nhưng API lỗi | curl health trực tiếp và proxy target | Đang proxy 8080 trong khi backend học ở 18080 |
| JSON báo UNAUTHORIZED | Token còn hạn? đúng phiên? | Login lại; không dùng token minh họa |
| Bid báo NOT_IN_ROOM | `me.room_id`, room của item | Chưa join đúng phòng |
| Bid báo ITEM_NOT_LIVE | status/deadline | Chưa bật hàng đợi hoặc món đã kết thúc |
| GUI không gửi bid | Nút disabled, hạn mức, busy, remaining | Validation phía client chặn từ trước |
| Món sau không live | running, món live, lịch món đầu | Pause, chưa chốt món trước hoặc chưa đến lịch |
| Rời phòng không được | leading | Đây là ràng buộc nghiệp vụ |
| CLI im lặng/bị đóng sau lâu không dùng | Timeout idle và lệnh JSON | Mở lại CLI; kiểm server log |
| SSE hiển thị Pending | Response Content-Type/event | Đây là kết nối dài, có thể hoàn toàn bình thường |
| Đổi giờ máy nhưng không mua được món quá hạn | ends_at phía server | Server có thẩm quyền thời gian |
| Tạo admin lại mà password không đổi | DB đã có admin | Startup không reset admin hiện có |

Các phần chưa triển khai hoặc chưa kiểm chứng đầy đủ: TLS tích hợp, thanh toán/giao nhận, rate limiting, worker pool cho KDF/DB, phân trang mọi danh sách, tải LAN/Internet/soak dài. Docker/nginx chưa được chạy end-to-end trong đợt rà soát vì daemon đang tắt; sanitizer cũng chưa chạy được test do timeout startup. Nêu giới hạn theo bằng chứng thay vì biến các cấu hình thành cam kết production.

<a id="chuong-16"></a>

## 16. Tự kiểm tra: giải thích được là đã hiểu

Thử trả lời ngắn trước khi đọc cột bên phải.

| Câu hỏi | Gợi ý đáp án |
|---|---|
| 1. Vì sao chọn TCP cho lệnh giá? | Cần truyền tin cậy/có thứ tự; vẫn phải có framing và xác nhận nghiệp vụ |
| 2. Vì sao không chỉ `recv` một lần rồi parse? | Có thể nhận thiếu hoặc nhiều frame gộp |
| 3. Prefix dùng network byte order để làm gì? | Thống nhất cách biểu diễn N giữa các kiến trúc máy |
| 4. `poll` báo đọc được có nghĩa là đủ JSON chưa? | Chưa, chỉ báo readiness; parser kiểm byte |
| 5. EAGAIN có phải disconnect? | Không, chưa thể I/O thêm lúc này |
| 6. Nonblocking có làm hash/SQL chạy song song không? | Không; các công việc đó vẫn đồng bộ trong reactor |
| 7. Listener và socket sau accept khác nhau thế nào? | Listener nhận kết nối; FD mới phục vụ một kết nối |
| 8. Hai request mua cùng lúc ai thắng? | Request hợp lệ được reactor xử lý trước chốt sold; request sau đọc sold và bị từ chối |
| 9. HTTP 200 có chứng minh bid thành công? | Không; phải kiểm JSON ok/code |
| 10. SSE refresh chứa luôn giá mới không? | Không; nó yêu cầu tải lại snapshot |
| 11. Cổng TCP CLI có server push không? | Không; CLI gọi room để xem mới |
| 12. Khi còn 5s rồi bid, thành 30s hay 35s? | Khoảng 30s vì deadline = now+30 |
| 13. Có winner_id là đã trừ tiền chưa? | Chưa nếu live; chỉ sold mới tính spent |
| 14. Vì sao không được rời khi dẫn đầu? | Tránh mang cam kết sang phòng khác khi chưa chốt |
| 15. Logout có bỏ membership không? | Không; token và membership là hai trạng thái khác nhau |
| 16. Pause có dừng món live không? | Không; chỉ dừng lấy món kế tiếp |
| 17. Đổi đồng hồ client có thắng được phiên hết hạn? | Không; server kiểm deadline |
| 18. SQLite client C có truy cập file DB server không? | Không; nó chỉ dùng JSON functions trên DB in-memory |
| 19. Sau mất mạng, vì sao không lập tức gửi lại mọi lệnh? | Server có thể đã commit; cần đọc lại kết quả, chưa có idempotency key tổng quát |
| 20. 256 socket có bằng 256 người dùng web? | Không; SSE và HTTP phụ chiếm nhiều socket/người |

### Một bài kể lại trong khoảng hai phút

“Hệ thống có GUI React, backend C/POSIX và client TCP C. Browser gửi lệnh JSON qua HTTP, còn C client dùng frame có prefix 4 byte big-endian. Hai đường cùng đi vào action của server. Server dùng poll và socket nonblocking, giữ buffer riêng cho từng client để xử lý nhận thiếu, frame gộp và gửi chưa hết. Nghiệp vụ được kiểm trên server và cập nhật trong transaction SQLite. Khi có bid hoặc kết thúc phiên, server phát SSE refresh; browser tải lại dữ liệu để hiển thị. Timer do event loop quản lý. Hạn mức chỉ tính đã dùng khi item sold, còn người đang dẫn đầu không được rời phòng.”

Hãy thay các câu trên bằng cách nói của mình và chỉ ra được từng hàm tương ứng trong code. Không cần thuộc nguyên văn.
