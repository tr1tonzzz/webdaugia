# Đấu giá — Đấu giá trực tuyến

Đồ án **Lập trình mạng HUST**: backend và client TCP minh họa dùng **C/POSIX socket**, frontend đồ họa dùng **React + TypeScript**. Trình duyệt gọi Fetch/EventSource; phần nhận và xử lý socket phía server viết bằng C. Server tự cài HTTP, SSE và giao thức TCP có framing; không dùng Node.js, Express hay Python làm backend. Python hỗ trợ kiểm tra khởi động.

## Demo và triển khai

- Chạy `python3 scripts/demo.py` để mở bản demo production với dữ liệu riêng và hai tài khoản người mua.
- Kịch bản nói và thao tác trên web nằm ở [Kịch bản thuyết trình web](docs/KICH-BAN-THUYET-TRINH-WEB.md).
- Xem [hướng dẫn deploy](docs/DEPLOY.md), [slide bảo vệ](docs/bao-ve.pptx) và [kịch bản demo](docs/DEFENSE.md).

## Chạy nhanh (macOS / Linux)

Yêu cầu: C compiler, `make`, SQLite ≥ 3.38 (JSON functions), Node.js ≥ 20.19, npm và Python 3.

```bash
# Ubuntu / Debian: cài thư viện để build C
sudo apt-get install build-essential libsqlite3-dev libssl-dev python3 nodejs npm
# Chọn bản Node hiện hành phù hợp yêu cầu Vite nếu Node trong apt quá cũ.

# macOS: cài Command Line Tools nếu chưa có; SQLite/CommonCrypto dùng từ SDK.
xcode-select --install

# Tại thư mục project, lần đầu khởi tạo database:
printf 'Tên đăng nhập quản trị viên: '
read -r AUCTION_ADMIN_USERNAME
printf 'Mật khẩu quản trị viên: '
read -rs AUCTION_ADMIN_PASSWORD
printf '\n'
export AUCTION_ADMIN_USERNAME AUCTION_ADMIN_PASSWORD
./start.sh
```

Mở **http://localhost:5174**. Cổng 5174 được chọn để tránh các ứng dụng khác thường dùng 5173. Script tự build C, cài dependency frontend nếu thiếu và khởi chạy hai tiến trình. `Ctrl+C` dừng cả hai.

Với database mới, ứng dụng tạo tài khoản quản trị viên từ hai biến môi trường ở trên. Đăng nhập để tạo phòng và đăng vật phẩm. Với database đã có quản trị viên, chỉ cần chạy `./start.sh`.

### Nhập danh mục ban đầu (tùy chọn)

Sau lần khởi động đầu tiên với tài khoản quản trị viên, dừng ứng dụng bằng `Ctrl+C`. Từ thư mục dự án, dùng lệnh sau với database chưa có phòng hoặc vật phẩm. Cần có lệnh `sqlite3`.

```bash
sqlite3 -bail auction.db < server/starter-data.sql
./start.sh
```

Tệp SQL nhập 3 phòng và 7 vật phẩm vào hàng đợi của tài khoản quản trị viên hiện tại. Chạy lệnh nhập một lần. Các thay đổi sau đó trên giao diện được lưu trong `auction.db`.

### Chạy từng thành phần

```bash
make -C server
# Với database mới, thiết lập hai biến môi trường như ở phần Chạy nhanh.
./server/auction-server 8080 9090 auction.db
# Terminal khác:
npm --prefix frontend ci
npm run dev
```

- HTTP: `127.0.0.1:8080`; React/Vite proxy `/api` đến C, cùng origin ở trình duyệt.
- TCP thuần: `127.0.0.1:9090`.
- Cấu hình C: `./server/auction-server [http_port] [tcp_port] [database_file]`.
- Database `auction.db` tự tạo và lưu bền vững tại thư mục chạy server.
- Server mặc định bind loopback. Demo LAN: `AUCTION_BIND=0.0.0.0 ./server/auction-server`; frontend Vite lắng nghe `0.0.0.0:5174`. Chỉ mở trong mạng demo tin cậy.
- Nếu đổi HTTP port, sửa target trong `frontend/vite.config.ts`.
- Nếu báo cổng bận: dừng đúng phiên cũ hoặc đổi cổng; không chạy hai server C cùng database.
- Nếu frontend cài dependency dang dở: chạy lại `npm --prefix frontend ci`.

### Docker (tùy chọn)

```bash
# Với database mới, thiết lập hai biến môi trường như ở phần Chạy nhanh.
docker compose up --build
# React + nginx: http://localhost:5174
# TCP: localhost:9090
# Dừng nhưng giữ dữ liệu:
docker compose down
```

