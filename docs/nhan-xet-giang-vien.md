# Nhận xét của giảng viên

Nguồn: nhận xét được người dùng ghi lại trong cuộc trò chuyện. Các mục dưới đây giữ nội dung yêu cầu và lựa chọn đã chốt; trạng thái triển khai ngày 27/10/2026 nằm ở cuối ghi chú.

## 1. Xác định quy mô phục vụ và độ trễ

- Kiểm tra tối đa bao nhiêu người dùng có thể hoạt động đồng thời.
- Đo độ trễ trung bình và độ trễ tối đa.
- Dùng kết quả để xác định các giới hạn và hoàn thiện thiết kế giao thức, xử lý truyền dòng.
- Con số 30 người từng đề xuất trước đây chỉ là mục tiêu ban đầu, không phải năng lực đã được kiểm chứng.

Khi đo cần ghi rõ số client đồng thời, loại yêu cầu, tần suất gửi và môi trường chạy. Cần phân biệt số người dùng hoạt động với số kết nối socket. Độ trễ yêu cầu–phản hồi dự kiến tính từ lúc client gửi yêu cầu đến lúc nhận đủ phản hồi; thời gian cập nhật tới những người khác trong phòng nên được ghi nhận riêng.

## 2. Hoàn thiện thiết kế giao thức

Không dừng ở mô tả TCP hoặc ví dụ một lệnh đặt giá. Cần có đặc tả thống nhất giữa client và server, bao gồm:

- Cấu trúc bản tin, cách đóng khung, kiểu dữ liệu, thứ tự byte và giới hạn kích thước.
- Danh sách lệnh, tham số bắt buộc, phản hồi thành công và mã lỗi.
- Các thông báo do server chủ động gửi tới client.
- Trình tự trao đổi, trạng thái phiên và điều kiện được phép thực hiện từng lệnh.
- Quy tắc xác thực, phân quyền admin/người tham gia và kiểm tra hạn mức.
- Xử lý dữ liệu nhận thiếu, nhiều bản tin đến cùng lúc, gửi chưa hết dữ liệu, bản tin sai và ngắt kết nối.
- Quy định giới hạn kết nối, bộ đệm và thời gian chờ phù hợp quy mô đã đo.

## 3. Bổ sung hạn mức chi trả do người dùng tự chọn

- Người dùng tự thiết lập giới hạn số tiền mình có thể chi trả.
- Server không chấp nhận đặt giá hoặc mua ngay vượt hạn mức áp dụng cho người dùng đó.
- GUI hiển thị hạn mức và thông báo lý do khi yêu cầu vượt giới hạn.
- Việc kiểm tra phải thực hiện tại server, không chỉ ở giao diện.

### Phương án hạn mức đơn giản theo lựa chọn mới nhất của người dùng

Người dùng chọn quay lại cơ chế: **chỉ trừ hạn mức khi mua thành công**, không áp dụng cơ chế tạm giữ hoặc cộng tổng cam kết từ nhiều vật phẩm.

- Người dùng thiết lập hạn mức tổng khi tạo tài khoản và có thể điều chỉnh sau đó.
- **Đã sử dụng:** tổng giá trị các vật phẩm đã mua thành công.
- **Hạn mức còn lại = hạn mức tổng − đã sử dụng.**
- Giá đặt hoặc giá mua ngay phải nhỏ hơn hoặc bằng hạn mức còn lại; vượt hạn mức thì server từ chối.
- Đặt giá, đang dẫn đầu hoặc bị vượt giá không làm thay đổi số tiền đã sử dụng.
- Khi thắng đấu giá được chốt mua hoặc mua ngay thành công, server mới ghi nhận giá mua vào đã sử dụng, đúng một lần.
- Khi chốt mua, server kiểm tra lại hạn mức và cập nhật kết quả cùng số tiền đã sử dụng trong một giao dịch dữ liệu.

Ví dụ: hạn mức 1.000.000 đồng, đặt giá 300.000 đồng thì hạn mức còn lại vẫn là 1.000.000 đồng. Nếu mua thành công với giá 300.000 đồng thì còn 700.000 đồng; nếu không mua được thì không trừ gì.

### Quy tắc phòng để phương án đơn giản không tạo cam kết chồng chéo

Đề bài quy định mỗi người chỉ tham gia một phòng tại một thời điểm. Tuy nhiên, đề bài chưa quy định việc rời phòng khi còn giá đang dẫn đầu. Vì vậy các quy tắc sau là **quy tắc thiết kế bổ sung đã áp dụng trong bản cập nhật**, không phải nguyên văn yêu cầu của giảng viên:

- Khi đang dẫn đầu một vật phẩm, không cho tự rời phòng hoặc chuyển sang phòng khác; chỉ cho rời sau khi bị vượt giá hoặc vật phẩm đã chốt kết quả.
- Ràng buộc phòng theo tài khoản, không theo socket. Đăng xuất hoặc mất kết nối không tự xóa lượt giá hay cho phép tài khoản lách sang phòng khác khi vẫn đang dẫn đầu.
- Không cho giảm hạn mức tổng xuống dưới số tiền đã sử dụng; nếu đang dẫn đầu, hạn mức mới còn phải đủ chi trả mức giá đang dẫn đầu.

