# QR payOS tại quầy

## Cấu hình

1. Đăng nhập [payOS](https://my.payos.vn/), xác minh tài khoản, kiểm tra hạn mức miễn phí và liên kết ngân hàng nhận tiền. Tạo kênh riêng cho nhà hàng.
2. Lưu ba biến bí mật `PAYOS_CLIENT_ID`, `PAYOS_API_KEY`, `PAYOS_CHECKSUM_KEY` của cùng một kênh trong môi trường chạy backend. Không đưa vào frontend, Git hoặc tài liệu. Giữ nguyên các biến khác. Chạy migration và khởi động lại backend. Khi thiếu biến, giao diện ẩn nút tạo mới.
3. Trong kênh thanh toán, đặt webhook là địa chỉ HTTPS của backend nối với `/api/payment/payos/webhook`. Kiểm tra payOS xác nhận URL thành công. Mẫu xác minh có chữ ký hợp lệ nhưng không thuộc hóa đơn của nhà hàng sẽ không tạo phiếu thu.
4. Dùng tài khoản Admin hoặc thu ngân, mở ca, hoàn tất món và xử lý đơn QR chờ duyệt. Vào **Bàn và thu ngân → Xem lượt phục vụ → Trả chung**. Để trống số tiền thu từng phần, chọn **Tạo QR payOS**. Không dùng mã QR gọi món để nhận tiền.

## Kiểm thử và đối soát

- Chỉ thử chuyển khoản sau khi chủ tài khoản đồng ý. Kiểm tra tên người nhận trong ứng dụng ngân hàng, số tiền và nội dung. Chuyển khoản thật có thể sử dụng lượt giao dịch. Không dùng hóa đơn của khách khác để thử.
- Mã có hạn 10 phút. Khi khách báo đã chuyển, chờ webhook hoặc chọn **Kiểm tra giao dịch**. Chỉ ghi thu khi API payOS xác nhận đúng mã, đúng số tiền và trạng thái PAID. Nếu chưa thấy tiền, không yêu cầu khách trả lần hai.
- Nếu khách chưa chuyển và muốn đổi phương thức, chọn **Hủy mã payOS**. Chỉ thu thủ công sau khi máy chủ xác nhận mã hủy hoặc hết hạn với số tiền đã nhận bằng 0.
- Khi có chênh lệch, dừng thu và đối chiếu mã payOS trong kênh, sao kê và phiếu thu. Trạng thái REVIEW cần người quản lý kiểm tra. Không sửa trạng thái trực tiếp để bỏ qua đối soát.
- Trả bàn riêng sau khi số dư về 0. Các món gọi sau lúc tạo QR không nằm trong phiếu thu cũ. Nếu ca đã đóng, kiểm tra các khoản ngoài ca. Đối chiếu phiếu thu với báo cáo doanh thu và lịch sử payOS.

Tích hợp này chỉ dùng cho số dư chung của lượt phục vụ. Chia tiền từng người và đơn trực tuyến giữ cách thanh toán cũ. Không tự hoàn tiền hoặc tự động mua thêm lượt giao dịch.

## Tài liệu

[SDK Node](https://payos.vn/docs/sdks/back-end/node/) · [Webhook](https://payos.vn/docs/du-lieu-tra-ve/webhook/) · [Hạn mức](https://payos.vn/tong-hop-cac-goi-giao-dich-mien-phi-tren-payos/)
