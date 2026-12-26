# Viet Restaurant — tài liệu bàn giao

Cập nhật 16/12/2026 · Bản local trên nhánh `dev` · [README](README.md) · [Docker](README.docker.md)

## Trạng thái hiện tại

- Làm việc trên `dev`. Các đợt nâng cấp QR, vận hành và giao diện đang ở máy local. Chờ chủ dự án kiểm thử và duyệt trước khi push. Không push vào `main`.
- Tạm hoãn triển khai. Tên miền dự kiến giữ là `dthynh.shop`. Cấu hình online cũ dùng Vercel, Render và Aiven. Lần kiểm tra trước ghi nhận 404 khi mở đường dẫn trực tiếp và 500 ở API. Cần kiểm tra lại bản triển khai và log trước khi kết luận nguyên nhân. Quyền GitHub đã được xác nhận, quyền quản lý các dịch vụ còn chờ xác minh.
- Ưu tiên tiếp theo là thử QR trên điện thoại, kiểm tra VNPAY Sandbox và thống nhất chữ tiếng Việt. Xem [các mục còn mở](#con-mo).

## Kiến trúc và nơi sửa

| Phần | Công nghệ và điểm vào |
| --- | --- |
| Giao diện | React 19, Vite 7, React Router, React Bootstrap, Lucide React, Axios, Socket.IO Client. [App.jsx](frontend/src/App.jsx) khai báo route, phân quyền và tải từng trang khi cần. |
| Máy chủ | Node.js, Express, Socket.IO. [app.js](backend/src/app.js) cấu hình middleware, giới hạn API, route và kết nối thời gian thực. Xem [routes](backend/src/routes), [controllers](backend/src/controllers), [utils](backend/src/utils). |
| Dữ liệu | Prisma với MySQL hoặc MariaDB. [Schema](backend/prisma/schema.prisma) là nguồn đối chiếu model, quan hệ và khóa duy nhất. Tiền tính theo số nguyên VND. |
| Xác thực | JWT, bcryptjs, Firebase Auth. Backend xác minh Firebase ID token và liên kết UID. [authMiddleware.js](backend/src/middleware/authMiddleware.js) kiểm tra phiên và quyền. Socket nhân viên được gán phòng theo tài khoản và vai trò ở máy chủ. |
| Tài nguyên | Ảnh dùng Cloudinary hoặc [uploads](backend/uploads) khi chạy local. Mô hình 3D và nhận diện khuôn mặt ở [models](frontend/public/models). Trang chủ dùng Pannellum cho ảnh 360° và tải model-viewer khi khách chọn xem 3D. |

## Chạy local

1. Bật MySQL trong XAMPP. Database demo là `restaurant_db` tại `127.0.0.1:3306`. Chỉ cần Apache khi dùng phpMyAdmin.
2. Khi cài mới, chạy `npm ci` trong từng thư mục `backend` và `frontend`. Đối chiếu các file `.env.example` với cấu hình riêng của từng môi trường. Giữ khóa và chuỗi kết nối trong `.env`.
3. Kiểm tra `DATABASE_URL` trước khi áp dụng [migration](#migration). Đặt `JWT_SECRET`, giữ `TABLE_QR_SECRET` ổn định để mã QR đã in còn dùng được. Khi thiếu khóa QR, máy chủ dùng khóa JWT.
4. Mở hai terminal, chạy `npm run dev` trong từng thư mục. Backend dùng [cổng 5000](http://localhost:5000/api/menu), frontend dùng [cổng 5173](http://localhost:5173). Đặt `FRONTEND_URL` và `VITE_API_URL` tương ứng.
5. Thử QR trên điện thoại cùng WiFi với máy chạy Vite. [vite.config.js](frontend/vite.config.js) chuyển tiếp API, ảnh và Socket.IO. Nếu máy có nhiều IP, kiểm tra URL hiển thị trước khi in QR. Có thể đặt `VITE_QR_PUBLIC_ORIGIN` thành địa chỉ frontend mà điện thoại truy cập được. Quét bằng 4G cần địa chỉ công khai.

## Migration

XAMPP đã áp dụng 6 migration tính đến `20261216120000_table_service_requests`. Lịch sử gồm baseline, mã chống lặp đặt bàn, hiển thị voucher, chống lặp thanh toán, lịch bàn và yêu cầu phục vụ. Xem [thư mục migration](backend/prisma/migrations).

Với database mới hoặc đã quản lý bằng Prisma Migrate, chạy trong `backend` khi nhận thay đổi schema.

```powershell
npx prisma migrate deploy
npx prisma generate
npx prisma migrate status
```

Với database cũ chưa có lịch sử migration, sao lưu và đối chiếu schema trước. Chỉ đánh dấu `0_baseline` khi cấu trúc khớp baseline. Xem [hướng dẫn Prisma](https://www.prisma.io/docs/orm/v6/prisma-migrate/workflows/baselining).

**Seed demo** xóa và tạo lại dữ liệu trong một transaction, gồm cả yêu cầu phục vụ. Chỉ dùng database demo có thể bỏ. Cần đặt CONFIRM_DEMO_RESET bằng chính xác tên database demo trong phiên chạy seed, sau đó gỡ biến. Không dùng seed để nâng cấp dữ liệu.

## Vai trò và màn hình

| Người dùng | Đường dẫn và chức năng |
| --- | --- |
| Khách vãng lai | `/`, `/login`, `/cart`, `/payment-result`, `/table-order/:id/:code`. Xem món, đặt bàn, đặt hàng, gọi món tại bàn. |
| CUSTOMER | `/profile` theo dõi đơn, lịch đặt và đánh giá món đủ điều kiện. |
| STAFF, CASHIER, ADMIN | `/admin/orders`, `/admin/orders?tab=reservations`, `/print-invoice/:id`. Quản lý đơn, lịch đặt và hóa đơn. |
| CASHIER, ADMIN | `/tables` mở bàn, tạo POS, in QR, duyệt đơn QR đầu tiên, xử lý yêu cầu, thu tiền và in lại hóa đơn. |
| CHEF, ADMIN | `/kitchen` nhận đơn, bắt đầu nấu và hoàn tất chế biến. |
| Nhân sự nội bộ | `/checkin` chấm vào và ra cho STAFF, CASHIER, CHEF, ADMIN. |
| ADMIN | `/dashboard`, `/menu`, `/admin/vouchers`, `/admin/staff`, `/admin/timekeeping`. Báo cáo, thực đơn, ưu đãi, tài khoản và công tháng. |

## Quy trình phục vụ

### Đặt bàn và đón khách

- [ChatWidget](frontend/src/components/ChatWidget.jsx) cho khách sửa và xác nhận bản nháp do Gemini tạo, gồm tên, số điện thoại, số người và thời gian Việt Nam. `POST /api/reservations` từ chối giờ đã qua, dùng `requestId` chống gửi lặp và tạo trạng thái `PENDING`.
- [AdminOrderPage](frontend/src/pages/AdminOrderPage.jsx) lọc ngày, tìm kiếm sau 350 ms và phân trang 20 dòng. Nhân viên duyệt rồi chọn bàn đủ ghế, thời lượng 60, 90, 120 hoặc 180 phút, mặc định 90 phút.
- [reservationController](backend/src/controllers/reservationController.js) kiểm tra trùng lịch khi lưu. Hai khung giờ có thể nối tiếp nhau. “Khách đã đến” mở lượt tối đa 30 phút trước giờ đặt, kiểm tra bàn thực tế và gắn đơn đặt trước. Bấm lại cùng bàn dùng lượt đã mở.
- [tableVisits](backend/src/utils/tableVisits.js) kiểm tra khi mở bàn cho khách vãng lai, kể cả qua POS. Bàn có lịch xác nhận chưa nhận khách đang trong giờ giữ chỗ hoặc bắt đầu trong 90 phút tới sẽ bị chặn. Đây là các mốc nghiệp vụ đang dùng trên bản local.

### QR, POS và bếp

- [TableManagerPage](frontend/src/pages/TableManagerPage.jsx) hiển thị QR cố định theo bàn và danh sách đơn QR chờ duyệt. [TableOrderPage](frontend/src/pages/TableOrderPage.jsx) cho khách tìm món, lọc đồ ăn hoặc đồ uống và xem giỏ cố định.
- Khách dùng `POST /api/tables/:id/qr/:code/join` để nhận token gắn với một trình duyệt và lượt phục vụ (`TableVisit`). Đơn đầu tiên từ mỗi trình duyệt chờ thu ngân duyệt. Duyệt xong, đơn vào bếp và trình duyệt đó gửi các đơn tiếp theo trực tiếp trong cùng lượt. Khi xem đơn, gửi món hoặc yêu cầu phục vụ, client gửi `X-Table-Visit-Token`. Socket khách tham gia phòng riêng theo lượt. Khi nhận `visit_updated`, thiết bị tải lại dữ liệu từ API. Đóng lượt làm token cũ hết hiệu lực.
- QR và `POST /api/orders/pos` dùng giá trong DB, kiểm tra món còn bán và chống gửi trùng. POS hỗ trợ mang về hoặc thêm món vào bàn. Bếp lấy hàng đợi qua `GET /api/orders/kitchen`. Trạng thái chế biến và tình trạng thanh toán là hai trường riêng.
- [tableVisitController](backend/src/controllers/tableVisitController.js) lưu yêu cầu gọi nhân viên hoặc thanh toán. Mỗi loại có một yêu cầu chờ trên mỗi lượt. Sau khi xử lý, khách đợi 60 giây để gọi lại cùng loại. Thanh điều hướng báo số yêu cầu tại mục Bàn & thu ngân. [tableRoutes](backend/src/routes/tableRoutes.js) giới hạn theo lượt, IP hoặc tài khoản tùy API.

### Hóa đơn và thanh toán

- [TableBillSplit](frontend/src/components/TableBillSplit.jsx) và [splitBill](frontend/src/utils/splitBill.js) chia đều hoặc theo món cho 2–20 người. Chỉ chia phần còn thiếu sau giảm giá, loại đơn hủy và đơn đã trả. Từng máy giữ phân bổ riêng khi gọi thêm món. Đổi số người đặt lại phân bổ. Thu ngân xác nhận tiền thực nhận.
- Chốt bàn kiểm tra mã lượt, danh sách đơn và số tiền còn phải thu trong transaction. Nếu dữ liệu đổi, thu ngân xem lại trước khi xác nhận. Phần còn thiếu nhận tiền mặt hoặc chuyển khoản. Có thể in từng đơn và mở lại 20 lượt đã đóng gần nhất của bàn.
- Giỏ online dùng `checkoutRequestId` chống tạo đơn lặp và giữ các món chưa chọn. Voucher được kiểm tra lại ở backend, ghi lượt sử dụng cùng transaction tạo đơn. Hủy đơn đủ điều kiện hoàn lượt voucher trong cùng giao dịch. Khách có đơn hoàn tất được tạo hoặc sửa một đánh giá cho mỗi món.
- MoMo được xác nhận thủ công. [paymentController](backend/src/controllers/paymentController.js) tạo URL VNPAY theo tổng sau giảm cho chủ đơn hoặc khách có token thanh toán. `VNP_RETURN_URL` dẫn đến `/payment-result`. IPN HTTPS tại `/api/payment/vnpay_ipn` xác minh chữ ký, số tiền và giao dịch trước khi ghi. Khoản đến muộn cho đơn hủy được ghi `REFUND_REQUIRED`. Đơn VNPAY chờ đối soát chưa được đưa vào bếp hay thu lại khi chốt bàn.

### Nhân sự và báo cáo

- Admin tạo, đổi vai trò, khóa hoặc mở tài khoản. Xóa nhân viên được xử lý bằng khóa tài khoản để giữ lịch sử. Thay đổi quyền thu hồi phiên cũ.
- Chấm vào và ra theo ngày Việt Nam, xử lý gửi lại cùng thao tác. Tổng hợp tháng gồm ngày có mặt, đúng giờ, trễ và thiếu giờ ra. Nhận diện khuôn mặt và GPS hiện kiểm tra trên trình duyệt.
- Dashboard tổng hợp đơn, đặt bàn, bàn đang phục vụ, doanh thu và món bán chạy. Dự báo qua Gemini dùng `GEMINI_API_KEY`. Thiếu dữ liệu và lỗi dịch vụ có thông báo riêng.

## Kiểm thử local

| Phạm vi | Kết quả lần chạy gần nhất |
| --- | --- |
| Backend | 11 kịch bản tích hợp đạt trên MySQL riêng với 5 vai trò và khách vãng lai. Bao gồm QR, POS, bếp, đặt bàn đồng thời, thanh toán, voucher, đánh giá và chấm công. Gemini và IPN được mô phỏng. |
| Frontend | 11 ca kiểm thử (`splitBill.test.js`, `bankTransfer.test.js`, `profileStatus.test.js`) đạt. ESLint và Vite build đạt. Gói JS chính khoảng 107.8 KB gzip. Các gói chấm công và 3D tải riêng vẫn có cảnh báo kích thước. |
| Socket.IO | Thử riêng 8 kết nối, ngắt 1, gửi 7 đơn đồng thời, kết nối lại và đối chiếu đủ đơn cùng tổng tiền. |
| Web local | Trang chủ và API thực đơn trả HTTP 200. Đã mở dashboard và màn hình bàn trong trình duyệt. |

- Backend dùng `npm test` trong `backend` với `TEST_DATABASE_URL` trỏ đến database kiểm thử riêng đã áp dụng migration. [Bộ test](backend/test/restaurant.test.cjs) kiểm tra tên database và tạo dữ liệu thử.
- Frontend chạy `node --test test/*.test.js`, `npm run lint` và `npm run build` trong `frontend`. [CI](.github/workflows/ci.yml) chạy kiểm tra backend, migration, test API, lint và build frontend. Test unit frontend hiện chạy riêng.

<a id="con-mo"></a>
## Các mục còn mở

Xem bảng tổng hợp cuối Đợt 35 và kịch bản chi tiết ở Đợt 8. Mỗi báo cáo tiến độ cần kèm bảng việc còn mở. Khi sang đợt mới, chuyển tiếp các mục chưa xác nhận và giữ số đợt gốc.

## Đợt 7 · Chuẩn hóa local

Đã khai báo tiếng Việt, thay favicon, chỉnh nhãn quản trị, định dạng tiền và thời gian, kiểm tra mã bàn và giới hạn trường menu QR. Seed yêu cầu xác nhận database và chạy trong transaction.

## Đợt 8 · Thu ngân và lịch bàn

- ADMIN và CASHIER chuyển toàn bộ đơn sang bàn trống hoặc gộp vào lượt đang mở, mang theo các khoản thu và yêu cầu chờ. Khách quét lại QR bàn đích. Không gộp hai lượt đều có đặt chỗ đã nhận bàn.
- Thu một phần theo thứ tự mã đơn tăng dần. Payment có trạng thái TABLE_RECEIPT lưu phần thu theo đơn. Hóa đơn hỗn hợp dùng MIXED. Dashboard ghi nhận doanh thu khi đơn đã trả đủ. Chia tiền theo món phân bổ số còn thiếu theo tỷ lệ giá.
- Nhân viên đánh dấu NO_SHOW sau 15 phút trễ khi đủ điều kiện hủy. MoMo đối chiếu thủ công theo mã ORDER. VNPAY yêu cầu đủ cấu hình, chờ xác minh Sandbox.
- Hóa đơn ghi phương thức bằng tiếng Việt, liệt kê từng khoản thu tại bàn và số dư của đơn thu dở. Đổi mã đơn sẽ tải lại hóa đơn, quá 12 giây có thể thử lại. Nếu tạo đơn thành công nhưng mở VNPAY lỗi, giỏ hàng nhắc thử lại trên chính mã đơn đó.

### Checklist Đợt 8 và việc chuyển tiếp cho sáng hôm sau

Chỉ thử local với dữ liệu demo. Ghi mã đơn, thiết bị và kết quả khi thử. Chưa push hoặc triển khai.

- [ ] **Đợt 8 · Thu ngân** Tạo đơn 150.000 ₫, thu tiền mặt 50.000 ₫. In thử, kiểm tra còn 100.000 ₫. Chuyển bàn, quét lại, gọi thêm khi thu ngân đang xem hóa đơn. Kiểm tra số dư mới trước khi thu nốt bằng chuyển khoản, đối chiếu báo cáo và thử QR phiên cũ.
- [ ] **Đợt 8 · Lịch và voucher** Thử gộp hai bàn đều có khách đặt trước (phải bị chặn), kiểm tra mốc trễ 15 phút và kiểm tra hủy đơn có voucher chỉ hoàn lượt một lần.
- [ ] **Đợt 8 · Thanh toán** Kiểm tra đối chiếu mã ORDER của MoMo thủ công. Thử lỗi mở VNPAY rồi mở lại cùng mã đơn. Với lỗi “Website này chưa được phê duyệt” tại trang Sandbox, chủ tài khoản kiểm tra trạng thái merchant, môi trường và cặp cấu hình. Nếu vẫn lỗi, gửi mã tra cứu và thời điểm cho VNPAY. Chưa rõ nguyên nhân. Không gửi khóa bí mật. IPN thật chờ HTTPS công khai.
- [ ] **Đợt 7 · Giao diện** Tắt dịch tự động, rà chữ hoa, nhãn, menu, hộp thoại, trạng thái tải và lỗi trên điện thoại, tablet và máy tính. Rà quyền 5 vai trò và dữ liệu nhập sai ở các biểu mẫu còn lại.
- [ ] **Đợt 1–6 · Thiết bị và dịch vụ** Thử hai điện thoại cùng bàn qua Wi-Fi, máy in, camera và GPS. Kiểm tra Google Login, Gemini, áp voucher và đánh giá món trên trình duyệt.
- [ ] **Sau khi duyệt triển khai** Kiểm tra CI, nhánh Vercel và Render, lỗi 404/500, IPN Sandbox và quét QR qua 4G trên dthynh.shop. Chỉ push dev khi được duyệt, không push main.

## Đợt 9 · Mở lại VietQR

Giỏ hàng và Hồ sơ → Đơn hàng dùng chung thông tin chuyển khoản và mã VietQR. Khi ảnh lỗi, khách có thể tải lại hoặc xem thông tin nhập tay. Dựa trên trạng thái đã tải, ẩn mã cho đơn đã trả, đã hủy, có lượt bàn hoặc có khoản thu tại bàn. Đợt 10 đã bổ sung đồng bộ trạng thái giỏ hàng. Không tự xác nhận tiền về.

Đã qua 2 test tạo URL và lọc đơn VietQR, 4 test chia tiền, lint và build. Chưa thử giao diện hay quét QR thật. URL VNPAY local trỏ Sandbox và đường dẫn trả về khớp /payment-result, chưa xác minh merchant.

## Đợt 10 · Đồng bộ thanh toán và giỏ hàng trên điện thoại

- POST /api/orders/payment-status kiểm tra chủ đơn hoặc token khách vãng lai. Giỏ hàng hỏi khi mở, quay lại tab và sau mỗi 15 giây khi hiển thị. Khi không xác minh được, tạm ẩn hướng dẫn chuyển tiền. Đơn khách BANK/MOMO cũ thiếu token cần đối chiếu tại quầy, không đặt lại.
- Giỏ hàng chuyển bố cục dưới 768 px. Chrome headless với dữ liệu mẫu ở 360, 390 và 1280 px không tràn ngang. Trang chủ trì hoãn tải ảnh sau 4 món đầu, tải Pannellum khi mở tour.
- 12 kịch bản API trên MySQL thử riêng, gồm 5 vai trò và khách vãng lai, đều qua. 6 test frontend, lint và build đạt. Chưa đo tốc độ mạng thực tế.

## Đợt 11 · Kiểm tra trước bảo vệ

- Trang chủ, Hồ sơ, voucher và sơ đồ bàn phân biệt đang tải, lỗi và danh sách trống. Trang kết quả VNPAY phân biệt mất kết nối với giao dịch thất bại. Đây là thay đổi hiển thị, chưa giải quyết trạng thái phê duyệt merchant.
- Dashboard có nút làm mới. Xem quy tắc doanh thu mới ở Đợt 27. Hóa đơn bàn dùng cùng tên phương thức với hóa đơn đơn lẻ, ghi số đã thu và còn phải thu.
- Đã qua 12 kịch bản API với MySQL test riêng, gồm đối chiếu 2 hóa đơn sau thu một phần, chuyển và gộp bàn. 6 kiểm thử frontend, lint và build đạt. Chrome headless giả lập mất API đã kiểm tra trang chủ và kết quả thanh toán. Chưa chạy toàn bộ UI 5 vai trò trên máy thật.

### Kịch bản demo 5 vai trò (khoảng 10 phút)

Chuẩn bị dữ liệu demo local, hai bàn trống, một món còn bán và các phiên trình duyệt riêng để tránh ghi đè đăng nhập. Dùng số liệu mẫu, không chuyển tiền thật.

1. **ADMIN** vào `/dashboard`, chọn hôm nay, làm mới và ghi lại doanh thu cùng số đơn đã thu đủ. Đảm bảo không có đơn khác thay đổi trong lúc đối chiếu.
2. **CUSTOMER** đặt bàn cho 2 khách trên trang chủ, chọn giờ sau hiện tại 10–15 phút. Vào `/profile` kiểm tra lịch. Có thể thử tìm món không tồn tại rồi xóa bộ lọc.
3. **STAFF** vào `/admin/orders?tab=reservations`, duyệt, chọn bàn đủ ghế và bấm “Khách đã đến”. Xác nhận đã mở đúng bàn.
4. **CASHIER** mở `/tables`, hiển thị QR và PIN. Khách dùng điện thoại cùng Wi-Fi quét QR, nhập PIN rồi gửi một đơn. Nếu không có điện thoại, mở đường dẫn QR trong cửa sổ riêng và ghi rõ đây là mô phỏng. Thu ngân tạo thêm một đơn POS chưa thu cho cùng bàn.
5. **CHEF** vào `/kitchen`, kiểm tra hai đơn, bắt đầu nấu và hoàn tất. Quay lại thu ngân để chỉ ra hoàn tất chế biến chưa đồng nghĩa đã thanh toán.
6. **CASHIER** thử thu một phần nhỏ hơn giá trị đơn đầu. Ví dụ hai đơn 100.000 ₫ và 50.000 ₫, thu trước 30.000 ₫ thì còn 120.000 ₫. Làm mới báo cáo, doanh thu chưa tăng. Thu phần còn lại bằng phương thức khác trên dữ liệu demo. In xem trước hóa đơn, kiểm tra dư 0 ₫, bàn trống và phiên QR cũ không gửi thêm được.
7. **ADMIN** làm mới báo cáo. Với ví dụ trên, doanh thu tăng 150.000 ₫ và số đơn tăng 2. Nếu dùng giá khác, so với tổng hai đơn sau giảm giá. Không cộng tiền thu trước lần nữa.

### Việc chủ dự án cần chuẩn bị

- Kiểm tra trạng thái website trong tài khoản VNPAY Sandbox. Nếu vẫn bị từ chối, dùng mã tra cứu và giờ giao dịch khi liên hệ hỗ trợ. Không gửi khóa bí mật vào chat.
- Chuẩn bị hai điện thoại, kết nối Wi-Fi, máy in nếu có, tài khoản Google thử nghiệm và quyền camera/GPS. Đối chiếu người nhận VietQR và MoMo trước mọi thử nghiệm. Dừng trước khi chuyển tiền thật.
- Khi muốn triển khai, xác nhận quyền quản lý Vercel, Render, Aiven và nhánh theo dõi. Hiện giữ local, chưa push.

## Đợt 12 · Kiểm thử Chrome và bố cục

- Chạy hai lượt trên Chrome với MySQL demo tách biệt. CUSTOMER gửi yêu cầu, STAFF duyệt và đón khách, CASHIER mở đường dẫn QR và tạo POS, CHEF nấu và hoàn tất, ADMIN làm mới báo cáo. Mỗi lượt 2 đơn tổng 95.000 ₫, thu 10.000 ₫ rồi 85.000 ₫. Dashboard từ 0 lên 95.000 ₫ rồi 190.000 ₫, tương ứng 4 đơn. Đây là dữ liệu test, không phải giao dịch ngân hàng.
- Khách mở đường dẫn lấy từ QR trên phiên Chrome riêng ở 390 px và nhập PIN. Lượt thứ hai xác nhận trang khách bỏ lời mời gọi thêm và ẩn biểu mẫu sau chốt bàn. Không dùng camera thật.
- Đo Dashboard ở 320, 360, 390, 768, 1024, 1200, 1280, 1350, 1366, 1440, 1536 và 1650 px, không thấy tràn ngang. Thu gọn thanh điều hướng, chỉnh ngày, thẻ tổng quan và biểu đồ theo số phần nguyên. Bố cục đơn, lịch bàn và nhân sự chuyển thành thẻ trên màn hình nhỏ.
- Chat và liên hệ nổi chỉ hiện trên trang chủ. Trên điện thoại mở chat để thấy liên hệ. Ảnh đầu trang dùng ảnh món có sẵn làm dự phòng khi ảnh ngoài không tải. Trong phiên thử đã chặn dịch vụ ngoài.
- Mô phỏng ngắt API ở voucher, Hồ sơ và sơ đồ bàn, sau khi nối lại đã bấm Thử lại và thông báo lỗi biến mất. 6 test frontend, lint và build đạt.

## Đợt 13 · Trang chủ, báo cáo, thu ngân và bếp

- Trang chủ dùng ảnh gà nướng có sẵn, chữ và nút mới, thẻ món và ưu đãi đồng bộ. Bổ sung viền khi dùng bàn phím và hỗ trợ giảm chuyển động.
- Báo cáo theo ngày thu tại Việt Nam. So với kỳ liền trước cùng số ngày. Khi chọn một ngày, mỗi cột là hai giờ. Tỷ lệ phương thức tính theo số đơn thu đủ, đơn MIXED tách riêng. Không dùng biểu đồ này để đối soát số tiền mỗi ngân hàng.
- GET /api/tables/floor dành cho ADMIN và CASHIER. Sơ đồ hiện phút mở bàn và tiền chưa thu trừ các khoản đã nhận. Tải lại theo sự kiện và mỗi phút khi mở trang. Bếp đánh dấu chờ lâu sau 20 phút kể từ lúc tạo đơn, đồng hồ cập nhật mỗi 15 giây.
- Đã qua 12 kịch bản API, 6 test frontend, lint và build. Chrome chạy hai lượt demo 5 vai trò với MySQL thử riêng, 4 đơn tổng 190.000 ₫. Đo 360, 390, 768, 1280 và 1366 px trên trang chủ, báo cáo, bàn và bếp. QR mở bằng đường dẫn trong trình duyệt.

## Đợt 14 · Trải nghiệm khách và quản trị

- Trang chủ có bộ chọn tối đa 4 món có ảnh và nút thêm vào giỏ. Đăng nhập và đăng ký dùng ảnh nội bộ, có nút hiện mật khẩu. Giỏ dùng danh sách món, tạm tính, giảm giá và tổng. Hồ sơ có lối tắt, lịch sử dạng thẻ trên điện thoại. QR tại bàn có nút tăng giảm. Chat có gợi ý điền sẵn, khách tự gửi.
- Thực đơn, nhân sự, ưu đãi dùng ManagementHeader, hiển thị thống kê theo dữ liệu đang có. Voucher xếp thành thẻ trên màn hình nhỏ.
- Chrome kiểm tra trang chủ và đăng nhập ở localhost:5173. Database demo riêng dùng cho các thao tác ghi. 5 vai trò đi qua đặt bàn, QR, POS, bếp và chốt 95.000 ₫. Tạo voucher 10%, giảm 290.000 ₫ còn 261.000 ₫, mở lại VietQR từ Hồ sơ. Chưa chuyển tiền thật. 6 kiểm thử frontend, lint và build đạt.

## Đợt 15 · Bố cục quản trị

- Sidebar theo vai trò, thu gọn trên desktop và mở dạng ngăn kéo dưới 992 px. Thanh đầu trang có tài khoản, đăng xuất và số yêu cầu phục vụ cho thu ngân và quản trị viên. Các trang quản trị dùng chung bố cục và kiểu hộp thoại.
- Dashboard có bộ lọc nhanh hôm nay, 7 ngày, 30 ngày và tháng này. Biểu đồ tròn đếm số đơn đã thu đủ theo phương thức. Báo cáo hiển thị so sánh kỳ trước, bàn đang phục vụ và bàn trống, 5 đơn mới nhất liên kết về bộ lọc mã đơn, ảnh và thứ hạng món bán chạy. Khu vực dự báo AI dùng màu quản trị.
- Chrome kiểm tra luồng 5 vai trò với 2 đơn đã thu tổng 95.000 ₫, menu từng vai trò, mở ngăn kéo bằng nút và đóng bằng Escape. Đo 8 trang quản trị ở 390, 768, 1024 và 1366 px. 12 kịch bản API, 6 kiểm thử frontend, lint và build đạt.

## Đợt 16 · Chuẩn hóa hệ thống giao diện (Gói P0)

- Tham chiếu bộ quy chuẩn `ui-ux-pro-max-skill` (Basic Version) để chuẩn hóa lớp nền giao diện trong `frontend/`: hợp nhất design tokens trong [App.css](frontend/src/App.css), nạp cặp font tiếng Việt **Be Vietnam Pro** và **Playfair Display** tại [index.html](frontend/index.html), thay thế `'Times New Roman', serif` ở các trang khách hàng và đồng bộ màu header [StaffCheckIn.css](frontend/src/pages/StaffCheckIn.css) theo Navy quản trị.
- Cài `lucide-react` trong `frontend/package.json` và thay thế toàn bộ icon `bi-*` bị thiếu, ký tự Unicode thô ở sidebar [MyNavbar.jsx](frontend/src/components/MyNavbar.jsx) và emoji trong UI/toast sang bộ SVG thống nhất trên toàn bộ màn hình khách hàng và quản trị.
- Vá A11y và điều hướng: nâng vùng chạm tối thiểu `44×44 px` cho `.stepper14 button` và các nút thao tác trang chủ; bỏ ảnh nền Unsplash và `backgroundAttachment: 'fixed'` ở mục VR360 [HomePage.jsx](frontend/src/pages/HomePage.jsx) sang ảnh nội bộ `/uploads/seed/bun-cha.jpg`; gắn liên kết hợp lệ có `aria-label` ở footer; đổi badge `Xem 3D` ở [MenuPage.jsx](frontend/src/pages/MenuPage.jsx) sang `<button>`; bổ sung nút chuyển qua lại `/kitchen` ↔ `/checkin` cho vai trò `CHEF` trên [KitchenPage.jsx](frontend/src/pages/KitchenPage.jsx) và [StaffCheckIn.jsx](frontend/src/pages/StaffCheckIn.jsx).
- Xóa `frontend/src/pages/ReservationPage.jsx` do không còn sử dụng (chức năng đã gộp vào [AdminOrderPage.jsx](frontend/src/pages/AdminOrderPage.jsx)).
- Kiểm thử sau chỉnh sửa cuối cùng: 6 kiểm thử frontend (`splitBill.test.js`, `bankTransfer.test.js`), `npm run lint` và `npm run build` đạt (`3059 modules transformed`). Chỉ sửa `frontend/`, chưa chạy lại kiểm thử backend và chưa kiểm tra trực tiếp trên trình duyệt cho Đợt 16.

## Đợt 17 · Trải nghiệm khách hàng (Gói P1)

- **Trang chủ**: bổ sung skeleton cards cho `Món nổi bật` ([HomeHighlights.jsx](frontend/src/components/HomeHighlights.jsx)) và lưới thực đơn trong lúc tải tại [HomePage.jsx](frontend/src/pages/HomePage.jsx) (tôn trọng `prefers-reduced-motion`). Đồng bộ hiển thị số lượng đã có trong giỏ hàng ở hero spotlight, thẻ `Món nổi bật` và lưới thực đơn kèm bộ tăng giảm trực tiếp `.stepper14` tại [HomePage.jsx](frontend/src/pages/HomePage.jsx) và [HomePage.css](frontend/src/pages/HomePage.css).
- **Gọi món tại bàn (QR)**: tách 2 tab `Thực đơn` và `Món đã gọi & Chia tiền` trên [TableOrderPage.jsx](frontend/src/pages/TableOrderPage.jsx) và [TableOrderPage.css](frontend/src/pages/TableOrderPage.css) (giữ tab đơn bàn gắn DOM bằng `hidden` để bảo toàn phân bổ chia hóa đơn [TableBillSplit.jsx](frontend/src/components/TableBillSplit.jsx)). Đưa thông báo kết quả/lỗi gửi món về thanh neo sát trên thanh đáy `.fixed-bottom`, kèm lối tắt `Xem đơn đã gọi` và nút đóng đạt vùng chạm `44×44 px`.
- **Giỏ hàng**: thêm `setAllChecked` trong [CartContext.jsx](frontend/src/context/CartContext.jsx) và hộp kiểm `Chọn tất cả` (hỗ trợ trạng thái bán chọn `indeterminate`) tại [CartPage.jsx](frontend/src/pages/CartPage.jsx); cấu hình thanh tóm tắt `.basket-bill` bám dính ở đáy cột món ăn (kèm nút nhảy tới biểu mẫu trên màn hình nhỏ) và cột đặt bàn bám dính trên màn hình lớn cùng dòng tổng thanh toán ngay trên nút xác nhận tại [CartPage.css](frontend/src/pages/CartPage.css).
- **Hồ sơ khách hàng**: tách logic ánh xạ trạng thái đơn hàng và đặt bàn sang [profileStatus.js](frontend/src/utils/profileStatus.js), gộp nhãn trùng lặp (như `Hoàn tất · Đã thanh toán` và `Đã hủy` khi đơn hủy chưa phát sinh hoàn tiền), chuyển badge sang bố cục ngang gọn và bổ sung nhãn di động cho cột trạng thái/chi tiết món ở [ProfilePage.jsx](frontend/src/pages/ProfilePage.jsx) và [ProfilePage.css](frontend/src/pages/ProfilePage.css).
- Kiểm thử sau chỉnh sửa cuối cùng: thêm 5 ca kiểm thử ở [profileStatus.test.js](frontend/test/profileStatus.test.js); toàn bộ 11 kiểm thử frontend (`node --test test/*.test.js`), `npm run lint` và `npm run build` đạt (`3060 modules transformed`). Chỉ sửa `frontend/`, chưa chạy lại kiểm thử backend và chưa kiểm tra trực tiếp trên trình duyệt cho Đợt 17.

## Đợt 18 · Vận hành và quản trị (Gói P2)

- **Modal xác nhận thay `window.confirm`**: thêm component dùng chung [ConfirmModal.jsx](frontend/src/components/ConfirmModal.jsx) và thay toàn bộ `window.confirm` ở [TableManagerPage.jsx](frontend/src/pages/TableManagerPage.jsx) (chuyển/gộp bàn, xác nhận thu tiền, xóa bàn), [AdminOrderPage.jsx](frontend/src/pages/AdminOrderPage.jsx) (đối chiếu MoMo, hủy đơn, khách không đến `NO_SHOW`, từ chối đặt bàn) và [MenuPage.jsx](frontend/src/pages/MenuPage.jsx) (xóa món). Tạm ẩn modal cha khi mở `ConfirmModal` để tránh chồng backdrop.
- **Tối ưu tải 3D ở thực đơn quản trị**: chuyển `@google/model-viewer` tại [MenuPage.jsx](frontend/src/pages/MenuPage.jsx) sang dynamic import khi mở hộp thoại xem 3D, chỉ gắn `<model-viewer>` khi modal mở và có đường dẫn mô hình.
- **Thời gian chờ `Yêu cầu tại bàn`**: hiển thị thời gian chờ (tính theo `requestedAt` qua `useClock` / `minutesSince`) ở danh sách `Yêu cầu tại bàn` trên [TableManagerPage.jsx](frontend/src/pages/TableManagerPage.jsx) và [TableManagerPage.css](frontend/src/pages/TableManagerPage.css), tự động đổi màu cảnh báo khi chờ từ 5 phút trở lên.
- **Dashboard báo cáo**: bổ sung skeleton cho thẻ tổng quan ca và vùng báo cáo khi đang tải, cùng tooltip định dạng tiền VND cho biểu đồ cột doanh thu và đơn theo phương thức tại [DashboardPage.jsx](frontend/src/pages/DashboardPage.jsx) và [DashboardPage.css](frontend/src/pages/DashboardPage.css).
- **Chuẩn hóa bảng chấm công**: áp dụng bố cục `.management`, [ManagementHeader](frontend/src/components/ManagementHeader.jsx) kèm số liệu tổng hợp/nút làm mới, badge trạng thái `Đúng giờ` / `Đi trễ` / `Chưa có giờ ra` / `Thiếu giờ ra` và thẻ mobile dưới `768 px` tại [AdminTimekeepingPage.jsx](frontend/src/pages/AdminTimekeepingPage.jsx) và [AdminTimekeepingPage.css](frontend/src/pages/AdminTimekeepingPage.css).
- Kiểm thử sau chỉnh sửa cuối cùng: 11 kiểm thử frontend (`node --test test/*.test.js`), `npm run lint` và `npm run build` đạt (`3062 modules transformed`, chunk `MenuPage` `9.41 kB` tách riêng khỏi chunk `model-viewer`). Chỉ sửa `frontend/`, chưa chạy lại kiểm thử backend và chưa kiểm tra trực tiếp trên trình duyệt cho Đợt 18.

## Đợt 19 · Phối màu Indochine hiện đại

Đã có giao diện Indochine trên local. Kiểm thử lại đã qua luồng phục vụ chính. Hai lỗi phát hiện trên Dashboard và tab QR đã sửa và xác nhận lại trên Chrome. Mục tiêu là giúp trang khách có bản sắc rõ hơn và giữ thông tin vận hành dễ đọc khi demo. Phạm vi dự kiến là giao diện frontend local trên nhánh `dev`.

1. **Gom token đang có.** Mở rộng `frontend/src/App.css` với token cho nền, bề mặt, chữ, viền, nút chính, focus và trạng thái. Giữ Playfair Display cho tiêu đề phía khách và Be Vietnam Pro cho giao diện. Rà màu khai báo cứng trong CSS theo trang và ánh xạ token vào biến Bootstrap của nút, biểu mẫu, bảng và hộp thoại.
2. **Làm rõ thay đổi ở phía khách.** Ưu tiên banner trang chủ và bố cục đăng nhập, tận dụng ảnh món hiện có. Dùng xanh rêu `#14352A`, kem `#FAF6EF` và cam đất nung `#B84312`. Đồng bộ QR tại bàn, giỏ hàng, thanh toán và hồ sơ. Giữ dễ thấy nút gửi món, tổng tiền và thông tin thanh toán, với nền trắng quanh mã QR.
3. **Đổi màu nhẹ ở phía vận hành.** Dùng xanh rêu trầm cho sidebar và đầu trang, nền sáng `#F4F6F8` cho nội dung. Giữ nhãn và màu trạng thái như Đang chờ, Đã thu, Đã hủy. Ưu tiên độ rõ của mã đơn, thời gian chờ và cảnh báo trên màn hình bếp. Rà cả màu Chart.js, tooltip, modal và badge.
4. **Kiểm tra độ tương phản.** Mục tiêu tối thiểu 4,5:1 cho chữ thường, kể cả hover và focus. Vàng đồng `#C9933B` đạt khoảng 4,91:1 trên xanh rêu và 2,53:1 trên kem. Dùng vàng đồng làm điểm nhấn trang trí trên kem hoặc chữ trên nền xanh rêu. Chữ trắng trên cam đất nung đạt khoảng 5,46:1.
5. **Xác nhận trước khi chốt.** Chạy lint, kiểm thử frontend và build. Mở `localhost:5173` trên Chrome ở màn hình điện thoại và máy tính, chụp trước/sau cho trang chủ, đăng nhập và Dashboard. Kiểm tra các mục còn thiếu từ Đợt 16–18. Dùng dữ liệu demo riêng chạy luồng nhập PIN và gửi món → bếp → thu ngân → hóa đơn. Kiểm tra thêm bàn phím, lỗi, trạng thái đang tải và màn hình trống. Ghi kết quả vào tài liệu khi đã thử.


### Kết quả kiểm thử lại Đợt 19

- Chrome đăng nhập đủ 5 vai trò trên MySQL demo riêng. Đặt bàn, nhập PIN, gọi món qua QR, thêm đơn POS và hoàn tất món ở bếp. Thử hủy hộp thoại xác nhận, thu 10.000 ₫ rồi thu 85.000 ₫. Hóa đơn và Dashboard khớp hai đơn với tổng 95.000 ₫. Đã kiểm tra nội dung bản in trên trình duyệt. Sau chốt bàn, phiên QR báo kết thúc.
- 11 kiểm thử frontend, 12 kịch bản API, lint và build đều đạt. Trang chủ hiển thị skeleton, báo lỗi khi mô phỏng API trả 500 và phục hồi qua nút Thử lại. Nút chính ở trang chủ và đăng nhập đạt 5,46:1, mục sidebar đang chọn đạt 10,67:1.
- Hai thẻ Tổng doanh thu và Đơn đã thu đủ đã dùng chữ trắng cho tiêu đề và số liệu. Chrome xác nhận màu hiển thị trên cả hai thẻ.
- Chrome xác nhận phím mũi tên trái, phải, Home và End đổi tab QR, chuyển focus và hiện bảng nội dung tương ứng ở chiều rộng 390 px.

## Đợt 20 · Trang chủ và thực đơn

- Banner giữ ảnh món và hai hành động Đặt bàn, Xem thực đơn. Phần món nổi bật chuyển xuống dưới, ưu tiên một ảnh lớn và các món đi kèm, dùng ảnh và giá từ dữ liệu hiện có.
- Thanh thực đơn bám bên dưới điều hướng khi cuộn. Tìm món có dấu hoặc không dấu, lọc đồ ăn và đồ uống, xem số phần và mở giỏ. Giữ trạng thái đang tải, lỗi và thử lại. Chỉ hiện sao ở món đã có đánh giá.
- Giữ biểu mẫu đặt bàn và voucher công khai có mức giảm, đơn tối thiểu và hạn dùng. Địa chỉ, chỉ đường, điện thoại và nút tour 360° nằm cùng khối liên hệ.
- Chrome tại localhost:5173 kiểm tra bố cục ở 360, 390, 768 và 1366 px. Đã mở và đóng biểu mẫu đặt bàn, thêm món, tìm không dấu, lọc và mở giỏ. Kiểm tra đích nút chỉ đường và mở hộp thoại 360° tại 390 px. Chưa kiểm tra tour tải từ CDN trong lượt này. 11 kiểm thử frontend, lint và build đạt.

## Đợt 21 · QR tại bàn với thu ngân duyệt đơn đầu

- Nhân viên mở bàn. Khách quét QR cố định, chọn món và bấm Gửi món. Khách không cần nhập PIN. Thu ngân mở **Bàn & Thu ngân → Đơn QR đầu tiên chờ duyệt** để xem món, số lượng và tổng tiền rồi chọn **Duyệt và gửi bếp** hoặc **Từ chối**.
- Cho tới khi duyệt, yêu cầu chưa vào màn hình bếp hay hóa đơn. Sau khi duyệt, các đơn tiếp theo từ cùng trình duyệt đi thẳng vào bếp. Nếu khách mở trình duyệt khác hoặc xóa dữ liệu trình duyệt, đơn đầu tiên cần duyệt lại. Khi trả bàn, các token của lượt cũ hết hiệu lực. QR đã in vẫn dùng cho lượt mới nếu giữ nguyên URL và khóa ký.
- Migration `20261217100000_table_guest_approval` đã áp dụng trên MySQL local `restaurant_db`. Kiểm thử API bằng MySQL demo riêng đạt, gồm duyệt, từ chối, gửi lại, gọi thêm và chốt bàn. 11 kiểm thử frontend, lint và build đạt. Chrome mô phỏng điện thoại đã thử từ trang QR đến khi thu ngân duyệt, bếp nhận món, khách gọi thêm và trả bàn.

## Đợt 22 · Northflank Sandbox

- Repo chung tkynhdev/Viet_Restaurant, nhánh demo-northflank từ dev. Kiểm tra quyền GitHub và giá 0 USD của Sandbox trước khi tạo tài nguyên.
- Backend dùng build context backend, Dockerfile.northflank, cổng 5000. Cấp DATABASE_URL tới MySQL 8 riêng restaurant_demo, JWT_SECRET và TABLE_QR_SECRET ngẫu nhiên ổn định (ít nhất 32 ký tự), FRONTEND_URL là origin HTTPS của frontend. Khi khởi động chạy migrate deploy.
- Sau migration, chạy node prisma/seed.js một lần trong container backend với DEMO_INIT=restaurant_demo và DEMO_PASSWORD ngẫu nhiên 16–72 byte qua secret tạm. Các tài khoản demo dùng chung mật khẩu này, chỉ chia sẻ nội bộ. Gỡ hai biến sau khi nạp. Ảnh mẫu nằm trong image, ảnh tải mới cần cấu hình Cloudinary để lưu qua lần deploy tiếp theo.
- Frontend dùng build context frontend, Dockerfile.northflank, cổng 80. Truyền build arg VITE_API_URL là origin HTTPS thực của backend, bỏ dấu / cuối. Build lại khi đổi API. QR lấy origin trang đang mở.
- Docker local đã qua 7 migration, seed 8 bàn và 15 món, chặn nạp lại, API menu và 15 ảnh tải được. Nginx trả trang React khi mở trực tiếp đường dẫn QR. 12 kịch bản API và 11 test frontend đạt. URL API thử build là địa chỉ giả, cần build lại trên cloud.

## Đợt 26 · Chốt và đổi bàn

- Chỉ trả bàn khi các đơn đã hoàn thành hoặc hủy và đã xử lý hết đơn QR chờ duyệt. Vẫn thu được một phần. Khi bếp làm xong, chọn Cập nhật đơn trong hộp thoại thu ngân.
- Chặn đổi hoặc gộp khi bàn nguồn hoặc đích còn yêu cầu duyệt QR. Kiểm tra trong transaction để tránh mất yêu cầu và ghi nhận tiền khi chốt thất bại.
- MySQL 8 tạm đạt 12 kịch bản API, frontend đạt lint, 11 test và build.

### Kiểm tra bổ sung trên Chrome và MySQL 8 tạm

- Đợt 26 đã kiểm tra cảnh báo đơn chưa hoàn tất, khóa nút trả bàn và cho thu một phần. Tour 360° tải CSS và JS từ CDN, chuyển qua cả ba cảnh. Hồ sơ hiển thị nội dung MoMo và tải ảnh VietQR. Trang in tự gọi in và xuất một trang PDF mẫu rộng 80 mm.
- Chấm công có thông báo lỗi tải model và camera, khóa nút khi chưa có camera và cho định vị lại. Đã thử luồng video ảo, từ chối camera, chặn tải model và GPS giả lập gần, xa, rồi trở lại quán. Lint và build đạt.
- VNPAY Sandbox báo website chưa được phê duyệt (mã tra cứu zdhGqnaert). URL trả về đang dùng localhost. Gemini từ chối khóa với HTTP 400, API chat trả 503. Cần chủ tài khoản xử lý hai cấu hình này trước khi thử lại.

## Đợt 27 · Báo cáo theo từng lần thu

- Dashboard, kỳ trước, tổng quan và đầu vào dự báo dùng giờ Việt Nam. Cộng từng khoản TABLE_RECEIPT, DIRECT_RECEIPT và VNPAY thành công (trạng thái 1) theo thời điểm hệ thống ghi nhận. Loại đơn hủy và khoản chờ hoàn. POS thu ngay hoặc xác nhận thủ công tạo DIRECT_RECEIPT trong transaction.
- Đơn thu đủ, cơ cấu phương thức và số món bán tính một lần vào ngày thu đủ. Đơn cũ đã thanh toán thiếu chứng từ dùng ngày tạo, Dashboard hiện số đơn ước tính trong kỳ. Dùng bảng Payment hiện có.
- Đạt 14 kịch bản API trên MySQL 8, gồm thu qua nửa đêm, gửi lặp và đối chiếu dữ liệu dự báo bằng Gemini giả lập. 11 test frontend, lint và build đạt.

## Đợt 28 · Gọi món tại bàn và thông báo

- QR kiểm tra lại mỗi 5 giây khi bàn chưa mở. Giỏ và ghi chú tối đa 160 ký tự trên mỗi món được giữ khi tải lại cùng tab và cùng lượt. Migration 20261222090000_order_item_note đã áp dụng cho restaurant_db local.
- Thu ngân thấy số phút chờ, ghi chú và có thể bật âm báo QR trên trang Bàn và thu ngân. Bếp thấy ghi chú, nhãn Gọi thêm sau đơn đầu chưa hủy trong lượt và cảnh báo từ 20 phút tính từ lúc tạo đơn.
- Chrome 390 px trên DB tạm đã kiểm tra tự nhận bàn mở, giữ giỏ và ghi chú, duyệt, gọi thêm, hai lần kích hoạt Web Audio và cảnh báo khi mô phỏng trôi 21 phút. 14 kịch bản API và 11 test frontend đạt, lint và build đạt.

## Đợt 29 · Ca đông và mất kết nối

- Trên MySQL 8 tạm, 24 phiên khách cùng IP ở 12 bàn từng gặp HTTP 429 khi vào bàn. Giới hạn mở phiên QR hợp lệ giờ tính theo IP và bàn. Đọc thực đơn và danh sách đơn có giới hạn riêng. Mã không hợp lệ vẫn chịu giới hạn chung.
- Khách đang chờ mở bàn tự tải lại khi có mạng. Bếp gom thông báo gần nhau và kiểm tra mỗi 15 giây khi mất Socket.IO nếu trang đang hiển thị và trình duyệt có mạng.
- API đã kiểm tra gửi lặp trên 24 phiên, hai người duyệt và chốt cùng bàn đồng thời. Mỗi bàn chỉ chốt một lần, trả về 200 và 409. Tổng 24 đơn và 1.260.180 đ. Đạt 15 kịch bản API, 11 test frontend, lint và build. Vẫn có gói JS trên 500 KB.
- Thử lại trên Chrome với DB tạm bằng cách ngắt mạng trang khách lúc mở bàn, nối lại và duyệt đơn đầu. Ngắt mạng bếp, gọi thêm món có ghi chú riêng, chặn phản hồi sau khi máy chủ trả 201, mô phỏng 429 lần gửi lại đầu. Lần gửi tiếp vẫn giữ requestId ban đầu. Khi bếp có mạng lại, ghi chú chỉ xuất hiện một lần. Đã đạt trên trình duyệt mô phỏng.

## Đợt 30A · Việt và Anh cho khách

- Nút EN/VI trong menu trang chủ, đăng nhập, QR, hồ sơ và giỏ có món. Lưu restaurant-language trên trình duyệt. Từ điển en.json có 324 mục. Giữ nguyên dữ liệu món, ghi chú và tiền VND.
- Chrome trên bản build cô lập đã kiểm tra giữ tên đăng nhập khi đổi ngôn ngữ, tải lại và mở trang chủ tiếng Anh. 12 test frontend, lint và build đạt.

## Đợt 30B · Điều hướng, báo cáo và bếp

- Từ điển có 490 mục. Đã thêm chuyển ngôn ngữ trên thanh quản trị, bếp và trang kết quả thanh toán. Dịch thêm Dashboard, bảng công, nhãn trạng thái hồ sơ và hộp xác nhận chung.
- Chrome trên bản build cô lập với API giả lập 503 đã kiểm tra đổi VI sang EN và xem lỗi trên Dashboard, bếp, bảng công, kết quả VNPAY. Chưa kiểm tra giao dịch thật. Lint, 12 test frontend và build đạt.

- Đã bổ sung bản dịch cho quản lý đơn và lịch bàn, bàn và thu ngân, POS, hóa đơn, nhân viên, tự chấm công, thực đơn, voucher và các thông báo API. Chrome với DB tạm đã mở thực đơn quản trị, đơn, voucher, nhân sự và bàn bằng tiếng Anh. Tên món, nội dung nhập và thông báo ngoài từ điển giữ nguyên.

## Đợt 31 · Tùy chọn món tại bàn

- QR dùng options do backend trả về. Quy tắc demo trong backend/src/utils/qrChoices.js dựa trên tên món. Phở, bún, mì, cơm cỡ lớn thêm 10.000 đ, trứng thêm 7.000 đ nếu tên không có chữ chay. Trà cỡ lớn thêm 5.000 đ, trà sữa thêm trân châu 8.000 đ. Một cấu hình cho toàn bộ số phần cùng món trong mỗi lần gửi.
- Máy chủ kiểm tra mã tùy chọn, tính đơn giá và lưu lời dặn có tiền tố DỊ ỨNG cùng size, topping vào OrderItem.note (tổng tối đa 160 ký tự). Không cần migration mới. Cảnh báo dị ứng chỉ truyền thông tin, khách cần báo trực tiếp cho nhân viên.
- Đạt 15 kịch bản API trên MySQL 8 tạm, 12 kiểm thử frontend, lint, build. Chrome 390 px ở hai bàn thử phở bò lớn thêm trứng 92.000 đ, dị ứng lạc, tải lại trang, đổi sang tiếng Anh, gửi, duyệt và kiểm tra bếp.

## Đợt 32 · Kho nguyên liệu và công thức

- Admin mở /admin/inventory để khai báo nguyên liệu theo g, ml hoặc cái, giá chuẩn VND mỗi đơn vị, tồn đầu kỳ và ngưỡng cảnh báo. Nhập, xuất khác, ghi hao hụt và xem 60 biến động gần nhất. Tỷ lệ hao hụt bằng lượng hao hụt chia lượng nhập kể cả tồn đầu kỳ.
- Khai báo định lượng cho một phần cơ bản, lượng thêm khi lên size hoặc thêm topping. Món thiếu nguyên liệu cơ bản tự ngừng nhận ở lần tải menu tiếp theo và vẫn bị chặn khi đặt từ trang cũ. Món chưa có công thức vẫn bán bình thường.
- Đã áp dụng migration 20261228090000_inventory trên XAMPP restaurant_db. Không chạy seed trên DB chính. Seed dành cho DB thử có phở bò, thịt bò, bánh phở và trứng.

## Đợt 33 · Trừ kho, hoàn kho và lãi gộp

- Tạo đơn web, POS, duyệt QR đầu và gửi QR tiếp theo đều trừ kho trong giao dịch tạo đơn. QR chờ duyệt chỉ kiểm tra kho. Hủy đơn hoặc hủy qua đặt bàn hoàn theo lịch sử xuất. Không tính lại theo công thức hiện tại.
- Báo cáo lũy kế theo món đã cấu hình, tính khi đơn đã thu đủ và không bị hủy hoặc chờ hoàn. Giá vốn dựa vào giá chuẩn lúc tạo đơn. Doanh thu sau phân bổ giảm giá theo giá trị món. Chưa trừ chi phí vận hành và hao hụt ngoài đơn. Chỉ tính nguyên liệu đã khai báo, cần nhập cả phần thêm nếu có.
- MySQL 8 tạm đạt 16 kịch bản, gồm tranh phần cuối, hoàn sau thay đổi công thức, QR cỡ lớn kèm topping, duyệt và gửi lại, giá vốn đã chốt, quyền admin. Chrome đã thử tạo nguyên liệu, ghi hao hụt, lưu công thức, xem lịch sử và mở báo cáo, chuyển ngôn ngữ, kiểm tra chiều rộng 390 px. Lint, 12 test frontend và build đạt.

## Đợt 34 · Ước tính thời gian bếp theo đơn

- XAMPP local đã chạy prisma/inventory-demo.cjs --local-demo (25 công thức, 29 nguyên liệu, giá và định lượng mẫu). Chạy lại không ghi đè công thức hiện có. Đã áp dụng migration 20261228100000_kitchen_times.
- QR hiện thời gian cho đơn mới sau khi duyệt và thời gian còn lại theo đơn. Bếp ghi thời điểm bắt đầu và hoàn tất. Socket order_ready báo phòng vận hành khi đơn vừa hoàn tất. Không tạo trạng thái riêng theo từng món.
- Mặc định 3 đơn song song và 12 phút mỗi đơn. Khi có từ 5 quan sát hợp lệ trong 60 đơn hoàn tất gần nhất có thời gian nấu, dùng trung vị, loại thời lượng ngoài 1–120 phút. Làm mới mẫu sau 60 giây. Đơn chưa xử lý từ ca cũ vẫn nằm trong hàng đợi.
- Đạt 3 kiểm thử ước tính, 16 kịch bản API trên DB tạm, 12 kiểm thử frontend, lint và build. Chrome đã thử QR 390 px đến duyệt, bếp, thông báo thu ngân và khách.

## Đợt 35 · Ca thu ngân

- Admin và thu ngân vào /shifts, mỗi tài khoản chỉ được mở một ca và chốt ca của mình. Admin xem 30 ca mới nhất của cả nhóm. Thu ngân chỉ xem ca của mình.
- Tiền mặt dự kiến bằng tiền đầu ca cộng khoản CASH đã nhận trong ca. POS thu ngay, xác nhận thủ công và thu tại bàn (kể cả thu một phần) gắn vào ca đang mở của người thao tác. Chuyển khoản và MoMo hiển thị riêng. VNPAY tự động và các khoản ngoài ca không gắn với ca mới.
- Khi chốt phải kiểm đếm và giải thích nếu lệch. Nếu vừa thêm khoản thu thì tải lại số liệu trước khi chốt. XAMPP đã áp dụng 20261228110000_cash_shifts.
- Đạt 17 kịch bản API MySQL tạm, 12 test frontend, lint và build. Chrome đã thử thu ngân mở ca 100.000 đ, chốt 99.000 đ, bắt buộc ghi chú và Admin xem lịch sử bằng tiếng Anh ở 390 px.

### Bảng việc chưa hoàn thành

| Đợt | Cần kiểm tra |
| --- | --- |
| 1–6 | Quét QR bằng hai điện thoại thật cùng Wi-Fi, in giấy, chấm công camera/GPS, Google Login, Gemini và đánh giá món trên UI |
| 7 | Chủ tài khoản kiểm tra VNPAY Sandbox báo website chưa được phê duyệt. Chưa có xác nhận IPN thực tế |
| 7, 9 | So sánh VietQR giỏ hàng và Hồ sơ với ứng dụng ngân hàng, dừng trước khi chuyển tiền thật |
| 8 | Thử chuyển/gộp bàn, chia theo món, NO_SHOW, hoàn voucher, MoMo thủ công và mở lại VNPAY trực tiếp trên giao diện |
| 10 | Thử hủy đơn, mất mạng và cập nhật thanh toán giỏ hàng giữa hai thiết bị. AR và chấm công còn gói JS trên 500 KB |
| 11, 12 | Đối chiếu bản in thật và kiểm tra thiết bị cảm ứng, nhất là bảng chấm công, voucher có nhiều dòng, tên dài và menu thu gọn |
| Sau duyệt | CI, Vercel, Render, Aiven, dthynh.shop, IPN HTTPS và QR qua 4G vẫn hoãn. Chỉ push dev khi được duyệt |
| 13 | Thử trong ca đông với nhiều bàn, đơn bếp trên 20 phút. |
| 14 | Kiểm tra đăng ký tài khoản thật, gợi ý chatbot với Gemini, thanh toán thực và thao tác QR trên điện thoại cảm ứng. |
| 16 | Kiểm tra trực quan trên trình duyệt (desktop & mobile) hệ icon `lucide-react`, font Be Vietnam Pro/Playfair Display, luồng `CHEF` giữa `/kitchen` ↔ `/checkin`. |
| 17 | Kiểm tra trực quan trên trình duyệt (desktop & mobile) skeleton & stepper giỏ hàng Trang chủ, 2 tab & thông báo đáy ở `TableOrderPage`, Chọn tất cả & tóm tắt bám dính ở `CartPage`, badge trạng thái gọn ở `ProfilePage`. |
| 18 | Kiểm tra trực quan trên trình duyệt (desktop & mobile) `ConfirmModal` ở `TableManagerPage`, `AdminOrderPage` và `MenuPage`, skeleton & tooltip VND ở `DashboardPage`, thời gian chờ `Yêu cầu tại bàn`, thẻ mobile và badge ở `AdminTimekeepingPage`, mở xem 3D động tại `MenuPage`. |
| 19 | Rà thêm màn hình và trạng thái chưa đo trên thiết bị thật. Hai lỗi thẻ Dashboard và bàn phím tab QR đã sửa và kiểm tra trên Chrome. |
| 21 | Thử luồng duyệt đơn đầu với hai điện thoại thật và QR qua 4G trên bản triển khai thử. |
| 22–25 | Đã triển khai bản demo Northflank đến đợt 28. Còn thử QR qua 4G trên điện thoại thật. |
| 26 | Thử cảnh báo đơn QR chờ duyệt trên hai thiết bị thật. |
| 28 | Thử âm báo trên loa tại quầy và thao tác gọi thêm bằng điện thoại thật. |
| 29 | Bản sửa local chưa đưa lên cloud. Thử đổi Wi-Fi sang 4G trong lúc gửi món và kiểm tra trên máy bếp thật. |
| 30 | Còn kiểm tra bản in, camera và trạng thái hiếm trên thiết bị thật. |
| 31 | Đối chiếu giá mẫu và món áp dụng trước vận hành. Bản local chưa triển khai. |
| 32–33 | Nhập giá, tồn và công thức theo dữ liệu thực tế. Migration cloud chưa chạy. |
| 34 | Hiệu chỉnh thời lượng và số đơn song song bằng dữ liệu ca thật. Chưa triển khai cloud. |
| 35 | Chưa thử đối chiếu két tiền thật và chưa triển khai cloud. |

## Đợt 35A–35E – Công thức, sơ chế và sổ tay bếp

- Mẫu demo gồm 25 món, 83 nguyên liệu và 242 dòng định lượng. Giá và thời gian là giả định. Chạy node prisma/detailed-recipes.cjs --local-demo trong backend sau khi nạp bộ công thức gốc trên XAMPP. Script từ chối ghi đè công thức khác mẫu. Northflank chỉ nâng cấp bộ demo đúng 25 món, 29 nguyên liệu trên restaurant_demo với đúng FRONTEND_URL.
- Admin mở Kho nguyên liệu → Sơ chế theo mẻ. Khai báo mã thành phẩm riêng, chọn đầu vào và nhập lượng dự kiến, thực thu cùng đơn vị đầu ra. POST /api/inventory/batches dùng UUID chống lặp, ghi PrepBatch và StockMove trong một transaction. Giá tồn mới tính bình quân gia quyền. Báo cáo chênh lệch từng mẻ ở Lịch sử kho, tách khỏi phiếu hủy WASTE.
- Khi bán chỉ trừ các dòng trên công thức. Nếu tự nấu nước dùng thì chỉ khai báo nước dùng trong món, nguyên liệu nấu nước dùng thuộc phiếu sơ chế. Số phần có thể bán tính riêng từng lựa chọn, không cộng dồn các món dùng chung tồn kho.
- Admin và CHEF mở Sổ tay bếp trong màn hình bếp hoặc trên phiếu món. API orders/kitchen/guide/:id chỉ trả công thức, không trả giá vốn. Hướng dẫn song ngữ nằm tại frontend/src/pages/kitchenGuides.js, tra theo tên món. Món đổi tên cần cập nhật hướng dẫn.
- Kiểm thử 23/23 trên MySQL tách biệt, kiểm tra nâng cấp 15 → 25 món, chạy lại không tăng kho. Trước khi dùng thật cần duyệt định lượng, dị ứng, quy trình bếp và đối chiếu két tiền trên thiết bị.

## Đợt 36 – Nhật ký nhân viên

- Admin → Nhân sự → Nhật ký nhân viên (/admin/activity). GET /api/activity chỉ dành cho ADMIN, 20 dòng/trang, lọc tài khoản, thao tác, ID đối tượng, ngày theo giờ Việt Nam.
- StaffActivity lưu ID, tên đăng nhập, vai trò lúc thao tác và các trường nghiệp vụ chọn lọc trong cùng transaction. Không lưu nội dung yêu cầu, mật khẩu hoặc token. Không có API sửa/xóa nhật ký.
- Ghi từ khi bật tính năng cho POS, trạng thái đơn, gán bàn, chuyển/gộp và thu tiền bàn, thực đơn, quản lý voucher, vật tư, định lượng và sơ chế. Không hồi tố, không theo dõi đăng nhập hoặc mọi thay đổi nhân sự.
- Migration 20261228130000_staff_activity. Đã chạy kiểm thử trên DB riêng, build frontend và lint file đã sửa.

## Đợt 37–38 – Báo cáo món và hàng chờ

- ADMIN → Kinh doanh → Hiệu quả món ăn (/admin/dish-report). GET /api/dish-report?days=30 hỗ trợ 7, 30, 90 ngày gồm hôm nay theo giờ Việt Nam. Chỉ tính đơn thu đủ tại biên nhận cuối, loại đơn hủy và cần hoàn tiền. Đơn cũ thiếu biên nhận lấy ngày tạo và hiển thị cảnh báo. Doanh thu, lãi và biên lãi chỉ cho phần đã lưu DishCost. Không nội suy giá vốn đơn cũ.
- ADMIN và CASHIER → Bàn và thu ngân. Sơ đồ dạng lưới lọc khu vực. Admin dùng Sắp xếp bàn để đặt tên khu vực và thứ tự. Mặc định tất cả bàn ở Sảnh chính. Hàng chờ dùng tên gọi và số khách, không yêu cầu số điện thoại. Gợi ý theo thứ tự đến và bàn nhỏ nhất đủ ghế, loại bàn có lịch trong 90 phút. Gợi ý không giữ chỗ. Xếp bàn mở TableVisit và ghi nhật ký trong cùng transaction.
- Migration 20261228140000_waitlist thêm WaitEntry, Table.zone và Table.position. Triển khai backend trước frontend. Kiểm thử 26/26 trên DB tạm gồm hai nhóm tranh cùng bàn, chặn lịch trùng, kiểm tra giá vốn, phân quyền và nhật ký. Bản cloud demo dùng nhánh demo-northflank.

## Đợt 39–40 – Hội viên và xuất báo cáo

- Điểm được tính lại từ tổng tiền sau giảm giá của đơn COMPLETED + PAID gắn tài khoản CUSTOMER, loại REFUND_REQUIRED. Mỗi 10.000 VND cộng dồn tính 1 điểm. Ngưỡng Thành viên, Bạc, Vàng, Kim cương lần lượt 0/100/300/600. Không quy đổi thành tiền. /profile xem điểm của mình, ADMIN tra cứu /admin/members. API /api/loyalty/me và /api/loyalty.
- ADMIN xuất Excel và PDF tiếng Việt từ Tổng quan theo kỳ hoặc Hiệu quả món ăn theo 7/30/90 ngày. Thêm format=xlsx hoặc pdf cho API doanh thu và dish-report. Báo cáo món xuất đủ danh mục, không giới hạn bởi ô tìm kiếm.
- prisma/sales-demo.cjs chỉ nạp tự động qua demo-catalog.cjs có chốt URL và database demo. Tạo 12 tài khoản CUSTOMER khóa đăng nhập, 118 đơn lịch sử có tiền thu và giá vốn mô phỏng trong 29 ngày trước, 4 voucher công khai trong 90 ngày. Tiền tố DEMO40- cho tài khoản và posRequestId. Không tác động tồn kho, ca hay cổng thanh toán. Báo cáo bao gồm các giao dịch mẫu và hiển thị số lượng. Không áp dụng cho dữ liệu thật.
- Đã kiểm tra chạy lại script không nhân đôi đơn, đối soát biên nhận và tồn kho trên DB tạm. Bộ kiểm thử backend 28/28.


## Đợt 41 — Sửa lỗi QA và tối ưu trên nhánh riêng (26/12/2026)

- Đăng ký/đổi mật khẩu: mật khẩu mới tối thiểu 8 ký tự, tối đa 72 byte; đăng nhập vẫn hỗ trợ tài khoản cũ 6 ký tự. Đổi mật khẩu tăng sessionVersion, ngắt Socket.IO phiên cũ, giao diện yêu cầu đăng nhập lại. Giới hạn lần đăng nhập lỗi riêng theo tài khoản/IP.
- Chấm công: API kiểm tra descriptor 128 số hữu hạn, so sánh với dữ liệu lưu ở máy chủ, tọa độ/độ chính xác và khoảng cách. /auth/me chỉ trả hasFaceData; đăng ký lại phải xác nhận mật khẩu. Thiết bị gửi GPS và descriptor nên vẫn có thể bị giả mạo; không tuyên bố xác thực liveness/chống gian lận tuyệt đối. Kiểm tra thực tế trên camera/GPS trước khi dùng.
- Kho: StockMove.requestId (UUID) duy nhất, retry cùng dữ liệu không sinh phiếu hoặc trừ/nhập lần hai; cùng mã khác nội dung bị từ chối. Khi món có công thức, chỉ bán size/topping đã khai báo lượng bổ sung; món chưa có công thức vẫn bán như trước và không tính giá vốn.
- Dùng một Prisma Client / pool trong mỗi tiến trình backend. Phân trang lịch sử kho (60/trang), chấm công (50/trang); SQL tổng hợp công tháng loại bản ghi cũ trùng ngày. Báo cáo món phân trang giao diện nhưng xuất file đầy đủ. Không thêm index khi chưa có benchmark dữ liệu lớn.
- Cấu hình PUBLIC_API_URL (origin HTTPS của backend, không có đường dẫn); nếu không đặt, production dùng HTTPS cho URL uploads. TRUST_PROXY_HOPS chỉ đặt khi đã xác nhận cấu trúc reverse proxy tin cậy. Cache dài cho assets đã hash và ngắn cho ảnh/model, HTML không cache dài. Nén 3 panorama xuống 4096×2048 và texture model lớn xuống tối đa 2048 pixel; dữ liệu mesh không đổi. Sáu asset từ 146.87 MB xuống 35.52 MB (giảm 75.8%, không phải dung lượng lần tải trang đầu).
- Migration mới 20261228150000_stock_move_idempotency chỉ thêm cột nullable và unique index. Kiểm tra MySQL demo riêng: 15 migration; 29 testcase backend và 12 testcase frontend, lint/build đạt. Việc test dựa trên dữ liệu giả lập, không giao dịch thật. Bản Northflank, database thật và main/dev/demo-northflank không đổi.
- Khi đưa lên cloud cần backup database demo, áp dụng migration rồi triển khai backend/frontend cùng bản; kiểm tra QR 4G, hiển thị ảnh, camera/GPS thật và 360/AR. Không rerun template tạo lại tài nguyên hoặc seed dữ liệu hiện có.

## Đợt 42 — Thực đơn song ngữ và chia gói tải theo chức năng
- frontend/src/dishes.json chứa 25 tên món đối chiếu API demo. Thêm bản dịch khi đổi tên hoặc tạo món. Tìm bằng tiếng Anh hoặc tiếng Việt không dấu. Giữ nguyên dữ liệu đơn và tên gốc khi chưa có bản dịch.
- Tách Three.js và TensorFlow để cache riêng. Tổng dung lượng khi mở tính năng lần đầu gần như cũ. TensorFlow còn trên 500 kB. Không thay đổi schema hay seed.

## Đợt 43–44 — QA và chuẩn bị bảo vệ
- Đợt 43 chạy 29 test backend trên DB tạm và 14 test frontend. Đo 7 trang ở 360 px. Không phát sinh đơn cloud.
- Đợt 44 ẩn thống kê kho khi chưa có kết quả, hiển thị trạng thái tải, thêm nhãn phân trang kho. Nút nhỏ của kho và báo cáo món có vùng chạm tối thiểu 44 × 44 px dưới 768 px. Test frontend, lint, build đạt. Đo CSS mẫu ở 360, 767, 768 và 1280 px. Chưa xác nhận trên thiết bị thật.
- Xem KICH_BAN_BAO_VE_44.md. Còn kiểm tra tự động triển khai, thiết bị thật, thanh toán và dịch vụ bên ngoài. TensorFlow vẫn có cảnh báo kích thước.
