const express = require('express');
const router = express.Router();
const aiController = require('../controllers/aiController');

router.post('/recommendations', require('../middleware/authMiddleware').optionalVerifyToken,
    require('../controllers/recommendations'));
router.post('/chat', aiController.chat);

module.exports = router;