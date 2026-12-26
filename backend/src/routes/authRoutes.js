const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const staffController = require('../controllers/staffController');
const { verifyToken, verifyAdmin, verifyStaff } = require('../middleware/authMiddleware');

const rateLimit = require('express-rate-limit');
const authLimit = rateLimit({windowMs:15*60_000,max:120,skipSuccessfulRequests:true,
    message:{message:'Quá nhiều yêu cầu xác thực. Vui lòng thử lại sau.'}});
const accountLimit = rateLimit({windowMs:15*60_000,max:10,skipSuccessfulRequests:true,
    keyGenerator:req=>typeof req.body?.username==='string' ? req.body.username.trim().toLowerCase().slice(0,191) : 'invalid',
    message:{message:'Quá nhiều lần đăng nhập không thành công. Vui lòng thử lại sau.'}});
router.post('/login', authLimit,accountLimit, authController.login);
router.post('/register',authLimit, authController.register);
router.post('/google',authLimit, authController.loginGoogle);

// Các route cần đăng nhập
router.post('/change-password', verifyToken, authController.changePassword);
router.get('/me', verifyToken, authController.getMe);

// Route tạo nhân viên (Chỉ Admin)
router.post('/create-staff', verifyAdmin, authController.createStaff);

// --- [ROUTE MỚI] ĐĂNG KÝ KHUÔN MẶT ---
router.get('/staff', verifyAdmin, staffController.list);
router.put('/staff/:id', verifyAdmin, staffController.update);
router.delete('/staff/:id', verifyAdmin, staffController.disable);
router.post('/register-face', verifyStaff, authController.registerFace);

module.exports = router;