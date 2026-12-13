const router = require('express').Router();
const { verifyToken } = require('../middleware/authMiddleware');
const reviews = require('../controllers/reviewController');

router.use(verifyToken, (req, res, next) => {
    if (req.user.role !== 'CUSTOMER') return res.status(403).json({ message: 'Tính năng này dành cho khách hàng.' });
    next();
});

router.get('/mine', reviews.mine);
router.put('/:menuId', reviews.save);

module.exports = router;
