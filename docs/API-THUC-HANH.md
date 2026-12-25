# API thực hành — hệ thống đấu giá

Đọc cùng [sổ tay học và demo](HUONG-DAN-HOC-HE-THONG.md). Tài liệu này dùng để tra cứu khi mở DevTools, curl hoặc C client; đặc tả kỹ thuật chi tiết hơn ở PROTOCOL.md.

## 1. Quy ước trước khi thử

- Backend học trong sổ tay: HTTP `http://127.0.0.1:18080`, TCP `127.0.0.1:19090`.
- Backend mặc định: HTTP 8080, TCP 9090. Không trộn cổng của hai phiên.
- Mọi action nghiệp vụ đi qua **POST `/api/action`**. Không tạo URL riêng theo tên action.
- Trong ví dụ, `TOKEN_ADMIN` và `TOKEN_AN` là chỗ thay bằng token thật; không phải token có sẵn.
- ID 1, 2, 3 chỉ minh họa. Lấy ID phòng/món từ response thực tế rồi thay lại. Các ví dụ là danh mục tra cứu, không phải một script cứ chạy từ trên xuống là đúng mọi trạng thái.
- Trường có dấu `?` ở bảng là tùy chọn. Trường số phải là JSON integer, không phải chuỗi số.
- C CLI tự gắn token của lần login gần nhất nếu JSON chưa có token. Khi dùng CLI có thể bỏ trường token trong ví dụ; khi dùng curl phải tự thêm.

Mẫu curl: thay phần JSON bằng bất kỳ request ở các mục sau.

```bash
curl -sS http://127.0.0.1:18080/api/action \
  -H 'Content-Type: application/json' \
  --data '{"action":"rooms"}'
```

Mẫu gọi action có token mà không phải viết token trực tiếp trong ví dụ lệnh:

```bash
# Dán token thật từ login ở dòng read, rồi Enter.
read -r STUDY_TOKEN
curl -sS http://127.0.0.1:18080/api/action \
  -H 'Content-Type: application/json' \
  --data "{\"action\":\"me\",\"token\":\"$STUDY_TOKEN\"}"
```

Token thật được server tạo dưới dạng hex. Mẫu shell trên dùng biến riêng STUDY_TOKEN; không dùng nó để ghép chuỗi JSON tùy ý chứa nội dung người dùng.

## 2. Response và cách đọc

Thành công nghiệp vụ:

```json
{"ok":true,"data":{},"server_time":1800000000}
```

Thất bại nghiệp vụ:

```json
{"ok":false,"code":"FORBIDDEN","error":"Chỉ quản trị viên được tạo phòng"}
```

`server_time` là epoch giây, ví dụ trên là số minh họa. `data` tùy action, có thể là object hoặc array. Không phải response nào cũng có trường `user`; `me` trả `data` là array, còn login trả `data.user` là array.

HTTP 200 chỉ cho biết response nghiệp vụ đã được trả qua HTTP. Luôn đọc `ok`. Lỗi transport như URL không tồn tại, header lỗi, SSE unauthorized có thể dùng HTTP status khác và không theo đầy đủ envelope trên.

### Ba endpoint HTTP

| Endpoint | Auth | Response / cách dùng |
|---|---|---|
| `GET /api/health` | Không | Object có ok, transport, sqlite_version, max_clients; không theo data envelope của action |
| `POST /api/action` | Tùy action | JSON request/response nghiệp vụ |
| `GET /api/events?token=...` | Token còn hạn | text/event-stream, giữ mở; không phải JSON response kết thúc ngay |

Xem SSE bằng curl, trong terminal sau khi đã nhập STUDY_TOKEN:

```bash
curl -N "http://127.0.0.1:18080/api/events?token=$STUDY_TOKEN"
```

Mở một client khác để tạo bid/profile/change hợp lệ, terminal này sẽ thấy event refresh. `-N` tắt buffering đầu ra của curl. Token nằm trong URL nên không chia sẻ nguyên lệnh đã chứa token thật.