Docker volume `auction-data` lưu DB. nginx proxy API và tắt buffering SSE. Đăng nhập bằng tài khoản quản trị viên để tạo phòng và vật phẩm.

## Danh mục và luồng mẫu

Bản demo tự bổ sung phòng, vật phẩm, một phòng riêng, phiên đang chạy và kết quả đã chốt. Xem [đối chiếu và hướng dẫn dữ liệu](docs/DOI-CHIEU-LUONG-DAU-GIA.md). Có thể bổ sung lại danh mục qua scripts/seed-catalog.py mà không xóa dữ liệu.

## Đáp ứng yêu cầu đề bài

| Tiêu chí | Cách hiện thực / chỗ demo |
|---|---|
| Xử lý truyền dòng | TCP 4-byte length prefix; buffer tích lũy, xử lý bản tin thiếu/gộp; HTTP đợi đủ header + Content-Length |
| Cơ chế I/O socket server | `socket/bind/listen/accept`, `O_NONBLOCK`, `poll`, `recv/send`, kiểm EAGAIN, send offset, giới hạn output queue |
| Đăng ký / quản lý tài khoản | Tên duy nhất không phân biệt hoa thường; cập nhật tên hiển thị; PBKDF2-HMAC-SHA256 + salt riêng |
| Đăng nhập / quản lý phiên | Token ngẫu nhiên 256 bit; hết hạn 24h; logout thu hồi đúng token |
| Kiểm soát quyền phòng | Phòng công khai/riêng tư có mật khẩu; chỉ admin điều khiển hàng đợi; API kiểm tra thành viên |
| Tạo / liệt kê phòng | Danh sách cập nhật realtime, lọc phòng đang chạy, đang tham gia, riêng tư |
| Xóa phòng an toàn | Chỉ admin; server từ chối phòng có phiên live hoặc kết quả đã chốt; xóa item queued cùng phòng |
| Tạo vật phẩm | Tên, mô tả, danh mục, giá đầu, mua ngay, thời lượng, lịch sớm nhất được lên sàn |
| Xóa vật phẩm | Chỉ admin; chỉ khi còn `queued` |
| Tham gia phòng | Một `users.room_id` nên mỗi tài khoản chỉ ở một phòng; phải rời trước khi đổi phòng |
| Đặt giá (tố giá) | Server bắt buộc giá ≥ giá hiện tại + 10.000đ, thấp hơn giá mua ngay; cấm tự mua/đặt giá món mình |
| Mua trực tiếp | Chỉ vật phẩm live, còn hạn; chốt đúng giá mua ngay; cập nhật thắng và tự chuyển hàng đợi |
| Ghi log | SQLite `logs` + stdout; Màn Nhật ký hoạt động xem lịch sử thao tác của mình và các phòng mình sở hữu |
| Báo gần hết giờ + gia hạn | Tick server ghi `ENDING_SOON`, đẩy SSE refresh; giá hợp lệ trong ≤30s cuối đặt `ends_at=now+30` |
| Giao diện đồ họa | React responsive: khám phá, phòng trực tiếp, tìm kiếm, lịch sử, tài khoản, nhật ký hoạt động |
| Nâng cao | Phòng mật khẩu, lịch hẹn, hàng đợi tự động, SSE, tìm theo thời gian, thống kê, lưu DB |

Đây là bảng đối chiếu tính năng, không cam kết điểm chấm của giảng viên.

## Tài liệu để học và luyện demo

- [Sổ tay bảo vệ Lập trình mạng](docs/SO-TAY-BAO-VE-LAP-TRINH-MANG.md): chức năng, công nghệ, giao thức, số đo tải và câu hỏi luyện tập.

- [Sổ tay học hệ thống](docs/HUONG-DAN-HOC-HE-THONG.md): chạy dữ liệu học riêng, demo từng chức năng, HTTP/TCP/SSE, poll, buffer, timer, hạn mức, transaction, bản đồ code và câu hỏi tự kiểm tra.
- [Tài liệu học theo phân công cho Bùi Huy Hoàng](docs/hoc-bao-ve/BUI-HUY-HOANG.md) và [Phạm Hải Nam](docs/hoc-bao-ve/PHAM-HAI-NAM.md): nội dung ôn riêng, vị trí code, câu hỏi và phân biệt phần mới.
- [API thực hành](docs/API-THUC-HANH.md): 21 action hiện tại, request mẫu, tham số, quyền, dữ liệu trả về, mã lỗi và bài tập curl/client C.

