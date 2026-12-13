const { createHmac, timingSafeEqual } = require('node:crypto');

function equalHex(left, right) {
    return typeof left === 'string' && /^[a-f0-9]+$/i.test(left) &&
        left.length === right.length && timingSafeEqual(Buffer.from(left, 'hex'), Buffer.from(right, 'hex'));
}

function guestPaymentToken(id) {
    return createHmac('sha256', process.env.JWT_SECRET).update('vnpay-guest:' + id).digest('hex');
}

function encode(value) {
    return encodeURIComponent(value).replace(/%20/g, '+');
}

function signedQuery(params) {
    return Object.keys(params).sort().map(key => encode(key) + '=' + encode(params[key])).join('&');
}

function sign(query) {
    return createHmac('sha512', process.env.VNP_HASH_SECRET).update(query, 'utf8').digest('hex');
}

function readCallback(query) {
    const params = Object.fromEntries(Object.entries(query).filter(([key]) =>
        key.startsWith('vnp_') && !['vnp_SecureHash', 'vnp_SecureHashType'].includes(key)
    ));
    if (Object.values(params).some(value => typeof value !== 'string') ||
        params.vnp_TmnCode !== process.env.VNP_TMN_CODE ||
        !equalHex(query.vnp_SecureHash, sign(signedQuery(params)))) return null;
    return params;
}

module.exports = { equalHex, guestPaymentToken, signedQuery, sign, readCallback };
