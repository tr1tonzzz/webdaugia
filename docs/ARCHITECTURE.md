# Kiến trúc và nội dung lập trình mạng

## Sơ đồ triển khai

```text
 Browser A (React) ── HTTP POST ──┐
 Browser B (React) ── HTTP POST ──┤
   ▲                             ▼
   │ SSE                Vite/nginx proxy /api
   │                             │ HTTP/TCP :8080
   └─────────────────────────────┤
                                 ▼
 TCP CLI (C) ── frame :9090 ──► C poll() reactor
                                 │
                         action() dispatcher
                                 │
                    auth + access + auction logic
                                 │
                   SQLite transactions + logs
```

Toàn bộ socket accept/read/write, parsing HTTP và TCP, thời gian, quyền và ghi DB ở C. Vite chỉ là dev server phục vụ React và reverse proxy; nginx thay thế khi build Docker. Không có backend JavaScript.

## Reactor

Hai listening socket đưa vào cùng mảng `pollfd`, cùng các client socket. Từng client giữ: FD, loại transport, input buffer, output buffer, số byte đã gửi, thời điểm hoạt động và token SSE.

1. `poll(...,200)` chờ readiness hoặc timeout 200ms.
2. Listening socket readable → `accept()` lặp đến EAGAIN; đặt `O_NONBLOCK` cho FD mới. Tối đa 256 client; đầy thì đóng kết nối mới.
3. Socket readable → `recv()` lặp đến EAGAIN, ghép vào buffer và chạy parser. Không đợi đủ frame bằng vòng lặp blocking.
4. Parser chỉ phát request khi đủ dữ liệu. Frame TCP kế tiếp vẫn được xử lý trong cùng buffer. HTTP thường gửi response rồi đóng kết nối.
5. Response được xếp output queue. `send()` tăng offset theo **số byte thực gửi**; đăng ký POLLOUT khi còn pending. Không xóa buffer cho đến khi gửi hết.
6. Peer đóng, reset, lỗi socket, frame quá giới hạn, output backlog >1MiB hoặc idle quá 60s → giải phóng FD và bộ đệm. SIGPIPE bị ignore để một client đóng không giết server.
7. Mỗi giây `tick()` kiểm phiên hết hạn, cảnh báo, chốt vật phẩm và khởi động hàng đợi. Poll timeout đảm bảo không cần có client gửi lệnh để timer hoạt động.
8. Khi `changed`, broadcast SSE `refresh`; các API snapshot kiểm quyền trước khi trả dữ liệu.

`poll()` phù hợp quy mô đồ án, portable macOS/Linux. Chi phí quét O(n); production nhiều nghìn socket có thể dùng epoll/kqueue. `poll` ở đây là readiness multiplexing, không phải một thread cho mỗi connection.

## Tính đồng thời và nhất quán

Không có hai callback `action()` chạy đồng thời: reactor xử lý tuần tự. Mỗi request bao trong `BEGIN IMMEDIATE ... COMMIT/ROLLBACK`; kiểm tra current price, thời hạn, membership và cập nhật bid nằm trong cùng giao dịch. Hai client gửi giá bằng nhau: request đến sau thấy giá mới và bị từ chối. Không có read-modify-write từ React.

Timer cũng giao dịch trên cùng kết nối DB. Unique partial index `one_live_per_room` chặn hai món live trong cùng phòng. WAL cho phép một chương trình đọc DB khác hoạt động; **không** có nghĩa nhiều server cùng quản lý timer được hỗ trợ. Triển khai chỉ một C server cho một DB.

Nếu restart, `ends_at`, queue và winner còn trong SQLite. Tick đầu tiên chốt vật phẩm đã quá hạn; món kế tiếp bắt đầu tính đầy đủ duration từ lúc được thực sự khởi động. Thời gian downtime không được phát lại như các phiên đã từng diễn ra.

## Mô hình dữ liệu

| Bảng | Vai trò |
|---|---|
| users | Username unique NOCASE, password hash/salt, display_name, room_id nullable, role, spending_limit |
| sessions | Token opaque, user_id, expires_at |
| rooms | Owner, mô tả, password hash/salt nếu riêng tư, cờ running |
| items | Seller, room, thông tin, giá, duration, scheduled_at, status, ends_at, winner, warned, reason |
| bids | Item, bidder, amount, kind, timestamp |
| logs | User, room, action, detail, timestamp |

Quan hệ `users.room_id` là một cột, nên không thể tạo nhiều membership bằng hai socket. Chỉ một admin sở hữu/quản lý mọi phòng; mọi người tham gia có một membership. Admin quản trị phòng mà không cần chuyển membership. Unique index `one_admin` ngăn tạo thêm admin; public register không được chọn role.

Trạng thái vật phẩm: `queued → live → sold/unsold`. `queued` có thể xóa; `live` chốt bởi timeout hoặc buy-now. Giá cao nhất và người dẫn đầu nằm trong items, các lượt thay đổi là bids. Tiền dùng SQLite INTEGER / C int64; frontend chỉ gửi số nguyên trong khoảng an toàn.

