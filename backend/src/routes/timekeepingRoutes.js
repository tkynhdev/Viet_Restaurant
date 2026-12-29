const express = require('express');
const router = express.Router();
const timekeepingController = require('../controllers/timekeepingController');
const { verifyStaff, verifyAdmin } = require('../middleware/authMiddleware');

const payroll = require('../controllers/payrollController');
router.get('/payroll', verifyAdmin, payroll.read);
router.get('/payroll.xlsx', verifyAdmin, payroll.download);
router.put('/shifts', verifyAdmin, payroll.save);
router.patch('/shifts/:id', verifyAdmin, payroll.change);
router.delete('/shifts/:id', verifyAdmin, payroll.change);

router.get('/today', verifyStaff, timekeepingController.today);
router.get('/summary', verifyAdmin, timekeepingController.summary);
router.post('/', verifyStaff, timekeepingController.checkIn);
router.get('/', verifyAdmin, timekeepingController.getAllTimelogs);

module.exports = router;