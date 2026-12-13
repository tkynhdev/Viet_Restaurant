# PROJECT CONTEXT - Viet Restaurant

> Tài liệu này lưu lại toàn bộ kiến trúc, luồng hoạt động, các lỗi đã sửa, cấu hình chạy local (XAMPP) và kế hoạch phát triển tiếp để có thể tiếp tục làm việc ngay trong các phiên sau mà không cần quét lại toàn bộ dự án từ đầu.

---

## 1. Tổng quan & Tech Stack
- **Backend**: `Viet_Restaurant/backend` — Node.js (v22.15.1), Express, Prisma (`@prisma/client` + MySQL/MariaDB), Socket.IO, JWT, Bcryptjs, Multer (Cloudinary + fallback local `uploads/`), `@google/generative-ai` (Gemini), VNPAY Sandbox.
- **Frontend**: `Viet_Restaurant/frontend` — React 19, Vite 7, React Bootstrap, React Router DOM v7, Axios, Socket.IO Client, Chart.js, `@google/model-viewer` (AR/3D), Pannellum (VR 360°), `face-api.js` (FaceID chấm công), Firebase Auth (Google Login).
- **Database Models** (`backend/prisma/schema.prisma`):
  - `User` (`id`, `username`, `email`, `password`, `role`: `CUSTOMER`/`STAFF`/`CASHIER`/`CHEF`/`ADMIN`, `faceData` Json)
  - `Menu` (`id`, `name`, `price`, `category`: `DoAn`/`DoUong`, `image`, `isAvailable`, `model3dUrl`)
  - `Table` (`id`, `name`, `capacity`, `status`: `EMPTY`/`OCCUPIED`)
  - `Reservation` (`id`, `name`, `phone`, `date`, `people`, `status`: `PENDING`/`CONFIRMED`/`REJECTED`/`COMPLETED`, `note`, `userId`)
  - `Order` (`id`, `totalPrice`, `paymentStatus`: `UNPAID`/`PAID`/`FAILED`, `orderStatus`: `PENDING`/`CONFIRMED`/`COOKING`/`COMPLETED`/`FAILED`, `paymentMethod`, `userId`, `tableId`, `reservationId`)
  - `OrderItem`, `Payment`, `ChatSession`, `Timekeeping`.

---

## 2. Trạng thái môi trường & Cách chạy với XAMPP

### Đã cài đặt / cấu hình sẵn
- `backend/node_modules` (196 packages) và `frontend/node_modules` (332 packages) đã được cài.
- `backend/.env` đã tạo với cấu hình XAMPP mặc định (`DATABASE_URL="mysql://root:@127.0.0.1:3306/restaurant_db"`), `PORT=5000`, `FRONTEND_URL=http://localhost:5173`, `VNP_RETURN_URL=http://localhost:5173/payment-result`.
  - Lưu ý: điền `GEMINI_API_KEY` thật trong `backend/.env` nếu muốn test Chatbot AI & Dự báo AI không qua fallback.
  - Cloudinary chưa cấu hình sẽ tự fallback lưu ảnh vào `backend/uploads/`.
- `frontend/.env` đã tạo với `VITE_API_URL=http://localhost:5000`.
- Máy có sẵn XAMPP (`C:\xampp\mysql\bin\mysql.exe` — MariaDB 10.4.32).

### Các bước chạy mỗi lần mở máy
1. Mở **XAMPP Control Panel** -> bấm **Start** cho **MySQL** (và **Apache** nếu cần vào phpMyAdmin).
2. *(Chỉ cần chạy lần đầu hoặc khi đổi `schema.prisma`)* Tại `Viet_Restaurant/backend`:
   ```powershell
   npx prisma db push
   npx prisma db seed
   ```
3. Mở 2 terminal:
   - **Backend** (`Viet_Restaurant/backend`): `npm run dev` (chạy ở `http://localhost:5000`)
   - **Frontend** (`Viet_Restaurant/frontend`): `npm run dev` (chạy ở `http://localhost:5173`)

### Tài khoản seed (`backend/prisma/seed.js`, mật khẩu chung: `123456`)
- `admin` (`ADMIN`)
- `thungan1` (`CASHIER`)
- `bep1` (`CHEF`)
- `staff` (`STAFF`)
- `khachhang` (`CUSTOMER`)

---

## 3. Luồng hệ thống theo vai trò & Socket.IO

