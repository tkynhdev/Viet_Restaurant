import ManagementHeader from '../components/ManagementHeader';
import { useEffect, useState } from 'react';
import { Button, Container, Form, Modal, Table } from 'react-bootstrap';
import axios from 'axios';
import { toast } from 'react-toastify';
import MyNavbar from '../components/MyNavbar';

const endpoint = import.meta.env.VITE_API_URL + '/api/vouchers';
const auth = () => ({ headers: { Authorization: 'Bearer ' + localStorage.getItem('token') } });
const empty = { code: '', discountType: 'PERCENT', discountValue: '', minOrderValue: 0, expiryDate: '', usageLimit: '', isActive: true, isPublic: false };
const voucherStates = { active: 'Đang dùng', expired: 'Hết hạn', exhausted: 'Hết lượt', disabled: 'Đã tắt' };
function getVoucherState(voucher, now) {
    if (!voucher.isActive) return 'disabled';
    if (new Date(voucher.expiryDate).getTime() <= now) return 'expired';
    if (voucher.usageLimit !== null && voucher.usedCount >= voucher.usageLimit) return 'exhausted';
    return 'active';
}

const dateFormat = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});

export default function AdminVoucherPage() {
    const [rows, setRows] = useState([]);
    const [editing, setEditing] = useState(null);
    const [busy, setBusy] = useState(false);
    const [loadError, setLoadError] = useState('');
    const [attempt, setAttempt] = useState(0);
    const [loading, setLoading] = useState(true);
    const [query, setQuery] = useState('');
    const [filter, setFilter] = useState('all');
    const [now, setNow] = useState(Date.now);

    useEffect(() => {
        const interval = setInterval(() => setNow(Date.now()), 30000);
        return () => clearInterval(interval);
    }, []);

    useEffect(() => {
        const controller = new AbortController();
        axios.get(endpoint, { ...auth(), timeout: 12000, signal: controller.signal }).then(({ data }) => setRows(data)).catch(err => {
            if (!axios.isCancel(err)) setLoadError(err.response?.data?.message || 'Không tải được voucher.');
        }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
        return () => controller.abort();
    }, [attempt]);

    const edit = row => setEditing({ ...row, expiryDate: dateFormat.format(new Date(row.expiryDate)).replace(' ', 'T'), usageLimit: row.usageLimit ?? '' });
    const change = (field, value) => setEditing(old => ({ ...old, [field]: value }));

    async function save(event) {
        event.preventDefault();
        setBusy(true);
        try {
            const { id, code, discountType, discountValue, minOrderValue, expiryDate, usageLimit, isActive, isPublic } = editing;
            const body = {
                code, discountType, discountValue: Number(discountValue), minOrderValue: Number(minOrderValue),
                expiryDate: new Date(expiryDate + '+07:00').toISOString(),
                usageLimit: usageLimit === '' ? null : Number(usageLimit), isActive, isPublic
            };
            const { data } = id ? await axios.put(endpoint + '/' + id, body, auth()) : await axios.post(endpoint, body, auth());
            setRows(current => id ? current.map(row => row.id === id ? data : row) : [data, ...current]);
            setEditing(null);
        } catch (err) {
            toast.error(err.response?.data?.message || 'Không lưu được voucher.');
        } finally { setBusy(false); }
    }

    async function disable(row) {
        setBusy(true);
        try {
            await axios.delete(endpoint + '/' + row.id, auth());
            setRows(current => current.map(item => item.id === row.id ? { ...item, isActive: false } : item));
        } catch (err) {
            toast.error(err.response?.data?.message || 'Không tắt được voucher.');
        } finally { setBusy(false); }
    }

    const visibleRows = rows.map(row => ({ row, state: getVoucherState(row, now) })).filter(({ row, state }) =>
        (filter === 'all' || state === filter) && row.code.toLowerCase().includes(query.trim().toLowerCase()));

    return <>
        <MyNavbar />
        <Container className="management offers">
                <ManagementHeader title="Ưu đãi" stats={!loading && !loadError && [['mã đang dùng',rows.filter(v => getVoucherState(v, now) === 'active').length],['mã đã hết hạn',rows.filter(v => getVoucherState(v, now) === 'expired').length]]}>
                    <Button disabled={loading || !!loadError} onClick={() => setEditing(empty)}>Tạo voucher</Button>
                </ManagementHeader>
                <div className="management-filters">
                <Form.Control type="search" className="w-auto flex-grow-1" aria-label="Tìm mã voucher" placeholder="Tìm theo mã"
                    value={query} onChange={e => setQuery(e.target.value)} />
                <Form.Select className="w-auto" aria-label="Lọc trạng thái voucher" value={filter} onChange={e => setFilter(e.target.value)}>
                    <option value="all">Mọi trạng thái</option>
                    {Object.entries(voucherStates).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </Form.Select>
            </div>
            {loading && <p role="status">Đang tải voucher…</p>}
            {!loading && !loadError && !visibleRows.length && <div className="offer-empty" role="status">
                <h2>{rows.length ? 'Không tìm thấy mã phù hợp' : 'Chưa có mã ưu đãi'}</h2>
                {rows.length ? <button type="button" onClick={() => {setFilter('all'); setQuery('');}}>Xóa bộ lọc</button>
                    : <p>Chọn “Tạo voucher” để giảm theo phần trăm hoặc số tiền cho đơn hàng.</p>}
            </div>}
            {loadError && <p role="alert" className="alert alert-danger">{loadError}
                <Button variant="link" onClick={() => {
                    setLoadError('');
                    setLoading(true);
                    setAttempt(value => value + 1);
                }}>Thử lại</Button></p>}
            {visibleRows.length > 0 && <Table responsive className="align-middle offer-list">
                <thead><tr><th>Mã</th><th>Mức giảm</th><th>Hết hạn (giờ VN)</th><th>Đã dùng</th><th>Trạng thái</th><th>Thao tác</th></tr></thead>
                <tbody>{visibleRows.map(({ row, state }) => <tr key={row.id}>
                    <td><strong className="offer-code">{row.code}</strong></td><td>{row.discountValue.toLocaleString('vi-VN')}{row.discountType === 'PERCENT' ? '%' : ' ₫'}</td>
                    <td>{dateFormat.format(new Date(row.expiryDate))}</td><td>{row.usedCount} / {row.usageLimit ?? '∞'}</td>
                    <td><span className={state === 'active' ? 'tag14 enabled' : 'tag14'}>{voucherStates[state]}</span>{row.isPublic && <small className="d-block text-muted">Được phép hiện trên trang chủ</small>}</td>
                    <td className="d-flex gap-2">
                        <Button size="sm" variant="outline-primary" disabled={busy} onClick={() => edit(row)}>Sửa</Button>
                        {row.isActive && <Button size="sm" variant="outline-secondary" disabled={busy} onClick={() => disable(row)}>Tắt</Button>}
                    </td>
                </tr>)}</tbody>
            </Table>}
        </Container>
        {editing && <Modal show onHide={() => !busy && setEditing(null)}>
            <Form onSubmit={save}>
                <Modal.Header closeButton={!busy}><Modal.Title>{editing.id ? 'Sửa voucher' : 'Tạo voucher'}</Modal.Title></Modal.Header>
                <Modal.Body className="d-grid gap-2">
                    <Form.Group controlId="voucher-admin-code"><Form.Label>Mã</Form.Label>
                        <Form.Control required maxLength={40} value={editing.code} onChange={e => change('code', e.target.value)} /></Form.Group>
                    <Form.Group controlId="voucher-admin-type"><Form.Label>Loại giảm</Form.Label>
                        <Form.Select value={editing.discountType} onChange={e => change('discountType', e.target.value)}><option value="PERCENT">Phần trăm</option><option value="FIXED">Số tiền VND</option></Form.Select></Form.Group>
                    <Form.Group controlId="voucher-admin-value"><Form.Label>Mức giảm</Form.Label>
                        <Form.Control type="number" required min={1} max={editing.discountType === 'PERCENT' ? 100 : 2147483647} value={editing.discountValue} onChange={e => change('discountValue', e.target.value)} /></Form.Group>
                    <Form.Group controlId="voucher-admin-min"><Form.Label>Đơn tối thiểu (VND)</Form.Label>
                        <Form.Control type="number" required min={0} max={2147483647} value={editing.minOrderValue} onChange={e => change('minOrderValue', e.target.value)} /></Form.Group>
                    <Form.Group controlId="voucher-admin-expiry"><Form.Label>Hết hạn (giờ Việt Nam)</Form.Label>
                        <Form.Control type="datetime-local" required value={editing.expiryDate} onChange={e => change('expiryDate', e.target.value)} /></Form.Group>
                    <Form.Group controlId="voucher-admin-limit"><Form.Label>Giới hạn lượt (để trống nếu không giới hạn)</Form.Label>
                        <Form.Control type="number" min={1} max={2147483647} value={editing.usageLimit} onChange={e => change('usageLimit', e.target.value)} /></Form.Group>
                    <Form.Check id="voucher-admin-active" label="Bật voucher" checked={editing.isActive} onChange={e => change('isActive', e.target.checked)} />
                    <Form.Check id="voucher-admin-public" label="Hiển thị trên trang chủ" checked={editing.isPublic} onChange={e => change('isPublic', e.target.checked)} />
                </Modal.Body>
                <Modal.Footer><Button type="submit" disabled={busy}>Lưu</Button></Modal.Footer>
            </Form>
        </Modal>}
    </>;
}
