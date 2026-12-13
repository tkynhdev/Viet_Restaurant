# Bàn giao Viet_Restaurant

## AI đặt bàn

- Chat trả bản nháp gồm tên, số điện thoại, số khách và giờ Việt Nam. Khách có thể sửa thông tin hoặc bấm xác nhận. Yêu cầu thành công hiển thị mã đặt bàn và trạng thái chờ duyệt.
- `POST /api/reservations` chặn giờ trong quá khứ và dùng `requestId` để lần xác nhận gửi lại trả về cùng yêu cầu. Yêu cầu đã xác nhận được lưu với trạng thái `PENDING`.
- Cấu hình `GEMINI_API_KEY` ở backend khi chạy với Gemini. Bộ kiểm thử thay phản hồi Gemini bằng dữ liệu mẫu để kiểm được cả luồng khi không có khóa.

## Migration

- Database XAMPP `restaurant_db` đã có dữ liệu nên được sao lưu và ghi nhận `0_baseline` sau khi đối chiếu schema. Migration `20261209020000_booking_request` đã chạy thành công. Prisma xác nhận schema khớp và các bảng đối chiếu giữ nguyên số bản ghi.
- Database mới hoặc database đã dùng migration chạy `npx prisma migrate deploy` rồi `npx prisma generate` trong thư mục backend. Docker backend cũng chạy `migrate deploy`.
- Với một database cũ khác chưa có lịch sử migration, sao lưu và đối chiếu phiên bản schema trước. Chỉ đánh dấu `0_baseline` khi schema hiện có khớp chính xác baseline. Xem [hướng dẫn Prisma](https://www.prisma.io/docs/orm/v6/prisma-migrate/workflows/baselining). Seed dùng cho database demo cần khởi tạo dữ liệu mẫu.

## CI và kiểm thử

- Workflow `.github/workflows/ci.yml` chạy cú pháp backend, Prisma validate, migrate deploy và test trên MySQL riêng. Frontend chạy ESLint và build. Workflow đã được thêm vào mã nguồn; kết quả tại đây đến từ các lệnh chạy cục bộ.
- Đã chạy cả hai migration trên database XAMPP sạch. Bộ kiểm thử API đạt cho Admin, Nhân viên, Bếp, Thu ngân, Khách hàng và khách vãng lai. Các luồng gồm xác nhận đặt bàn, POS, QR, bếp, voucher, VNPAY IPN mô phỏng, đánh giá và chấm công.
- Đã thử giao diện chatbot trên trình duyệt với Gemini mô phỏng. Xác nhận tạo đúng một yêu cầu chờ duyệt. ESLint và build đều đạt. Vite còn cảnh báo kích thước bundle.

## Chờ kiểm tra ngoài môi trường thử

- Quét QR bằng điện thoại và in hóa đơn bằng máy in vật lý theo yêu cầu hoãn trước đó.
- Camera/GPS chấm công trên thiết bị thật và đăng nhập Google bằng tài khoản thật.
- Giao dịch qua cổng VNPAY sandbox với IPN HTTPS công khai, phản hồi từ Gemini thật, và thao tác voucher/đánh giá trực tiếp trên trình duyệt.
- Theo dõi kết quả workflow trên GitHub sau khi thay đổi được đưa lên repo.