Đọc phần demo trong sổ tay trước, sau đó lần theo một request `bid` xuống server. Đây là tài liệu học, dùng cùng mã nguồn; không phải mẫu báo cáo nộp.

## Kiểm thử và đối chiếu hiện hành

Báo cáo rà soát ngày **06/12/2026**: [docs/AUDIT-20261206.md](docs/AUDIT-20261206.md).

```bash
npm test                    # 16 nhóm integration, server thật, DB/cổng tạm
npm run test:tcp-load       # đo client TCP đồng thời trên DB/cổng tạm
npm run build               # TypeScript và bản production
npm run test:load -- --users 30 100 128 129 --rounds 12 --output /tmp/auction-load.json
make -C client
./client/auction-client 127.0.0.1 9090
```

Client C nhận một JSON mỗi dòng, tự gắn token sau login. Ví dụ nhập `{"action":"rooms"}`, sau đó login với tài khoản đã tạo và nhập `{"action":"me"}`. Client dùng `socket/connect/send/recv`, length prefix big-endian, gửi/nhận đủ byte và timeout 10 giây; không nhận SSE. Client Python trong `tools/tcp_client.py` vẫn là lựa chọn phụ.

Kiểm thử trình duyệt tùy chọn dùng Playwright, tự tạo DB và hai tiến trình tạm, không đụng dữ liệu đang dùng:

```bash
npm install --no-save --prefix /tmp/auction-browser playwright
PLAYWRIGHT_MODULE=/tmp/auction-browser/node_modules/playwright/index.mjs node tests/browser.mjs
# Nếu chưa có Chromium cho Playwright: chạy /tmp/auction-browser/node_modules/.bin/playwright install chromium
# Có thể đặt BROWSER_EXECUTABLE trỏ tới Chrome đã cài trên máy.
```

Thư mục `docs/`, `tests/`, `tools/` đã được bỏ khỏi danh sách Git ignore để tài liệu và kiểm thử đi cùng mã nguồn. `output/`, database và binary vẫn được bỏ qua.

Xem [kết quả TCP đồng thời](docs/TCP-CONCURRENCY.md) và [đo HTTP/SSE](docs/PERFORMANCE.md).

## Quy tắc nghiệp vụ

1. Giá là **số nguyên VND**, tối đa 1.000 tỷ; không dùng số thực để cộng tiền. Giá khởi điểm ≥10.000đ. Giá mua ngay ≥ giá đầu +10.000đ. Lượt đầu cũng phải cao hơn giá khởi điểm ít nhất 10.000đ.
2. Mỗi phòng có tối đa một vật phẩm `live` (unique index có điều kiện). Hàng đợi FIFO theo ID đăng bán; chỉ admin được đăng bán.
3. Admin bấm Bắt đầu để bật tự chạy. Vật phẩm kết thúc thì tự chọn món tiếp theo. Tạm dừng chỉ dừng việc lấy **món tiếp theo**, phiên đang live vẫn tiếp tục.
4. Lịch hẹn là thời điểm sớm nhất được lên sàn. Nếu món đầu hàng chưa tới lịch, các món sau chờ, không vượt hàng.
5. Đồng hồ server có thẩm quyền. Client ước lượng chênh lệch giờ từ `server_time` để hiển thị. Lệnh khi `ends_at <= now` bị từ chối, dù giao diện chưa nhận refresh.
6. Khi không có lượt giá, hết giờ thành `unsold`; có người dẫn đầu thì `sold`. Mua ngay tạo một lượt `kind=buy_now` rồi chốt phiên ngay.
7. Cảnh báo 30s được ghi một lần cho mỗi vật phẩm. Sau mỗi giá hợp lệ trong 30s cuối, timer lại về 30s. UI hiển thị cảnh báo liên tục trong khoảng này.
8. Khi còn dẫn đầu, không được rời/chuyển phòng. Sau khi bị vượt giá hoặc chốt kết quả mới được rời. Đăng xuất/mất kết nối giữ membership và giá theo tài khoản.
9. Người tham gia tự chọn hạn mức khi đăng ký và chỉnh trong Tài khoản. Chỉ món mua thành công (`sold`) mới tính vào đã sử dụng; đặt giá không trừ. Bid/mua ngay không được vượt hạn mức còn lại; hạ hạn mức phải đủ đã sử dụng và giá đang dẫn đầu. Server kiểm lại khi chốt trong cùng transaction.
10. Hệ thống có một admin duy nhất: tạo phòng, đăng/xóa món queued, bật/tạm dừng FIFO, xem phòng và log quản trị. Participant không có các quyền này. Admin không được đặt giá/mua.
11. Tìm kiếm theo tên/mô tả dùng SQLite LIKE (không phân biệt hoa thường ASCII; không bỏ dấu tiếng Việt). Bộ lọc giờ dùng `scheduled_at`, nếu chưa hẹn dùng `created_at`. Đây không phải dự báo giờ FIFO chính xác. Kết quả tối đa 100 món.

