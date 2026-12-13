import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import axios from 'axios';
import { v4 as uuid } from 'uuid';
import { formatVnd } from '../utils/tableOrder';
import { FALLBACK_FOOD_IMAGE, handleImageError } from '../utils/imageFallback';

export default function TableOrderPage() {
    const { id, code } = useParams();
    const apiOrigin = import.meta.env.DEV ? '' : (import.meta.env.VITE_API_URL || '');
    const endpoint = apiOrigin + '/api/tables/' + id + '/qr/' + code;
    const apiBase = new URL('/', new URL(endpoint, window.location.href));
    const [menu, setMenu] = useState(null);
    const [quantities, setQuantities] = useState({});
    const [message, setMessage] = useState('');
    const [pending, setPending] = useState(null);
    const [busy, setBusy] = useState(false);
    const sending = useRef(false);
    const storageKey = 'table-order:' + id + ':' + menu?.visitId;

    useEffect(() => {
        const controller = new AbortController();
        axios.get(endpoint, { signal: controller.signal }).then(({ data }) => {
            const draft = data.visitId && sessionStorage.getItem('table-order:' + id + ':' + data.visitId);
            const previous = draft ? JSON.parse(draft) : null;
            setMenu(data);
            setPending(previous);
            setQuantities(Object.fromEntries((previous?.cartItems ?? []).map(item => [item.id, item.quantity])));
            setMessage('');
        }).catch(error => {
            if (!axios.isCancel(error)) setMessage(error.response?.data?.message || 'Không thể tải thực đơn.');
        });
        return () => controller.abort();
    }, [endpoint, id]);

    const cartItems = (menu?.menu ?? []).filter(item => quantities[item.id] > 0)
        .map(item => ({ id: item.id, quantity: quantities[item.id] }));
    const total = (menu?.menu ?? []).reduce((sum, item) => sum + item.price * (quantities[item.id] || 0), 0);

    async function send(event) {
        event.preventDefault();
        if (sending.current || !menu?.visitId || (!pending && cartItems.length === 0)) return;
        sending.current = true;
        setBusy(true);
        setMessage('');
        const body = pending || { visitId: menu.visitId, requestId: uuid(), cartItems };
        try {
            sessionStorage.setItem(storageKey, JSON.stringify(body));
            setPending(body);
            const { data } = await axios.post(endpoint, body, { timeout: 12000 });
            sessionStorage.removeItem(storageKey);
            setPending(null);
            setQuantities({});
            setMessage('Bếp đã nhận đơn #' + data.id + '. Bạn có thể gọi thêm món.');
        } catch (error) {
            if ([400, 409].includes(error.response?.status)) {
                sessionStorage.removeItem(storageKey);
                setPending(null);
            }
            setMessage(error.response?.data?.message || 'Chưa xác nhận được đơn. Chọn Gửi lại để kiểm tra.');
        } finally {
            sending.current = false;
            setBusy(false);
        }
    }

    return <main className="container py-4" style={{ maxWidth: 760 }}>
        <h1>{menu ? 'Gọi món · ' + menu.table.name : 'Gọi món tại bàn'}</h1>
        <p className="text-muted">Thanh toán tại quầy</p>
        {message && <p role="status" className="alert alert-info">{message}</p>}
        {menu && !menu.visitId && <div className="alert alert-warning">
            Bàn chưa mở lượt phục vụ. Hãy nhờ nhân viên mở bàn rồi <button type="button" className="btn btn-link p-0" onClick={() => location.reload()}>tải lại thực đơn</button>.
        </div>}
        <form onSubmit={send}>
            {(menu?.menu ?? []).map(item => <div className="border-bottom py-3 d-flex justify-content-between align-items-center gap-3" key={item.id}>
                <div className="d-flex align-items-center gap-2">
                    <img
                        src={item.image ? new URL(item.image, apiBase).href : FALLBACK_FOOD_IMAGE}
                        alt="" width={64} height={56} loading="lazy"
                        className="rounded object-fit-cover flex-shrink-0"
                        onError={handleImageError}
                    />
                    <div><strong>{item.name}</strong><div>{formatVnd(item.price)}</div></div>
                </div>
                <input type="number" className="form-control" style={{ width: 85 }}
                    aria-label={'Số lượng ' + item.name} min="0" max="99" step="1"
                    value={quantities[item.id] ?? 0} disabled={!menu.visitId || busy || Boolean(pending)}
                    onChange={event => setQuantities(previous => ({ ...previous, [item.id]: Number(event.target.value) }))} />
            </div>)}
            <div className="d-flex justify-content-between align-items-center py-3">
                <strong>Tổng: {formatVnd(total)}</strong>
                <button className="btn btn-primary" disabled={busy || !menu?.visitId || (!pending && !cartItems.length)}>
                    {busy ? 'Đang gửi…' : pending ? 'Gửi lại' : 'Gửi món xuống bếp'}
                </button>
            </div>
        </form>
    </main>;
}