## Auth và phân quyền

- Password/room password: PBKDF2-HMAC-SHA256, 120.000 vòng, 16-byte salt từ `/dev/urandom`, hash 32 byte; CommonCrypto trên macOS, libcrypto trên Linux.
- Token: 32 byte random → 64 ký tự hex, TTL 24h; mỗi login tạo phiên riêng, logout thu hồi một phiên. Không log password/token.
- Prepared statements bind mọi giá trị đầu vào. JSON string xuất ra được escape; React render text, không dùng dangerouslySetInnerHTML.
- `join` kiểm password và một phòng/tài khoản. `leave` chặn tài khoản đang dẫn đầu, kể cả sau logout/reconnect. `bid`/`buy_now` chỉ cho participant đúng phòng, kiểm trạng thái/deadline/giá và hạn mức còn lại.
- `create_room`, `create_item`, `delete_item`, `start_room`, `pause_room` kiểm role admin tại server cho cả HTTP và TCP. Không có API tăng quyền. Admin không tham gia mua/bid.
- SSE chỉ mang timestamp; nội dung riêng được đọc qua API kiểm quyền. Mở SSE cần token, heartbeat kiểm lại token.

Giới hạn bảo mật/hiệu năng và yêu cầu TLS được mô tả ở README. Đây không phải một hệ thống chống gian lận tài chính.

## Những file/hàm cần đọc khi bảo vệ

Trong `server/main.c`, đi theo thứ tự:
1. `Buf`, `addn`, `quote`: quản lý bộ đệm và serialize JSON.
2. `get`, `num`, `hashpass`, `auth`: parse payload và kiểm phiên.
3. `initialize`, `advance_room`, `tick`: schema, FIFO, thời gian và khôi phục.
4. `action`: validation, quyền và giao dịch nghiệp vụ chung.
5. `Client`, `queue`, `process`: framing, HTTP/SSE, partial I/O.
6. `listen_on`, `broadcast`, `main`: accept loop, poll, timer, cleanup.

Trong frontend, `api()` gửi lệnh, `refresh()` đọc snapshot, useEffect EventSource nhận refresh, `offset` giúp đếm ngược theo giờ server. Các kiểm tra min/max của HTML chỉ hỗ trợ UX; server vẫn kiểm tra lại độc lập.

## Hạn mức và chuyển đổi dữ liệu cũ (27/10/2026)

`users.spending_limit` là hạn mức tự chọn. Không có ví hay tạm giữ tiền. `spent` tính từ tổng giá các item sold theo winner; `remaining_limit=spending_limit-spent`. Đặt giá chỉ cập nhật bid/winner, không thay đổi spent. Khi buy-now hoặc timeout, kiểm lại khả năng chi trả và chuyển sang sold trong cùng transaction; bản ghi sold chính là sổ mua, tránh trừ hai lần qua retry hoặc restart. Index `(winner_id,status)` hỗ trợ phép tính này.

Một phòng chỉ có một item live. Khi đang dẫn đầu, không cho rời/chuyển phòng hoặc hạ limit dưới spent+giá dẫn đầu. Membership gắn tài khoản và tồn tại sau logout. Các ràng buộc này giữ khả năng chi trả mà không cần reserve. Trường hợp dữ liệu cũ có bid dẫn đầu nhiều phòng được chặn tạo bid ở phòng khác; timer luôn kiểm lại hạn mức, thiếu thì unsold/limit_exceeded thay vì ghi sold vượt hạn mức.

Khởi tạo/migration chạy giao dịch trước khi mở listener. Nếu chưa có admin, operator chỉ định `AUCTION_ADMIN_USERNAME`; dùng tài khoản có sẵn hoặc tạo mới với `AUCTION_ADMIN_PASSWORD`. Không reset mật khẩu tài khoản sẵn có. Tất cả phòng chuyển quyền quản lý sang admin; chỉ item queued/live đổi seller, item đã chốt giữ dữ liệu người bán cũ. Migration đặt hạn mức tài khoản cũ bằng tổng đã mua và giá còn dẫn đầu để bảo toàn lịch sử; không tự cấp phần hạn mức khả dụng ngoài các nghĩa vụ cũ. Người dùng chỉnh lại trong Tài khoản. Schema chỉ nâng cấp một lần; restart không tái tính hạn mức người dùng đã chọn.

Benchmark C socket với DB/cổng tạm tại `tools/load_test.py`; điều kiện, kết quả và giới hạn suy luận tại `docs/PERFORMANCE.md`. Không đồng nhất số slot socket với số người dùng.

## Client minh họa bằng C

`client/main.c` dùng POSIX socket và length prefix, gửi/nhận đủ byte qua vòng lặp xử lý EINTR; SQLite JSON chỉ dùng để đọc và gắn token trong bộ nhớ. Client là CLI request–response. GUI React sử dụng mạng của trình duyệt (Fetch/EventSource), không phải GUI native bằng C. Không dùng sơ đồ đề xuất ban đầu để mô tả bản triển khai hiện hành.
