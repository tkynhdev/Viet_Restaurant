# Sao lưu và phục hồi dữ liệu Culinary trên Windows

## Chạy trong PowerShell tại thư mục backend

Dùng Node.js 22, XAMPP tại `C:\xampp\mysql\bin` và MySQL/MariaDB đang chạy. Tài khoản DATABASE_URL trong backend/.env cần đọc được dữ liệu và có quyền tạo, xóa database thử. Công cụ chỉ chạy với cấu hình local 127.0.0.1 cổng 3306, tên restaurant_db. Chọn lúc ít giao dịch và dừng cập nhật ảnh để có ảnh chụp ổn định.

| Lệnh | Kết quả |
| --- | --- |
| `npm run backup:local` | Tạo tệp .vrb sau khi phục hồi thử thành công. |
| `npm run backup:verify` | Đọc bản gần nhất, phục hồi thử và tự dọn bản thử. |
| `npm run backup:restore` | Giữ lại một DB mới restaurant_restore_<mã> cùng bản SQL và uploads ở thư mục Restores. |

Có thể thêm `-- <tên-tệp.vrb>` sau lệnh verify hoặc restore để chọn bản cũ. Chỉ nhập tên tệp trong Backups. Mỗi lần restore tạo đích mới. Ứng dụng vẫn trỏ vào DB cũ.

## Lưu trữ

- Mở `%LOCALAPPDATA%\VietRestaurant` trong File Explorer. Backups chứa tệp AES-256-GCM, Keys chứa recovery-v1.key và Restores chứa bản xuất được giữ lại.
- Sao chép tệp .vrb sang ổ lưu trữ khác. Cất khóa ở nơi riêng có kiểm soát truy cập. Mất khóa sẽ không giải mã được. Không tải khóa, bản SQL hoặc bản sao dữ liệu lên Git hay gửi qua chat.
- Tệp SQL và ảnh sau restore là bản rõ chứa dữ liệu riêng tư. Chỉ giữ trong môi trường kiểm soát. Lịch tự động là tùy chọn. Mặc định giữ tất cả bản cũ.
- Sao lưu bao gồm bảng InnoDB, lịch sử Prisma và tệp trong backend/uploads. Ảnh trên dịch vụ ngoài, mã nguồn, template, .env, quyền MySQL và cấu hình máy chủ cần được lưu riêng. Giới hạn gói JSON trước nén là 128 MiB. Công cụ từ chối view, trigger, routine và event.

## Diễn tập khi mất dữ liệu

1. Chuẩn bị cùng phiên bản XAMPP và mã nguồn. Đặt khóa cũ vào Keys và bản .vrb vào Backups trước khi tạo bản mới. Cấu hình .env local như trên.
2. Chạy verify, sau đó chạy restore. Ghi lại tên DB và thư mục do lệnh in ra.
3. Kiểm tra bản phục hồi trên bản sao ứng dụng cách ly. Dùng tên DB mới trong DATABASE_URL của bản sao và thư mục uploads đã phục hồi. Không chạy seed reset. Kiểm tra đăng nhập, đơn, phiếu thu và ảnh.
4. Chỉ chuyển hệ thống chính sau khi đã đối chiếu và lên phương án giữ các giao dịch phát sinh sau mốc sao lưu. Công cụ không thay thế database hoặc thư mục uploads đang sử dụng.

Mỗi lần kiểm tra so sánh SHA-256 của SQL kết xuất theo khóa chính, số dòng từng bảng, tổng phiếu thu, bản xuất SQL và từng tệp ảnh. Nếu phiên bản máy chủ hoặc mysqldump khác làm thay đổi định dạng SQL, hãy kiểm tra lại trên đúng phiên bản trước khi kết luận mất dữ liệu.

## Giao diện Admin đợt 60

Đăng nhập ADMIN trên máy chạy XAMPP rồi mở http://localhost:5173/admin/backups trong nhóm Kinh doanh. Tính năng tắt trên backend production. Không dùng địa chỉ LAN.

