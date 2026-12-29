const { bookingSchema, bookingIssue, normalizePhone } = require('./orderValidation');

const vietDate = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Ho_Chi_Minh',
    dateStyle: 'short',
    timeStyle: 'medium'
});

function vietnamNow() {
    return vietDate.format(new Date());
}

function parseChatBooking(reply, branchId) {
    let candidate;
    try { candidate = JSON.parse(reply); }
    catch { return null; }
    if (candidate?.action !== 'BOOK_TABLE') return null;
    const raw = candidate.booking;
    if (!raw || typeof raw.date !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?\+07:00$/.test(raw.date)) {
        return { reply: 'Bạn cho mình tên, số điện thoại, số khách và ngày giờ cụ thể để soạn yêu cầu đặt bàn nhé.' };
    }
    const { error, value } = bookingSchema.validate({...raw, branchId});
    if (error) return { reply: 'Bạn kiểm tra lại thông tin đặt bàn nhé.' };
    const issue = bookingIssue(value);
    if (issue) return { reply: issue };
    value.phone = normalizePhone(value.phone);
    return { reply: 'Bạn kiểm tra thông tin trước khi gửi yêu cầu đặt bàn nhé.', booking: value };
}

module.exports = { parseChatBooking, vietnamNow };
