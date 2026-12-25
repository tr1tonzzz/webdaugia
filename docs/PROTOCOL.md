# Giao thức ứng dụng Đấu giá — bản cập nhật 27/10/2026

## Transport và cấu trúc bản tin

Frontend gửi `POST /api/action`, body JSON UTF-8. Client TCP gửi cùng JSON tới cổng 9090. Hai transport dùng chung `action()` trong C, cùng xác thực, kiểm quyền, hạn mức và giao dịch dữ liệu. Mỗi request có một response, đúng thứ tự trên kết nối TCP. Không multiplex request hoặc gắn request ID; khi không biết kết quả do mất kết nối, đọc lại `me`, `room`, `history` trước khi thử lại.

```json
{"action":"bid","token":"<64 ký tự hex>","item_id":5,"amount":2010000}
```

```json
{"ok":true,"data":{},"server_time":1793059200}
```

```json
{"ok":false,"code":"LIMIT_EXCEEDED","error":"Giá vượt hạn mức còn lại. Hãy điều chỉnh hạn mức trong Tài khoản"}
```

`ok`: boolean; `data`: object hoặc array theo lệnh; `server_time`: Unix epoch giây của server, có trên response thành công; `code`: mã lỗi ổn định; `error`: chuỗi thông báo tiếng Việt. Client xử lý theo `ok`/`code`, không suy ra thành công từ HTTP 200. Frontend hiện dùng thông báo `error` để hiển thị lý do.

HTTP trả 200 cho kết quả nghiệp vụ kể cả `ok:false`. Lỗi transport dùng 400 (header sai, Transfer-Encoding), 401 (SSE token sai), 404 (đường dẫn không hỗ trợ), 413 (Content-Length thiếu/trùng/không hợp lệ/quá lớn), 431 (header quá lớn). Body lỗi transport có thể chỉ là `{}` hoặc có `error`; không bảo đảm envelope nghiệp vụ hoặc mã lỗi ở lớp này. HTTP chỉ nhận một request mỗi kết nối, `Connection: close`.

## Framing và xử lý truyền dòng

```text
4 byte uint32 big-endian N | N byte JSON UTF-8
```

- `1 <= N <= 65536`, tính byte, không tính header; không có NUL kết thúc.
- Dùng network byte order; không gửi struct C trực tiếp. JSON biểu diễn ID/tiền bằng số nguyên thập phân, không phụ thuộc endian.
- TCP giữ buffer tích lũy: nhận thiếu header/body thì chờ tiếp; đủ `4+N` mới xử lý; nhiều frame gộp thì tách tuần tự; giữ lại phần cuối chưa đủ.
- Frame dài 0, >64 KiB hoặc chứa byte NUL trực tiếp: đóng kết nối. JSON lỗi trong frame hợp lệ: trả `INVALID_JSON`, vẫn nhận frame tiếp theo.
- Response dùng cùng framing, có thể lớn hơn 64 KiB. Giới hạn output chờ là 1 MiB/socket; vượt giới hạn thì đóng kết nối.
- `send()` thiếu: giữ offset, theo dõi POLLOUT; EAGAIN/EWOULDBLOCK chờ readiness tiếp theo. Peer đóng nửa gửi sau một request vẫn được nhận response đang chờ.
- HTTP tích lũy tới đủ header `\r\n\r\n` và đúng Content-Length. Header ≤8 KiB, body ≤64 KiB. Không hỗ trợ chunked request, pipelining, HTTP/2, phục vụ file tĩnh hoặc CORS khác origin. Vite/nginx phục vụ frontend và proxy API.

## Kiểu dữ liệu và giới hạn

