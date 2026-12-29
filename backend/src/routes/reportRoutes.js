const express = require('express');
const router = express.Router();
const reportController = require('../controllers/reportController');
const forecastController = require('../controllers/forecastController');
const { verifyAdmin } = require('../middleware/authMiddleware');

// Các API này chỉ Admin mới được truy cập
router.get('/overview', verifyAdmin, reportController.getOverview);
router.get('/revenue', verifyAdmin, reportController.getRevenueReport);
router.get('/top-dishes', verifyAdmin, reportController.getTopSellingDishes);
const forecastLimit = require('express-rate-limit')({
    windowMs: 60000, max: 5, keyGenerator: req => String(req.user.id),
    message: { message: 'Bạn đã đạt giới hạn phân tích. Vui lòng thử lại sau một phút.' }
});
router.get('/forecast', verifyAdmin, forecastLimit, forecastController.getForecast);

module.exports = router;