## 3. Bảng tổng hợp 20 action

| Nhóm | Action | Ai được dùng? | Tham số ngoài action/token | data thành công |
|---|---|---|---|---|
| Tài khoản | register | Public | username, display_name, password, spending_limit | `{}` |
| Tài khoản | login | Public | username, password | `{token,user:[User]}` |
| Tài khoản | me | Đã login | — | `[User]` |
| Tài khoản | profile | Đã login, sửa chính mình | display_name | `[User]` |
| Tài khoản | set_limit | Đã login, sửa chính mình | spending_limit | `[User]` |
| Tài khoản | logout | Đã login | — | `{}` |
| Phòng | rooms | Public | — | `[Room]` |
| Phòng | create_room | Admin | name, description?, password? | `{id}` |
| Phòng | join | Đã login | room_id, password? | `{}` |
| Phòng | leave | Đã login, không còn dẫn đầu | — | `{}` |
| Phòng | room | Public với phòng công khai; phòng riêng cần thành viên hoặc admin | room_id | `{items,members,bids,events,server_time}` |
| Vật phẩm | create_item | Admin | room_id,name,description?,category?,start_price,buy_now,duration,scheduled_at? | `{id}` |
| Vật phẩm | delete_item | Admin, món queued | item_id | `{}` |
| Điều khiển | start_room | Admin | room_id | `{}` |
| Điều khiển | pause_room | Admin | room_id | `{}` |
| Đấu giá | bid | Participant đúng phòng | item_id, amount | `{}` |
| Đấu giá | buy_now | Participant đúng phòng | item_id | `{}` |
| Tra cứu | search | Public; token tùy chọn | query?, from?, to? | Tối đa 100 Item |
| Tra cứu | history | Đã login | — | `[Item]` |
| Tra cứu | logs | Đã login | — | Tối đa 100 log |

Bốn action public là register, login, rooms, search. Với search, gửi token hợp lệ giúp server biết bạn có quyền xem món trong phòng riêng nào. Search không tự join phòng.

## 4. Tài khoản và phiên

### 4.1. register — tạo participant

```json
{"action":"register","username":"study_an","display_name":"An","password":"StudyDemo123","spending_limit":1000000}
```

Tạo thành công trả `data:{}`. Sau đó gọi login. Nếu đã đăng ký study_an ở GUI, không cần chạy lại ví dụ này; tên trùng sẽ bị từ chối.

Quy tắc:

- Username 3–32 ký tự `[A-Za-z0-9_]`, duy nhất không phân biệt hoa thường.
- Mật khẩu 8–128 byte; tên hiển thị 1–120 byte.
- spending_limit bắt buộc, integer 0..1.000.000.000.000.
- Không dùng register để cấp role admin.

Lỗi tiêu biểu: `USERNAME_TAKEN`, `INVALID_ARGUMENT`, `FORBIDDEN` nếu xin role. Code xử lý: nhánh register của `action()`, `username_ok()`, `hashpass()`.

### 4.2. login — tạo phiên

```json
{"action":"login","username":"study_an","password":"StudyDemo123"}
```

data có dạng `{token:"...",user:[User]}`. Token thật 64 ký tự hex, hiệu lực 24h. Login không tự tham gia một phòng mới; nó trả membership hiện có theo tài khoản.

Admin login bằng username/password đã provision cho DB đó, ví dụ study_admin trong database học. Lỗi: `INVALID_CREDENTIALS`. Code: nhánh login, `hashpass()`, `constant_equal()`, `user_data()`.

### 4.3. me — xem chính mình

```json
{"action":"me","token":"TOKEN_AN"}
```

data là `[User]`. Dùng để xem room_id, role, spent, remaining_limit, leading. Đây cũng là cách kiểm token còn dùng được không. Lỗi: `UNAUTHORIZED`.

### 4.4. profile — đổi tên hiển thị

```json
{"action":"profile","token":"TOKEN_AN","display_name":"An học lập trình mạng"}
```

