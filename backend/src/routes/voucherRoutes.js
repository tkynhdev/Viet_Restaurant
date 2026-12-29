const router = require('express').Router();
const { verifyAdmin } = require('../middleware/authMiddleware');
const vouchers = require('../controllers/voucherController');

router.get('/public', vouchers.listPublic);
router.post('/best', vouchers.best);
router.post('/apply', vouchers.preview);
router.use(verifyAdmin);
router.get('/', vouchers.list);
router.post('/', vouchers.create);
router.put('/:id', vouchers.update);
router.delete('/:id', vouchers.remove);

module.exports = router;
