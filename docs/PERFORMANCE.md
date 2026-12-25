# Đo số người dùng đồng thời và độ trễ

**Lần đo mới 06/12/2026:** [báo cáo](AUDIT-20261206.md), [JSON](load-test-results-20261206.json). Bảng bên dưới là lần đo lịch sử 27/10/2026 (30 lượt/client); lần mới có 12 lượt/client nên cần đọc đúng điều kiện khi so sánh.

Ngày đo: **27/10/2026**. Dữ liệu gốc: [load-test-results.json](load-test-results.json). Công cụ tái lập: `tools/load_test.py`.

## Điều kiện đo

- Máy: Apple M1, 8 CPU logic, 8 GiB RAM; macOS-26.6.2-arm64-arm-64bit-Mach-O.
- Server: C/POSIX, Apple clang version 17.0.0 (clang-1700.0.13.5), tối ưu `-O2`, SQLite **3.51.0** thực tế của server, CommonCrypto; Python 3.14.7 tạo tải.
- Loopback `127.0.0.1`, client tải và server cùng máy, không qua Vite/nginx/Internet. DB và cổng tạm, không dùng dữ liệu demo.
- Dataset: 130 tài khoản gồm admin, 1 phòng, 1 item live; toàn bộ participant là thành viên phòng, chỉ số người ở từng mức mới giữ kết nối và gửi yêu cầu. Tài khoản/phiên/thành viên chuẩn bị qua API thật trước đo.
- Mỗi người giữ **1 SSE** và gửi HTTP snapshot tuần tự, nhịp mục tiêu **3 request/giây/người**, luân phiên `rooms`, `me`, `room`; **30 lượt/người** mỗi mức, khoảng 9,7 giây từ lượt đầu đến lượt cuối. Tốc độ thực đo trong JSON (khoảng đo không gồm khoảng nghỉ sau lượt cuối).
- Trước mỗi mức: đồng thời giữ thêm 1 HTTP gửi thiếu body/người trong 250ms rồi hoàn tất từng request. Đây là phép thử **2 socket/người** có chủ đích, kiểm tra giới hạn kết nối độc lập với tốc độ xử lý nhanh.
- Sau tải snapshot: gửi 1 bid thật; đo riêng thời gian nhận **đủ sự kiện SSE refresh** ở từng người. Không tính vào khoảng tải snapshot; chưa phải đo độ trễ hiển thị cuối trên GUI (còn debounce100ms và tải lại dữ liệu).
- Độ trễ HTTP dùng đồng hồ đơn điệu, từ trước lúc gửi request đến khi nhận/đọc đủ JSON. Mean/p95/max chỉ tính request thành công; số lỗi được ghi riêng. Đạt khi không có lỗi giữ kết nối, request hoặc nhận SSE. Chưa áp dụng ngưỡng SLA về độ trễ.

## Kết quả HTTP request–response

| Người dùng hoạt động | Socket cần ở đỉnh | Số phản hồi | Trung bình (ms) | p95 (ms) | Tối đa (ms) | Lỗi request | Lỗi giữ socket |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 10 | 20 | 300 | 3.625 | 7.100 | 23.725 | 0 | 0 |
| 30 | 60 | 900 | 5.370 | 9.363 | 13.098 | 0 | 0 |
| 60 | 120 | 1800 | 10.812 | 22.471 | 30.012 | 0 | 0 |
| 100 | 200 | 3000 | 16.570 | 31.009 | 45.054 | 0 | 0 |
| 120 | 240 | 3600 | 19.702 | 40.740 | 61.201 | 0 | 0 |
| 128 | 256 | 3840 | 20.972 | 40.847 | 72.773 | 0 | 0 |
| 129 | 258 | 3870 | 21.357 | 39.770 | 53.708 | 0 | 2 |

## Thời gian cập nhật tới người trong phòng qua SSE

Mỗi mức có một lần bid và một mẫu nhận refresh/người; cỡ mẫu SSE còn nhỏ. Đây là thời gian từ bắt đầu gửi bid tới lúc từng client đọc hết sự kiện, gồm xử lý bid/broadcast và lập lịch client tải. Không gộp các số này vào HTTP trung bình.

| Người nhận SSE | Số mẫu | Trung bình (ms) | p95 (ms) | Tối đa (ms) | Lỗi |
|---:|---:|---:|---:|---:|---:|
| 10 | 10 | 1.917 | 2.042 | 2.042 | 0 |
| 30 | 30 | 2.142 | 2.340 | 2.350 | 0 |
| 60 | 60 | 3.366 | 3.807 | 3.861 | 0 |
| 100 | 100 | 5.774 | 7.439 | 7.522 | 0 |
| 120 | 120 | 4.663 | 5.479 | 5.534 | 0 |
| 128 | 128 | 6.835 | 7.828 | 7.933 | 0 |
| 129 | 129 | 4.615 | 5.380 | 5.454 | 0 |

## Diễn giải và giới hạn thiết kế

**128 là mức cao nhất vượt qua toàn bộ bài thử này**, tương ứng 256 socket đồng thời. Ở 129 người, pha giữ đồng thời cần 258 socket và có 2 kết nối bị từ chối; pha request thông thường vẫn có thể chạy vì các socket HTTP được giải phóng nhanh. Điều này chứng minh vì sao không thể suy ra khả năng phục vụ GUI chỉ từ số tài khoản hoặc từ các request trả nhanh.

Giữ cấu hình 256 socket, JSON64 KiB, header8 KiB, pending output1 MiB/socket, idle60s và heartbeat15s. Benchmark đã kiểm tra ranh giới socket và phản hồi bình thường; chưa chứng minh các giới hạn buffer/timeout là tối ưu ở mọi tải. Bộ test stream riêng kiểm tra dữ liệu thiếu/gộp, frame quá lớn, HTTP sai và một peer gửi thiếu không chặn người khác. Mean/max thay đổi giữa các lượt chạy; không coi số đo một máy là đặc tính bất biến.

Để demo có dư địa cho thao tác ghi, snapshot chồng nhau, thêm tab và client quản trị, chọn **tối đa 100 người dùng hoạt động làm quy mô demo ban đầu**: 2 socket/người là200, còn56 slot. Đây là lựa chọn thiết kế có dự phòng từ phép đo, chưa phải kết quả kiểm thử đầy đủ với100 trình duyệt thật. Mục tiêu30 người trước đây đã có mức đo riêng ở trên.

Không kết luận năng lực tối đa tuyệt đối hoặc SLA production. Chưa đo đăng ký/login đồng thời (PBKDF2 đồng bộ có thể giữ event loop), tranh chấp bid dày đặc, nhiều phòng, lịch sử lớn, output backlog với peer đọc chậm, LAN/Internet, proxy, trình duyệt thật ở mức tải cao hoặc soak test dài. Các lần chạy snapshot/SSE ngắn và dataset nhỏ chỉ xác nhận điều kiện đã mô tả.

## Tái lập

```bash
python3 tools/load_test.py
# Đo dài hơn mà không ghi đè kết quả đã lưu:
python3 tools/load_test.py --users 30 60 100 120 128 129 --rounds 90 --rate 3 --output /tmp/auction-load-long.json
```

Công cụ tự build và khởi chạy server C với DB/cổng tạm, kết thúc thì dừng server. Cần quyền mở cổng localhost. Không chạy nhiều phép đo nặng đồng thời nếu muốn so sánh kết quả.
