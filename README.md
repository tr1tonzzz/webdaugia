# Đấu giá — Đấu giá trực tuyến

Đồ án **Lập trình mạng HUST**: backend và toàn bộ giao tiếp mạng bằng **C/POSIX socket**, frontend **React + TypeScript**. Server tự cài HTTP, SSE và giao thức TCP có framing; không dùng Node.js, Express hay Python làm backend. Python chỉ dùng cho client minh họa, seed và kiểm thử.

## Chạy nhanh (macOS / Linux)

Yêu cầu: C compiler, `make`, SQLite ≥ 3.38 (JSON functions), Node.js ≥ 20.19, npm và Python 3.

```bash
# Ubuntu / Debian: cài thư viện để build C
sudo apt-get install build-essential libsqlite3-dev libssl-dev python3 nodejs npm
# Chọn bản Node hiện hành phù hợp yêu cầu Vite nếu Node trong apt quá cũ.

# macOS: cài Command Line Tools nếu chưa có; SQLite/CommonCrypto dùng từ SDK.
xcode-select --install

# Tại thư mục project:
./start.sh --demo
```

Mở **http://localhost:5174**. Cổng 5174 được chọn để tránh các ứng dụng khác thường dùng 5173. Script tự build C, cài dependency frontend nếu thiếu và khởi chạy hai tiến trình. `Ctrl+C` dừng cả hai.

`--demo` tạo **3 phòng, 7 vật phẩm, 3 tài khoản** qua API thật. Nếu database đã có phòng, seed sẽ bỏ qua. Không xóa hoặc reset dữ liệu. Các phiên demo chưa tự bắt đầu: đăng nhập `admin`, vào phòng máy ảnh, bấm **Bắt đầu** ở hàng đợi.

| Tài khoản | Mật khẩu demo | Vai trò |
|---|---|---|
| `admin` | `Demo@12345` | Admin duy nhất; quản lý cả ba phòng |
| `minhanh` | `Demo@12345` | Người đặt giá ở phòng máy ảnh |
| `hoangnam` | `Demo@12345` | Người đặt giá ở phòng âm thanh |

Dùng hai trình duyệt hoặc hai phiên riêng để demo nhiều người. Token lưu trong `sessionStorage`, nên các tab có thể dùng tài khoản khác nhau. Thành viên tồn tại theo tài khoản, không phụ thuộc số socket/tab.

### Chạy từng thành phần

```bash
make -C server
# Lần đầu với DB mới: thiết lập admin qua biến môi trường.
# Với DB cũ: chỉ định username có sẵn, không cần đổi mật khẩu.
AUCTION_ADMIN_USERNAME=admin AUCTION_ADMIN_PASSWORD='ChangeThisPassword' ./server/auction-server 8080 9090 auction.db
# Terminal khác:
npm --prefix frontend ci
npm run dev
# Terminal khác, tùy chọn:
python3 tools/seed_demo.py
python3 tools/tcp_client.py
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
AUCTION_ADMIN_PASSWORD='ChangeThisPassword' docker compose up --build
# React + nginx: http://localhost:5174
# TCP: localhost:9090
# Dừng nhưng giữ dữ liệu:
docker compose down
```

Docker volume `auction-data` lưu DB. nginx proxy API và tắt buffering SSE. Để seed Docker, mở tạm API bằng port mapping loopback `127.0.0.1:8080:8080` cho backend rồi chạy `python3 tools/seed_demo.py`; hoặc đăng nhập admin để tạo phòng/vật phẩm trong giao diện. Không cần seed để ứng dụng hoạt động. Cấu hình Docker được cung cấp nhưng chưa được chạy kiểm chứng nếu máy không có Docker.

## Đáp ứng yêu cầu đề bài