- **Khách hàng (`HomePage`, `CartPage`, `PaymentResult`, `ProfilePage`, `ChatWidget`)**:
  - Xem menu (`DoAn` / `DoUong`), xem 3D/AR món ăn, xem không gian VR 360° (`VirtualTour`), đặt bàn trực tiếp (`POST /api/reservations`).
  - Chat với Bếp trưởng AI (`/api/ai/chat`), tự động nhận JSON `ADD_TO_CART` để thêm món vào `CartContext`.
  - Đặt hàng & thanh toán (`VietQR`, `VNPAY`, `MOMO`, `CASH`), theo dõi trạng thái đơn và lịch đặt bàn real-time tại `/profile` (máy chủ gán phòng theo JWT).
- **Thu ngân / Quản lý vận hành (`AdminOrderPage`, `TableManagerPage`, `InvoicePage`)**:
  - Tab **Đơn hàng**: nhận đơn real-time (`new_order`, `order_updated`, `force_refetch_orders`), xác nhận thanh toán, xếp bàn trống, đổi trạng thái bếp, in hóa đơn (`/print-invoice/:id`).
  - Tab **Đặt bàn**: nhận lịch đặt bàn mới (`new_reservation`, `reservation_status_updated`), duyệt/từ chối/hoàn tất.
  - Quản lý sơ đồ bàn (`/tables`), nhận cập nhật real-time (`table_status_updated`, `table_deleted`).
- **Đầu bếp (`KitchenPage`)**:
  - Bị điều hướng và giữ trong `/kitchen` bởi `ChefGuard` (trừ `/login` và `/checkin`).
  - Hiển thị đơn `PENDING`/`CONFIRMED`/`PAID`/`COOKING` theo thứ tự ưu tiên `COOKING` rồi FIFO, chuyển trạng thái nấu -> hoàn tất.
- **Nhân viên & Quản trị (`StaffCheckIn`, `AdminTimekeepingPage`, `MenuPage`, `StaffPage`, `DashboardPage`)**:
  - Chấm công FaceID (`face-api.js`) + kiểm tra khoảng cách GPS + kiểm tra biểu cảm cười -> ghi `Timekeeping` (`ON_TIME`/`LATE` sau 8:30) và bắn socket `new_checkin`.
  - Admin xem báo cáo doanh thu, top món, AI dự báo ngày mai (`/api/reports/forecast`), quản lý menu & tạo tài khoản nhân viên.

---

## 4. Các lỗi đã sửa trong phiên làm việc trước
1. **Backend**:
   - `backend/src/app.js`: gộp 2 listener `io.on('connection')` bị trùng; bật static `/uploads`.
   - `backend/src/controllers/orderController.js`: tính lại `totalPrice` và giá từng món từ DB, kiểm tra món tồn tại/`isAvailable`/số lượng > 0; sửa room emit thành `` `user_${updatedOrder.userId}` ``.
   - `backend/src/controllers/paymentController.js`: lấy `finalAmount` từ `order.totalPrice` theo `orderId`, xóa hàm `sortObject` bị lặp, thay `new Buffer.from` bằng `Buffer.from`, sửa room emit thành `` `user_${updatedOrder.userId}` ``.
   - `backend/src/controllers/reservationController.js`: sửa `data: { status: orderStatus }` -> `data: { orderStatus }`, sửa room emit thành `` `user_${updatedReservation.userId}` `` và emit `reservation_status_updated` + `force_refetch_orders`.
   - `backend/src/routes/tableRoutes.js` & `reservationRoutes.js`: chuyển các endpoint vận hành sang `verifyStaff` để `CASHIER` sử dụng được.
   - `backend/config/cloudinary.js`, `backend/src/utils/upload.js`, `backend/src/controllers/menuController.js`: thêm fallback lưu ảnh local (`backend/uploads/`) khi chưa cấu hình Cloudinary thật.
   - `backend/prisma/seed.js`: sửa lỗi encoding tiếng Việt, chuẩn hóa `category` về `DoAn`/`DoUong`, thêm xóa `timekeeping` trước `user`, gắn `model3dUrl` có sẵn từ `frontend/public/models/`.
2. **Docker**:
   - `docker-compose.yml`: sửa `VNP_RETURN_URL` mặc định thành `http://localhost:5173/payment-result`.
