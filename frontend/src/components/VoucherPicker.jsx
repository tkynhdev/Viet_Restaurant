import { useEffect, useRef, useState } from 'react';
import { Button } from 'react-bootstrap';
import axios from 'axios';
import { publicVoucherPreview, voucherNotice, voucherTerms } from '../../culinary/voucher-options.js';

export default function VoucherPicker({ items, subtotal, locale, disabled, appliedCode, onSelect }) {
    const vi = locale !== 'en';
    const [open, setOpen] = useState(false);
    const [result, setResult] = useState({ loading: true });
    const controller = useRef(null);
    useEffect(() => () => controller.current?.abort(), []);
    async function load() {
        controller.current?.abort();
        const ctrl = new AbortController();
        controller.current = ctrl;
        setResult({ loading: true });
        try {
            const { data } = await axios.get(import.meta.env.VITE_API_URL + '/api/vouchers/public',
                { signal: ctrl.signal, timeout: 10000 });
            if (!Array.isArray(data)) throw new Error();
            if (!ctrl.signal.aborted) setResult({ offers: data });
        } catch {
            if (!ctrl.signal.aborted) setResult({ error: true });
        }
    }
    function toggle() {
        if (open) {
            controller.current?.abort();
            setOpen(false);
        } else {
            setOpen(true);
            load();
        }
    }
    const options = (result.offers || []).map(offer => ({
        offer, preview: publicVoucherPreview(offer, subtotal, items)
    })).sort((a, b) => Number(b.preview.eligible) - Number(a.preview.eligible));
    return <section className="voucher-picker" aria-label={vi ? 'Ưu đãi giỏ hàng' : 'Cart offers'}>
        <Button type="button" variant="outline-primary" className="voucher-picker-toggle"
            aria-expanded={open} aria-controls="cart-public-offers" onClick={toggle} disabled={disabled}>
            {open ? (vi ? 'Ẩn ưu đãi' : 'Hide offers') : (vi ? 'Chọn ưu đãi' : 'Choose an offer')}
            <span aria-hidden="true">{open ? '−' : '+'}</span>
        </Button>
        {open && <div className="voucher-picker-list" id="cart-public-offers" aria-busy={Boolean(result.loading)}>
            {result.loading ? <p role="status">{vi ? 'Đang tải ưu đãi…' : 'Loading offers…'}</p>
                : result.error ? <p role="status">{vi ? 'Chưa tải được ưu đãi. ' : 'Offers unavailable. '}
                    <Button type="button" variant="link" onClick={load}>{vi ? 'Thử lại' : 'Retry'}</Button></p>
                : options.length === 0 ? <p role="status">{vi ? 'Chưa có mã công khai.' : 'No public offers.'}</p>
                : options.map(({ offer, preview }) => <article className="voucher-option" key={offer.code}>
                    <div className="voucher-option-text">
                        <strong>{offer.code}</strong>
                        <small>{voucherTerms(offer, locale)}</small>
                        <small className={preview.eligible ? 'voucher-eligible' : 'voucher-ineligible'}>
                            {appliedCode === offer.code ? (vi ? 'Đã áp dụng' : 'Applied') : voucherNotice(preview, locale)}
                        </small>
                    </div>
                    <Button type="button" size="sm" variant="outline-primary"
                        disabled={disabled || !preview.eligible || appliedCode === offer.code}
                        onClick={async () => { if (await onSelect(offer.code)) setOpen(false); }}>
                        {appliedCode === offer.code ? (vi ? 'Đã chọn' : 'Selected') : (vi ? 'Áp dụng' : 'Apply')}
                    </Button>
                </article>)}
        </div>}
    </section>;
}