| Tiêu chí | Cách hiện thực / chỗ demo |
|---|---|
| Xử lý truyền dòng | TCP 4-byte length prefix; buffer tích lũy, xử lý bản tin thiếu/gộp; HTTP đợi đủ header + Content-Length |
| Cơ chế I/O socket server | `socket/bind/listen/accept`, `O_NONBLOCK`, `poll`, `recv/send`, kiểm EAGAIN, send offset, giới hạn output queue |
| Đăng ký / quản lý tài khoản | Tên duy nhất không phân biệt hoa thường; cập nhật tên hiển thị; PBKDF2-HMAC-SHA256 + salt riêng |
| Đăng nhập / quản lý phiên | Token ngẫu nhiên 256 bit; hết hạn 24h; logout thu hồi đúng token |
| Kiểm soát quyền phòng | Phòng công khai/riêng tư có mật khẩu; chỉ admin điều khiển hàng đợi; API kiểm tra thành viên |
| Tạo / liệt kê phòng | Danh sách cập nhật realtime, lọc phòng đang chạy, đang tham gia, riêng tư |
| Tạo vật phẩm | Tên, mô tả, danh mục, giá đầu, mua ngay, thời lượng, lịch sớm nhất được lên sàn |
| Xóa vật phẩm | Chỉ admin; chỉ khi còn `queued` |
| Tham gia phòng | Một `users.room_id` nên mỗi tài khoản chỉ ở một phòng; phải rời trước khi đổi phòng |
| Đặt giá (tố giá) | Server bắt buộc giá ≥ giá hiện tại + 10.000đ, thấp hơn giá mua ngay; cấm tự mua/đặt giá món mình |
| Mua trực tiếp | Chỉ vật phẩm live, còn hạn; chốt đúng giá mua ngay; cập nhật thắng và tự chuyển hàng đợi |
| Ghi log | SQLite `logs` + stdout; Màn Nhật ký hoạt động xem lịch sử thao tác của mình và các phòng mình sở hữu |
| Báo gần hết giờ + gia hạn | Tick server ghi `ENDING_SOON`, đẩy SSE refresh; giá hợp lệ trong ≤30s cuối đặt `ends_at=now+30` |
| Giao diện đồ họa | React responsive: khám phá, phòng trực tiếp, tìm kiếm, lịch sử, tài khoản, nhật ký hoạt động |
| Nâng cao | Phòng mật khẩu, lịch hẹn, hàng đợi tự động, SSE, tìm theo thời gian, thống kê, lưu DB, client TCP độc lập |

Đây là bảng đối chiếu tính năng, không cam kết điểm chấm của giảng viên.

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
12. Không tự đăng ký người dùng demo lúc server chạy. Seed là thao tác riêng, có lựa chọn.

## Cấu trúc project

```text
server/main.c               C: DB/auth → auction engine → protocol → poll reactor
server/Makefile             macOS CommonCrypto / Linux OpenSSL
frontend/src/main.tsx       React, gọi API, EventSource, các màn hình và form
frontend/src/style.css      Responsive, màu sắc, bố cục
frontend/vite.config.ts     Development proxy đến backend C
frontend/nginx.conf         Production proxy/SSE trong Docker
start.sh                    Chạy và dọn hai tiến trình
/tools/tcp_client.py        Client TCP demo, không phải backend
/tools/seed_demo.py         Dữ liệu demo qua API
/tests/integration.py       Test tích hợp server thật, DB/cổng tạm
/docs/PROTOCOL.md           Giao thức, lệnh và ví dụ framing
/docs/ARCHITECTURE.md       Reactor, mô hình dữ liệu, tính đồng thời
/docs/DEFENSE.md            Kịch bản demo / câu hỏi bảo vệ
```

## Kiểm thử

```bash
make -C server
npm --prefix frontend ci
npm run build
npm test
```

11 nhóm test thực thi server C thật trên cổng tạm và SQLite trong thư mục tạm; không dùng DB demo:
- Auth, mật khẩu, tên trùng, kiểm quyền, phòng riêng, một phòng/người, logout.
- Đặt giá sai/đúng, tự mua, cảnh báo 30s, reset 30s, buy-now, FIFO, xóa và tạm dừng.
- Hai client đặt cùng giá đồng thời: đúng một lệnh được chấp nhận.
- TCP gửi từng byte, gộp ba frame, JSON lỗi rồi phục hồi, Unicode, frame quá lớn; HTTP phân mảnh.
- SSE mở luồng, nhận refresh, token sai; bảo mật tìm kiếm phòng riêng.
- Hết giờ, lịch hẹn, restart thật, dữ liệu và phiên tồn tại, token hết hạn.
- Parser/giới hạn, Content-Length trùng/âm, Transfer-Encoding không hỗ trợ, peer gửi thiếu không chặn client khác.

Test có điều chỉnh `ends_at` trực tiếp trong **database test riêng** để kiểm tra 30s cuối nhanh; request bid và phần reset vẫn chạy qua C API thật. Không có endpoint thay đổi thời gian trong ứng dụng.

