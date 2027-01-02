// filepath: c:\do_an_chuyen_nganh\backend\src\app.js
const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const morgan = require('morgan');
const path = require('path');
const http = require('http');
const { Server } = require("socket.io");
const rateLimit = require('express-rate-limit'); // Thêm import

dotenv.config();
const { resolveSession, staffRoles, operationsRoles } = require('./middleware/authMiddleware');

const production = process.env.NODE_ENV === 'production';
const jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret || (production && jwtSecret.length < 32)) {
    throw new Error('Set JWT_SECRET (at least 32 characters in production).');
}
if (production && !process.env.FRONTEND_URL) {
    throw new Error('Set FRONTEND_URL to the public frontend origin.');
}
const frontendOrigin = process.env.FRONTEND_URL || 'http://localhost:5173';

// --- IMPORT ROUTES ---
const authRoutes = require('./routes/authRoutes');
const menuRoutes = require('./routes/menuRoutes');
const reservationRoutes = require('./routes/reservationRoutes');
const orderRoutes = require('./routes/orderRoutes');
const tableRoutes = require('./routes/tableRoutes');
const reportRoutes = require('./routes/reportRoutes');
const aiRoutes = require('./routes/aiRoutes');
const paymentRoutes = require('./routes/paymentRoutes');

const app = express();
// Only configure proxy hops for a known, trusted reverse-proxy topology.
// Never trust arbitrary client-supplied forwarding headers by default.
if(process.env.TRUST_PROXY_HOPS!==undefined){
    const hops=Number(process.env.TRUST_PROXY_HOPS);
    if(!Number.isInteger(hops)||hops<0||hops>5)throw new Error('Invalid TRUST_PROXY_HOPS');
    app.set('trust proxy',hops);
}
if(process.env.PUBLIC_API_URL){
    const apiUrl=new URL(process.env.PUBLIC_API_URL);
    if(!['http:','https:'].includes(apiUrl.protocol)||(production&&apiUrl.protocol!=='https:')||apiUrl.username||apiUrl.password||apiUrl.pathname!=='/'||apiUrl.search||apiUrl.hash)
        throw new Error('PUBLIC_API_URL must be an API origin (HTTPS in production).');
}
const PORT = process.env.PORT || 5000;
const timekeepingRoutes = require('./routes/timekeepingRoutes');

// --- CẤU HÌNH RATE LIMITING ---
const { validTableCode } = require('./utils/tableVisits');
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 phút
    max: 600,
    // Staff on the same restaurant Wi-Fi should not exhaust the guest quota.
    keyGenerator: req => require('./middleware/authMiddleware').staffRateKey(req) || rateLimit.ipKeyGenerator(req.ip),
    skip: req => {
        if (req.method !== 'GET') return false;
        if (['/tables/service-requests', '/tables/qr-approvals'].includes(req.path)) return true;
        // Valid QR reads have a separate limit per table or visit.
        const qr = req.path.match(/^\/tables\/(\d+)\/qr\/([a-f0-9]{64})(?:\/visits\/[^/]+\/orders|\/opening)?$/);
        return Boolean(qr && validTableCode(Number(qr[1]), qr[2]));
    },
    message: { message: 'Quá nhiều yêu cầu. Vui lòng thử lại sau.' },
    standardHeaders: true,
    legacyHeaders: false,
});

// Rate limit đặc biệt cho AI (chống spam Gemini)
const aiLimiter = rateLimit({
    windowMs: 60 * 1000, // 1 phút
    max: 10, // Chỉ 10 request/phút cho AI
    message: 'Quá nhiều request AI, thử lại sau.',
});

// Rate limit đặc biệt cho Payment (chống spam thanh toán)
const paymentLimiter = rateLimit({
    windowMs: 60 * 1000, // 1 phút
    max: 5, // Chỉ 5 request/phút cho thanh toán
    message: 'Quá nhiều request thanh toán, thử lại sau.',
});

const server = http.createServer(app);
const io = new Server(server, {
    cors: {
        origin: frontendOrigin,
        methods: ["GET", "POST", "PUT", "DELETE"], // Thêm PUT, DELETE
        credentials: true // Cho phép cookie jika perlu
    }
});

app.set('socketio', io);

app.disable('x-powered-by');
app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    if (req.path.startsWith('/api/')) res.set('Cache-Control', 'no-store');
    next();
});
const health=require('./utils/systemHealth');
// Outside customer rate limits, access logs and business metrics.
app.get('/readyz', health.readiness(require('./db')));
app.get('/version.txt', (_req,res) => {
    const sha = process.env.RELEASE_SHA || process.env.NF_DEPLOYMENT_SHA || '';
    res.set('Cache-Control','no-store').type('text/plain').send(/^[a-f0-9]{40}$/.test(sha) ? sha : 'local');
});
const metrics=health.createMetrics();
app.use('/api',metrics.observe);
app.use(cors({
    origin: frontendOrigin,
    credentials: true
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
morgan.token('url', req => req.path.replace(/(\/api\/tables\/\d+\/qr\/)[^/?]+/, '$1[hidden]'));
app.use(morgan('dev'));
app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed' || err.type === 'entity.too.large') {
        return res.status(err.status).json({ message: 'Dữ liệu không hợp lệ hoặc quá lớn.' });
    }
    next(err);
});
app.use('/api', require('./utils/liveReports').liveReports);
app.post('/api/payment/payos/webhook', require('./controllers/tableVisitController').payos.webhook);
app.get('/api/payment/vnpay_ipn', require('./controllers/paymentController').vnpayIpn);
app.use('/api', limiter); // Áp dụng rate limit chung cho API