- Root là JSON object; không chấp nhận khóa trùng. Trường số đã biết phải là JSON integer nằm trong int64; không nhận chuỗi số, boolean, null, số thực hoặc số vượt int64. Các ID hợp lệ là ID dương tồn tại trong DB.
- Chuỗi đã biết phải là text, không chứa NUL, tối đa 4095 byte trước khi kiểm giới hạn cụ thể. Giới hạn đếm **byte UTF-8**. Trường không biết bị bỏ qua; không có trường công khai nào cấp quyền admin.
- Username: 3–32 ký tự ASCII `[A-Za-z0-9_]`, duy nhất không phân biệt hoa thường. Password: 8–128 byte. Tên hiển thị: 1–120 byte.
- Tên phòng: 1–120 byte; mô tả: 0–2000 byte; mật khẩu phòng: 0–128 byte (rỗng là công khai).
- Tên vật phẩm: 1–180 byte; mô tả: 0–2000 byte; danh mục: 0–80 byte.
- Tiền: integer VND, hạn mức `0..1.000.000.000.000`; giá đầu `10.000..999.999.990.000`; giá mua ngay ≥giá đầu+10.000 và ≤1.000 tỷ. Giá bid ≥giá hiện tại+10.000 và <giá mua ngay.
- Duration: 1..86400 giây. `scheduled_at`: 0 (không hẹn) hoặc epoch không âm, tối đa một năm từ hiện tại. Thời gian tìm kiếm `from`/`to` là epoch giây; 0 hoặc bỏ qua là không lọc. Hai đầu inclusive; GUI và server đều chặn khoảng đảo ngược, server từ chối epoch âm.

## Danh mục lệnh và phân quyền

`token` bắt buộc ngoài bốn lệnh public. Các trường có `?` được phép bỏ qua. Không có API tạo thêm admin, đổi vai trò, xóa tài khoản, xóa phòng, hủy phiên live hoặc thu tiền thật. Phạm vi quản trị được liệt kê đầy đủ dưới đây.

| action | Quyền / trạng thái | Tham số ngoài action/token | data thành công |
|---|---|---|---|
| register | Public; chỉ tạo participant | username, display_name, password, spending_limit | `{}`; đăng nhập riêng |
| login | Public | username, password | `{token,user:[User]}` |
| rooms | Public | — | Array phòng: id,name,description,owner_id,owner_name,running,created_at,private,members,queued,live,sold |
| search | Public; token tùy chọn | query?, from?, to? | ≤100 Item; phòng riêng chỉ admin/thành viên |
| me | Đã đăng nhập | — | `[User]` |
| profile | Đã đăng nhập; chỉ chính mình | display_name | `[User]` |
| set_limit | Đã đăng nhập; chỉ chính mình | spending_limit | `[User]` sau cập nhật |
| logout | Đã đăng nhập | — | `{}`; thu hồi đúng token này |
| create_room | Admin | name, description?, password? | `{id}`; không tự tham gia |
| join | Đã đăng nhập; chưa ở phòng khác | room_id, password? | `{}`; admin bỏ qua mật khẩu |
| leave | Đã đăng nhập; không còn bid dẫn đầu live | — | `{}`; chỉ xóa membership |
| room | Public với phòng công khai; phòng riêng cần thành viên hoặc admin | room_id | `{items,members,bids,events,server_time}` |
| create_item | Admin; không cần là thành viên | room_id,name,description?,category?,start_price,buy_now,duration,scheduled_at? | `{id}`; vào cuối FIFO |
| delete_item | Admin, item queued | item_id | `{}` |
| start_room | Admin | room_id | `{}`; bật FIFO, lên món đủ lịch |
| pause_room | Admin | room_id | `{}`; live vẫn tiếp tục, không lấy món sau |
| bid | Participant, thành viên đúng phòng, item live/chưa hết giờ | item_id,amount | `{}`; kiểm hạn mức còn lại |
| buy_now | Participant, thành viên đúng phòng, item live/chưa hết giờ | item_id | `{}`; lấy giá DB, kiểm hạn mức, chốt sold |
| history | Đã đăng nhập | — | Array Item từng tham gia/đăng bán, có my_bid (số hoặc null) |
| logs | Đã đăng nhập | — | ≤100 sự kiện của mình; admin xem thêm mọi phòng do admin quản lý |