## Phạm vi và giới hạn

Ứng dụng phục vụ học tập/demo, **chưa phải sàn thương mại có thanh toán**. Có mua ngay và kết quả thắng nhưng không thu tiền, giao nhận hoặc xác thực hàng hóa. Không tích hợp TLS trong C; khi triển khai ngoài mạng tin cậy cần reverse proxy HTTPS và TLS tunnel cho TCP. Token SSE nằm trong query vì EventSource không hỗ trợ custom authorization header; tránh ghi query ở proxy, không nhúng tài nguyên ngoài khi đang hiển thị token. Giao diện không hiển thị hoặc chèn token vào HTML.

Reactor tối đa 256 socket, JSON đầu vào 64 KiB, HTTP header 8 KiB, output chờ tối đa 1 MiB mỗi socket; idle không-SSE 60s, SSE heartbeat 15s. Kết quả benchmark localhost có tại `docs/PERFORMANCE.md`; 256 là giới hạn socket, không phải số người dùng GUI. SQLite và PBKDF2 chạy đồng bộ trong event loop nên có thể gây trễ khi tải đăng nhập/truy vấn lớn; chưa có worker pool, rate limiting hay chống DDoS. Timer dùng epoch giây để lưu/khôi phục sau restart; thay đổi đồng hồ hệ điều hành có thể ảnh hưởng thời gian. Lịch sử/người dùng/phòng chưa phân trang.

Không có WebSocket/UDP: TCP tin cậy, HTTP request-response và SSE push phù hợp bài toán này. Cổng TCP demo trả response theo thứ tự request; chỉ SSE đẩy sự kiện bất đồng bộ, CLI tự gọi `room` để lấy giá mới.

## Giao diện ứng dụng

Giao diện chỉ hiển thị chức năng: danh sách/lọc phòng, tìm vật phẩm, tạo/tham gia phòng, đăng bán, hàng đợi, đặt giá/mua ngay, thông báo phòng, lịch sử, nhật ký hoạt động và tài khoản. Các phần giới thiệu, banner quảng bá, chỉ báo cổng/socket và màn giải thích giao thức đã được bỏ khỏi UI. Nhật ký dùng tên hành động tiếng Việt. Nội dung học tập về C, socket, HTTP/SSE, framing TCP, phiên đăng nhập và kiến trúc nằm trong `docs/PROTOCOL.md`, `docs/ARCHITECTURE.md` và `docs/DEFENSE.md`.

## Cập nhật theo nhận xét giảng viên — 27/10/2026

Đã triển khai một admin, hạn mức chỉ trừ khi mua thành công, ràng buộc phòng khi dẫn đầu, mã lỗi nghiệp vụ và đặc tả giao thức đầy đủ. Chạy `./start.sh --demo` để thiết lập `admin` làm admin khi DB chưa có role; với DB mới chỉ chế độ demo dùng mật khẩu `Demo@12345`. Chạy thường hoặc chạy binary lần đầu cần chỉ định `AUCTION_ADMIN_USERNAME`; tài khoản admin mới cần thêm `AUCTION_ADMIN_PASSWORD`. DB đã có admin thì dùng lại admin đó, không tạo thêm hoặc reset password qua biến môi trường.

Server nâng cấp DB cũ trong transaction, giữ tài khoản/phiên/kết quả đã mua; chuyển quản trị phòng và item chưa chốt về admin. Người dùng cũ chưa có hạn mức tự chọn cần vào **Tài khoản → Hạn mức chi tiêu** để điều chỉnh; migration chỉ ghi nhận số tiền đã mua và các giá cũ còn dẫn đầu. Sao lưu DB bằng SQLite backup trước lần chạy nâng cấp nếu cần giữ bản cũ. Các bản PDF/slide xuất trước ngày cập nhật là tài liệu lịch sử; đặc tả hiện hành nằm trong các file Markdown này.

Đo tải trên DB/cổng tạm, không chạm DB demo:

```bash
python3 tools/load_test.py
# Chọn mức tải và số lượt đo dài hơn:
python3 tools/load_test.py --users 30 60 100 120 128 129 --rounds 90 --rate 3 --output /tmp/auction-load-long.json
```

Xem [đặc tả giao thức](docs/PROTOCOL.md), [kết quả đo tải](docs/PERFORMANCE.md) và [đối chiếu nhận xét](docs/nhan-xet-giang-vien.md).
