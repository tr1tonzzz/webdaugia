# Ôn bảo vệ theo phân công — Phạm Hải Nam

Tài liệu này chỉ tập trung vào các phần Nam trực tiếp trình bày: quản lý phòng, quản lý vật phẩm, hàng đợi FIFO, đặt giá, mua ngay và cảnh báo/gia hạn 30 giây. Mục tiêu là giải thích được luồng và quyết định kỹ thuật, không học thuộc từng dòng code.

## 1. Phạm vi Nam nhận

Theo bảng phân công, Nam trực tiếp phụ trách **mục 6, 7, 8, 9, 11, 12, 14**. Nam cũng phụ trách giao diện chung, màn hình phòng, vật phẩm, đấu giá và logic hàng đợi. Việc xóa phòng được bổ sung vào phần quản lý phòng ở code hiện tại, nên Nam trình bày thêm flow này.

| Phần | Nam cần làm được khi bảo vệ |
|---|---|
| **6. Tạo phòng** | Demo tạo phòng; giải thích lưu phòng và quyền admin |
| **7. Liệt kê phòng** | Demo xem/lọc phòng và trạng thái phòng |
| **8. Tạo vật phẩm** | Tạo item với giá, thời lượng, lịch sớm nhất và ảnh; giải thích item vào queued |
| **9. Xóa vật phẩm** | Xóa item queued; giải thích vì sao không xóa item đã bắt đầu/kết thúc |
| **11. Đặt giá** | Đặt giá hợp lệ; trình bày bước giá và các điều kiện server kiểm |
| **12. Mua ngay** | Chốt theo giá mua ngay lưu trong DB và quan sát món kế tiếp |
| **14. Cảnh báo/gia hạn** | Cho thấy cảnh báo còn 30 giây và giá hợp lệ cuối phiên đưa đồng hồ về 30 giây |
| **Bổ sung: xóa phòng an toàn** | Chỉ ra nút xóa, xác nhận và giải thích server giữ phòng có phiên/kết quả |
| **Giao diện chung và hàng đợi** | Điều khiển FIFO, một item live mỗi phòng, thời điểm sớm nhất được lên sàn |

Hoàng phụ trách socket, framing, `poll()`, tài khoản/phiên, quản lý thành viên, tìm kiếm, thống kê và phần liên quan. Nam vẫn cần biết request của các chức năng mình đi qua HTTP/SSE hay TCP ở mức luồng tổng thể, nhưng không cần trình bày thay phần Hoàng.

### Từ ngữ cần hiểu trước khi học

| Từ | Nói bằng lời thường |
|---|---|
| **Client / trình duyệt** | Màn hình web người dùng đang bấm. Nó gửi yêu cầu và hiển thị câu trả lời. |
| **Admin / participant** | Admin là tài khoản quản trị, tạo phòng và điều khiển hàng đợi. Participant là người tham gia; sau khi vào phòng có thể đăng bán, đặt giá và mua theo quyền của mình. |
| **Server / backend** | Chương trình C ở phía nhận yêu cầu. Nó kiểm tra quyền, giá và thời gian rồi mới ghi kết quả. Trình duyệt không tự quyết ai thắng. |
| **HTTP** | Cách trình duyệt gửi một yêu cầu tới server và nhận câu trả lời. Ví dụ bấm Đặt giá tạo một HTTP request; server trả một response cho biết thành công hay lý do từ chối. |
| **API** | Các lệnh mà giao diện có thể gọi tới server. Trong project, các lệnh dùng chung địa chỉ `POST /api/action`; trường `action` cho biết đó là `bid`, `create_item` hay lệnh khác. |
| **JSON** | Cách viết dữ liệu có cấu trúc bằng cặp tên và giá trị, ví dụ `{"action":"bid","item_id":5,"amount":2010000}`. JSON là định dạng nội dung, không phải mạng hay database. |
| **SSE** | Viết tắt của Server-Sent Events: một kết nối HTTP được giữ mở để server báo tin mới cho trình duyệt. Trong project, server gửi sự kiện `refresh`; trình duyệt hiểu là “dữ liệu vừa đổi, hãy hỏi API lấy trạng thái mới”. SSE chỉ đi từ server tới trình duyệt, còn lệnh bid vẫn đi bằng HTTP POST. |
| **TCP** | Cách chuyển byte tin cậy và đúng thứ tự giữa hai đầu mạng. TCP không biết ranh giới từng JSON; vì vậy client C có thêm 4 byte đầu ghi độ dài JSON. Hoàng phụ trách giải thích sâu framing và socket. |
| **SQLite / database** | Tệp dữ liệu có bảng và dòng. Bảng `rooms` chứa phòng, `items` chứa vật phẩm/phiên, `bids` chứa lượt giá và `logs` chứa hoạt động. |
| **Transaction / commit / rollback** | Một nhóm thao tác được làm như một gói. `commit` nghĩa là lưu cả gói; `rollback` nghĩa là hủy các thay đổi của gói khi có lỗi. Với bid, kiểm giá và ghi giá ở chung transaction để request sau không dùng mãi giá cũ. |
| **FIFO / hàng đợi** | Ai vào hàng trước được xét trước. Ở đây item đăng trước có ID nhỏ hơn nên được xét trước; lịch hẹn chỉ cho biết item sớm nhất lúc nào được phép lên, không cho món sau vượt hàng. |
| **queued / live / sold / unsold** | `queued`: đang chờ; `live`: đang được đấu giá; `sold`: đã bán; `unsold`: phiên đã hết nhưng chưa bán. Đây là các trạng thái item, không phải trạng thái kết nối. |
| **Deadline / `ends_at`** | Mốc giờ server dùng để kết thúc item. Đồng hồ đếm trên web chỉ hiển thị gần đúng; server so deadline của nó khi nhận bid. |
| **Chống bắn tỉa** | Quy tắc tránh việc đặt một giá ở đúng giây cuối khiến người khác không kịp phản hồi. Nếu bid hợp lệ đến trong 30 giây cuối, server đặt lại còn 30 giây. |
| **Role / membership** | Role nói tài khoản là admin hay participant. Membership nói participant đang ở phòng nào. Có quyền tạo phòng không đồng nghĩa đang tham gia phòng. |
| **Audit log / `logs`** | Sổ ghi lại ai làm việc gì, lúc nào và chi tiết nào. Nó giúp đối chiếu thao tác sau demo, nhưng không thay bảng `bids` lưu từng lượt giá. |
| **Snapshot** | Bản chụp dữ liệu hiện tại của phòng: item nào đang live, giá bao nhiêu, còn bao lâu, ai đang dẫn đầu và hàng đợi ra sao. Trình duyệt tải snapshot qua API sau khi nhận SSE. |
| **Proxy / Nginx** | Trạm chuyển tiếp request. Trên Railway, Nginx phục vụ giao diện rồi chuyển `/api/` vào server C nằm cùng container. Nó không thay server kiểm tra luật đấu giá. |

