const express = require('express');
const router = express.Router();
const paymentController = require('../controllers/paymentController');
const { optionalVerifyToken } = require('../middleware/authMiddleware');

// Tạo link thanh toán
router.use((req, res, next) => {
    if (!process.env.VNP_TMN_CODE || !process.env.VNP_HASH_SECRET) {
        return res.status(503).json({ message: 'VNPAY chưa được cấu hình.' });
    }
    next();
});

router.post('/create_payment_url', optionalVerifyToken, paymentController.createPaymentUrl);

// Kiểm tra kết quả
router.get('/vnpay_return', paymentController.vnpayReturn);

module.exports = router;