3. **Frontend**:
   - `frontend/src/components/ProtectedRoute.jsx`: thực thi đúng kiểm tra `allowedRoles`.
   - `frontend/src/App.jsx`: xóa route `/admin/timekeeping` trùng, bảo vệ `/print-invoice/:id`, bọc `AppContent` đọc `user` theo route change.
   - `frontend/src/pages/AdminOrderPage.jsx`: thêm tab **Đặt bàn** (fetch `/api/reservations`, duyệt/từ chối/hoàn tất, socket real-time), nghe `force_refetch_orders`, cho phép xếp bàn cho đơn chưa có bàn.
   - `frontend/src/pages/HomePage.jsx`: hiện nút Quản lý cho `ADMIN`, `CASHIER`, `CHEF`, `STAFF`.
   - `frontend/src/pages/TableManagerPage.jsx`: lắng nghe `table_deleted` và thêm mới bàn từ `table_status_updated`.
   - `frontend/src/pages/StaffCheckIn.jsx`: kiểm tra `userFaceData` trước khi chấm công, parse regex khoảng cách an toàn.

### Trạng thái kiểm tra
- `node --check` trên 10 file backend đã sửa: **Pass**.
- `npm run build` ở `frontend`: **Pass** (`dist/` build thành công, 779 modules).
- **Đã chạy & đồng bộ DB local (2026-12-05)**: `prisma db push` + `prisma db seed` vào `restaurant_db` trên MySQL XAMPP (`127.0.0.1:3306`) thành công (5 user, 8 bàn, 15 món); kiểm tra API `GET /api/menu` (15) và `GET /api/tables` (8) trả dữ liệu thành công (UI/luồng nghiệp vụ đầy đủ chưa test thủ công trên trình duyệt).

---

## 5. Kế hoạch ban đầu (trạng thái cập nhật tại mục 7)
1. **Đặt món tại bàn bằng QR Code (QR Table Ordering)** — quét QR bàn để gọi thêm món trực tiếp vào bàn.
2. **POS tạo đơn tại quầy cho Thu ngân (`CASHIER`)** — tạo đơn cho khách walk-in, thêm món vào bàn đang dùng, tách/gộp bàn.
3. **Quản lý nhân sự đầy đủ (`StaffPage`) & Check-out chấm công** — danh sách, sửa role, xóa/khóa nhân viên, tính công theo tháng.
4. **Voucher / Mã giảm giá & Đánh giá món ăn (Review/Rating)**.
5. **Mở rộng Chatbot AI đặt bàn trực tiếp qua chat (`BOOK_TABLE` intent)** & **Biểu đồ doanh thu theo ngày + Quản lý tồn kho nguyên liệu**.

---

## 6. Bản đồ File & Route nhanh (Tránh quét lại repo)

### Backend (`backend/src/`)
- **Entry & Middleware**: `app.js` (rate limit: 100/15p chung, 10/1p `/api/ai`, 5/1p `/api/payment`; static `/uploads`; Socket.IO xác thực JWT và tự gán phòng), `middleware/authMiddleware.js` (`verifyToken`, `verifyAdmin`, `verifyStaff` [`ADMIN`/`CASHIER`/`CHEF`/`STAFF`], `optionalVerifyToken`), `utils/upload.js`, `config/cloudinary.js`.
- **API Routes -> Controllers**:
  - `/api/auth` (`authRoutes.js` -> `authController.js`): `POST /login`, `/register`, `/google`, `/change-password` (`verifyToken`), `GET /me` (`verifyToken`), `POST /create-staff` (`verifyAdmin`), `POST /register-face` (`verifyToken`).
  - `/api/menu` (`menuRoutes.js` -> `menuController.js`): `GET /`, `POST /` & `PUT /:id` (`verifyAdmin`, `upload.single('image')`), `DELETE /:id` (`verifyAdmin`).
  - `/api/reservations` (`reservationRoutes.js` -> `reservationController.js`): `POST /` (`optionalVerifyToken`), `GET /mine` (`verifyToken`), `GET /` & `PUT /:id` (`verifyStaff`).
  - `/api/orders` (`orderRoutes.js` -> `orderController.js`): `POST /` (`optionalVerifyToken`), `GET /mine` (`verifyToken`), `GET /`, `PUT /:id`, `PUT /:id/assign-table` (`verifyStaff`).
  - `/api/tables` (`tableRoutes.js` -> `tableController.js`): `GET /`, `POST /` & `DELETE /:id` (`verifyAdmin`), `PUT /:id` (`verifyStaff`).
  - `/api/reports` (`reportRoutes.js` -> `reportController.js`, `forecastController.js`): `GET /revenue`, `/top-dishes`, `/forecast` (`verifyAdmin`).
  - `/api/ai` (`aiRoutes.js` -> `aiController.js`): `POST /chat`.
  - `/api/payment` (`paymentRoutes.js` -> `paymentController.js`): `POST /create_payment_url`, `GET /vnpay_return`.
  - `/api/timekeeping` (`timekeepingRoutes.js` -> `timekeepingController.js`): `POST /` (`verifyToken`), `GET /` (`verifyAdmin`).

