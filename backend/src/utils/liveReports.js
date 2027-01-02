// Only invalidate views. Clients re-read data with their own authorization.
function topicsFor(method, path) {
    if (path === '/payment/vnpay_ipn') return ['members','inventory','vouchers','dishes','activity'];
    if (!['POST','PATCH','PUT','DELETE'].includes(method)) return [];
    const area = path.split('/')[1];
    if (area === 'vouchers') return /^\/vouchers\/(apply|best)\/?$/.test(path) ? [] : ['vouchers','activity'];
    if (area === 'inventory' || area === 'menu') return ['inventory','dishes','activity'];
    if (area === 'shifts') return ['shifts','activity'];
    if (area === 'auth') return path.startsWith('/auth/staff') ? ['activity','members'] : [];
    if (area === 'timekeeping' || area === 'waitlist') return ['activity'];
    if (area === 'tables' && path.includes('/qr/')) {
        return /\/qr\/[^/]+\/?$/.test(path) ? ['inventory','activity'] : [];
    }
    if (area === 'orders' && path === '/orders/payment-status') return [];
    if (['orders','reservations','tables','payment'].includes(area))
        return ['inventory','vouchers','members','dishes','activity','shifts'];
    return [];
}

function liveReports(req, res, next) {
    const topics = topicsFor(req.method, req.path);
    if (topics.length) res.once('finish', () => {
        if (res.statusCode < 200 || res.statusCode >= 300) return;
        const io = req.app.get('socketio');
        io.to('admins').emit('reports_changed', topics);
        if (topics.includes('shifts')) io.to('operations').except('admins').emit('reports_changed', ['shifts']);
    });
    next();
}
module.exports = { topicsFor, liveReports };
