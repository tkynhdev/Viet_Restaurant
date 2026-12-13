const { bookingSchema } = require('./orderValidation');

const vietDate = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Ho_Chi_Minh',
    dateStyle: 'short',
    timeStyle: 'medium'
});

function vietnamNow() {
    return vietDate.format(new Date());
}

function parseChatBooking(reply) {
    let candidate;
    try { candidate = JSON.parse(reply); }
    catch { return null; }
    if (candidate?.action !== 'BOOK_TABLE') return null;
    const raw = candidate.booking;
    if (!raw || typeof raw.date !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?\+07:00$/.test(raw.date) ||
        typeof raw.phone !== 'string' || !/^\+?[0-9 .()-]{8,24}$/.test(raw.phone.trim()) ||
        raw.phone.replace(/\D/g, '').length < 8) {
        return { reply: 'Bạn cho mình tên, số điện thoại, số khách và ngày giờ cụ thể để soạn yêu cầu đặt bàn nhé.' };
    }
    const { error, value } = bookingSchema.validate(raw);
    if (error || value.date <= new Date()) return { reply: 'Bạn kiểm tra lại thông tin và chọn giờ đặt bàn trong tương lai nhé.' };
    return { reply: 'Bạn kiểm tra thông tin trước khi gửi yêu cầu đặt bàn nhé.', booking: value };
}

module.exports = { parseChatBooking, vietnamNow };
