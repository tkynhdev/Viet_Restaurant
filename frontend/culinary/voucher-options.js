// Only a preview from public terms; /vouchers/apply and order creation remain authoritative.
export function publicVoucherPreview(offer, subtotal, items) {
    if (!items.length) return { eligible: false, reason: 'empty' };
    if (offer.availableNow === false) return { eligible: false, reason: 'hours' };
    if (subtotal < offer.minOrderValue) return { eligible: false, reason: 'minimum' };
    let eligibleAmount = subtotal, sets = 1;
    if (offer.combo?.length) {
        const quantities = new Map();
        for (const item of items) {
            const id = Number(item.id);
            const prior = quantities.get(id);
            quantities.set(id, { quantity: (prior?.quantity || 0) + item.quantity, price: item.price });
        }
        sets = Infinity;
        let unit = 0;
        for (const wanted of offer.combo) {
            const actual = quantities.get(Number(wanted.id));
            if (!actual || actual.quantity < wanted.quantity) return { eligible: false, reason: 'combo' };
            if (!Number.isFinite(actual.price)) return { eligible: true, discount: null };
            sets = Math.min(sets, Math.floor(actual.quantity / wanted.quantity));
            unit += actual.price * wanted.quantity;
        }
        eligibleAmount = sets * unit;
    }
    const discount = Math.min(eligibleAmount, offer.discountType === 'PERCENT'
        ? Math.floor(eligibleAmount * offer.discountValue / 100)
        : offer.discountValue * sets);
    if (!Number.isFinite(discount)) return { eligible: true, discount: null };
    if (discount <= 0) return { eligible: false, reason: 'no-discount' };
    return { eligible: true, discount };
}

export function voucherMoney(amount, lang) {
    return Number(amount).toLocaleString(lang === 'en' ? 'en-GB' : 'vi-VN') + ' ₫';
}

export function voucherTerms(offer, lang) {
    const vi = lang !== 'en';
    const amount = offer.discountType === 'PERCENT' ? offer.discountValue + '%' : voucherMoney(offer.discountValue, lang);
    return [
        (vi ? 'Giảm ' : 'Save ') + amount,
        (vi ? 'Đơn từ ' : 'Minimum ') + voucherMoney(offer.minOrderValue || 0, lang),
        offer.deal?.hours && ((vi ? 'Giờ ưu đãi ' : 'Offer hours ') + offer.deal.hours.start + '–' + offer.deal.hours.end),
        offer.combo?.length && ((vi ? 'Combo: ' : 'Combo: ') + offer.combo.map(item => item.quantity + ' × ' + item.name).join(', '))
    ].filter(Boolean).join(' · ');
}

export function voucherNotice(result, lang) {
    const vi = lang !== 'en';
    if (result.eligible) return result.discount === null
        ? (vi ? 'Kiểm tra mức giảm khi áp dụng' : 'Check savings when applied')
        : (vi ? 'Dự kiến giảm ' : 'Estimated savings ') + voucherMoney(result.discount, lang);
    return ({
        empty: vi ? 'Chọn món trước' : 'Select items first',
        hours: vi ? 'Ngoài giờ ưu đãi' : 'Outside offer hours',
        minimum: vi ? 'Chưa đủ giá trị tối thiểu' : 'Minimum not met',
        combo: vi ? 'Chưa đủ món trong combo' : 'Combo items missing',
        'no-discount': vi ? 'Không có khoản giảm' : 'No discount'
    })[result.reason] || (vi ? 'Chưa áp dụng được' : 'Not applicable');
}
