const express = require('express');
const router = express.Router();
const tableController = require('../controllers/tableController');
const { verifyAdmin, verifyOperations, optionalVerifyToken } = require('../middleware/authMiddleware');

const visits = require('../controllers/tableVisitController');
const rateLimit = require('express-rate-limit');
const { deviceFromVisitToken, validTableCode } = require('../utils/tableVisits');
const { ipKeyGenerator } = require('express-rate-limit');
function guestKey(req) {
    const visitId = req.params.visitId || req.body?.visitId;
    if (typeof visitId === 'string' && deviceFromVisitToken(visitId, req.headers['x-table-visit-token'])) {
        return 'visit:' + visitId;
    }
    const ip = ipKeyGenerator(req.ip);
    const tableId = Number(req.params.id);
    return validTableCode(tableId, req.params.code) ? ip + ':table:' + tableId : ip;
}
const guestLimit = max => rateLimit({
    windowMs: 60_000, max, keyGenerator: guestKey,
    message: { message: 'Thao tác quá nhanh. Vui lòng thử lại sau một phút.' }
});
const queueLimit = rateLimit({ windowMs: 60_000, max: 120, keyGenerator: req => String(req.user.id) });
router.get('/service-requests', verifyOperations, queueLimit, visits.pendingRequests);
router.patch('/:id/visit/requests/:requestId', verifyOperations, visits.resolveRequest);
router.get('/:id/qr-code', verifyOperations, visits.qr);
router.get('/:id/history', verifyOperations, visits.history);
router.get('/:id/history/:visitId', verifyOperations, visits.receipt);
router.get('/:id/visit', verifyOperations, visits.summary);
function cashierOnly(req, res, next) {
    if (!['ADMIN', 'CASHIER'].includes(req.user.role)) return res.status(403).json({ message: 'Cần quyền thu ngân.' });
    next();
}
router.patch('/:id/visit/guests',verifyOperations,visits.changeGuests);
router.post('/:id/visit/transfer', verifyOperations, cashierOnly, visits.transfer);
router.post('/:id/visit/members', verifyOperations, cashierOnly, visits.manageMember);
router.post('/:id/visit/payos', verifyOperations, cashierOnly, queueLimit, visits.payos.create);
router.post('/:id/visit/payos/:code/check', verifyOperations, cashierOnly, queueLimit, visits.payos.check);
router.post('/:id/visit/payos/:code/cancel', verifyOperations, cashierOnly, queueLimit, visits.payos.cancel);
router.post('/:id/visit/checkout', verifyOperations, cashierOnly, visits.checkout);
router.get('/qr-approvals', verifyOperations, queueLimit, visits.pendingApprovals);
router.patch('/:id/visit/qr-approvals/:approvalId', verifyOperations, visits.decideApproval);
router.post('/:id/qr/:code/opening', guestLimit(12), optionalVerifyToken, visits.requestOpening);
router.get('/:id/qr/:code/opening', guestLimit(240), visits.openingStatus);
router.post('/:id/qr/:code/join', guestLimit(20), visits.join);
router.post('/:id/qr/:code/visits/:visitId/participate', guestLimit(20), visits.participate);
router.post('/:id/qr/:code/visits/:visitId/split', guestLimit(30), visits.shareSplit);
router.post('/:id/qr/:code/visits/:visitId/requests', guestLimit(12), visits.requestService);
router.get('/:id/qr/:code/visits/:visitId/orders', guestLimit(240), visits.guestOrders);
router.get('/:id/qr/:code', guestLimit(240), visits.menu);
router.post('/:id/qr/:code', guestLimit(30), optionalVerifyToken, visits.send);

router.get('/floor', verifyOperations, cashierOnly, tableController.floor);
router.get('/', tableController.getTables); // Ai cũng xem được để chọn bàn
router.post('/', verifyAdmin, tableController.createTable);
router.put('/:id', verifyOperations, tableController.updateTableStatus); // Admin & Thu ngân cập nhật trạng thái bàn
router.delete('/:id', verifyAdmin, tableController.deleteTable);

module.exports = router;