Trả `[User]` sau sửa. Không đổi username/password/role bằng action này. Tên tối đa 120 byte, không rỗng; giới hạn byte khác số ký tự Unicode.

### 4.5. set_limit — đổi hạn mức tổng

```json
{"action":"set_limit","token":"TOKEN_AN","spending_limit":800000}
```

Trả `[User]`. Chỉ hợp lệ nếu hạn mức mới đủ `spent + leading_price`. Giá trị minh họa 800.000 không phải số còn lại được cộng thêm; nó là **hạn mức tổng mới**.

Lỗi: `LIMIT_TOO_LOW`, `INVALID_ARGUMENT`. Chuỗi `"800000"`, số thực 800000.5 và null đều không được chấp nhận. Code: nhánh set_limit, `spent_by()`, `leading_price()`.

### 4.6. logout — thu hồi một token

```json
{"action":"logout","token":"TOKEN_AN"}
```

Trả `{}`. Sau đó gọi me bằng cùng token sẽ bị `UNAUTHORIZED`. Membership và bid vẫn giữ. Các token khác của cùng tài khoản vẫn có thể còn hạn.

C CLI giữ chuỗi token gần nhất trong bộ nhớ kể cả sau logout, nhưng server đã thu hồi token nên lệnh sau sẽ bị từ chối cho đến khi login lại.

## 5. Phòng và quyền truy cập

### 5.1. rooms — danh sách phòng

```json
{"action":"rooms"}
```

Trả `[Room]`, gồm số members, queued/live/sold và cờ private/running. Không trả password hash hoặc password rõ. Người ngoài vẫn thấy metadata của phòng riêng; điều đó không cấp quyền xem item hoặc bid trong phòng.

### 5.2. create_room — admin tạo phòng

```json
{"action":"create_room","token":"TOKEN_ADMIN","name":"Phòng học mạng","description":"Dùng luyện demo socket","password":""}
```

Trả `{id:...}`. Lưu ID đó để tạo món và điều khiển phòng. Tạo phòng không tự join; admin vẫn được xem/quản lý phòng của mình.

Tên 1–120 byte; mô tả tối đa 2.000 byte; password tối đa 128 byte. Password rỗng là công khai. Muốn tạo phòng riêng, dùng một password khác rỗng. Lỗi: `FORBIDDEN`, `INVALID_ARGUMENT`.

### 5.3. join — tham gia phòng

```json
{"action":"join","token":"TOKEN_AN","room_id":1,"password":""}
```

Trả `{}`; kiểm me để thấy room_id mới. Với phòng riêng, truyền password đúng. Đang ở phòng khác phải leave trước; không được dùng join như lệnh tự động chuyển phòng.

Lỗi: `ROOM_NOT_FOUND`, `ALREADY_IN_ROOM`, `WRONG_ROOM_PASSWORD`, và các ràng buộc giá dẫn đầu trong trạng thái dữ liệu liên quan. Code: nhánh join, `hashpass()` cho phòng riêng.

### 5.4. leave — rời phòng hiện tại

```json
{"action":"leave","token":"TOKEN_AN"}
```

Không truyền room_id; server dùng membership của tài khoản. Trả `{}`. Nếu còn dẫn đầu item live: `LEADING_BID`. Rời phòng không xóa lịch sử bid cũ.

### 5.5. room — snapshot chi tiết

```json
{"action":"room","token":"TOKEN_AN","room_id":1}
```

Trả các trường:

| Trường trong data | Nội dung |
|---|---|
| items | Tất cả món của phòng, theo ID; xem status để chia đã/đang/sắp |
| members | id/display_name các tài khoản đang có membership |
| bids | Tối đa 60 bid gần nhất của phòng |
| events | Tối đa 30 thông báo thuộc nhóm cảnh báo/bắt đầu/kết thúc/bid/mua |
| server_time | Giờ server để hiển thị countdown |

