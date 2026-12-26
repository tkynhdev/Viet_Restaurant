const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const Joi = require('joi');
const { descriptor, hasFace } = require('../utils/attendanceProof');
const { randomUUID } = require('node:crypto');
const { verifyGoogleIdentity } = require('../utils/firebaseAuth');

const prisma = require('../db');

const username = Joi.string().min(3).max(191).required();
const newPassword = Joi.string().strict().min(8).custom((v,h) => Buffer.byteLength(v,'utf8') <= 72 ? v : h.error('any.invalid')).required();
const loginSchema = Joi.object({ username, password: Joi.string().strict().min(6).max(256).required() });
const registerSchema = Joi.object({ username, password:newPassword });
const invalidCredentials = 'Tên đăng nhập ít nhất 3 ký tự; mật khẩu mới tối thiểu 8 ký tự và tối đa 72 byte.';

exports.register = async (req, res) => {
    try {
        const { error, value } = registerSchema.validate(req.body);
        if (error) return res.status(400).json({ message: invalidCredentials });
        const { username, password } = value;
        const existUser = await prisma.user.findUnique({ where: { username } });
        if (existUser) return res.status(400).json({ message: 'Tên đăng nhập đã tồn tại' });

        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);

        await prisma.user.create({
            data: { username, password: hashedPassword, role: 'CUSTOMER' }
        });

        res.status(201).json({ message: 'Đăng ký thành công! Hãy đăng nhập.' });
    } catch (err) {
        if(err.code==='P2002') return res.status(409).json({message:'Tên đăng nhập đã tồn tại.'});
        console.error(err.code || err.name);
        res.status(500).json({ message: 'Lỗi server khi đăng ký' });
    }
};

exports.login = async (req, res) => {
    try {
        const { error } = loginSchema.validate(req.body);
        if (error) return res.status(400).json({ message: error.details[0].message });

        const { username, password } = req.body;
        const user = await prisma.user.findUnique({ where: { username } });
        if (!user) return res.status(404).json({ message: 'Tên đăng nhập không tồn tại!' });

        const validPassword = user.password && await bcrypt.compare(password, user.password);
        if (!validPassword) return res.status(400).json({ message: 'Mật khẩu không chính xác!' });

        if (!user.isActive) return res.status(403).json({ message: 'Tài khoản đã bị khóa.' });
        const token = jwt.sign(
            { id: user.id, username: user.username, role: user.role, sessionVersion: user.sessionVersion },
            process.env.JWT_SECRET,
            { expiresIn: '1d' }
        );

        const { id, username: accountName, email, role } = user;
        const userData = { id, username: accountName, email, role };
        res.json({ message: 'Đăng nhập thành công', token, user: userData });

    } catch (err) {
        res.status(500).json({ message: 'Lỗi server' });
    }
};

exports.getMe = async (req, res) => {
    try {
        const user = await prisma.user.findUnique({ where: { id: req.user.id } });
        if (!user) return res.status(404).json({ message: 'User not found' });
        const { id, username, email, role, faceData } = user;
        res.set('Cache-Control','no-store').json({ id, username, email, role, hasFaceData:hasFace(faceData) });
    } catch (err) {
        res.status(500).json({ message: 'Lỗi server' });
    }
};

const googleLoginSchema = Joi.object({
    idToken: Joi.string().max(8192).required(),
    password: Joi.string().max(256)
});

exports.loginGoogle = async (req, res) => {
    const { error, value } = googleLoginSchema.validate(req.body);
    if (error) return res.status(400).json({ message: 'Yêu cầu đăng nhập Google không hợp lệ.' });
    if (!process.env.FIREBASE_PROJECT_ID) {
        return res.status(503).json({ message: 'Đăng nhập Google chưa được cấu hình.' });
    }

    let identity;
    try {
        identity = await verifyGoogleIdentity(value.idToken);
    } catch {
        return res.status(401).json({ message: 'Phiên Google không hợp lệ hoặc đã hết hạn.' });
    }

    const { uid } = identity;
    const email = identity.email.toLowerCase();
    try {
        let user = await prisma.user.findUnique({ where: { firebaseUid: uid } });
        if (!user) {
            const existing = await prisma.user.findUnique({ where: { email } });
            if (!existing) {
                const name = (identity.name || email.split('@')[0]).trim().slice(0, 100) || 'Google';
                user = await prisma.user.create({
                    data: { firebaseUid: uid, email, username: name + '-' + randomUUID().slice(0, 8) }
                });
            } else {
                if (existing.firebaseUid) {
                    return res.status(409).json({ message: 'Email này đã được liên kết với một tài khoản Google khác.' });
                }

                if (existing.password) {
                    if (!value.password) {
                        return res.status(409).json({
                            code: 'LINK_PASSWORD_REQUIRED',
                            message: 'Nhập mật khẩu tài khoản hiện tại để xác nhận liên kết.'
                        });
                    }
                    if (!await bcrypt.compare(value.password, existing.password)) {
                        return res.status(401).json({ message: 'Mật khẩu xác nhận không đúng.' });
                    }
                } else if (existing.role !== 'CUSTOMER' || !email.endsWith('@gmail.com')) {
                    return res.status(409).json({ message: 'Vui lòng liên hệ quản trị viên để xác nhận tài khoản cũ.' });
                }

                // Migrate legacy Google-only Gmail accounts. For password accounts, guard against
                // a concurrent password change or another request linking a different identity.
                await prisma.user.updateMany({
                    where: {
                        id: existing.id,
                        firebaseUid: null,
                        password: existing.password,
                        role: existing.role
                    },
                    data: { firebaseUid: uid }
                });
                user = await prisma.user.findUnique({ where: { firebaseUid: uid } });
                if (!user) return res.status(409).json({ message: 'Tài khoản vừa thay đổi. Vui lòng thử lại.' });
            }
        }

        const account = { id: user.id, username: user.username, role: user.role };
        if (!user.isActive) return res.status(403).json({ message: 'Tài khoản đã bị khóa.' });
        const token = jwt.sign({ ...account, sessionVersion: user.sessionVersion }, process.env.JWT_SECRET, { expiresIn: '1d' });
        res.json({ message: 'Đăng nhập Google thành công', token, user: { ...account, email: user.email } });
    } catch (err) {
        if (err.code === 'P2002') {
            return res.status(409).json({ message: 'Tài khoản vừa thay đổi. Vui lòng thử lại.' });
        }
        console.error('Google login failed:', err.code || err.name);
        res.status(500).json({ message: 'Lỗi xử lý Google Login' });
    }
};