### Frontend (`frontend/src/`)
- **Routing & Bảo vệ**: `App.jsx` (`ChefGuard` giữ `CHEF` ở `/kitchen`, `/login`, `/checkin`; fallback `*`: `CHEF`->`/kitchen`, `ADMIN`->`/dashboard`, `CASHIER`/`STAFF`->`/admin/orders`, còn lại->`/`), `components/ProtectedRoute.jsx`.
- **Pages theo Route**:
  - Công khai: `/` (`HomePage`), `/login` (`LoginPage`), `/cart` (`CartPage`), `/payment-result` (`PaymentResult`).
  - Đăng nhập: `/profile` (`ProfilePage`).
  - Vận hành (`ADMIN`/`CASHIER`/`STAFF`): `/admin/orders` (`AdminOrderPage`), `/print-invoice/:id` (`InvoicePage`); `/tables` (`TableManagerPage` — `ADMIN`/`CASHIER`).
  - Bếp (`CHEF`/`ADMIN`): `/kitchen` (`KitchenPage`).
  - Chấm công (`ADMIN`/`STAFF`/`CHEF`/`CASHIER`): `/checkin` (`StaffCheckIn`).
  - Admin (`ADMIN`): `/dashboard` (`DashboardPage`), `/menu` (`MenuPage`), `/admin/staff` (`StaffPage`), `/admin/timekeeping` (`AdminTimekeepingPage`).
- **Components / Context / Assets**: `context/CartContext.jsx`, `components/ChatWidget.jsx` (ẩn khi `CHEF`), `components/MyNavbar.jsx`, `components/VirtualTour.jsx`, `components/Invoice.jsx`, `firebase.js`; `public/models/` (`face-api.js` + `.glb` 3D), `public/images360/` (ảnh VR 360°).

## 7. Bàn giao ngày 08/12/2026

> Đọc mục này trước khi tiếp tục. Phần QR của Phase 1 đã triển khai và kiểm thử trên MariaDB riêng. POS tạo đơn tại quầy đã triển khai và schema đã đồng bộ vào XAMPP.

1. **Schema và lượt phục vụ.** `backend/prisma/schema.prisma` có `TableVisit`, liên kết `Order.tableVisitId` và khóa duy nhất theo lượt và mã gửi đơn. Giá món, giá chi tiết đơn và tổng đơn dùng số nguyên VND. QR cố định của bàn dùng mã HMAC sinh từ ID bàn. Trả bàn sẽ đóng lượt và giữ lịch sử đơn.
2. **API gọi món QR.** Trong `backend/src/routes/tableRoutes.js` và `backend/src/controllers/tableVisitController.js`, nhân viên lấy mã bằng `GET /api/tables/:id/qr-code`. Khách xem menu và gửi món qua `GET` và `POST /api/tables/:id/qr/:code`. Backend kiểm tra lượt đang mở, lấy giá từ DB và phát `new_order` tới phòng nhân viên sau khi tạo đơn. Thu ngân xem tổng đơn qua `GET /api/tables/:id/visit` và kết thúc lượt qua `POST /api/tables/:id/visit/checkout`.
3. **Giao diện.** `TableManagerPage.jsx` có thao tác mở bàn, xem/in QR, tổng hợp hóa đơn và thu tiền. Khách dùng `TableOrderPage.jsx` tại `/table-order/:id/:code` để gọi món và gọi thêm. Nút **Tạo đơn tại quầy (POS)** gọi `POST /api/orders/pos` cho thu ngân và admin, dùng chung logic tính giá và lượt phục vụ.
4. **Kiểm tra.** Đã kiểm tra cú pháp các controller chính, build frontend bằng Vite trong bộ nhớ và chạy kiểm thử tích hợp trên MariaDB riêng. Các ca đạt gồm gửi trùng, gọi thêm, thanh toán, từ chối đơn mới từ lượt đã đóng, giữ lịch sử, tạo đơn online và hai yêu cầu gán cùng bàn. POS đã qua kiểm thử trên DB riêng. Schema XAMPP đã được sao lưu và đồng bộ. Prisma xác nhận schema trùng khớp, số bản ghi của 9 bảng hiện có và tổng giá trước/sau đều khớp. Đã thử POS trên trình duyệt với DB riêng, gồm đơn mang về, đơn tại bàn, màn hình bếp và thu tiền trả bàn. Hoãn kiểm tra quét QR bằng điện thoại thật và in hóa đơn bằng máy in vật lý đến đợt kiểm thử cuối.