Nếu chưa join và không phải admin quản lý: `NOT_IN_ROOM`. Nếu ID không tồn tại: `ROOM_NOT_FOUND`. Public room không có nghĩa mọi anonymous request room đều được đọc chi tiết.

## 6. Vật phẩm và hàng đợi

### 6.1. create_item — đưa món vào cuối hàng đợi

```json
{"action":"create_item","token":"TOKEN_ADMIN","room_id":1,"name":"Máy ảnh A","description":"Dữ liệu học","category":"Máy ảnh","start_price":100000,"buy_now":500000,"duration":120,"scheduled_at":0}
```

Trả `{id:...}`. scheduled_at=0 là không hẹn. Muốn hẹn, thay bằng epoch giây thực tế; không dùng chuỗi ngày giờ trong API này. GUI chuyển datetime-local sang epoch trước khi gửi.

| Trường | Giới hạn chính |
|---|---|
| name | 1–180 byte |
| description | 0–2.000 byte |
| category | 0–80 byte |
| start_price | Tối thiểu 10.000; phải còn đủ chỗ cho bước chênh mua ngay |
| buy_now | Ít nhất start_price+10.000, tối đa 1.000 tỷ |
| duration | 1..86.400 giây |
| scheduled_at | Không âm, tối đa một năm từ giờ server |

Chỉ admin được tạo, không cần join phòng. Món được ghi queued; nếu phòng đã chạy và không còn live, tick sau có thể đưa món đủ lịch lên sàn. Lỗi: `FORBIDDEN`, `ROOM_NOT_FOUND`, `INVALID_ARGUMENT`.

### 6.2. delete_item — xóa món chưa live

```json
{"action":"delete_item","token":"TOKEN_ADMIN","item_id":3}
```

Trả `{}`. Chỉ xóa queued. Dùng ID của Món để xóa trong chuỗi demo, không tùy tiện dùng ID của Máy ảnh A đã live/sold. Lỗi: `ITEM_NOT_FOUND`, `FORBIDDEN`, `ITEM_NOT_QUEUED`.

### 6.3. start_room — bật tự lấy món

```json
{"action":"start_room","token":"TOKEN_ADMIN","room_id":1}
```

Đặt running=1 rồi thử `advance_room()`. Nếu món đầu queued đã tới lịch và không có live, nó được bắt đầu. Trả `{}` không có nghĩa chắc chắn đang có món live: hàng đợi có thể rỗng hoặc đang chờ lịch.

### 6.4. pause_room — dừng tự lấy món kế tiếp

```json
{"action":"pause_room","token":"TOKEN_ADMIN","room_id":1}
```

Đặt running=0. Món live vẫn chạy và có thể được bid/mua/chốt bình thường. Không có action đóng băng deadline hoặc hủy live ở bản này.

## 7. Đặt giá và mua ngay

### 7.1. bid

```json
{"action":"bid","token":"TOKEN_AN","item_id":1,"amount":110000}
```

Các kiểm tra chính, theo hướng đọc code:

1. Tài khoản hợp lệ và item tồn tại.
2. Đang là thành viên đúng phòng.
3. Là participant, không phải admin/người bán món đó.
4. Không còn giá dẫn đầu bất thường ở phòng khác.
5. Item live và chưa tới ends_at.
6. amount ít nhất current_price+10.000, nhỏ hơn buy_now, trong giới hạn tiền.
7. amount không vượt remaining_limit.
8. Cập nhật giá/winner; nếu trong 30s cuối thì đặt ends_at=now+30; ghi bid/log, commit.

Trả `{}`. Muốn xem giá mới, gọi room. Hai người gửi cùng mức, request xử lý sau có thể bị `INVALID_BID` vì giá đã đổi. Nếu client bỏ qua GUI và gửi amount=buy_now thì vẫn không biến bid thành mua ngay.

Lỗi thường gặp: `NOT_IN_ROOM`, `FORBIDDEN`, `ITEM_NOT_LIVE`, `INVALID_BID`, `LIMIT_EXCEEDED`. Khi nhiều điều kiện sai, server trả lỗi được kiểm tra trước; không hứa một mã duy nhất bất kể trạng thái.