exports.changePassword = async (req, res) => {
    try {
        const userId = req.user.id;
        const { error, value } = Joi.object({ oldPassword:Joi.string().strict().min(6).max(256).required(), newPassword }).validate(req.body);
        if(error) return res.status(400).json({message:invalidCredentials});
        const { oldPassword, newPassword: replacement } = value;

        const user = await prisma.user.findUnique({ where: { id: userId } });
        if (!user || !user.password) {
            return res.status(400).json({ message: 'TK Google không đổi mật khẩu được.' });
        }

        const isMatch = await bcrypt.compare(oldPassword, user.password);
        if (!isMatch) return res.status(400).json({ message: 'Mật khẩu cũ không chính xác.' });

        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(replacement, salt);
        const changed = await prisma.user.updateMany({
            where: { id:userId,password:user.password,sessionVersion:req.user.sessionVersion ?? 0,isActive:true },
            data: { password:hashedPassword,sessionVersion:{increment:1} }
        });
        if(!changed.count) return res.status(409).json({message:'Phiên vừa thay đổi. Vui lòng đăng nhập lại.'});
        req.app.get('socketio').in('user_'+userId).disconnectSockets(true);

        res.json({ message: 'Đổi mật khẩu thành công!' });
    } catch (err) {
        res.status(500).json({ message: 'Lỗi server' });
    }
};

exports.createStaff = async (req, res) => {
    try {
        const { staffRoles } = require('../middleware/authMiddleware');
        const { value, error } = registerSchema.keys({ role: Joi.string().valid(...staffRoles).required() }).validate(req.body);
        if (error) return res.status(400).json({ message: 'Tên đăng nhập, mật khẩu hoặc chức vụ không hợp lệ.' });
        const { username, password, role } = value;
        const exist = await prisma.user.findUnique({ where: { username } });
        if (exist) return res.status(400).json({ message: 'Tên đã tồn tại' });

        const salt = await bcrypt.genSalt(10);
        const hash = await bcrypt.hash(password, salt);

        await prisma.user.create({
            data: { username, password: hash, role }
        });

        res.status(201).json({ message: `Tạo tài khoản ${role} thành công!` });
    } catch (err) {
        res.status(500).json({ message: 'Lỗi server' });
    }
};

// --- [HÀM MỚI] ĐĂNG KÝ KHUÔN MẶT ---
exports.registerFace = async (req, res) => {
    try {
        const userId = req.user.id;
        const {error,value}=Joi.object({faceData:descriptor,password:Joi.string().strict().min(6).max(256)}).validate(req.body);
        if(error)return res.status(400).json({message:'Dữ liệu khuôn mặt không hợp lệ.'});
        const user=await prisma.user.findUnique({where:{id:userId},select:{faceData:true,password:true,sessionVersion:true}});
        if(!user) return res.status(404).json({message:'Không tìm thấy tài khoản.'});
        if(hasFace(user.faceData)&&(!value.password||!user.password||!await bcrypt.compare(value.password,user.password)))
            return res.status(403).json({message:'Nhập mật khẩu hiện tại để đăng ký lại khuôn mặt.'});
        // Lock row, so two concurrent first enrollments cannot overwrite one another.
        const changed=await prisma.$transaction(async tx=>{
            await tx.$queryRaw`SELECT id FROM User WHERE id=${userId} FOR UPDATE`;
            const current=await tx.user.findUnique({where:{id:userId},select:{faceData:true,password:true,sessionVersion:true,isActive:true}});
            if(!current?.isActive||current.password!==user.password||current.sessionVersion!==user.sessionVersion||JSON.stringify(current.faceData)!==JSON.stringify(user.faceData))return false;
            await tx.user.update({where:{id:userId},data:{faceData:value.faceData}});return true;
        });
        if(!changed)return res.status(409).json({message:'Dữ liệu vừa thay đổi. Hãy thử lại.'});

        res.json({ message: "Đăng ký khuôn mặt thành công!" });
    } catch (err) {
        console.error(err.code || err.name);
        res.status(500).json({ message: "Lỗi server khi lưu khuôn mặt" });
    }
};