1. **Tạo bản sao lưu** tạo tệp mới sau khi phục hồi thử thành công. Tránh sửa dữ liệu khi tác vụ đang chạy.
2. **Kiểm tra** đọc đúng tệp đã chọn, khôi phục thử và dọn bản tạm. Dùng **Làm mới** để xem lại trạng thái nếu mất kết nối.
3. **Tải về** chỉ tải tệp .vrb mã hóa. Khóa ở riêng trên máy chủ, không trả qua API.
4. **Phục hồi bản riêng** yêu cầu đánh dấu xác nhận. Sau khi thành công, lưu lại tên database và thư mục hiển thị. Bản rõ được giữ lại cho tới khi người quản lý chủ động dọn. Web không tự chuyển sang bản này.

Mỗi tiến trình backend chỉ chạy một tác vụ giao diện tại một thời điểm. Không chạy CLI đồng thời. Kết quả gần nhất trên trang là trạng thái trong bộ nhớ, sau khi khởi động lại có thể tra lịch sử tại Nhật ký nhân viên. Nếu backend bị tắt khi tác vụ đang chạy, kiểm tra thư mục đích và danh sách database trước khi thử lại.

## Đợt 61 — Lịch tự động trên máy local

1. Đăng nhập Admin, chọn Kinh doanh → Sao lưu & phục hồi → Bật sao lưu tự động.
2. Chọn hằng ngày hoặc hằng tuần, chọn thứ nếu cần, đặt giờ Việt Nam rồi bấm Lưu lịch. Xem dòng Lần tới để xác nhận. Tắt công tắc và lưu lại để ngừng chạy.
3. Kiểm tra mục Lần tự động gần nhất và Nhật ký nhân viên. Tải bản mã hóa và cất khóa riêng ở nơi an toàn. Kiểm tra giới hạn lưu giữ ở mục đợt 62.

Mặc định tắt, giờ gợi ý 02:00 UTC+7. Cấu hình nằm ngoài Git tại %LOCALAPPDATA%/VietRestaurant/schedule.json, theo tài khoản Windows chạy backend. Không cần mở trình duyệt. Cần chạy một tiến trình backend và XAMPP. Thời gian kiểm tra khoảng 15 giây. Nếu đang có thao tác sao lưu hoặc phục hồi trong Admin, lịch sẽ chờ. Không chạy CLI đồng thời.

Nếu backend bỏ lỡ nhiều kỳ, chỉ tạo một bản bù khi khởi động lại. Lịch tiến đến kỳ tiếp theo trước khi chạy. Nếu lần sao lưu bị lỗi hoặc bị ngắt, kiểm tra tệp đã tạo rồi sao lưu thủ công khi cần. Lịch không tự chạy lại kỳ đó. Lịch và khóa không nằm trong .vrb. Việc đổi hay tắt lịch không xóa bản đã lưu.

## Đợt 62 — Dung lượng và số bản cần giữ

Vào Admin → Kinh doanh → Sao lưu & phục hồi → Dung lượng & lưu giữ. Dung lượng trống tính trên ổ chứa bản sao của máy chạy backend. Dưới 10% hoặc 2 GiB, trang hiện cảnh báo. Dưới 512 MiB, backend tạm chặn tạo bản sao (kể cả theo lịch), kiểm tra và phục hồi qua Admin. Vẫn tải được tệp. Giải phóng dung lượng rồi chủ động sao lưu lại nếu đã bỏ lỡ một kỳ. Khi không đọc được thông số, kiểm tra ổ đĩa thủ công.

Mặc định giữ tất cả. Muốn giới hạn, tải các bản quan trọng ra ổ khác trước, bật giới hạn, chọn 1–365 bản mới nhất (gợi ý 10), xem danh sách dự kiến và xác nhận. Lưu không xóa ngay. Sau lần tạo qua Admin hoặc lịch có phục hồi thử thành công, hệ thống xóa vĩnh viễn các bản cũ vượt giới hạn trong Backups, kể cả bản thủ công cùng định dạng. CLI không kích hoạt dọn. Khóa và thư mục phục hồi nằm ngoài phạm vi dọn.

Cấu hình độc lập với lịch tại %LOCALAPPDATA%/VietRestaurant/retention.json. Nếu tệp lỗi, tự dọn bị vô hiệu hóa. Tắt giới hạn và lưu để giữ mọi bản từ lúc đó.
