# Triển khai và chuẩn bị bảo vệ

## 1. Demo trên máy

Cần Python 3, C compiler, Make, SQLite development headers, OpenSSL development headers trên Linux và Node.js 20.19+ hoặc 22.12+.

```bash
python3 scripts/demo.py
```

Script build backend, client C và frontend production, sau đó mở dịch vụ tại **http://127.0.0.1:15174**. TCP CLI dùng cổng **19090**. Terminal in tài khoản admin và hai người mua. Mở cửa sổ riêng tư cho người mua để hai phiên không dùng chung session. Dữ liệu được lưu trong `.local/demo/`, tách biệt với `auction.db`. Ctrl+C dừng các tiến trình. Chạy lại giữ dữ liệu và tài khoản demo.

Nếu cần một bộ demo hoàn toàn mới, dừng script và đổi tên thư mục `.local/demo` để giữ bản cũ trước khi chạy lại. File `credentials.json` chứa mật khẩu demo, không đưa vào Git hoặc chia sẻ công khai.

## 2. Docker Compose

Cần Docker Engine và Docker Compose. Tạo file `.env` từ mẫu và đặt mật khẩu riêng trước lần khởi tạo đầu tiên.

```bash
cp .env.example .env
# Sửa AUCTION_ADMIN_USERNAME và AUCTION_ADMIN_PASSWORD trong .env
docker compose up --build -d --wait
docker compose ps
curl -fsS http://localhost:5174/api/health
```

Mở **http://localhost:5174**. Đăng nhập admin để tạo phòng và đăng vật phẩm. Người mua đăng ký trên giao diện. Cổng TCP chỉ xuất ra loopback tại 9090.

```bash
make -C client
./client/auction-client 127.0.0.1 9090
docker compose logs --tail=100
docker compose down
```

Volume `auction-data` lưu SQLite khi dừng hoặc tạo lại container. Không dùng `down -v` nếu cần giữ dữ liệu. Khi DB đã có admin, thay biến môi trường không đổi mật khẩu admin. Có thể đổi cổng qua `AUCTION_WEB_PORT` và `AUCTION_TCP_PORT` trong `.env`.

## 3. Triển khai trên máy chủ

Dùng cùng Docker Compose trên máy chủ Linux có Docker. Đặt reverse proxy HTTPS trước frontend và cấu hình SSE không buffering, thời gian đọc dài. Giới hạn truy cập cổng TCP 9090 và dùng TLS tunnel nếu mở cho client từ xa. Không đưa mật khẩu vào Git. Cấu hình proxy và tên miền phụ thuộc hạ tầng của nơi triển khai.

Ứng dụng dành cho đồ án và demo. Trước khi phục vụ người dùng công khai cần bổ sung giới hạn tần suất đăng nhập, quản lý bí mật, sao lưu có kiểm thử và đánh giá bảo mật. Log proxy cần loại bỏ query string vì SSE hiện truyền token trong URL. Nginx trong project ghi access log bằng đường dẫn không có query; kiểm tra cả error log và proxy phía trước.

## 4. Kiểm tra trước buổi bảo vệ

```bash
npm test
npm run build
make -C client
```

Mở [kịch bản bảo vệ](DEFENSE.md), [slide](bao-ve.pptx) và [đặc tả giao thức](PROTOCOL.md). Số liệu tải và điều kiện đo nằm trong [PERFORMANCE.md](PERFORMANCE.md) và [kết quả ngày 06/12](load-test-results-20261206.json).

## Demo công khai qua Cloudflare Quick Tunnel

Chạy `./scripts/start-public-demo.sh` khi có Docker và cloudflared. Script dựng một Compose project riêng, tạo mật khẩu ngẫu nhiên trong `.local/public-demo/deploy.env`, nhập phòng demo qua API rồi in URL HTTPS của tunnel. Không công khai file môi trường.

URL thay đổi mỗi lần mở tunnel. Máy phải bật và tiến trình cloudflared phải tiếp tục chạy. Ctrl+C đóng tunnel. Dừng container riêng bằng `docker compose --env-file .local/public-demo/deploy.env -p auction-public-demo stop`. Dữ liệu vẫn nằm trong volume.

Quick Tunnel không hỗ trợ SSE. Giao diện trên tên miền `trycloudflare.com` lấy snapshot mỗi 3 giây. Khi triển khai bằng máy chủ và reverse proxy hỗ trợ SSE, giao diện dùng SSE như bình thường. URL demo công khai cho bất kỳ ai có liên kết, vì vậy chỉ dùng dữ liệu giả và đóng tunnel sau buổi trình bày.

Tài liệu nhà cung cấp [Cloudflare Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/).