Khi nói trước lớp, hãy nói ý bằng tiếng Việt trước rồi mới dùng từ kỹ thuật. Ví dụ: “Server báo cho các trình duyệt là giá đã đổi; cơ chế báo đó là SSE. Trình duyệt sau đó gọi API lấy lại trạng thái phòng.”

## 2. Chuẩn bị theo đúng cách chấm bảo vệ

Giảng viên sẽ chọn một hoặc vài chức năng trong phần được trình bày. Nam trực tiếp thao tác và giải thích phần mình phụ trách: mục 6, 7, 8, 9, 11, 12, 14, cùng giao diện chung, màn hình phòng/vật phẩm/đấu giá, FIFO và xóa phòng an toàn. Không trình bày thay Hoàng về framing TCP, phiên đăng nhập, tìm kiếm hay thống kê.

Trong mỗi demo, nói theo thứ tự: **người dùng làm gì → web gửi lệnh nào → server kiểm tra điều kiện nào → SQLite lưu trạng thái gì → các màn hình khác biết thay đổi ra sao**. Nói bằng lời thường trước, rồi giải thích thuật ngữ kỹ thuật. Khi thầy yêu cầu mã nguồn, chỉ đúng file và hàm bên dưới; không cần đọc từng dòng.

Chuẩn bị một admin và hai participant ở các cửa sổ/profile trình duyệt riêng. Dùng một phòng test có hai item và thời lượng ngắn; không thử xóa trên dữ liệu có kết quả. Với hành vi khó nhìn bằng UI, dùng DevTools Network để xem request/response và SSE; mở log audit hoặc kiểm thử tương ứng để chứng minh lỗi/quyền. Nếu thầy yêu cầu raw packet, client C/Wireshark chỉ dùng ở môi trường local vì Railway không public cổng TCP của client minh họa.

## 3. Chuẩn bị môi trường demo

### Cách nên dùng khi cần trình bày cả giao diện lẫn TCP local

Chạy từ thư mục project:

```bash
python3 scripts/demo.py
```

Script build và mở bản demo local tại `http://127.0.0.1:15175`; C server nhận HTTP ở `18080` và TCP ở `19090`. Script in tài khoản demo trong terminal; lấy tài khoản từ đó, không chiếu mật khẩu khi trình bày. Database riêng của buổi demo nằm trong `.local/demo/auction.db` và được giữ lại sau khi dừng script. Mở hai cửa sổ trình duyệt riêng: admin và participant. Có thể mở thêm cửa sổ thứ ba cho participant thứ hai.