`User = {id,username,display_name,room_id,role,spending_limit,spent,remaining_limit,leading}`. `role`: `admin|participant`; `leading`: 0/1; `room_id`: integer hoặc null. Không trả mật khẩu, hash hoặc số tiền của người khác. `room.members` chỉ trả id/display_name.

Item gồm id,room_id,seller_id,name,description,category,start_price,current_price,buy_now,duration,scheduled_at,status,ends_at,winner_id,warned,created_at,ended_at,reason,seller_name,winner_name,room_name. Trạng thái: `queued → live → sold|unsold`; xóa chỉ queued. `room.bids` tối đa 60 dòng `{id,item_id,amount,kind,created_at,display_name}`; events tối đa 30 dòng `{id,action,detail,created_at}`. `kind`: `bid|buy_now`. Các trường kết quả chưa có có thể null.

## Phiên, hạn mức và trình tự trao đổi

1. Operator thiết lập **một admin** qua biến môi trường khi khởi tạo/migrate DB; unique partial index ngăn admin thứ hai. Public register luôn tạo participant. Admin tạo phòng, đăng món và bật hàng đợi; participant đăng ký với hạn mức tự chọn, login và join.
2. PBKDF2-HMAC-SHA256 với salt riêng bảo vệ password. Token opaque ngẫu nhiên 256 bit, hiệu lực 24h, tồn tại qua restart. Mỗi login là một phiên; logout thu hồi một token. Membership và lượt giá gắn tài khoản, không gắn socket.
3. Mỗi tài khoản ở tối đa một phòng. Nếu đang dẫn đầu thì leave bị từ chối; logout, đóng tab hoặc reconnect không mở đường chuyển phòng. Chỉ bị vượt giá hoặc chốt xong mới hết ràng buộc này. Dữ liệu cũ có bid dẫn đầu ở phòng khác cũng bị chặn đặt giá mới/chuyển phòng cho đến khi xử lý xong.
4. `spent = SUM(current_price)` của các món `sold` có `winner_id` là tài khoản; `remaining_limit = spending_limit - spent`. Không reserve, không trừ khi đặt giá/dẫn đầu/bị vượt. Bid và mua ngay phải ≤remaining_limit.
5. `set_limit` yêu cầu hạn mức mới ≥spent+giá đang dẫn đầu (nếu có). Với trạng thái bình thường chỉ có một món live ở phòng hiện tại. Tài khoản không thể giảm hạn mức để làm mất khả năng chi trả bid của mình.
6. Buy-now kiểm lại hạn mức và chuyển item thành sold trong cùng `BEGIN IMMEDIATE...COMMIT`. Timer khi hết giờ cũng kiểm lại trước khi chốt; không đủ thì unsold, winner null, reason=`limit_exceeded`, ghi log lý do. Item sold là sổ mua duy nhất; retry hoặc restart không tạo thêm khoản trừ. Không có idempotency key tổng quát cho các lệnh khác.
7. Thời gian server có thẩm quyền. Giá gửi sau deadline bị từ chối; ≤30s cuối, bid hợp lệ đặt `ends_at=now+30`. FIFO chỉ lấy món đầu; nếu chưa tới lịch thì tiếp tục chờ.

## Mã lỗi nghiệp vụ

| code | Điều kiện |
|---|---|
| INVALID_JSON | JSON sai hoặc root không phải object |
| INVALID_ARGUMENT | Thiếu/sai kiểu/ngoài giới hạn, khóa trùng, chuỗi quá dài hoặc NUL |
| USERNAME_TAKEN | Tên đăng nhập đã tồn tại |
| INVALID_CREDENTIALS | Login sai tên/mật khẩu |
| UNAUTHORIZED | Thiếu token, token sai/hết hạn/đã logout |
| FORBIDDEN | Participant thực hiện quản trị; admin đặt giá/mua; đăng ký xin role |
| ROOM_NOT_FOUND / ITEM_NOT_FOUND | ID phòng/vật phẩm không tồn tại |
| ALREADY_IN_ROOM | Đang tham gia phòng khác |
| WRONG_ROOM_PASSWORD | Mật khẩu phòng sai |
| NOT_IN_ROOM | Chưa có quyền đọc phòng hoặc chưa tham gia để bid/buy |
| LEADING_BID | Rời/chuyển phòng hoặc đặt giá phòng khác khi còn dẫn đầu |
| LIMIT_TOO_LOW | Hạn mức mới không đủ đã sử dụng + giá dẫn đầu |
| LIMIT_EXCEEDED | Bid hoặc mua ngay vượt hạn mức còn lại |
| ITEM_NOT_QUEUED | Xóa vật phẩm đã lên sàn/chốt |
| ITEM_NOT_LIVE | Mua/bid ngoài trạng thái live hoặc đã hết giờ |
| INVALID_BID | Không đủ bước giá hoặc chạm/vượt mua ngay |
| UNKNOWN_ACTION | Lệnh không được hỗ trợ sau xác thực |