**Nền tảng bảo mật đã có từ đợt trước.** Backend xác minh Firebase ID token và lưu `User.firebaseUid`. Socket.IO xác minh JWT khi kết nối và máy chủ tự gán phòng theo tài khoản, vai trò. Cấu hình triển khai và liên kết tài khoản cũ được mô tả trong README.

## 8. Nhân sự và chấm công

1. **Nhân sự.** Admin tạo và xem danh sách nhân viên, đổi vai trò, khóa hoặc mở khóa tài khoản. API DELETE dùng khóa tài khoản để giữ lịch sử. Khi đổi vai trò hoặc trạng thái, phiên HTTP cũ mất hiệu lực và Socket.IO của tài khoản bị ngắt.
2. **Ngày công.** Chấm vào và chấm ra là hai thao tác riêng theo ngày tại Việt Nam. Gửi lặp cùng thao tác trả về bản ghi đã có. Báo cáo tháng hiển thị ngày có mặt, đúng giờ, đi trễ và thiếu giờ ra. Dữ liệu lịch sử vẫn được giữ và các ngày cũ được tổng hợp theo lần chấm vào đầu tiên. Nhận diện khuôn mặt và GPS hiện được kiểm tra ở trình duyệt.
3. **XAMPP và kiểm thử.** Đã sao lưu restaurant_db và thêm cột/chỉ mục. Prisma xác nhận schema khớp, số tài khoản và bản ghi chấm công khớp trước và sau. Đã build frontend, kiểm tra cú pháp backend và kiểm thử chấm công đồng thời, gửi lại, tổng hợp tháng, phân quyền và thu hồi HTTP/Socket.IO trên DB riêng.
4. **Kiểm thử cuối.** Quét QR bằng điện thoại thật và thử in hóa đơn trên máy in vật lý đã được hoãn. Camera và GPS chưa được thử trên thiết bị thật.

## 9. Voucher, đánh giá món và đối soát VNPAY

1. **Voucher cho giỏ online.** Admin quản lý tại /admin/vouchers. POST /api/vouchers/apply tính thử từ giá DB. POST /api/orders kiểm tra lại mã, ghi tăng lượt dùng và tạo đơn trong cùng transaction. Phần trăm làm tròn xuống đến đồng và tiền giảm tối đa bằng tạm tính. Đơn lưu tạm tính, số giảm, mã và tổng thực trả. Lượt voucher được ghi khi tạo đơn thành công; tính năng chưa có hoàn lượt voucher khi hủy đơn.
2. **Đánh giá.** Khách hàng đánh giá hoặc sửa đánh giá trong lịch sử đơn hoàn tất. Mỗi tài khoản có một đánh giá cho mỗi món đủ điều kiện. GET /api/menu trả điểm trung bình và số đánh giá.
3. **VNPAY.** Máy chủ tạo URL cho chủ đơn hoặc khách có token thanh toán của đơn và lấy số tiền từ tổng sau giảm. Đăng ký URL IPN công khai HTTPS trỏ tới /api/payment/vnpay_ipn trong cấu hình merchant. VNP_RETURN_URL tiếp tục trỏ tới trang /payment-result của frontend. Chỉ IPN ghi kết quả vào DB, Return URL đọc trạng thái. Đơn VNPAY chờ đối soát chưa vào bếp và không thể được thu tiền qua thao tác trả bàn. Callback gửi lại chỉ ghi một giao dịch, sai số tiền không ghi thanh toán.
4. **Kiểm thử và XAMPP.** Đã build frontend, kiểm tra cú pháp backend và kiểm thử trên DB riêng. Prisma xác nhận schema restaurant_db đã đồng bộ sau khi sao lưu, số bản ghi các bảng kiểm tra đều khớp. Giao dịch VNPAY thử bằng callback mô phỏng. Còn cần chạy qua cổng sandbox với IPN công khai và xác nhận giao diện voucher, đánh giá trên trình duyệt trong đợt kiểm thử cuối.

## 10. Bàn giao cuối

Xem [PROJECT_CONTEXT_2.md](PROJECT_CONTEXT_2.md) để biết luồng AI đặt bàn, migration, CI và các ca còn chờ kiểm tra.
