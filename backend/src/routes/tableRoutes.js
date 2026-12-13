const express = require('express');
const router = express.Router();
const tableController = require('../controllers/tableController');
const { verifyAdmin, verifyOperations } = require('../middleware/authMiddleware');

const visits = require('../controllers/tableVisitController');
const rateLimit = require('express-rate-limit');
const orderLimiter = rateLimit({ windowMs: 60_000, max: 20 });
router.get('/:id/qr-code', verifyOperations, visits.qr);
router.get('/:id/history', verifyOperations, visits.history);
router.get('/:id/history/:visitId', verifyOperations, visits.receipt);
router.get('/:id/visit', verifyOperations, visits.summary);
router.post('/:id/visit/checkout', verifyOperations, visits.checkout);
router.get('/:id/qr/:code', visits.menu);
router.post('/:id/qr/:code', orderLimiter, visits.send);

router.get('/', tableController.getTables); // Ai cũng xem được để chọn bàn
router.post('/', verifyAdmin, tableController.createTable);
router.put('/:id', verifyOperations, tableController.updateTableStatus); // Admin & Thu ngân cập nhật trạng thái bàn
router.delete('/:id', verifyAdmin, tableController.deleteTable);

module.exports = router;