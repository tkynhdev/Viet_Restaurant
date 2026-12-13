const express = require('express');
const router = express.Router();
const timekeepingController = require('../controllers/timekeepingController');
const { verifyStaff, verifyAdmin } = require('../middleware/authMiddleware');

router.get('/today', verifyStaff, timekeepingController.today);
router.get('/summary', verifyAdmin, timekeepingController.summary);
router.post('/', verifyStaff, timekeepingController.checkIn);
router.get('/', verifyAdmin, timekeepingController.getAllTimelogs);

module.exports = router;