## Cấu trúc project

```text
server/server.h             Shared types, limits and module interfaces
server/storage.c            SQLite schema/migration, auth, serialization and logs
server/actions.c            API actions, auction rules, validation and persistence
server/scheduler.c          FIFO advancement, auction timers and timeout settlement
server/transport.c          HTTP/SSE/TCP parsing, framing and output queues
server/main.c               Process setup and poll reactor lifecycle
server/Makefile             macOS CommonCrypto / Linux OpenSSL
client/main.c               Client TCP C/POSIX, giữ token và xử lý framing
tests/integration.py        Kiểm thử HTTP/TCP với dữ liệu tạm
tests/browser.mjs           Kiểm thử GUI, mobile và phản hồi muộn
frontend/src/main.tsx       App state, API calls, routes and shared shell
frontend/src/types.ts       Shared frontend data and action types
frontend/src/utils.ts       Date, money, route and image helpers
frontend/src/components/Art.tsx Image rendering and fallback
frontend/src/components/RoomsOverview.tsx Room list, filters and room cards
frontend/src/components/AppPages.tsx Account, inventory, history, admin and search pages
frontend/src/components/ModalHost.tsx Login, room, item, buy and delete dialogs
frontend/src/components/SignIn.tsx  Signed-out screen
frontend/src/styles/base.css        Reset, typography, colors and layout tokens
frontend/src/styles/components.css  Shared buttons, cards, forms and dialogs
frontend/src/styles/screens.css     Page-specific layout and visual states
frontend/src/style.css              Imports the stylesheet modules
frontend/src/responsive.css         Breakpoints and reduced-motion rules
frontend/vite.config.ts     Development proxy đến backend C
frontend/nginx.conf         Production proxy/SSE trong Docker
start.sh                    Chạy và dọn hai tiến trình
```

## Phạm vi và giới hạn

Ứng dụng phục vụ học tập/demo, **chưa phải sàn thương mại có thanh toán**. Có mua ngay và kết quả thắng nhưng không thu tiền, giao nhận hoặc xác thực hàng hóa. Không tích hợp TLS trong C; khi triển khai ngoài mạng tin cậy cần reverse proxy HTTPS và TLS tunnel cho TCP. Token SSE nằm trong query vì EventSource không hỗ trợ custom authorization header; tránh ghi query ở proxy, không nhúng tài nguyên ngoài khi đang hiển thị token. Giao diện không hiển thị hoặc chèn token vào HTML.

Reactor tối đa 256 socket, JSON đầu vào 64 KiB, HTTP header 8 KiB, output chờ tối đa 1 MiB mỗi socket; idle không-SSE 60s, SSE heartbeat 15s. Giới hạn 256 tính theo số socket. SQLite và PBKDF2 chạy đồng bộ trong event loop nên có thể gây trễ khi tải đăng nhập/truy vấn lớn; chưa có worker pool, rate limiting hay chống DDoS. Timer dùng epoch giây để lưu/khôi phục sau restart; thay đổi đồng hồ hệ điều hành có thể ảnh hưởng thời gian. Lịch sử/người dùng/phòng chưa phân trang.

Không có WebSocket/UDP: TCP tin cậy, HTTP request-response và SSE push phù hợp bài toán này. Cổng TCP demo trả response theo thứ tự request; chỉ SSE đẩy sự kiện bất đồng bộ, CLI tự gọi `room` để lấy giá mới.

## Ảnh minh họa vật phẩm

Ảnh WebP nằm trong `frontend/public/items/` và được phục vụ cùng website. Mỗi vật phẩm lưu khóa ảnh trong cột `image_key` của SQLite. Quản trị viên có thể chọn ảnh khi đăng bán hoặc đổi ảnh của vật phẩm đang chờ. Ảnh dùng để minh họa, một số ảnh đại diện cho nhóm sản phẩm.

Nguồn, tác giả và giấy phép được ghi tại `frontend/public/items/credits.html` và `credits.json`. Khi nâng cấp, chạy `scripts/seed-item-images.py` để bổ sung ảnh cho dữ liệu còn trống. Script giữ nguyên ảnh đã chọn.
