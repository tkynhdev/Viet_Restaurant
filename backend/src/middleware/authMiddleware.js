const jwt = require('jsonwebtoken');
const prisma = require('../db');
const staffRoles = ['ADMIN', 'CASHIER', 'CHEF', 'STAFF'];
const operationsRoles = ['ADMIN', 'CASHIER', 'STAFF'];
const verifySessionToken = token => jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });

async function resolveSession(token) {
    const decoded = verifySessionToken(token);
    if (!Number.isSafeInteger(decoded.exp) || !Number.isSafeInteger(decoded.id) || decoded.id <= 0) return null;
    const user = await prisma.user.findUnique({
        where: { id: decoded.id },
        select: { id: true, username: true, role: true, isActive: true, sessionVersion: true }
    });
    if (!user?.isActive || user.sessionVersion !== (decoded.sessionVersion ?? 0)) return null;
    return { ...decoded, id: user.id, username: user.username, role: user.role };
}

function bearer(req) {
    return /^Bearer +([^\s]+)$/i.exec(req.headers.authorization || '')?.[1];
}

const verifyToken = async (req, res, next) => {
    const token = bearer(req);
    if (!token) return res.status(401).json({ message: 'Vui lòng đăng nhập.' });

    try {
        req.user = await resolveSession(token);
        if (!req.user) return res.status(403).json({ message: 'Phiên đã hết hiệu lực. Vui lòng đăng nhập lại.' });
        next();
    } catch (err) {
        if (res.locals.healthCheck && err.name?.startsWith('PrismaClient')) {
            return res.status(503).json({code:'SESSION_UNAVAILABLE'});
        }
        return res.status(403).json({ message: 'Token không hợp lệ.' });
    }
};

const verifyAdmin = (req, res, next) => {
    verifyToken(req, res, () => {
        if (req.user.role === 'ADMIN') next();
        else res.status(403).json({ message: 'Bạn không phải Admin!' });
    });
};

// --- QUAN TRỌNG: Phải có hàm này ---
const verifyStaff = (req, res, next) => {
    verifyToken(req, res, () => {
        if (staffRoles.includes(req.user.role)) {
            next();
        } else {
            res.status(403).json({ message: 'Bạn không có quyền nhân viên!' });
        }
    });
};

const optionalVerifyToken = async (req, res, next) => {
    const token = bearer(req);
    if (req.headers.authorization === undefined) return next();
    if (!token) return res.status(401).json({ message: 'Thông tin đăng nhập không hợp lệ.' });
    try {
        req.user = await resolveSession(token);
        if (!req.user) return res.status(403).json({ message: 'Phiên đã hết hiệu lực.' });
        next();
    } catch { return res.status(403).json({ message: 'Phiên không hợp lệ.' }); }
};

const verifyOperations = (req, res, next) => {
    verifyToken(req, res, () => {
        if (operationsRoles.includes(req.user.role)) return next();
        res.status(403).json({ message: "Bạn không có quyền vận hành bàn hoặc đặt chỗ." });
    });
};

function staffRateKey(req) {
    const token = bearer(req);
    if (!token) return null;
    try {
        const claims = verifySessionToken(token);
        if (staffRoles.includes(claims.role) && Number.isSafeInteger(claims.id) && Number.isSafeInteger(claims.exp))
            return 'staff:' + claims.id;
    } catch { /* Invalid tokens stay in the IP bucket. */ }
    return null;
}

module.exports = { staffRateKey, resolveSession, staffRoles, operationsRoles, verifyOperations, verifyToken, verifyAdmin, verifyStaff, optionalVerifyToken };