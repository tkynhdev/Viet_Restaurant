# Viet Restaurant — tài liệu bàn giao

Cập nhật 28/12/2026 · Local trên nhánh `design/editorial-viet-20261227` · [README](README.md) · [Docker](README.docker.md)

## Trạng thái hiện tại

- Giữ giao diện Culinary. Chưa push các thay đổi local, chưa triển khai bản này lên Northflank. Không push hoặc merge vào main. Chờ chủ dự án duyệt trước khi cập nhật cloud. Giữ nguyên dthynh.shop.
- **Bắt đầu buổi tiếp theo với [46A và 46B](#con-mo)**. Chủ dự án phụ trách tài khoản Sandbox và xác nhận thông tin nhận tiền. Không chuyển tiền thật trong kiểm thử tự động.
- [Trang chủ](http://localhost:5173/) · [Dashboard](http://localhost:5173/dashboard) · [Tour 360°](http://localhost:5173/tour-360) · [Chấm công](http://localhost:5173/checkin) · [API món](http://localhost:5000/api/menu).
- Người dùng đã xác nhận luồng QR local hoạt động. Cần thử riêng bản Culinary trên 4G sau khi triển khai. Các ghi chú Vercel, Render và Aiven bên dưới là lịch sử. Dùng bảng việc còn mở dưới đây khi trạng thái cũ khác với lần kiểm tra mới.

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

| Đợt | Việc tiếp theo | Điều kiện hoàn tất |
| --- | --- | --- |
| **46A** | VNPAY Sandbox — mã 71, chờ duyệt merchant | Merchant được duyệt, thanh toán thử thành công, hủy và gửi lại thông báo đều cho trạng thái đúng. |
| **46B** | MoMo cá nhân và VietQR — đã kiểm thử local, chờ xác minh tài khoản nhận | Đối chiếu người nhận, số tiền, mã đơn và cách xác nhận thủ công. Không tự coi quét mã là đã thanh toán. |
| 47 | Kiểm tra thiết bị thật | Thử kéo, chụm phóng to, chuyển cảnh và xoay màn hình tour trên điện thoại. Thử camera/GPS, quyền bị từ chối và in hóa đơn trên thiết bị thật. |
| 49 | Tối ưu thêm nếu cần | TensorFlow 531,50 kB sau minify, 130,24 kB gzip. Đo lần mở chấm công trên điện thoại cấu hình thấp trước khi cân nhắc thay thư viện. Cảnh báo 500 kB không chặn build. |
| 50 | Northflank, chờ duyệt | Đổi khóa Gemini từng chia sẻ, cập nhật bí mật ngoài Git, sao lưu DB demo, kiểm tra migration, triển khai đúng nhánh được duyệt. Kiểm tra QR bằng 4G, bếp, thu ngân và tour. Không seed đè dữ liệu. |
| 51 | Báo cáo và bảo vệ | Chụp lại các màn hình thay đổi, bổ sung bằng chứng kiểm thử và giới hạn thực tế vào báo cáo, cập nhật kịch bản demo. |

### Checklist thanh toán buổi tiếp theo

1. **46A** — Kiểm tra trạng thái phê duyệt VNPAY Sandbox. Lần trước cổng báo “Website này chưa được phê duyệt”. Đối chiếu `VNP_TMN_CODE`, `VNP_HASH_SECRET`, `VNP_URL`, `VNP_RETURN_URL` trong `backend/.env`. Không ghi giá trị bí mật vào tài liệu, log hay Git. Khởi động lại backend sau khi đổi.
2. Phân biệt trang trả về trình duyệt và IPN máy chủ `/api/payment/vnpay_ipn`. Cổng ngoài không gọi được localhost. Khi chưa có URL công khai được duyệt, ghi riêng kết quả mô phỏng và phần IPN chưa xác nhận. Thử đúng tiền, sai tiền, hủy, tải lại và thông báo lặp. Đối chiếu Order, Payment, hóa đơn và doanh thu để tránh ghi hai lần.
3. **46B** — Dùng đơn demo riêng cho từng phương thức. Kiểm tra QR/nội dung chuyển khoản, trạng thái chờ, xác nhận của thu ngân và báo cáo ca. Thử sai mã, thiếu tiền và xác nhận lặp. Ghi rõ phần đối soát thủ công và phần chưa kiểm tra với ngân hàng thực.

Mỗi báo cáo tiến độ giữ số đợt gốc của việc chưa xong. Các checklist từ đợt 8 và 35 là lịch sử.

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

## Bàn giao local đợt 45–49 · 28/12/2026

- **45 và Culinary** — Giao diện khách hàng, đăng nhập, hồ sơ, giỏ hàng, đặt bàn, trợ lý và tour được tích hợp trên local. Chưa xác nhận toàn bộ luồng trên bản cloud. Không thay đổi Billing để thử Gemini.
- **46C** — Chat và dự báo dùng Gemini 3.1 Flash-Lite. Dự báo ưu tiên `GEMINI_FORECAST_API_KEY`, sau đó dùng khóa chat rồi khóa chung. Khóa đặt ở backend. Dashboard đã nhận HTTP 200 và hiển thị dự báo thật từ dữ liệu tổng hợp. Có kiểm tra JSON và xử lý thiếu dữ liệu, lỗi hạn mức. Không coi dự báo là doanh thu thực thu.
- **47** — Kiểm tra Chrome ở 360/390 và 1366 px. Đã sửa bố cục tên, email, thẻ thành viên, nút ngôn ngữ và khoảng trống giữa nút chat với nút áp mã. Kiểm tra bổ sung tour Pannellum tại 1366 × 820 và 390 × 820 giả lập. Cả hai tải đủ `cong_vao.jpg`, `ban_tiec.jpg`, `phong_vip.jpg` từ `frontend/public/images360`, chuyển Sảnh → Bàn tiệc → VIP → Sảnh bằng nút chọn cảnh. Chưa thử cử chỉ trên máy thật.
- **48** — MySQL tạm riêng đã dọn sau kiểm thử. 12 bàn, 24 phiên khách, gửi lại yêu cầu, duyệt đồng thời, bếp chế biến, hai thu ngân cùng chốt. Mỗi bàn chỉ một lần chốt thành công, lần còn lại HTTP 409. Số khoản thu và doanh thu khớp.
- **49** — API lịch sử đơn giới hạn ADMIN, CASHIER và STAFF. CHEF dùng API bếp. Kiểm tra Bearer và hạn JWT, tránh lưu cache API, ẩn query và mã bàn trong log truy cập, giới hạn dự báo 5 lần/phút/tài khoản admin. Đây là kiểm thử chức năng và phân quyền, chưa phải kiểm toán bảo mật toàn diện.
- **49, chatbot** — Giờ Việt Nam 11:30–14:00 và 17:00–22:30. Câu hỏi giờ phổ biến bằng tiếng Việt/Anh trả lời tại backend. Bản nháp đặt bàn qua chat loại giờ nghỉ và đúng mốc đóng cửa. Đã thử 8 mốc thời gian và hỏi Gemini lúc 15 giờ. Quy tắc này chỉ được xác nhận cho chatbot.
- **49, chấm công** — Xác nhận phiên trước khi nạp thư viện và mô hình. Không tải tệp mô hình tại Dashboard. Chrome camera giả lập ghi nhận 9 yêu cầu tệp lần đầu và không thêm yêu cầu khi vào lại trong cùng phiên SPA. Kích thước TensorFlow vẫn còn cảnh báo, không tăng ngưỡng để che cảnh báo.
- **Kết quả gần nhất** — Backend 32/32, frontend 19/19, lint và build đạt. Backend dùng DB kiểm thử tạm và Gemini giả lập cho kiểm thử tự động. Kiểm tra Gemini thật riêng trên local. Không dùng DB nhà hàng để chạy bộ test tích hợp.

## Đợt 49A–49E · 28/12/2026 · Kiểm thử lại trên local

- 49A–B. Chatbot, POST /api/reservations và POST /api/orders có bookingInfo cùng kiểm tra giờ Việt Nam. Khớp lịch Culinary Thảo Điền 11:30–14:00 và 17:00–22:30, Trung tâm 17:00–22:00. Mốc đóng không nhận khách. Mặc định Thảo Điền nếu không gửi branchId. Nhánh được ghi trong ghi chú khi gửi branchId, chưa tách riêng kho hoặc bàn theo chi nhánh. Chấp nhận định dạng số Việt Nam 0 và +84, lưu dạng 0. Không kiểm tra thuê bao thật. Đơn mang về không bắt buộc đặt bàn.
- 49C. Chỉ tải voucher công khai khi cần hiển thị ưu đãi. Chrome local 360 px, giả lập voucher chậm 3 giây, món đầu tiên xuất hiện trong DOM sau 200–206 ms so với 3168–3171 ms trước sửa. Không suy rộng sang tốc độ 4G.
- 49D–E. 36/36 backend và 21/21 frontend, lint và build đạt. 6/6 ca đặt bàn ban đầu đã đạt khi thử lại. Tám yêu cầu đặt bàn cùng mã nhận một lần 201, bảy lần 200, DB tạm chỉ có một bản ghi. Tách máy chủ test để tránh cộng dồn giới hạn IP với bài ca đông. Không thay giới hạn thực tế 600 yêu cầu/15 phút, cần theo dõi HTTP 429 nếu nhiều thiết bị dùng chung IP.
- Trên Chrome, thử giỏ hai tab, API thực đơn lỗi 503 và phục hồi đủ 43 món, đổi chi nhánh cho chat, voucher và mất phản hồi lúc gửi đơn/đặt bàn. Các thao tác gửi lại trên trình duyệt dùng phản hồi giả lập, xác nhận giữ nguyên mã và nội dung. Kiểm tra chống tạo trùng riêng trên MySQL tạm, đã dọn. Không giao dịch thật.
- Giữ nguyên giao diện Culinary. Chưa push, chưa deploy. Tiếp tục 46A và 46B theo bảng còn mở. Cảnh báo TensorFlow và các mục thiết bị thật giữ nguyên.

## Đợt 49F–49J · 28/12/2026 · Frontend Culinary local

- 49F. Hộp đặt bàn hướng dẫn khách liên hệ nhân viên để vào danh sách chờ. Đã bỏ nút mở biểu mẫu thử. Không mở API chờ nội bộ cho khách.
- 49G. Lưu mã đặt bàn gần nhất theo tài khoản hoặc khách vãng lai, đọc lại đến 24 giờ sau giờ hẹn. Chỉ lưu ID và hạn dùng cho tính năng này. Có nút sao chép và phương án chọn mã thủ công khi không có quyền clipboard. Tra cứu trực tuyến chỉ dùng lịch của tài khoản đã đăng nhập.
- 49H. Kiểm tra số 0 và +84 trước khi gửi đặt bàn và đơn kèm bàn. Giữ nguyên luồng mang về.
- 49I. Lọc yêu cầu chờ duyệt quá giờ, hiển thị nhắc liên hệ khách, chặn duyệt trên giao diện và tại API trong transaction. Không tự hủy đơn.
- 49J. Bộ lọc mobile đủ chiều rộng, nhãn thẻ đơn/lịch/hồ sơ và gợi ý đặt bàn có bản tiếng Anh. Kho và ca thu ngân có gợi ý cuộn khi bảng rộng hơn vùng chứa.
- Kiểm thử đạt 37/37 backend (DB tạm), 23/23 frontend, ESLint, build. Chrome 360 và 1366 px kiểm tra lại bộ lọc, bảng và ngôn ngữ. Đặt bàn, đơn và clipboard dùng mô phỏng trong bài test trình duyệt. Mã 67421 giữ sau tải lại, số abc gửi 0 yêu cầu. Chưa push, vẫn còn cảnh báo TensorFlow. Tiếp tục 46A–46B theo bảng việc còn mở.

## 46A–46B — kết quả local, chưa push

- VNPAY Sandbox trả Error 71 (The terminal (website) not approved) khi mở trang thanh toán đơn giả 50.000 ₫. Không nhập thẻ. Chủ dự án kiểm tra thư duyệt, liên hệ VNPAY hoặc đăng ký lại tại https://sandbox.vnpayment.vn/devreg. Cập nhật cặp mã và khóa đúng merchant trong backend/.env, khởi động lại backend. Return URL local chỉ phục vụ trình duyệt. VNPAY cần truy cập được IPN /api/payment/vnpay_ipn qua HTTPS để đối soát thực tế. Chưa mở tunnel hay deploy.
- IPN giả lập có ký trong bộ test đã kiểm tra sai số tiền, hủy, gửi lại, thành công sau thất bại và hủy muộn. Không coi redirect là chứng từ thanh toán.
- Đơn trực tuyến MoMo/VietQR chưa thanh toán ngoài lượt bàn cần ADMIN hoặc CASHIER kiểm tra tài khoản nhận và nhập số tiền cùng ORDER <id>. Server kiểm tra trong transaction. Không tự xác minh với ngân hàng. POS và thu tại bàn giữ luồng riêng. Kiểm tra người nhận tại frontend/src/utils/checkoutPayment.js và bankTransfer.js trước khi dùng thật.
- 37/37 backend trên MySQL tạm (gồm xác nhận đồng thời, sai mã/số tiền, phân quyền và tổng ca), 23/23 frontend, lint và build đạt. Chrome API giả lập VietQR 360 px, MoMo 1366 px chặn nhập sai và gửi đúng một yêu cầu khi khớp. Còn cảnh báo face-tensor 531,50 kB. Chưa thử giao dịch thật.

## Đợt 50 — Nhà cung cấp và lô nhập (local, chưa push)
- Admin → Kho nguyên liệu → Lô & nhà cung cấp. Tạo/sửa/ngưng nhà cung cấp, nhập theo lô với NSX, HSD và đơn giá, xem chi phí theo nhà cung cấp, ghi hủy theo lô, tổng giá trị hao hụt toàn kho. Cảnh báo còn tối đa 7 ngày, dùng đến hết ngày HSD theo giờ Việt Nam.
- Migration 20261229090000_supply_lots đã áp dụng vào restaurant_db local. Xuất FEFO cho bán, sơ chế và xuất khác, loại lô hết hạn khỏi khả dụng. Hoàn đúng lô khi hủy đơn. Tồn cũ, nhập nhanh và đầu ra sơ chế là tồn ngoài lô, không có HSD, dùng sau lô hợp lệ. Chọn Nhập theo lô để theo dõi hạn.
- Backend 38/38 trên MySQL tạm, frontend 23/23, lint và build đạt. Chrome 360/1366 px với API mô phỏng cho thêm nhà cung cấp, nhập và ghi hủy. Không nạp dữ liệu thử vào DB chính. Tạm hoãn 46A/B, 47, cảnh báo TensorFlow 49 và deploy Culinary.

## Đợt 51 — Phân ca và bảng lương tạm tính (local, chưa push)
- Admin → Chấm công nhân viên → Phân ca & bảng lương (/admin/timekeeping). Chọn tháng, xếp/sửa một ca mỗi nhân viên mỗi ngày, nhập 2 đơn giá VND/giờ, duyệt số phút sau ca, lọc nhân viên, xuất Excel toàn tháng gồm tổng hợp và chi tiết. Không xóa ca đã có lượt chấm. Đưa phút duyệt về 0 trước khi sửa ca. Nhật ký SHIFT_PLAN, SHIFT_REMOVE, SHIFT_OT.
- Chấm công hiển thị giờ ca hôm nay, xác định trễ theo giờ bắt đầu hoặc 08:30 khi chưa có ca. Ngày Việt Nam, không qua đêm. Tính theo phút trọn trong ca, cộng số phút làm sau ca đã duyệt. Làm tròn từng phần mỗi ngày đến VND. Chưa xếp ca, thiếu giờ hoặc giờ không hợp lệ thì không cộng. Bảng lương tạm tính, chưa có khấu trừ, nghỉ giữa ca, khóa kỳ hoặc chi trả.
- Migration 20261229110000_work_shifts đã áp dụng restaurant_db local. Kiểm thử 39/39 backend, 23/23 frontend, lint, build, kiểm tra giá trị Excel. Chrome 360/1366 px chạy API local trên MySQL tạm với dữ liệu công giả lập, đã dọn DB tạm. Không seed vào DB chính. Giữ Culinary, chưa deploy. Tạm hoãn 46A/B, 47, cảnh báo TensorFlow 49 và cloud. Tiếp theo dự kiến 52 gợi ý món, 53 RFM, 54 combo.

## Đợt 52 — Gợi ý món trong trợ lý Culinary (local, chưa push)
- Trang chủ → Trợ lý đặt bàn → Gợi ý theo sở thích. Nhập tổng ngân sách và 1–20 người, chọn nhóm món. Khách hàng đăng nhập có thể bật ưu tiên theo 30 đơn gần nhất đã hoàn thành, đã thanh toán và không chờ hoàn tiền. Không lưu lựa chọn vào phiên Gemini.
- POST /api/ai/recommendations xếp hạng theo nội dung tên món, đánh giá và lịch sử tài khoản đã xác thực. Không gọi Gemini. Tối đa 3 phương án thay thế, mỗi phương án cùng một món cho cả nhóm, một phần/người, không tự thêm vào giỏ. Loại món tắt bán, thiếu công thức cơ bản, thiếu tồn khả dụng sau khi trừ lô quá hạn hoặc vượt ngân sách. Kiểm tra lại khi thêm. Không giữ kho, không dùng để xác nhận dị ứng hay chế độ ăn.
- 40/40 backend với MySQL tạm, 23/23 frontend, lint và build đạt. Chrome local 360 và 1366 px thử chọn bò 2 người 200.000 ₫, giỏ tạm nhận 2 phần, không tạo đơn. Chrome 390 px thử tiếng Anh và ngân sách không đủ. Không migration. Giữ cảnh báo TensorFlow 531,5 kB. Chưa push/deploy. Tạm hoãn 46A/B, 47, 49 và cloud. Dự kiến tiếp theo 53 RFM, 54 combo.

## Đợt 53 — Phân tích khách hàng RFM (local, chưa push)
- Admin → Khách hàng thân thiết → Phân tích RFM (/admin/members). Giữ tab hạng thành viên và điểm hiện có. GET /api/loyalty/rfm dành riêng Admin, tìm theo tài khoản, bộ lọc nhóm, tổng theo nhóm trên toàn bộ kết quả tìm kiếm, phân trang 20 dòng. Chỉ gợi ý chăm sóc, không tự gửi tin.
- R là số ngày từ lần mua gần nhất theo giờ Việt Nam. F và M là số đơn và tổng tiền trong 90 ngày kể cả hôm nay. Tính mỗi đơn COMPLETED, PAID không chờ hoàn đúng một lần theo phiếu thu cuối, thiếu phiếu dùng ngày tạo đơn.
- Ngưỡng đề xuất theo thứ tự: chưa có đơn hợp lệ → chưa mua, R > 30 → nguy cơ rời bỏ, F ≥ 5 và M ≥ 1.000.000 ₫ → VIP, F ≥ 3 → trung thành, chỉ có 1 đơn hợp lệ từ trước đến nay → khách mới, còn lại → quay lại. Không thay đổi hạng tích điểm.
- 41/41 kiểm thử backend, 23/23 frontend, lint và build đạt. Chrome 360/1366 px với API local và MySQL tạm thử lọc VIP/nguy cơ, tìm kiếm, kết quả trống, quay về hạng thành viên. Đã dọn DB tạm. Không migration hay thêm dữ liệu vào DB chính. Còn cảnh báo TensorFlow 531,5 kB. Tạm hoãn 46A/B, 47, 49 và deploy. Tiếp theo dự kiến 54 combo và khuyến mãi theo giờ.

## Đợt 54 — Combo và Happy Hour (local, chưa push)
- Admin → Ưu đãi → Tạo voucher (/admin/vouchers). Bật Combo để chọn 2–12 món khác nhau có công thức (1–20 phần mỗi món), Happy Hour để giới hạn theo giờ Việt Nam lúc đặt, hoặc kết hợp. Giờ bắt đầu được tính, giờ kết thúc không tính, hỗ trợ qua đêm. Bật công khai để hiện ở /uu-dai.html.
- Giỏ đặt món online Culinary và React tự tìm ưu đãi combo/giờ công khai giảm nhiều nhất qua POST /api/vouchers/best khi chưa nhập mã. Mã nhập tay được ưu tiên, không cộng dồn. Mỗi đơn dùng một lượt. Giảm theo số bộ đủ món và giới hạn trong giá trị bộ, không phân bổ giảm sang món lẻ. Backend kiểm tra lại giá/giờ/lượt khi tạo đơn. Trừ và hoàn nguyên liệu qua công thức và FEFO sẵn có. Không đổi giá POS hoặc QR tại bàn.
- Đã áp dụng 20261229120000_voucher_deals tại restaurant_db local, thêm Voucher.deal JSON nullable. Không thêm ưu đãi mẫu vào DB chính. 42/42 backend, 23/23 frontend, lint/build đạt. Chrome 360 và 1366 px với MySQL tạm thử tạo combo Happy Hour, thêm combo, giá 60.000 → 48.000 ₫, tự áp dụng và kiểm tra giỏ React. Dọn DB tạm. Web local đang chạy. Tạm hoãn 46A/B, 47, cảnh báo TensorFlow 531,5 kB và cloud.

## Đợt 55A–55E — Kiểm tra hồi quy và sửa lỗi local, chưa push
- 55A — Chặn vừa hủy vừa thu tiền. Chỉ ADMIN/CASHIER xác nhận thu, đơn thuộc lượt bàn thu ở Bàn và Thu ngân. ADMIN ghi nhận chứng từ hoàn VNPAY đã thực hiện bên ngoài, lưu nhật ký và chặn ghi trùng. Không gọi API hoàn tiền thật.
- 55B — Đơn 0 đồng có thể hủy trước khi nấu và hoàn kho, lượt mã. Khóa đổi tên voucher đang có lượt dùng. Cả giỏ Culinary và React cho khách chủ động dùng giá gốc nếu không tải được ưu đãi.
- 55C — Sắp lại thứ tự reset seed cho lô hàng, nhà cung cấp, ca nhân sự. Đã chạy seed trên DB tạm riêng có lô và ca. Không reset hoặc seed DB chính.
- 55D — Đề xuất món từ chatbot theo ID, kiểm tra số lượng và giá trước khi xác nhận. Bảng lương tải lại theo socket chấm công. Lọc khách trước khi tổng hợp RFM, tách lịch sử nhập lô thành 25 dòng/trang, tính tổng theo nhà cung cấp và giữ mã lô đã dùng trong lịch sử kho.
- 55E — Thay phụ thuộc Express từ backend trong plugin Vite bằng sirv của frontend, Dockerfile dùng npm ci, CI có npm test frontend. Đã thử cài sạch và chạy Vite độc lập có template local. Docker Engine tắt nên chưa thử build image. Template frontend/.culinary-local chưa được Git theo dõi, cần kiểm tra trước khi deploy.
- Kiểm thử local đạt 42/42 backend và 24/24 frontend, lint, build. Chrome 360/1366 px thử kho, combo, lỗi API ưu đãi ở hai giỏ, xác nhận giỏ bằng phản hồi AI mô phỏng, bảng lương và RFM. IPN kiểm thử bằng dữ liệu ký giả lập. DB tạm đã dọn. Không thêm migration.
- Còn mở 46A/B thanh toán thật, 47 tour và thiết bị, 49 face-tensor 531,50 kB. Chưa chạy Docker, chưa push/deploy, chưa nạp thêm dữ liệu demo đợt 56.

## Đợt 56 — Dữ liệu demo Culinary (28/12/2026, chỉ local)
- Đã chạy node prisma/demo56.cjs --apply-local trong backend, giới hạn restaurant_db trên 127.0.0.1:3306 ngoài production. Một transaction, thấy DEMO56-Mai thì bỏ qua. Không reset seed. Không đổi giao diện hay schema. 9 tài khoản demo khóa đăng nhập, không đặt mật khẩu.
- Kho → Lô & nhà cung cấp có 3 nhà cung cấp, 10 lô kèm phiếu nhập cộng vào tồn 9 nguyên liệu. Cà chua có hai hạn dùng thử FEFO. Lúc nạp có 3 lô còn hạn tối đa 7 ngày.
- Chấm công → Phân ca & bảng lương tháng 12/2026 có 3 nhân viên, 21 ca và 21 bản ghi ngày 21–27/12. Mai thiếu giờ ra, Khoa có 45 phút tăng ca chờ duyệt ngày 27. Ngày 26 mỗi người đã duyệt 30 phút.
- Thành viên → Phân tích RFM, tìm DEMO56. Lan VIP, Minh trung thành, An mới, Bao quay lại, Thu nguy cơ rời bỏ, Linh chưa mua lúc nạp. Nhóm thay đổi theo thời gian. 14 đơn lịch sử tăng doanh thu báo cáo 5.332.000 đồng, có chi tiết món, giá vốn và phiếu thu mô phỏng, không gọi cổng thanh toán hay trừ kho hiện tại.
- /uu-dai.html có DEMO56-PHO giảm 15%, DEMO56-SALMON giảm 20%, DEMO56-TRUA combo giảm 12% từ 11h đến trước 14h và DEMO56-CHIEU giảm 10% từ 14h đến trước 17h giờ Việt Nam. Mỗi mã 100 lượt, hạn 90 ngày. Có thể ảnh hưởng giá giỏ hàng local.
- MySQL tạm, API và Chrome 360/1366 px đạt cho kho, lương, RFM và giỏ combo phở 89.250 đồng. Đã dọn DB tạm. Đối chiếu 14 đơn, 10 phiếu nhập và 4 mã công khai tại DB local. Chạy lại bỏ qua đúng. Chưa push hoặc deploy.
- Còn hoãn 46A/B, 47, cảnh báo 49, Docker và kiểm tra đóng gói .culinary-local trước khi triển khai.

## Đợt 57 — Kiểm thử nghiệp vụ liên kết trên local
- Đã tái hiện và sửa hai lỗi. Đặt bàn đã đón khách chỉ hoàn tất khi chốt lượt phục vụ, không thể hoàn tất thủ công khi bàn còn mở. Checkout cuối cập nhật đặt bàn cùng transaction và thông báo lại màn hình quản lý. Thu một phần chưa đóng bàn.
- Đơn QR đầu tiên và đơn gọi thêm nhận userId từ phiên CUSTOMER đã xác thực lúc gửi. Không gán điểm cho chủ đặt bàn nếu người gửi là khách vãng lai. Không hồi tố đơn cũ. Khi phiên tài khoản hết hiệu lực cần đăng nhập lại hoặc đăng xuất để gọi như khách. Đã áp dụng migration 20261229130000_qr_member trên restaurant_db local và tạo lại Prisma Client. Cột customerId của TableGuestApproval cho phép null.
- backend/test/restaurant.test.cjs có ca 57 sử dụng DB tạm. Đặt lịch qua API rồi đưa giờ hẹn mẫu vào khung nhận bàn. Hai đơn 75.000 đồng trừ 150 g lô gần hạn và 50 g lô sau, giá vốn 1.000 và 1.500 đồng. Thu 30.000 tiền mặt rồi 120.000 chuyển khoản, doanh thu tăng 150.000, điểm tăng 15, chốt ca lệch 0. Có thử gửi lại đơn, duyệt và thu lặp.
- 43/43 backend, 24/24 frontend, lint và build đạt. Chrome local 360 px khách đăng nhập và 1366 px khách vãng lai gửi món thật từ giao diện QR. Duyệt đơn, bếp và thanh toán qua API thử nghiệm. DB tạm đã dọn. Không thay bố cục Culinary. Không push/deploy.
- Chưa thử cổng thanh toán thật, thiết bị thật hoặc Docker. Còn cảnh báo face-tensor 531,50 kB. Khi triển khai cần kèm migration, Prisma Client và kiểm tra đóng gói template .culinary-local.

## Đợt 58 — Thử tải và phục hồi sự cố trên local
- backend/test/restaurant.test.cjs chạy các kịch bản trên DB tạm. Ca 12 bàn với 24 thiết bị mô phỏng gửi QR lặp, duyệt đồng thời và hai người cùng thu mỗi bàn. Ca 58 thêm 20 yêu cầu POS đồng thời tranh 7 suất còn lại, đúng 7 đơn thành công, 13 phản hồi 409, tồn về 0. Đối chiếu riêng ca 58 gồm 2 đơn QR và 7 POS, 9 lần xuất, 10 phiếu thu do chia tiền, doanh thu tăng 450.000 đồng. Đây là mô phỏng tải ngắn, chưa đo sức tải tối đa.
- Ngắt phản hồi sau khi API đã ghi đơn QR đầu, đơn thêm và thu một phần. Khởi động lại backend tạm giữ nguyên lượt bàn và yêu cầu chờ. Fixture test/fixtures/interruptCheckout.cjs chỉ chạy trong tiến trình thử dùng DB kiểm thử, dừng sau khi ghi Payment trong transaction. MySQL rollback, không có phiếu dư và không tăng doanh thu. Thử thu lại 30.000 tiền mặt, chốt 70.000 chuyển khoản, chỉ một trong hai yêu cầu chốt thành công.
- TableManagerPage đặt timeout khi thu, chỉ đọc lại đúng lượt đang mở hoặc hóa đơn đã đóng khi mất phản hồi hoặc xung đột. Nếu không đối chiếu được thì đóng chi tiết và yêu cầu mở lại. Không tự gửi lại lệnh thu. Chrome 360 và 1366 px thử ngắt cả hai phản hồi sau thu 10.000 và 39.000 trên đơn 49.000. Đúng 2 phiếu mỗi lượt. Bố cục Culinary giữ nguyên.
- receipts.js đánh dấu cả DEMO56 và DEMO40 trong thống kê mẫu, không thay đổi tổng doanh thu. Kết quả 44/44 backend, 24/24 frontend, lint/build đạt. DB thử đã dọn, không thay schema, chưa push. Còn 46A/B, 47 thiết bị thật, 49 face-tensor 531,50 kB, Docker và cloud.

## Đợt 59 — Sao lưu và phục hồi local
- backend/scripts/local-backup.cjs, hướng dẫn backend/BACKUP_LOCAL.md. Tại backend dùng npm run backup:local để sao lưu kèm diễn tập tự dọn, npm run backup:verify để kiểm tra lại và npm run backup:restore khi cần giữ DB mới cùng SQL và ảnh. Không ghi đè DB gốc hoặc đổi .env.
- Tệp mã hóa đặt ở %LOCALAPPDATA%\VietRestaurant\Backups. Giữ riêng Keys\recovery-v1.key. Không commit dữ liệu hoặc khóa. Bản đầu restaurant-2026-12-28T17-40-55-547Z.vrb có 26 bảng và 63 tệp uploads. Đã phục hồi thử, so khớp SQL, số dòng, tổng tiền phiếu thu và từng ảnh, sau đó dọn DB và file thử. Không thay đổi giao diện Culinary.
- Backend 47/47 gồm sai khóa, dữ liệu hỏng, tệp cắt ngắn và tên tệp không an toàn. Trang chủ và API menu trả HTTP 200. Chưa push. Chưa có sao lưu tự động hay bản ngoài máy. Còn hoãn 46A/B, 47 thiết bị thật, 49 TensorFlow, Docker và cloud.

## Đợt 60 — Admin sao lưu và phục hồi (local, chưa push)
- Admin → Kinh doanh → Sao lưu & phục hồi tại /admin/backups, hỗ trợ tiếng Việt và tiếng Anh. Giữ bố cục Culinary, dùng ManagementHeader. API /api/backups chỉ cho ADMIN trên Windows local với XAMPP restaurant_db, không đăng ký trong production.
- Tạo, kiểm tra, tải tệp .vrb và xác nhận giữ một bản phục hồi riêng. Không ghi đè DB đang dùng. Tác vụ chạy tiến trình riêng và chặn thao tác đồng thời trong cùng backend. Nhật ký ghi kết quả tạo, kiểm tra và phục hồi. Xem backend/BACKUP_LOCAL.md.
- 48/48 backend, 24/24 frontend, lint và build đạt. Chrome 1366 và 360 trên bản backend thử với DB và thư mục tạm đã kiểm tra cả luồng và đối chiếu DB mới, dọn bản thử. Kiểm tra lại bản đợt 59 có 26 bảng và 63 tệp. Web local và API menu HTTP 200, API backup chưa đăng nhập HTTP 401. Không migration hoặc push.
- Tồn đọng 46A/B thanh toán, 47 thiết bị, 49 TensorFlow 531,5 kB, Docker, cloud. Chưa có lịch sao lưu tự động hay bản ngoài máy.

## Đợt 61 — Lịch sao lưu tự động (local, chưa push)
- Admin → Kinh doanh → Sao lưu & phục hồi (/admin/backups) có lịch hằng ngày hoặc hằng tuần theo UTC+7. Lịch mặc định tắt, chưa bật cho database chính. Lưu tại %LOCALAPPDATA%/VietRestaurant/schedule.json. Không đổi schema hay bố cục Culinary.
- Backend kiểm tra mỗi 15 giây, không cần mở trình duyệt, dùng chung tác vụ mã hóa và phục hồi thử của đợt 60. Chạy bù một kỳ khi khởi động lại, chờ nếu đang bận, tránh lưu đè phiên cũ và không lặp kỳ đã bắt đầu. Nhật ký BACKUP_SCHEDULE và BACKUP_AUTO. Cần backend và MySQL đang chạy, không tự xóa tệp. Xem backend/BACKUP_LOCAL.md.
- 51/51 backend, 24/24 frontend, lint và build đạt. Chrome 1366/360 với DB và thư mục tạm đã đặt lịch tuần, đóng trang, xác minh tệp tạo tự động, khởi động lại, kiểm tra không trùng, tắt lịch và đối chiếu nhật ký. DB tạm đã dọn. Chưa push hoặc triển khai.
- Tồn đọng 46A/B thanh toán, 47 thiết bị thật, 49 TensorFlow 531,5 kB, Docker, lưu bản sao ngoài máy và cloud.

## Đợt 62 — Dung lượng sao lưu (local, chưa push)
- Admin /admin/backups hiển thị dung lượng, cảnh báo dưới 10% hoặc 2 GiB, chặn tạo, kiểm tra và phục hồi dưới 512 MiB, vẫn cho tải. GET /api/backups và PUT /api/backups/retention. Nhật ký BACKUP_RETENTION. Giữ giao diện Culinary, không đổi schema.
- Tự dọn mặc định tắt, gợi ý giữ 10 bản, cho chọn 1–365. Có xem trước và xác nhận. Chỉ dọn sau khi bản mới qua Admin hoặc lịch đã phục hồi thử thành công, tính cả bản thủ công. Xem backend/BACKUP_LOCAL.md. Bản thật giữ nguyên.
- Đạt 54/54 backend, 24/24 frontend, lint và build. Thử trên DB và thư mục tạm ở 1366 và 360 px, gồm hủy, lưu, tạo mới, dọn bản cũ và mô phỏng ổ gần đầy. Local /admin/backups và /api/menu trả 200, API sao lưu chưa đăng nhập trả 401.
- Còn 46A/B thanh toán, 47 thiết bị thật và tour 360°, 49 TensorFlow 531,5 kB, Docker, bản sao ngoài máy và triển khai cloud.

## Đợt 63 — Sức khỏe hệ thống (local, chưa push)
- Admin → Kinh doanh → Sức khỏe hệ thống (/admin/health). GET /api/admin/health chỉ ADMIN, không cache. Đo phản hồi cả lượt kiểm tra, thời gian backend hoạt động và SELECT 1 (giới hạn chờ 3 giây sau xác thực). Nếu MySQL lỗi lúc xác thực, không bỏ qua phân quyền. Trình duyệt ghi rõ dữ liệu cũ nếu mất kết nối.
- Hiển thị ổ đĩa và thông tin bản sao trên máy local theo điều kiện của đợt 60, liên kết /admin/backups. Mốc mới nhất là thời gian sửa tệp, không chứng nhận khả năng phục hồi. Không tự tạo hay xóa bản sao.
- Cập nhật thủ công hoặc mỗi 30 giây khi tab hiển thị. Bộ đếm theo tiến trình backend, bỏ qua OPTIONS và lượt giám sát, chỉ giữ mã và thời gian 5 lỗi HTTP 5xx gần nhất. Khởi động lại sẽ xóa thống kê. Không kiểm tra nhà cung cấp thanh toán hay Gemini.
- Đạt 57/57 backend và 24/24 frontend, lint và build đạt. Chrome 1366/360 px với DB tạm đã kiểm tra phân quyền, MySQL, ổ đĩa, mô phỏng lỗi truy vấn, 503, 502 và thiếu dung lượng, khôi phục và liên kết sao lưu. DB tạm đã dọn. Local /admin/health và /api/menu trả 200, API giám sát không đăng nhập trả 401. Giữ Culinary, không migration, chưa push.
- Còn 46A/B thanh toán, 47 thiết bị thật và tour 360°, 49 TensorFlow 531,5 kB, Docker, sao lưu ngoài máy và triển khai cloud.

## Đợt 64 — Trung tâm thông báo Admin (local, chưa push)
- Chuông trên MyNavbar chỉ hiện cho ADMIN, hỗ trợ Việt/Anh. GET /api/admin/notifications yêu cầu verifyAdmin. Kiểm tra khi mở, khi quay lại tab và mỗi 30 giây nếu trang đang hiển thị. Bấm cảnh báo để tới trang xử lý hoặc đánh dấu đã đọc tất cả. Trạng thái đã đọc theo tài khoản trong localStorage từng trình duyệt. Đây là danh sách cảnh báo đang hoạt động, không phải lịch sử hay push ngoài trình duyệt.
- Kho cảnh báo khi tồn dùng được sau khi trừ lô hết hạn ≤ mức tối thiểu. Đơn PENDING/CONFIRMED chờ từ 15 phút tính từ lúc tạo hoặc giờ đặt bàn nếu muộn hơn. Bỏ qua VNPAY chưa trả tiền. Ưu tiên đơn từ 30 phút và nguyên liệu hết.
- Báo lỗi sao lưu, lịch bị gián đoạn, ổ đĩa và cấu hình theo điều kiện local của đợt 60–63. Hiện lỗi HTTP 5xx mới nhất trong 15 phút theo bộ đếm backend, không tính chính lượt kiểm tra thông báo. Khi không tải được, chuông hiện ! và có nút thử lại.
- 60/60 backend, 24/24 frontend, lint và build đạt. Chrome 1366/360 trên MySQL tạm đã thử phân quyền, số chưa đọc, tải lại, hết cảnh báo kho, lỗi API và thử lại, mở đơn hàng. DB tạm đã dọn. Dashboard và menu local HTTP 200, API thông báo không đăng nhập HTTP 401. Không đổi schema, giữ Culinary, chưa push.
- Tồn đọng 46A/B thanh toán, 47 thiết bị và tour 360°, 49 TensorFlow 531,5 kB, Docker, sao lưu ngoài máy và triển khai cloud.

## Đợt 65 — Rà soát liên luồng và sửa lỗi local (chưa push)
- Bếp và ước lượng thời gian QR dùng chung hàng chờ. Đơn hẹn tương lai chưa nhận bàn không chen vào hàng chờ hiện tại. Đơn đang nấu vẫn hiển thị. Tính thời gian từ lúc đến hẹn hoặc nhận bàn sớm, không trước khi tạo đơn. Mốc giờ tạo đơn gốc vẫn giữ để đối chiếu. Thông báo dùng cùng quy tắc, chuyển sang khẩn sau 30 phút được báo mới.
- Chuông mở đơn theo mã chính xác #id. Danh sách đơn và đặt bàn tự quay về trang cuối hợp lệ khi số bản ghi giảm. API bàn trống trả 400 cho mã đặt bàn sai thay vì lỗi truy vấn. Sửa thông điệp giờ phục vụ cho chi nhánh chỉ có một ca.
- Đọc phiên dùng chung ở React để tránh lỗi JSON và chuyển hướng sai khi mất token. Giỏ QR bỏ dòng lưu bị hỏng, giữ requestId khi gửi lại bản hợp lệ. Nếu không đọc được đơn đang gửi, hiển thị cảnh báo kiểm tra với nhân viên, không tự dựng lại đơn từ giỏ.
- Đã kiểm tra cú pháp 77 tệp JS backend, Prisma validate, 62/62 test backend, 26/26 frontend, ESLint và build. Chrome headless với MySQL tạm ở 1366 và 360 px cho Admin, 390 px cho khách, bếp, thu ngân, nhân viên. Thử mở các trang chính, thông báo và khôi phục lỗi, giỏ rỗng với dữ liệu phiên hỏng, QR giả lập bản gửi lỗi. Kiểm thử nghiệp vụ QR dùng API local. DB thử đã dọn. Trang gốc, cart, dashboard và menu API trả 200, API thông báo không đăng nhập trả 401. Giữ Culinary, không migration hay push.
- Giới hạn kiểm thử: không thao tác hết mọi nút hay dùng dịch vụ thanh toán thật. Tồn 46A/B VNPAY, MoMo, VietQR, 47 thiết bị và tour 360°, 49 TensorFlow 531,5 kB, Docker, bản sao ngoài máy và cloud.

## Đợt 66 — Nghiệm thu 5 vai trò và diễn tập bảo vệ (local, chưa push)
- Giữ Culinary. Tại backend, npm run demo:66 khởi chạy scripts/rehearse66.cjs, dùng prisma/demo66.cjs tạo MySQL restaurant_demo66_<mã ngẫu nhiên> trên XAMPP riêng. Migrate chỉ trong DB mới. Frontend http://localhost:5166/login, API 127.0.0.1:5066, Vite cache riêng. Không thay DB restaurant_db. Tệp riêng %USERPROFILE%/AppData/Local/VietRestaurant/Demo66/Tai-khoan-66.txt chứa tài khoản và URL bàn, không đưa vào Git.
- Nếu quá giờ, dùng node scripts/rehearse66.cjs --time để dời lịch PENDING chưa đón khách đến 25 phút sau. Đã kiểm tra lệnh. Khi cần bộ mới, dừng demo rồi node scripts/rehearse66.cjs --new, ghi lại thông tin đăng nhập mới, giữ DB cũ.
- Chrome đăng nhập 5 phiên riêng, kiểm tra kho, trang khách và thực đơn QR, lịch bàn, bếp và thu ngân. Test 66 trong backend/test/restaurant.test.cjs chạy liên luồng bằng API trên DB tạm đã dọn. Hai đơn 75.000 đồng, 30.000 tiền mặt và 120.000 chuyển khoản mô phỏng, tiền cuối ca 130.000, lệch 0, 15 điểm và tồn 700 g. Bản diễn tập vẫn ở trạng thái đầu. Backend 63/63, frontend 26/26, lint và build đạt.
- Báo cáo Nghiem-thu-66.docx và Huong-dan-demo-66.md trong thư mục OneDrive/Documents/ChatGPT/Do an. Tài liệu có 20 điểm kiểm tra, không cộng vào 89 test. Chưa thử dịch vụ thanh toán thật, thiết bị, tour 360°, Docker, sao lưu ngoài máy, cloud hoặc 4G ở đợt này. Cảnh báo TensorFlow 531,5 kB.

## Đợt 67 — Nghiệm thu trực tiếp trên Chrome (local, chưa push)
- 5 phiên Chrome tách biệt, đăng nhập bằng form. Khách ở 390 × 850, bốn vai trò vận hành ở 1366 × 850. Khách tạo và tra cứu lịch từ Culinary. Nhân viên duyệt, xếp và đón khách. Thu ngân mở ca, mở QR. Khách truy cập liên kết trên mã QR, gửi phở thường và gọi thêm. Thu ngân duyệt, bếp nấu và hoàn tất. Đã thử gọi nhân viên, yêu cầu thanh toán và xử lý hai yêu cầu. Lượt chạy cuối dùng chính lịch khách vừa tạo, không chỉnh giờ hệ thống.
- Đã tái hiện lỗi hóa đơn thu ngân đang mở đứng ở 75.000 đồng trong khi sơ đồ bàn hiện 150.000. TableManagerPage theo dõi order_updated, cập nhật đơn đúng lượt theo lần làm mới sơ đồ, hủy yêu cầu cũ, không ghi đè ô nhập hay thay đổi hóa đơn đã chốt. Giữ nguyên bố cục Culinary. Kiểm tra lại ngay khi mở hóa đơn từ trước lúc khách gọi thêm, phương thức BANK và 30.000 đồng đang nhập vẫn còn. Khi chưa nấu xong, nút thu hết và trả bàn bị khóa.
- Kết quả UI PASS. Hai đơn, thu 30.000 tiền mặt và 120.000 chuyển khoản mô phỏng. Khách thấy số dư 120.000 rồi lượt kết thúc. Tổng thu 150.000 đồng, quỹ cuối ca 130.000 đồng, lệch 0 đồng, kho còn 700 g có cảnh báo, hồ sơ khách hiện 15 điểm và hai đơn hoàn tất đã thanh toán. Không in giấy, quét bằng camera hay chuyển tiền thật.
- Kiểm thử lại từ backend bằng npm run test:ui67 (scripts/acceptance67.cjs). Cần Chrome, playwright-core 1.66.0 và XAMPP. Trên máy này đặt $env:NODE_PATH = "$HOME/OneDrive/Documents/ChatGPT/Do an/.qa12/node_modules" trong PowerShell trước khi chạy. Cổng 5067 và 5167 phải trống. Script tạo DB phase4_test_ riêng, migrate, nạp dữ liệu và dọn sau khi chạy. Ngoài cửa sổ đón khách 30 phút, script vẫn thử tạo lịch thật nhưng sẽ dùng lịch mẫu của DB tạm cho phần nhận bàn. Kiểm tra dòng live booking used để phân biệt.
- Đạt thêm 63/63 backend, 26/26 frontend, ESLint và build. Không sửa dữ liệu demo 66 hay DB chính. Tồn 46A/B, 47, 49 TensorFlow 531,5 kB, Docker, sao lưu ngoài máy và cloud. Không push.

## Đợt 68A–68E — Vận hành local, giữ Culinary, chưa push
- Migration 20261230120000_operations68 đã áp dụng trên restaurant_db và DB diễn tập. Mở http://localhost:5173/ hoặc http://localhost:5166/login.
- 68A cảnh báo khi chưa mở ca, vẫn cho thu. /shifts tổng hợp khoản thu trực tiếp và tại bàn ngoài ca, hiển thị 30 khoản mới nhất. Admin xem tất cả, thu ngân xem riêng. Khoản cũ có thể thiếu mã nhân viên.
- 68B lưu số khách khi mở bàn, POS, xếp đơn, đón khách và hàng chờ. Kiểm tra tổng khi chuyển hoặc gộp trong giao dịch. Lượt cũ thiếu dữ liệu mặc định 1 khách, cần đối chiếu khi gộp.
- 68C kho tải theo tab, 25 nguyên liệu hoặc công thức mỗi trang, lô 25, lịch sử 60. Tổng tồn tính toàn kho. Trình sửa công thức và sơ chế tải danh sách đầu vào đầy đủ khi mở.
- 68D lọc lịch đã duyệt chưa đón từ trước 30 phút đến sau 90 phút. Trễ 15 phút gợi ý liên hệ rồi xác nhận không đến, không tự hủy.
- 68E lưu đã đọc theo Admin trên MySQL. Tải lại khi mở chuông hoặc mỗi 30 giây. Trạng thái cũ trong trình duyệt không chuyển sang DB.
- 64/64 backend, 26/26 frontend, lint, build đạt. Chrome 5 vai trò đạt hai lượt, lượt đầu đón lịch mới, lượt cuối đón lịch mẫu do ngoài khung 30 phút. Kiểm tra hai phiên Admin độc lập, giá vốn 30.000, tổng thu 150.000, lệch ca 0, kho 700 g, 15 điểm. Đã dọn hai DB tạm mỗi lượt. Chưa thử thanh toán thật, thiết bị, tour 360°, Docker, sao lưu ngoài máy, cloud hoặc 4G. TensorFlow còn cảnh báo 531,5 kB.

## Đợt 69A–69E — Local, giữ Culinary, chưa push
- 69A POS tại bàn gửi expectedVisitId theo thời điểm chọn bàn (null khi trống). Backend khóa bàn, từ chối 409 khi lượt đã đổi. Giữ cơ chế gửi lại theo requestId. Tải lại trang POS cũ.
- 69B nút cộng/trừ khách trong lượt đang mở, kiểm tra sức chứa và số khách trước khi ghi. Ghi TABLE_GUESTS vào nhật ký.
- 69C /shifts lọc ngày Việt Nam, phương thức và mã nhân viên cho Admin. Thu ngân chỉ xem khoản của mình. Phân trang 30 dòng, Excel theo bộ lọc tối đa 10.000 khoản.
- 69D đồng bộ lịch qua socket, bổ sung làm mới sau 30 giây và khi quay lại tab.
- 69E tìm nguyên liệu khi sửa công thức hoặc sơ chế. Mỗi trang 25 kết quả cộng các dòng đang chọn. Chỉ lấy các lô khả dụng của nhóm đó.
- Backend 65/65 gồm kiểm tra POS cũ, cập nhật số khách từ dữ liệu cũ và đọc lại XLSX. Frontend 26/26, lint và build đạt. Chrome 5 vai trò đạt, tạo lịch mới và đón lịch mẫu, tăng giảm khách, kiểm tra giá vốn khi tìm kiếm, doanh thu 150.000, lệch ca 0, 15 điểm, còn 700 g. Đã dọn DB kiểm thử. Web và menu 5173, 5166 phản hồi 200. Không cần migration mới. Tồn 46A/B, 47, TensorFlow 531,5 kB, Docker, sao lưu ngoài máy, cloud và 4G.

## Đợt 76 — QR khi bàn trống, chỉ thử local

- Migration 20270101100000_qr_opening đã áp dụng trên bản sao restaurant_local75_1548. Không ghi vào restaurant_db. Giữ nguyên mã bàn.
- Bàn và thu ngân → Xem bàn → Xem mã QR. Khách chọn số người cả bàn, món và gửi. Yêu cầu chờ tối đa 15 phút. Nhân viên vào Đơn hàng đối chiếu mã trước khi duyệt. Chỉ lúc duyệt mới mở lượt và tạo đơn. Các yêu cầu đồng thời cần duyệt riêng.
- Khởi động API vòng lặp cục bộ cổng 5000. Trong frontend build không đặt VITE_API_URL. Trong backend chạy node scripts/qr-lan.cjs <IPv4-WiFi> với thư mục frontend/dist mặc định hoặc truyền đường dẫn build làm đối số thứ hai. Phiên này dùng %LOCALAPPDATA%/VietRestaurant/QR76. Chạy Vite localhost 5173 với VITE_QR_PUBLIC_ORIGIN=http://<IPv4-WiFi>:5174 và VITE_API_PROXY_TARGET=http://127.0.0.1:5000. Khi IP đổi cần cập nhật và hiển thị lại mã. Chỉ dùng HTTP trên mạng thử nghiệm tin cậy.
- Chrome 5 vai trò đạt trên DB tạm với npm run test:ui76 trong backend, TEST_DATABASE_URL trỏ tới restaurant_ci riêng, QR_TEST_HOST và QR_TEST_DIST chỉ định IPv4 và thư mục build. Đã kiểm tra 8 mã, màn hình 375px, từ chối, gửi lại, tải lại, duyệt và bếp. Chưa kiểm tra điện thoại thật qua router. Chưa push hoặc deploy.

## Đợt 77 — Northflank

- Push vào demo-northflank. GitHub Actions chạy backend với MySQL tạm và frontend. Chỉ commit còn ở đầu nhánh và đạt cả hai job mới được chuyển nhanh sang deploy-northflank. Không sửa trực tiếp nhánh phát hành.
- Cả hai dịch vụ theo dõi deploy-northflank. Dockerfile nhận NF_GIT_SHA lúc build. Job verify đối chiếu /version.txt ở hai host, /readyz, menu, trang chủ và trang QR cùng JS. Hai lượt liên tiếp phải đạt. Không tạo giao dịch trong CI.
- Nếu verify lỗi, kiểm tra SHA và log của từng service. Nếu cần quay lại, kiểm tra tương thích schema trước rồi revert commit lỗi bằng commit mới trên demo-northflank và theo dõi CI. Không reset Git hoặc tự hạ migration. Không tự rollback khi chưa xác minh dữ liệu.
- Tài khoản khách demo đã khôi phục một lần. Không đưa mật khẩu hoặc cấu hình khôi phục vào bản triển khai tiếp theo.
- Sau khi promote thành công, GitHub gọi workflow Northflank release-restaurant qua secret NORTHFLANK_RELEASE_WEBHOOK. Hai bước Build chạy song song từ deploy-northflank. Không bật thêm trigger Git trùng lặp. Nếu URL thay đổi, cập nhật Actions Secrets và chạy lại pipeline, không ghi URL vào repo hoặc log.