Nếu có nhiều lỗi, server trả lỗi kiểm tra trước. Lỗi không commit nghiệp vụ; client đọc lại snapshot nếu dữ liệu đã cũ.

## Server push qua SSE

```http
GET /api/events?token=<session-token> HTTP/1.1
Host: localhost:8080
```

```text
event: connected
data: {}

event: refresh
data: {"server_time":1793059200}

: heartbeat

```

`connected` yêu cầu lấy snapshot. `refresh` là invalidation, không chứa thông tin phòng; mọi SSE đăng nhập nhận khi dữ liệu thay đổi hoặc timer chốt/cảnh báo. Client đọc lại rooms/me/room qua API kiểm quyền. GUI debounce 100ms, fallback 15s. Cảnh báo 30s nằm trong `room.events` dạng `ENDING_SOON`. Heartbeat 15s kiểm lại token; sai/hết hạn thì đóng socket. Không replay event ID; reconnect luôn đọc snapshot. TCP CLI chỉ request-response, không nhận push.

## Tài nguyên và thời gian chờ

- Tối đa **256 socket client tổng cộng** qua HTTP, SSE và TCP; listener không tính. Đầy thì đóng socket mới, client có thể retry sau khi kết nối khác giải phóng.
- Mỗi client có input ~72 KiB, JSON tối đa64 KiB, HTTP header8 KiB, output chờ1 MiB. Không trả danh sách vô hạn một cách an toàn: phòng/lịch sử chưa phân trang, có thể chạm output limit khi dữ liệu lớn.
- Idle non-SSE >60s thì đóng; SSE heartbeat15s. Poll tối đa200ms, tick mỗi giây. Idle là thời gian không nhận thêm dữ liệu, chưa có deadline tổng để chống slowloris gửi nhỏ giọt.
- GUI thường giữ1 SSE và có HTTP đọc/ghi bổ sung. 256 socket **không phải256 người dùng GUI**. Phép đo 2 socket/người và độ trễ riêng ở `docs/PERFORMANCE.md`, dữ liệu gốc `docs/load-test-results.json`.

## Client TCP minh họa

```bash
make -C client
./client/auction-client 127.0.0.1 9090
# Client Python tùy chọn: python3 tools/tcp_client.py
```

```json
{"action":"login","username":"minhanh","password":"Demo@12345"}
{"action":"me"}
{"action":"set_limit","spending_limit":20000000}
{"action":"rooms"}
{"action":"room","room_id":3}
{"action":"bid","item_id":5,"amount":2010000}
```

C CLI và Python CLI tự giữ token sau login. Lấy ID thực từ snapshot; admin phải bật hàng đợi trước. Trong Python, dùng `struct.pack('!I',len(body))` với body UTF-8, `sendall()` và đọc đủ4 byte rồi đủN byte.

Lịch sử tham gia được ghi khi thành viên có mặt trong phòng lúc món lên sàn hoặc khi họ tham gia phòng có món đang chạy. Xem trước phòng công khai không tạo lịch sử. Khi nâng cấp, hệ thống khôi phục các lượt đã đặt giá và thành viên của phiên đang chạy; các lần tham gia không đặt giá trước nâng cấp không thể suy ra đầy đủ.
