import { getCurrentUser } from './savedState';
import axios from 'axios';

export const momoRecipient = '0967877911';

export function checkoutKey() {
    const user = getCurrentUser();
    const owner = localStorage.getItem('token') ? user?.id : null;
    return 'restaurant-checkout:' + (owner ?? 'guest');
}

export const checkoutDraftKey = () => checkoutKey() + ':draft';

export function readCheckoutDraft() {
    try {
        const data = JSON.parse(sessionStorage.getItem(checkoutDraftKey()) || 'null');
        return typeof data?.requestId === 'string' && Array.isArray(data.cartItems) ? data : null;
    } catch {
        return null;
    }
}

export function readCheckout() {
    try {
        const checkout = JSON.parse(sessionStorage.getItem(checkoutKey()) || 'null');
        if (!Number.isInteger(checkout?.id) || checkout.id < 1 ||
            !['VNPAY', 'BANK', 'MOMO'].includes(checkout.paymentMethod)) return null;
        return checkout;
    } catch {
        return null;
    }
}

export async function requestVnpayUrl({ id, paymentToken }) {
    const token = localStorage.getItem('token');
    const { data } = await axios.post(import.meta.env.VITE_API_URL + '/api/payment/create_payment_url', {
        orderId: id, paymentToken, language: 'vn'
    }, {
        ...(token && { headers: { Authorization: 'Bearer ' + token } }),
        timeout: 12000
    });
    if (typeof data.paymentUrl !== 'string' || !data.paymentUrl.startsWith('https://')) {
        throw new Error('Liên kết thanh toán VNPAY không hợp lệ.');
    }
    return data.paymentUrl;
}