### 7.2. buy_now

```json
{"action":"buy_now","token":"TOKEN_AN","item_id":1}
```

Không có amount bắt buộc. Server lấy buy_now trong DB, kiểm quyền/phòng/thời hạn/hạn mức, chốt sold, ghi bid kind=buy_now và thử lấy món kế tiếp. Trả `{}`.

Gọi lại với món đã sold: `ITEM_NOT_LIVE` nếu đã qua các kiểm tra trước. Kiểm me/history/room để xác nhận kết quả và chi tiêu sau một lần mất mạng.

## 8. Tìm kiếm, lịch sử và nhật ký

### 8.1. search

```json
{"action":"search","token":"TOKEN_AN","query":"Máy ảnh","from":0,"to":0}
```

query/from/to đều có thể bỏ qua; 0 nghĩa không lọc đầu thời gian đó. Nếu dùng from/to khác 0, hai đầu được tính inclusive. Server từ chối epoch âm hoặc from>to khi cả hai đầu có lọc.

Tìm trên tên/mô tả bằng SQLite LIKE; không bỏ dấu tiếng Việt, case-insensitive chủ yếu theo ASCII. Ví dụ tìm `may anh` không bảo đảm thấy `Máy ảnh`.

Thời gian lọc là scheduled_at nếu >0, còn lại created_at. Nó không phải giờ dự báo món thật sự bắt đầu sau FIFO. Kết quả tối đa 100 item; món phòng riêng chỉ dành cho admin hoặc thành viên đúng phòng. Trả kết quả không làm thay đổi membership.

### 8.2. history

```json
{"action":"history","token":"TOKEN_AN"}
```

Trả Item đã từng bid hoặc do mình đăng bán. Có thể chứa món live, không chỉ kết quả đã chốt. Muốn tính đã chi, chỉ chọn status=sold và winner_id là mình; không cộng tất cả bid hoặc mọi item trong history.

Vào xem phòng mà chưa bid không tự tạo bản ghi history cho món đó. API này chưa phân trang.

### 8.3. logs

```json
{"action":"logs","token":"TOKEN_AN"}
```

Trả tối đa 100 log mới nhất thuộc người dùng; admin xem thêm log các phòng mình quản lý. Các trường: id, action, detail, created_at, room_id.

Ví dụ action trong log: REGISTER, LOGIN, LOGOUT, create_room, join, bid, buy_now, ITEM_STARTED, ENDING_SOON, ITEM_ENDED. GUI ánh xạ tên action thành tiếng Việt. Không nhầm log sự kiện với bảng bids: bids chuyên lưu các lượt giá/mua, còn logs lưu nhiều loại hoạt động.

## 9. Kiểu dữ liệu trả về

### User

| Trường | Ý nghĩa |
|---|---|
| id, username, display_name | Danh tính/tên hiển thị |
| role | admin hoặc participant |
| room_id | ID phòng hoặc null |
| spending_limit | Hạn mức tổng tự chọn |
| spent | Tổng giá mua của món sold mình thắng |
| remaining_limit | spending_limit-spent |
| leading | 0/1: còn dẫn đầu ít nhất một item live |

### Room

id, name, description, owner_id, owner_name, running, created_at, private, members, queued, live, sold. private/running là cờ 0/1; members là membership theo tài khoản, không phải số socket online.

### Item

id, room_id, seller_id, name, description, category, start_price, current_price, buy_now, duration, scheduled_at, status, ends_at, winner_id, warned, created_at, ended_at, reason, seller_name, winner_name, room_name.

Các trạng thái: queued/live/sold/unsold. winner_id khi live là người dẫn đầu. reason có thể là timeout/buy_now/limit_exceeded hoặc null tùy trạng thái. ended_at có thể null. Không ép mọi trường này thành chuỗi rỗng khi học cách đọc JSON.

### Bid trong room