Những quy tắc bổ sung này giữ cho một tài khoản không tạo các cam kết vượt khả năng chi trả trong khi vẫn chỉ trừ hạn mức sau khi mua thành công. Nếu cho rời phòng khi đang dẫn đầu hoặc cho hạ hạn mức dưới giá đang dẫn đầu, cần thiết kế lại cách xử lý; không coi điều kiện một phòng tự nó đã giải quyết các trường hợp đó.

Đây là hạn mức chi tiêu tự quản lý trong thiết kế, chưa phải số dư ví hay tích hợp thanh toán thực tế. Mã nguồn đã được cập nhật theo cơ chế này; các bản PDF xuất trước ngày 27/10/2026 chưa được tái xuất.

## 4. Chỉ có một admin

- Hệ thống chỉ có một tài khoản mang quyền admin.
- Chỉ admin được đăng bán vật phẩm, tạo phòng và thực hiện các thao tác quản trị theo phạm vi được thống nhất.
- Người dùng thông thường tham gia đấu giá; không có quyền tạo phòng hoặc đăng bán.
- Server phải kiểm tra quyền đối với từng yêu cầu quản trị.
- Những thao tác quản trị khác được thầy ghi bằng dấu “...” cần được liệt kê rõ trong đặc tả quyền.

Điểm thay đổi so với đề xuất cũ: bỏ mô hình mọi tài khoản đều có thể làm người bán/chủ phòng. Sơ đồ vai trò, chức năng, giao thức và phân công cần được cập nhật theo mô hình một admin.

## Thứ tự cập nhật thiết kế

1. Chốt phạm vi hạn mức và danh sách quyền admin/người tham gia.
2. Xây dựng đặc tả giao thức đầy đủ cho các chức năng và quy tắc mới.
3. Thiết kế phép đo số người dùng đồng thời, độ trễ trung bình và tối đa.
4. Cập nhật báo cáo, slide, phân công và mã nguồn theo các quyết định đã thống nhất.

## Đối chiếu triển khai ngày 27/10/2026

| Nhận xét | Đã sửa trong hệ thống | Bằng chứng |
|---|---|---|
| Quy mô và độ trễ | Công cụ đo tải dùng DB/cổng tạm, ghi user và socket riêng, tần suất/lệnh/môi trường, mean/p95/max, phản hồi và SSE riêng; thử cả mức vượt giới hạn. | `tools/load_test.py`, `docs/PERFORMANCE.md`, `docs/load-test-results.json` |
| Giao thức đầy đủ | Đặc tả framing, kiểu/giới hạn, mọi lệnh và quyền, phiên/trạng thái, mã lỗi, SSE, partial I/O, ngắt kết nối và giới hạn tài nguyên. Server bổ sung mã lỗi ổn định và kiểm kiểu/khóa trùng. | `docs/PROTOCOL.md`, `server/main.c`, test stream/parser |
| Hạn mức tự chọn | Bắt buộc chọn khi đăng ký, đổi ở Tài khoản; chỉ món sold tính đã dùng. Server kiểm bid/buy và kiểm lại khi chốt; giao dịch dữ liệu bảo đảm đúng một lần. | `server/main.c`, GUI tài khoản/sàn, test 08–10 |
| Ràng buộc một phòng | Chặn leave khi dẫn đầu, không lách qua logout/đổi socket; chặn giảm hạn mức dưới đã dùng + giá dẫn đầu; bị vượt giá/chốt xong mới rời được. | HTTP/TCP, test 08, kiểm tra browser |
| Một admin | Operator thiết lập duy nhất trước khi mở server; unique index; chỉ admin tạo phòng, đăng/xóa món queued, bắt đầu/tạm dừng hàng đợi và quản trị phòng. Participant chỉ tham gia; admin không mua/bid. | Server kiểm từng action, GUI theo role, test 01/08/11 |
| Cập nhật tài liệu và dữ liệu | Đã sửa README, kiến trúc, giao thức, kịch bản bảo vệ, phân công và hướng dẫn migration. DB cũ được nâng cấp giữ tài khoản/phiên/kết quả, chuyển quyền quản trị về admin. | `docs/ARCHITECTURE.md`, `docs/DEFENSE.md`, `docs/phan-cong-nhom-6.md`, test migration |

11 nhóm integration test chạy server C thật với dữ liệu tạm. Frontend đã build và kiểm tra trên trình duyệt: sửa hạn mức, chặn mua vượt hạn mức, bid chưa trừ tiền, khóa rời phòng khi dẫn đầu, mua thành công mới tăng đã dùng. Ảnh `docs/kiem-tra-han-muc.png` là dữ liệu thử riêng, không phải trạng thái DB demo hiện tại.

Các PDF/slide đã xuất trước đây chưa được tái xuất trong đợt sửa hệ thống này; dùng các tài liệu Markdown trên làm đặc tả hiện hành. Kết quả tải là phép đo trên localhost với điều kiện cụ thể, không biến giới hạn 256 socket thành cam kết 256 người dùng GUI.