Nếu chỉ trình bày trên web public, dùng [Railway demo](https://auction-web-production-80051643.up.railway.app). Railway public HTTP/HTTPS và SSE; cổng TCP 9090 không được public. Muốn demo client C hoặc xem raw TCP thì dùng bản local.

### Checklist trước giờ

- Mở sẵn admin và một participant ở hai profile/cửa sổ riêng để membership và session không bị dùng chung.
- Kiểm tra `/api/health`; vào phòng trước, xác nhận có item `live` hoặc chuẩn bị phòng học riêng để chạy chuỗi demo.
- Chuẩn bị một item ngắn 40–60 giây cho phần 30 giây cuối. Đừng dùng phòng có dữ liệu/kết quả cần giữ để thử xóa.
- Mở sẵn `server/actions.c`, `server/scheduler.c`, `server/transport.c`, `frontend/src/main.tsx`, `frontend/src/components/RoomDetail.tsx` và terminal server. Chỉ cần chỉ ra cụm xử lý tương ứng, không đọc từng lệnh.
- Phép đo tải trong tài liệu là phép đo local có ghi ngày; không gọi đó là benchmark Railway.

## 4. Câu giới thiệu phần của Nam

> “Em phụ trách các luồng quản lý phòng và vật phẩm, hàng đợi, đặt giá, mua ngay và xử lý thời gian cuối phiên. Giao diện gửi action qua HTTP tới backend C. Backend kiểm tra điều kiện, cập nhật SQLite trong transaction; SSE báo các trình duyệt tải lại trạng thái. Server mới là nơi quyết định phiên và giá hợp lệ.”

Sau đó chọn demo theo tính năng thầy yêu cầu; không cần trình bày tất cả nếu thầy chỉ định một phần.

## 5. Flow và giải thích từng chức năng

### 5.1 Tạo và xem phòng

**Flow:** admin nhập tên/mô tả và có thể đặt mật khẩu → frontend gửi `create_room` → server kiểm tra role, độ dài và tên trùng → ghi `rooms` → trả ID → danh sách gọi `rooms` để hiển thị phòng.

Phòng mới không tự bắt đầu đấu giá và không có item live. Tạo phòng cũng không làm admin trở thành thành viên. Phòng riêng lưu password hash/salt, không trả password rõ trong danh sách.

**Khi demo:** tạo một phòng học mới hoặc chọn phòng demo đã có. Mở danh sách để chỉ trạng thái phòng và số item. Nếu dùng phòng mới, thêm item trước khi bật hàng đợi.

**Giải thích lựa chọn:** tách `rooms` và `items` để một phòng quản lý được nhiều phiên bán theo hàng đợi. Room mô tả không gian đấu giá; item mang giá, thời lượng và kết quả của từng phiên.

**Kể bằng lời thường:** “Em gõ tên phòng rồi bấm Tạo. Trang web gửi tên đó tới server. Server kiểm tra em đang đăng nhập bằng tài khoản quản trị và tên phòng chưa bị dùng. Nếu hợp lệ, server lưu phòng vào database và trả về mã phòng. Danh sách được tải lại nên phòng mới xuất hiện. Tạo phòng chỉ tạo chỗ tổ chức, chưa tự đưa vật phẩm nào lên đấu.”

**File và vị trí:** `frontend/src/components/ModalHost.tsx` (form tạo phòng), `frontend/src/main.tsx` (`submit()` gửi `create_room`), `server/actions.c` (`action()` xử lý lệnh), `server/storage.c` (schema và truy vấn SQLite). Tất cả đường dẫn tính từ thư mục gốc project.

### 5.2 Xóa phòng có bảo vệ

**Flow:** admin bấm thùng rác → hộp xác nhận → frontend gửi `delete_room(room_id)` → server kiểm tra admin và điều kiện → giải phóng `users.room_id`, xóa item queued rồi xóa room, ghi audit log.

Server cho xóa khi phòng không có item live và không có item nào đã rời trạng thái `queued`. Vì vậy item `sold` hoặc `unsold` khiến phòng được giữ lại để bảo toàn lịch sử. Nếu đang live, server trả `ROOM_AUCTION_ACTIVE`; nếu đã có kết quả, server trả `ROOM_HAS_HISTORY`. Gọi API bằng participant trả `FORBIDDEN`.

Nút giao diện là hỗ trợ thao tác, không phải rào cản bảo mật. Giao diện ẩn nút khi thấy `live` hoặc `sold`, còn server là nguồn quyết định cuối cùng; trường hợp có item `unsold` cũng sẽ bị server từ chối.

**Demo an toàn:** tạo phòng test trống, có thể thêm một item queued, xóa và xác nhận phòng biến mất. Không xóa phòng có dữ liệu đấu giá thật. Nếu cần cho thấy nhánh từ chối, gửi action tới một phòng đã có kết quả và chỉ ra mã lỗi.

**Kể bằng lời thường:** “Admin chọn thùng rác và xác nhận. Server kiểm tra phòng đó có đang đấu giá hoặc đã từng chốt vật phẩm chưa. Nếu có phiên đang diễn ra hoặc có kết quả, server giữ nguyên phòng để lịch sử không mất. Nếu phòng mới chỉ có vật phẩm đang chờ, server gỡ những tài khoản đang ở đó, xóa các vật phẩm chờ rồi xóa phòng. Một participant gọi cùng lệnh vẫn bị từ chối vì không có quyền admin.”

**Mã cần mở:** `admin_only_action()` và nhánh `delete_room` trong `server/actions.c`; nút xóa trong `frontend/src/components/RoomsOverview.tsx`; danh sách action trong `docs/API-THUC-HANH.md`.

### 5.3 Tạo và xóa vật phẩm

**Tạo:** admin chọn phòng để thêm item; participant phải vào phòng rồi mới có thể đăng bán item của mình. Người tạo nhập tên, mô tả, ảnh, giá khởi điểm, giá mua ngay, thời lượng và `scheduled_at` → gửi `create_item` → server kiểm tra người gửi có quyền với phòng và dữ liệu/giá hợp lệ → lưu item cùng `seller_id` với trạng thái `queued`.

**Xóa:** admin gửi `delete_item(item_id)` → server chỉ xóa khi item còn `queued`. Item live, sold hoặc unsold không xóa bằng action này. Việc giới hạn đó tránh làm mất phiên đã bắt đầu hoặc kết quả.

`scheduled_at` là thời điểm sớm nhất item được phép lên sàn, không phải deadline riêng của item. Item đăng trước vẫn đứng trước trong hàng. Nếu item đầu hàng chưa đến lịch, item đứng sau không vượt lên.

**Demo:** thêm hai item vào cuối hàng đợi, xóa item queued nếu cần, rồi bật hàng đợi. Tránh tạo item vào một phòng đang có live khi cần minh họa nó bắt đầu ngay.

**Kể bằng lời thường:** “Admin mở phòng để thêm món, còn người mua muốn bán món của mình thì phải vào phòng trước. Người tạo điền thông tin, giá và thời lượng rồi lưu. Server kiểm tra người đó có quyền đăng trong phòng không, giá có hợp lệ không, rồi thêm món vào cuối danh sách chờ và nhớ ai là người bán. Nếu admin xóa trước khi món bắt đầu, món biến mất khỏi danh sách. Một khi đã lên sàn hoặc có kết quả, lệnh xóa món chờ không còn áp dụng.” Ảnh chọn sẵn được đại diện bằng `image_key` trỏ tới static image; ảnh tải từ máy được gửi dạng data URL và `image_key` lưu trong SQLite. Byte ảnh không được gửi lại ở mỗi lượt bid.

**Mã cần mở:** `create_item`, `delete_item`, `update_item` trong `server/actions.c`; `advance_room()` trong `server/scheduler.c`; form trong `frontend/src/components/ModalHost.tsx` và hàng đợi trong `frontend/src/components/RoomDetail.tsx`.

### 5.4 FIFO và nút Bắt đầu/Tạm dừng

Server chỉ đưa một item live trong mỗi phòng. `start_room` bật cờ chạy và thử đưa item đầu tiên đủ lịch lên sàn. `advance_room()` chọn item `queued` có ID nhỏ nhất. Sau khi item kết thúc, nếu hàng đợi vẫn chạy và lịch đã tới, server chuyển món tiếp theo thành live.

`pause_room` dừng việc tự lấy **món kế tiếp**; nó không đóng băng đồng hồ hay hủy item đang live. Khi bật lại, item đầu hàng đang queued được xét tiếp.

Giờ dự kiến của item sau là ước tính từ vị trí FIFO, thời lượng và tình trạng item trước. Lượt trả giá hợp lệ trong 30 giây cuối có thể kéo dài item trước, nên lịch dự kiến của món sau bị đẩy theo.

**Demo:** thêm hai item, bấm Bắt đầu, quan sát item đầu live; bấm Tạm dừng rồi chờ item hiện tại kết thúc. Món sau phải ở queued. Bật lại và quan sát chuyển tiếp.

**Kể bằng lời thường:** “Bấm Bắt đầu không làm cả danh sách cùng chạy. Server nhìn món đứng đầu. Nếu tới lịch, món đó chuyển sang đang đấu giá và đồng hồ bắt đầu. Khi nó chốt, server xem hàng đợi còn chạy không rồi mới đưa món kế tiếp lên. Bấm Tạm dừng chỉ bảo server đừng tự đưa món tiếp theo; món đang đấu vẫn được chạy tới hết giờ.”

**Mã cần mở:** `advance_room()` và tick trong `server/scheduler.c`; nhánh `start_room`/`pause_room` trong `server/actions.c`; schema/index trong `server/storage.c`.

### 5.5 Đặt giá

**Flow:** participant đã vào đúng phòng gửi `bid(item_id, amount)` → server đọc giá hiện tại và trạng thái từ DB → kiểm thành viên, item live, deadline, bước giá, giá mua ngay và hạn mức → ghi bid/cập nhật người dẫn đầu → commit → SSE báo refresh → các trình duyệt tải snapshot mới.

Giá mới phải tối thiểu `current_price + 10.000 VND`, nhỏ hơn `buy_now`, và không vượt hạn mức còn lại. Server kiểm tra lại dù form có `min`/`max`: HTML chỉ hỗ trợ nhập, không phải biện pháp bảo vệ. Người bán không được tự bid item của mình; admin không được bid.

**Ví dụ:** giá hiện tại 2.000.000đ thì mức thấp nhất là 2.010.000đ. Giá 2.009.999đ bị từ chối. Giá bằng/qua giá mua ngay cũng không đi qua `bid`; người mua dùng nút Mua ngay.

**Tình huống gần đồng thời:** hai client cùng gửi 2.010.000đ. Server bắt đầu transaction ghi trước; request sau đọc giá mới và không còn đạt bước tối thiểu nên bị từ chối. Không dựa vào con số cũ đang nhìn thấy trên trình duyệt.

**Kể bằng lời thường:** “Người mua gõ giá rồi bấm Đặt. Server không tin con số tối thiểu mà trang web đang gợi ý; server tự lấy giá hiện tại trong database và tính lại. Server cũng kiểm người mua có ở phòng đúng không, món còn đang đấu không, giờ đã hết chưa và hạn mức có đủ không. Nếu mọi điều kiện đúng, server ghi lượt giá mới và đổi người dẫn đầu. Nếu một điều kiện sai, server trả lý do và không đổi giá.”

**Mã cần mở:** nhánh `bid` trong `action()` tại `server/actions.c`; truy vấn/ghi SQLite tại `server/storage.c`; form đặt giá tại `frontend/src/components/RoomDetail.tsx`.

### 5.6 Mua ngay

Participant gửi `buy_now(item_id)` khi item live và còn hạn. Server tự lấy giá `buy_now` trong DB, kiểm tra room membership và hạn mức, ghi người mua/giá/kind `buy_now`, chuyển item sang `sold` rồi gọi `advance_room()` nếu hàng đợi đang chạy. Giá không lấy theo một số tiền tùy ý từ trình duyệt.

Mua ngay là chốt kết quả nghiệp vụ trong đồ án; chưa thu tiền, chưa tích hợp ví hoặc giao hàng. Hai yêu cầu mua cùng lúc không thể cùng thắng: request đầu chuyển item khỏi live; request sau bị từ chối vì item không còn live.

**Demo:** participant bấm Mua ngay và xác nhận; admin quan sát item thành sold và món kế tiếp có thể live. Mở lịch sử/kết quả để đối chiếu người thắng và giá chốt.

**Kể bằng lời thường:** “Người mua bấm Mua ngay. Server tự đọc giá mua ngay đã lưu, không nhận giá do trình duyệt tự chọn. Server kiểm tra món còn live, người mua có quyền tham gia và đủ hạn mức. Nếu đúng, server đánh dấu món đã bán, ghi người mua và giá, rồi xem có thể chuyển sang item kế tiếp không.”

**Mã cần mở:** nhánh `buy_now` trong `server/actions.c`; chuyển phiên FIFO trong `server/scheduler.c`.

### 5.7 Cảnh báo 30 giây và chống bắn tỉa

Server lưu `ends_at` theo epoch giây. `tick()` chạy định kỳ xấp xỉ mỗi giây. Khi còn tối đa 30 giây, server ghi event `ENDING_SOON`; SSE báo giao diện refresh để người trong phòng thấy thông báo. `warned` tránh ghi lặp cảnh báo cho cùng item.

Nếu có **bid hợp lệ** khi thời gian còn ≤30 giây, deadline mới đặt thành `server_now + 30`. Đây là đặt lại còn 30 giây, không cộng 30 giây vào deadline cũ. Bid lỗi không thay đổi deadline. Nếu đã quá hạn theo server thì yêu cầu bị từ chối dù đồng hồ trên client chưa kịp cập nhật.

**Demo:** dùng item 40–60 giây. Đợi tới cảnh báo; đặt một giá hợp lệ trong 30 giây cuối và quan sát timer trở lại khoảng 30 giây. Nếu muốn chứng minh bid không hợp lệ không gia hạn, thử số thấp hơn bước giá tối thiểu và quan sát server từ chối.

**Kể bằng lời thường:** “Server tự xem đồng hồ của nó mỗi giây. Khi còn 30 giây, nó ghi nhận sắp hết giờ và báo cho trình duyệt. Nếu người mua kịp đặt một giá hợp lệ trong khoảng đó, server dời giờ kết thúc thành hiện tại cộng 30 giây. Nếu giá sai hoặc yêu cầu đến sau hạn, giờ không được dời. Đồng hồ trên trang chỉ giúp người xem; server quyết định thời điểm thật.”

**Mã cần mở:** `tick()` trong `server/scheduler.c`; nhánh bid trong `server/actions.c`; broadcast/SSE trong `server/transport.c`; timer và thông báo trong `frontend/src/components/RoomDetail.tsx` và `frontend/src/main.tsx`.

## 6. Phần lập trình mạng liên quan trực tiếp

Nam nên nói được đường đi của request mình demo:

```text
Trình duyệt
  ├─ POST /api/action (JSON: action, token, tham số)
  ▼
Nginx/Vite proxy ── HTTP/TCP ──> Backend C: process() → action()
                                      │
                                 SQLite transaction
                                      │ commit
                                      ▼
                                broadcast SSE refresh
                                      │
Các trình duyệt <── GET /api/events ──┘
  └─ nhận refresh rồi gọi rooms/room để lấy snapshot mới
```

- HTTP request/response mang lệnh và kết quả. JSON là định dạng dữ liệu, không phải giao thức vận chuyển.
- SSE là một chiều từ server tới browser. Event `refresh` báo dữ liệu đổi; client tải snapshot qua action API. Nó không tự mang toàn bộ trạng thái đấu giá.
- Web và client C dùng transport khác nhau nhưng đi vào cùng bộ xử lý `action()`, vì vậy kiểm tra giá/role không chỉ nằm trong React.
- Client C dùng TCP với frame `[4 byte độ dài big-endian][N byte JSON]`. TCP là byte stream nên `send()`/`recv()` không bảo đảm mỗi lần tương ứng đúng một JSON. Hoàng trình bày sâu phần framing và socket reactor; Nam chỉ cần giải thích request TCP cũng gọi chung logic nghiệp vụ.
- Trên Railway, nginx nhận cổng `PORT` và proxy về backend C ở loopback 8081. SQLite đặt ở `/data/auction.db` trên volume bền vững. Port TCP CLI 9090 không public ở Railway; dùng bản local nếu cần demo frame.

### Vì sao chọn các giải pháp này?

| Lựa chọn | Lý do trong phần Nam | Giới hạn cần nêu |
|---|---|---|
| HTTP POST + JSON | Form web dễ gọi API, xem request/response trong DevTools | Mỗi request đọc snapshot; JSON không tự bảo đảm dữ liệu hợp lệ |
| SSE | Server cần báo thay đổi một chiều tới nhiều browser; command vẫn dùng HTTP | SSE không phải bidirectional; client phải gọi API lấy snapshot |
| SQLite + transaction | Dữ liệu demo gọn, trạng thái tồn tại qua restart, kiểm/ghi bid trong một transaction | Một C server quản lý DB; không phải kiến trúc nhiều writer/server phân tán |
| FIFO theo ID | Quy tắc đơn giản, item đăng trước được giới thiệu trước | Món đầu chưa đến `scheduled_at` sẽ chặn món sau; không tự sắp lại |
| Reset deadline lên 30s | Lượt bid hợp lệ cuối phiên không bị đóng ngay sau vài giây | Phiên có thể kéo dài nếu liên tục có giá hợp lệ |

## 7. Ngoại lệ Nam cần tập trả lời

| Tình huống | Phản hồi / hành vi | Giải thích ngắn |
|---|---|---|
| Participant gọi action admin | `FORBIDDEN` | Server kiểm role, ẩn nút ở UI không đủ |
| Xóa item đã live/chốt | `ITEM_NOT_QUEUED` | Chỉ gỡ được item đang chờ |
| Xóa phòng đang có item live | `ROOM_AUCTION_ACTIVE` | Không xóa phiên đang diễn ra |
| Xóa phòng đã có sold/unsold | `ROOM_HAS_HISTORY` | Giữ kết quả và liên kết lịch sử |
| Bid không đủ +10.000đ / qua giá mua ngay | `INVALID_BID` | Server đọc current price và buy-now mới nhất |
| Bid sau deadline / item không live | `ITEM_NOT_LIVE` | Thời gian và status server có thẩm quyền |
| Bid khi chưa vào đúng phòng | `NOT_IN_ROOM` | Membership là điều kiện nghiệp vụ |
| Giá vượt hạn mức | `LIMIT_EXCEEDED` | Kiểm tra số tiền còn lại trên server |
| Lịch item đầu hàng chưa đến | Chưa chuyển item nào lên sàn | Không cho item sau vượt FIFO |
| Mất mạng sau thao tác | Tải lại `room`/`history` trước khi thao tác lại | Server có thể đã commit nhưng response chưa tới |

Nếu event không hiện, kiểm tra response của `POST /api/action`, status item, kết nối SSE và snapshot `room`. Terminal server có log audit. DevTools Network cho thấy action request và `events` stream; không chép token thật vào ảnh/chia sẻ.

## 8. Kịch bản demo 6–8 phút của Nam

1. **Phòng:** tạo phòng “Demo hàng đợi”; chỉ ra phòng mới chưa tự bắt đầu.
2. **Item:** thêm hai món với giá, mua ngay và thời lượng; chỉ ra chúng vào queued theo thứ tự đăng.
3. **Hàng đợi:** bấm Bắt đầu; item đầu live. Tạm dừng hàng đợi để chứng minh item live vẫn chạy, rồi bật lại nếu còn thời gian.
4. **Bid:** participant vào phòng và đặt giá hợp lệ. Cho admin thấy cập nhật. Thử một mức thiếu +10.000đ nếu cần chứng minh server từ chối.
5. **Mua ngay:** chốt item đầu; kiểm tra item sold và món tiếp theo được lên nếu FIFO đang chạy.
6. **30 giây:** dùng item ngắn ở phòng demo khác; đợi cảnh báo và đặt giá hợp lệ cuối phiên để quan sát timer reset.
7. **Xóa phòng:** chỉ tạo/xóa phòng test trống hoặc chỉ có item queued. Nói rõ phòng đã live/có kết quả bị giữ lại.
8. **Mã nguồn:** mở đúng nhánh/hàm theo mục 8, nói luồng vào/ra và điều kiện chính, không đọc từng dòng.

Nếu thời gian ngắn, ưu tiên phòng → item/FIFO → bid → mua ngay. Phần anti-sniping cần chuẩn bị item ngắn từ trước để tránh chờ lâu. Không demo xóa trên dữ liệu thật.

### Vị trí file trong bản đã tách

| Nhiệm vụ | File và điểm bắt đầu |
|---|---|
| Giao diện điều phối, routes, API, `submit()` | `frontend/src/main.tsx` — `App()` dòng 27, `navigate()` dòng 274, `submit()` dòng 371 |
| Tạo/sửa phòng và vật phẩm; đăng nhập/mua/xóa dialog | `frontend/src/components/ModalHost.tsx` — `ModalHost()` dòng 25 |
| Danh sách và lọc phòng, thao tác xóa phòng | `frontend/src/components/RoomsOverview.tsx` — `RoomsOverview()` dòng 15 |
| Màn hình live, bid, mua ngay, hàng đợi, thành viên | `frontend/src/components/RoomDetail.tsx` — `RoomDetail()` dòng 19 |
| Trang quản lý vật phẩm và nhật ký phòng | `frontend/src/components/AppPages.tsx` — `AppPages()` dòng 28 |
| API rules cho create/delete room/item, bid, buy-now | `server/actions.c` — `action()` dòng 26 |
| FIFO, timer, chốt hết giờ và cảnh báo | `server/scheduler.c` — `advance_room()` dòng 3, `tick()` dòng 29 |
| Socket/HTTP/TCP/SSE, parse frame và send queue | `server/transport.c` — `process()` dòng 42, `listen_on()` dòng 168 |
| Vòng `poll()`/khởi động tiến trình | `server/main.c` — `main()` dòng 2 |
| Schema, quyền admin, truy vấn và audit | `server/storage.c` — `audit()` dòng 170, `admin_only_action()` dòng 195 |
| Kiểu và interface giữa module C | `server/server.h` |

Số dòng tính từ bản hiện tại; nếu code tiếp tục đổi, dùng `rg -n 'tên_hàm' đường/dẫn/file` để định vị lại.

## 9. Bản đồ mã nguồn theo chức năng

| Cần chỉ ra | File / khu vực |
|---|---|
| Room list, nút xóa, trạng thái | `frontend/src/components/RoomsOverview.tsx` |
| Tạo phòng/item, bid, buy-now | `server/actions.c`, các nhánh trong `action()` |
| Xóa phòng và kiểm role | `admin_only_action()` và nhánh `delete_room` trong `server/actions.c` |
| FIFO và lịch sớm nhất | `advance_room()` trong `server/scheduler.c` |
| Chốt timeout/cảnh báo 30s | `tick()` trong `server/scheduler.c` |
| Snapshot room và lịch sử event | `server/actions.c`; truy vấn lưu trữ trong `server/storage.c` |
| SSE refresh | `broadcast()` và xử lý `/api/events` trong `server/transport.c` |
| Proxy khi deploy | `deploy/railway/nginx.conf.template` và `scripts/railway-entrypoint.sh` |
| API/action/error codes | `docs/API-THUC-HANH.md` và `docs/PROTOCOL.md` |

Không cần mô tả chi tiết từng câu lệnh. Khi được hỏi, bắt đầu từ thao tác, nói request nào đi qua, server kiểm gì, trạng thái nào được ghi, rồi chỉ đúng hàm/nhánh.

## 10. Câu hỏi cá nhân có thể gặp

**Ai quyết định bid hợp lệ?** — Server C. UI giúp nhập số; backend kiểm session, room membership, live/deadline, bước giá, buy-now và hạn mức trước khi commit.

**Hai người gửi cùng một giá gần như cùng lúc?** — C server xử lý request tuần tự trong một reactor. Transaction `BEGIN IMMEDIATE` làm việc đọc/kiểm/ghi nhất quán; request thứ hai thấy giá đã cập nhật nên không đạt bước tối thiểu.

**Vì sao SSE mà không gửi giá trực tiếp trong event?** — Event chỉ báo dữ liệu cần refresh. Client đọc snapshot qua API vốn kiểm quyền; SSE một chiều phù hợp hơn việc cần kênh lệnh hai chiều.

**Vì sao scheduled time của item sau có thể lùi?** — Đó là thời điểm sớm nhất, còn thứ tự vẫn FIFO. Nếu item trước được gia hạn chống bắn tỉa, thời điểm ước tính của món sau dịch theo.

**Mua ngay khác đặt giá thế nào?** — Bid chọn amount nhưng phải hơn giá hiện tại tối thiểu 10.000đ và dưới buy-now. Mua ngay không nhận amount từ client; server đọc buy-now từ DB và chốt sold ngay.

**Khó khăn kỹ thuật trong phần Nam là gì?** — Trình bày đúng việc nhóm đã xử lý: đồng bộ trạng thái ở nhiều trình duyệt, chốt thứ tự hàng đợi, tránh xóa phiên có lịch sử, và không để client tự quyết giá/thời gian. Nêu cách giải quyết bằng kiểm tra server, transaction, state machine và snapshot/SSE. Không nhận mình làm phần của Hoàng.

**Vì sao số liệu 128 client không có nghĩa Railway chịu 128 người?** — Đây là bài đo loopback với cấu hình cụ thể, client giả lập và số socket đã ghi trong báo cáo. Chưa benchmark trên Railway hay trình duyệt thật; không suy rộng thành cam kết cloud.

## 11. Tự kiểm tra trước buổi bảo vệ

- Không nhìn tài liệu, kể lại flow `create_item → queued → live → sold/unsold`.
- Giải thích bằng ví dụ giá 2.000.000đ: giá tối thiểu 2.010.000đ; giá mua ngay là một nhánh chốt riêng.
- Nói rõ `scheduled_at` là thời điểm sớm nhất, không làm item sau vượt FIFO.
- Phân biệt xóa item queued với xóa room trống/chưa có phiên; nêu hai mã lỗi bảo vệ room.
- Giải thích vì sao SSE chỉ báo refresh, còn API trả snapshot.
- Chỉ được nhánh `bid`, `buy_now`, `delete_room` trong `server/actions.c`, rồi `advance_room()` và `tick()` trong `server/scheduler.c` mà không cần đọc từng dòng.
- Dùng DevTools Network hoặc log server để chứng minh thao tác không chỉ là animation ở frontend.
- Nói rõ Railway public HTTP/SSE; TCP client chỉ demo local.

### Tài liệu đi cùng

- [Phân công nhóm](../phan-cong-nhom-6.md)
- [API thực hành](../API-THUC-HANH.md)
- [Đặc tả giao thức](../PROTOCOL.md)
- [Kiến trúc](../ARCHITECTURE.md)
- [Kịch bản trình bày web](../KICH-BAN-THUYET-TRINH-WEB.md)
- [Triển khai Railway/local](../DEPLOY.md)


## Phần vấn đáp cá nhân của Nam

Các câu trả lời nên gắn với phần Nam thật sự phụ trách:

- **Flow đặt giá:** participant đã vào phòng gửi bid; server đọc giá hiện tại, trạng thái, deadline, thành viên và hạn mức; chỉ khi hợp lệ mới ghi `bids`/cập nhật `items` trong transaction; response trả cho người đặt và SSE báo các trình duyệt làm mới snapshot.
- **Vì sao chống bắn tỉa đặt lại thành `now + 30`?** Quy tắc cho người khác cơ hội phản hồi sau một bid hợp lệ cuối phiên. Đây là deadline mới 30 giây, không cộng dồn vào deadline trước; bid sai không thay giờ.
- **Nếu hai bid gần như đồng thời?** Transaction làm cho thao tác kiểm giá và ghi giá nhất quán. Request sau kiểm trên giá đã mới, nên có thể bị từ chối vì chưa đủ bước.
- **Nếu mất mạng sau khi bấm?** Server có thể đã commit mà trình duyệt chưa nhận response; tải lại phòng/lịch sử trước khi bấm lại để tránh hiểu nhầm.
- **Tại sao có cả SSE và HTTP?** HTTP gửi lệnh và trả kết quả theo request; SSE một chiều báo có thay đổi. Trình duyệt sau đó gọi API được kiểm quyền để lấy snapshot đầy đủ.
- **Hàng đợi và `scheduled_at`?** Thứ tự vẫn theo FIFO. `scheduled_at` chỉ là sớm nhất món đầu hàng được lên; item sau không được vượt. Gia hạn item live làm thời điểm dự kiến của item sau lùi.
- **Khó khăn đã giải quyết?** Nêu đúng các vấn đề trong phạm vi Nam: đảm bảo chỉ một item live/phòng, không để item sau vượt FIFO, transaction khi bid, chốt mua ngay nhất quán, timer chống bắn tỉa và giữ lịch sử khi xóa phòng.

Trước khi kết thúc, Nam cần mở được đúng file từ bảng vị trí phía trên, diễn đạt một flow bằng lời thường và nêu ít nhất một trường hợp lỗi. Không tuyên bố Railway chịu được số client từ bài benchmark loopback.