// --- STATIC FILES ---
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

// --- ROUTES ---
async function activeAlerts(req){
    const local=production?null:require('./routes/backupRoutes').healthSnapshot(req);
    return require('./utils/adminNotifications').notifications(require('./db'),local,metrics.snapshot().recent);
}
app.get('/api/admin/notifications',require('./middleware/authMiddleware').verifyAdmin,async(req,res)=>{
    try{
        const alerts=await activeAlerts(req);
        const store=require('./db').notificationRead;
        const userId=req.user.id;
        const saved=await store.findMany({where:{userId},select:{alertKey:true,readAt:true}});
        const active=new Set(alerts.map(a=>a.key));
        const stale=saved.filter(r=>!active.has(r.alertKey) &&
            (!/^(backup|disk)/.test(r.alertKey)||Date.now()-r.readAt.getTime()>86400000));
        if(stale.length)await store.deleteMany({where:{userId,alertKey:{in:stale.map(r=>r.alertKey)}}});
        res.set('Cache-Control','no-store').json({alerts,seen:saved.map(r=>r.alertKey).filter(k=>active.has(k))});
    }catch{res.status(503).json({code:'NOTIFICATIONS_UNAVAILABLE'});}
});
app.put('/api/admin/notifications/read',require('./middleware/authMiddleware').verifyAdmin,async(req,res)=>{
    try{
        const keys=req.body?.keys;
        if(!Array.isArray(keys)||!keys.length||keys.length>500||keys.some(k=>typeof k!=='string'||k.length>191))
            return res.status(400).json({code:'INVALID_ALERT_KEYS'});
        const requested=new Set(keys);
        const data=(await activeAlerts(req)).filter(a=>requested.has(a.key))
            .map(a=>({userId:req.user.id,alertKey:a.key}));
        if(data.length)await require('./db').notificationRead.createMany({data,skipDuplicates:true});
        res.sendStatus(204);
    }catch{res.status(503).json({code:'NOTIFICATIONS_UNAVAILABLE'});}
});
app.get('/api/admin/health',(req,res,next)=>{
    res.locals.healthCheck=true;
    next();
},require('./middleware/authMiddleware').verifyAdmin,async(req,res)=>{
    const database=await health.probe(require('./db'));
    const local=production?null:require('./routes/backupRoutes').healthSnapshot(req);
    res.json({release:'77',checkedAt:new Date(),uptime:Math.floor(process.uptime()),api:metrics.snapshot(),database,local});
});
app.use('/api/auth', authRoutes);
app.use('/api/menu', menuRoutes);
app.use('/api/shifts', require('./routes/cashShiftRoutes'));
app.use('/api/dish-report', require('./routes/dishReport'));
app.use('/api/waitlist', require('./routes/waitlist'));
app.use('/api/loyalty', require('./routes/loyalty'));
app.use('/api/activity', require('./routes/activityRoutes'));
if(!production)app.use('/api/backups',require('./routes/backupRoutes'));
app.use('/api/inventory', require('./routes/inventoryRoutes'));
app.use('/api/vouchers', require('./routes/voucherRoutes'));
app.use('/api/reviews', require('./routes/reviewRoutes'));
app.use('/api/reservations', reservationRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/tables', tableRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/ai', aiLimiter, aiRoutes); // Thêm aiLimiter cho AI
app.use('/api/payment', paymentLimiter, paymentRoutes); // Thêm paymentLimiter cho Payment
app.use('/api/timekeeping', timekeepingRoutes);

// --- XỬ LÝ KẾT NỐI SOCKET.IO ---
const { resolveGuestVisit } = require('./controllers/tableVisitController');
const { visitRoom } = require('./utils/tableVisits');

io.use(async (socket, next) => {
    try {
        const { token, visitId, visitToken } = socket.handshake.auth;
        if (visitId || visitToken) {
            const visit = await resolveGuestVisit(visitId, visitToken);
            if (!visit) return next(new Error('Unauthorized'));
            socket.data.visitId = visit.id;
            return next();
        }
        const user = await resolveSession(token);
        if (!user || !Number.isSafeInteger(user.id) || user.id <= 0 || !Number.isFinite(user.exp)) {
            return next(new Error('Unauthorized'));
        }
        socket.data.user = user;
        next();
    } catch {
        next(new Error('Unauthorized'));
    }
});

io.on('connection', async socket => {
    if (socket.data.visitId) {
        socket.join(visitRoom(socket.data.visitId));
        return;
    }
    const { id, role, exp } = socket.data.user;
    const remaining = exp * 1000 - Date.now();
    if (remaining <= 0) return socket.disconnect(true);

    socket.join('user_' + id);
    try {
        if (!await resolveSession(socket.handshake.auth.token) || !socket.connected) return socket.disconnect(true);
    } catch { return socket.disconnect(true); }
    if (staffRoles.includes(role)) socket.join('staff');
    if (operationsRoles.includes(role)) socket.join('operations');
    if (role === 'ADMIN') socket.join('admins');

    const expiry = setTimeout(() => socket.disconnect(true), remaining);
    socket.once('disconnect', () => clearTimeout(expiry));
});

server.listen(PORT, process.env.DEMO_66==='1'?'127.0.0.1':undefined, () => {
    if(!production && process.env.NODE_ENV !== 'test')require('./routes/backupRoutes').startSchedule(server);
    console.log(`-----------------------------------------------`);
    console.log(` Server đang chạy tại: http://localhost:${PORT}`);
    console.log(` Socket.IO đang lắng nghe...`);
    console.log(`-----------------------------------------------`);
});
