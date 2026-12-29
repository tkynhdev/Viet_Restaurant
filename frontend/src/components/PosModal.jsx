import ShiftWarning from '../components/ShiftWarning';
import { getCurrentUser } from '../utils/savedState';
import { t, useLocale } from '../locale';
import { useEffect, useRef, useState } from 'react';
import { Button, Form, Modal } from 'react-bootstrap';
import axios from 'axios';
import { v4 as uuid } from 'uuid';
import { toast } from 'react-toastify';
import { formatVnd } from '../utils/tableOrder';
import { FALLBACK_FOOD_IMAGE, handleImageError } from '../utils/imageFallback';

const searchText = value => value.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/đ/g, 'd');

export default function PosModal({ tables, initialTableId, initialVisitId, close }) {
    const vi=useLocale()==='vi';
    const [guests,setGuests]=useState(1);
    const [menu, setMenu] = useState([]);
    const [counts, setCounts] = useState({});
    const [tableId, setTable] = useState(initialTableId ? String(initialTableId) : '');
    const [expectedVisitId,setExpectedVisit]=useState(initialVisitId??null);
    const [paid, setPaid] = useState(!initialTableId);
    const [query, setQuery] = useState('');
    const [category, setCategory] = useState('');
    const [method, setMethod] = useState('CASH');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const storageKey = 'pos-pending:' + (getCurrentUser() ?? {}).id;
    const [pending, setPending] = useState(() => JSON.parse(sessionStorage.getItem(storageKey) || 'null'));
    const sending = useRef(false);
    const base = import.meta.env.VITE_API_URL;
    useEffect(() => {
        const abort = new AbortController();
        axios.get(base + '/api/menu', { signal: abort.signal }).then(res => setMenu(res.data.filter(m => m.isAvailable)))
            .catch(err => { if (!axios.isCancel(err)) setError(t('Không tải được thực đơn.')); });
        return () => abort.abort();
    }, [base]);
    const newTable=tables.find(row=>row.id===Number(tableId)&&expectedVisitId===null);
    const items = menu.filter(m => counts[m.id] > 0).map(m => ({ id: m.id, quantity: counts[m.id] }));
    const total = menu.reduce((sum, m) => sum + (counts[m.id] || 0) * m.price, 0);
    const categories = [...new Set(menu.map(dish => dish.category))].sort((a, b) => a.localeCompare(b, 'vi'));
    const visibleMenu = menu.filter(dish => (!category || dish.category === category) &&
        searchText(dish.name).includes(searchText(query.trim())));
    const itemCount = items.reduce((sum, dish) => sum + dish.quantity, 0);
    function changeQuantity(id, amount) {
        setCounts(previous => ({ ...previous, [id]: Math.min(99, Math.max(0, (previous[id] || 0) + amount)) }));
    }

    async function submit(event) {
        event.preventDefault();
        if (sending.current || (!pending && !items.length)) return;
        sending.current = true;
        setBusy(true);
        setError('');
        const body = pending || { items, expectedVisitId, guestCount:newTable?Number(guests):undefined, tableId: tableId ? Number(tableId) : null, isPaid: paid, paymentMethod: method, requestId: uuid() };
        try {
            sessionStorage.setItem(storageKey, JSON.stringify(body));
            setPending(body);
            const res = await axios.post(base + '/api/orders/pos', body, {
                headers: { Authorization: 'Bearer ' + localStorage.getItem('token') }, timeout: 15000
            });
            sessionStorage.removeItem(storageKey);
            toast.success(t('Đã tạo đơn #') + res.data.id + ' · ' + formatVnd(res.data.totalPrice));
            close(true);
        } catch (err) {
            if ([400, 403, 409].includes(err.response?.status)) {
                sessionStorage.removeItem(storageKey);
                setPending(null);
            }
            setError(t(err.response?.data?.message) || t('Chưa xác nhận được đơn. Hãy gửi lại.'));
        } finally {
            sending.current = false;
            setBusy(false);
        }
    }
    return <Modal show onHide={busy ? undefined : () => close(false)} size="lg" scrollable>
        <Modal.Header closeButton={!busy}><Modal.Title>{initialTableId ? t('Thêm món vào bàn') : t('Tạo đơn tại quầy')}</Modal.Title></Modal.Header>
        <Modal.Body><Form id="pos-form" onSubmit={submit}>
            {(pending?.isPaid??paid)&&<ShiftWarning/>}
            {error && <p role="alert" className="alert alert-danger">{error}</p>}
            {pending ? <p>{t("Đang chờ xác nhận đơn")} {pending.tableId ? tables.find(t => t.id === pending.tableId)?.name : t('mang về')} {t("gồm")} {pending.items.reduce((n, i) => n + i.quantity, 0)} {t("phần.")}</p> : <>
                <Form.Label htmlFor="pos-table">{t("Nơi phục vụ")}</Form.Label>
                <Form.Select id="pos-table" className="mb-3" value={tableId} disabled={Boolean(initialTableId)}
                    onChange={e => { setExpectedVisit(tables.find(row=>row.id===Number(e.target.value))?.visitId??null); setGuests(1); setTable(e.target.value); setPaid(!e.target.value); }}>
                    <option value="">{t("Mang về")}</option>{tables.map(t => <option value={t.id} key={t.id}>{t.name}</option>)}
                </Form.Select>
                {newTable&&<Form.Group controlId="pos-guests" className="mb-2">
                    <Form.Label>{vi?'Số khách':'Guests'} (1–{newTable.capacity})</Form.Label>
                    <Form.Control type="number" required min={1} max={newTable.capacity} value={guests} onChange={e=>setGuests(e.target.value)}/>
                </Form.Group>}
                <div className="d-flex flex-wrap gap-2 mb-2">
                    <Form.Control type="search" className="w-auto flex-grow-1" value={query} placeholder={t("Tìm tên món")}
                        aria-label={t("Tìm món POS")} onChange={e => setQuery(e.target.value)} />
                    <Form.Select className="w-auto" value={category} aria-label={t("Danh mục món")} onChange={e => setCategory(e.target.value)}>
                        <option value="">{t("Tất cả danh mục")}</option>
                        {categories.map(value => <option key={value} value={value}>{value}</option>)}
                    </Form.Select>
                </div>
                {visibleMenu.length === 0 && !error && <p role="status" className="text-muted">{t("Không có món phù hợp.")}</p>}
                {visibleMenu.map(dish => {
                    const quantity = counts[dish.id] || 0;
                    return <div key={dish.id} className="d-flex justify-content-between align-items-center gap-2 py-2 border-bottom">
                        <div className="d-flex align-items-center gap-2">
                            <img src={dish.imageUrl || FALLBACK_FOOD_IMAGE} alt="" width={48} height={44}
                                loading="lazy" className="rounded object-fit-cover flex-shrink-0" onError={handleImageError} />
                            <div><strong>{dish.name}</strong><div>{formatVnd(dish.price)}</div></div>
                        </div>
                        <div className="d-flex align-items-center gap-2">
                            <Button type="button" variant="outline-secondary" aria-label={t('Giảm ') + dish.name}
                                disabled={!quantity} onClick={() => changeQuantity(dish.id, -1)}>−</Button>
                            <output aria-label={t('Số lượng ') + dish.name} className="text-center" style={{ minWidth: '2ch' }}>{quantity}</output>
                            <Button type="button" variant="outline-primary" aria-label={t('Thêm ') + dish.name}
                                disabled={quantity >= 99} onClick={() => changeQuantity(dish.id, 1)}>+</Button>
                        </div>
                    </div>;
                })}
                {tableId && <Form.Check className="my-3" label={t("Đã thu tiền (bỏ chọn để ghi nợ vào bàn)")} checked={paid} onChange={e => setPaid(e.target.checked)}/>}
                {paid && <Form.Select aria-label={t("Phương thức thanh toán")} value={method} onChange={e => setMethod(e.target.value)}>
                    <option value="CASH">{t("Tiền mặt")}</option><option value="BANK">{t("Chuyển khoản đã nhận")}</option>
                </Form.Select>}
            </>}
        </Form></Modal.Body>
        <Modal.Footer className="justify-content-between">
            {!pending && <strong role="status">{itemCount} {t("phần ·")} {formatVnd(total)}</strong>}
            <Button form="pos-form" type="submit" disabled={busy || (!pending && !items.length)}>
                {busy ? t('Đang gửi…') : pending ? t('Gửi lại') : t('Xác nhận tạo đơn')}
            </Button>
        </Modal.Footer>
    </Modal>;
}