id, item_id, amount, kind, created_at, display_name. kind là bid hoặc buy_now. Response room không trả toàn bộ thông tin tài khoản/hạn mức của các thành viên khác.

## 10. Mã lỗi tra nhanh

| Code | Cần kiểm gì trước khi thử lại? |
|---|---|
| INVALID_JSON | Body có phải JSON object hợp lệ? |
| INVALID_ARGUMENT | Trường thiếu, sai kiểu, trùng key, vượt giới hạn hoặc chuỗi NUL? |
| USERNAME_TAKEN | Dùng tên mới hoặc login tài khoản đã có |
| INVALID_CREDENTIALS | Username/password có thuộc DB đang kết nối? |
| UNAUTHORIZED | Login lại, lấy đúng token còn hạn |
| FORBIDDEN | Role của token có quyền cho action? |
| ROOM_NOT_FOUND | Dùng ID thực từ rooms/create_room |
| ITEM_NOT_FOUND | Dùng ID thực từ room/create_item |
| ALREADY_IN_ROOM | Leave phòng cũ trước, nếu không còn dẫn đầu |
| WRONG_ROOM_PASSWORD | Password của phòng, không phải password tài khoản |
| NOT_IN_ROOM | Join đúng phòng chứa item |
| LEADING_BID | Chờ bị vượt giá hoặc chốt xong |
| LIMIT_TOO_LOW | Hạn mức tổng mới phải đủ spent + leading price |
| LIMIT_EXCEEDED | Giá/mua ngay phải <= remaining_limit |
| ITEM_NOT_QUEUED | Món đã live/chốt nên không xóa được |
| ITEM_NOT_LIVE | Kiểm status và deadline phía server |
| INVALID_BID | Tải current_price mới, bảo đảm bước giá và chưa chạm mua ngay |
| UNKNOWN_ACTION | Kiểm tên action; action không hỗ trợ sau xác thực |

HTTP lỗi transport có thể là 400, 401 với SSE, 404, 413 hoặc 431. Không áp dụng bảng code nghiệp vụ cho mọi response HTTP lỗi. Header Content-Length trùng/thiếu/quá lớn bị từ chối; chunked request không hỗ trợ.

## 11. Bài tập để nhớ API bằng hành động

1. Login participant → me → create_room. Giải thích tại sao login thành công mà create_room vẫn FORBIDDEN.
2. Cho admin tạo phòng và món queued → participant join → bid trước start. Đọc ITEM_NOT_LIVE.
3. Start món → bid đúng ngưỡng → me. Giải thích tại sao spent chưa tăng.
4. Sau khi dẫn đầu, gọi leave bằng curl. Chứng minh kiểm tra không chỉ nằm ở nút GUI.
5. Gọi bid cùng giá mua ngay rồi so với action buy_now. Hai action không tương đương.
6. Sau mua, gọi buy_now lần nữa → me. Chứng minh một món không bị tính hai lần.
7. Search một món phòng riêng trước và sau join. Phân biệt thấy metadata phòng với thấy nội dung item.
8. Gửi spending_limit dạng chuỗi qua curl. So với số nguyên; giải thích tại sao server cần kiểm kiểu dù GUI đã nhập number.
9. Logout → me cùng token. Sau login mới, xem membership còn giữ không.
10. Với CLI đang mở, bid qua browser rồi gọi room trong CLI. Giải thích vì sao CLI không tự in event như browser SSE.

## 12. Kiểm chứng các ví dụ

Ngày 06/12/2026: đã kiểm cú pháp tất cả JSON và đối chiếu đủ 20 action với nhánh xử lý trong server/main.c. Đã chạy request mẫu của cả 20 action qua HTTP trên server C thật với database/cổng tạm, sắp xếp lại thứ tự để bảo đảm đúng trạng thái; đều đạt. Cũng kiểm leave khi dẫn đầu bị LEADING_BID và me sau logout bị UNAUTHORIZED. Đây là bằng chứng cho bộ ví dụ, không thay thế toàn bộ integration test và các tình huống lỗi khác.
