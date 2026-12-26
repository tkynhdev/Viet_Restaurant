const express = require('express');
const router = express.Router();
const orderController = require('../controllers/orderController');
const { optionalVerifyToken, verifyToken, verifyStaff, verifyOperations } = require('../middleware/authMiddleware');

router.post('/payment-status', optionalVerifyToken, require('../controllers/paymentController').checkoutStatus);
router.post('/pos', verifyStaff, orderController.createPosOrder);
router.post('/', optionalVerifyToken, orderController.createOrder);
router.get('/kitchen/guide/:id', verifyStaff, orderController.kitchenGuide);
router.get('/kitchen', verifyStaff, orderController.getKitchenOrders);
router.get('/mine', verifyToken, orderController.getMyOrders);
router.get('/', verifyStaff, orderController.getAllOrders); // <-- Dòng gây lỗi nếu thiếu getAllOrders
router.get('/:id', verifyOperations, orderController.getInvoiceOrder);
router.put('/:id', verifyStaff, orderController.updateOrderStatus);
router.put('/:id/assign-table', verifyOperations, orderController.assignTableToOrder);

module.exports = router;