const express = require('express');
const router = express.Router();
const reservationController = require('../controllers/reservationController');

const { verifyToken, verifyOperations, optionalVerifyToken } = require('../middleware/authMiddleware');

// 1. Khách đặt bàn (Dùng optionalVerifyToken để nhận diện người dùng nếu có)
router.post('/', optionalVerifyToken, reservationController.createReservation);

// 2. Khách xem lịch sử của chính mình (Bắt buộc phải có Token)
router.get('/mine', verifyToken, reservationController.getMyReservations);

// 3. Nhân viên / Admin xem danh sách đặt bàn
router.get('/', verifyOperations, reservationController.getAllReservations);

// 4. Nhân viên / Admin cập nhật trạng thái đặt bàn
router.put('/:id', verifyOperations, reservationController.updateStatus);

router.get('/:id/available', verifyOperations, reservationController.availableTables);
router.put('/:id/schedule', verifyOperations, reservationController.schedule);
router.put('/:id/arrival', verifyOperations, reservationController.schedule);
module.exports = router;