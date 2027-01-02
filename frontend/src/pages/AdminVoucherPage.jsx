import { useLiveReports } from '../utils/useLiveReports';
import { t, useLocale } from '../locale';
import ManagementHeader from '../components/ManagementHeader';
import { useEffect, useState } from 'react';
import { Button, Container, Form, Modal, Table } from 'react-bootstrap';
import axios from 'axios';
import { toast } from 'react-toastify';
import MyNavbar from '../components/MyNavbar';

const endpoint = import.meta.env.VITE_API_URL + '/api/vouchers';
const auth = () => ({ headers: { Authorization: 'Bearer ' + localStorage.getItem('token') } });
const empty = { code: '', discountType: 'PERCENT', discountValue: '', minOrderValue: 0, expiryDate: '', usageLimit: '', isActive: true, isPublic: false };

function getVoucherState(voucher, now) {
    if (!voucher.isActive) return 'disabled';
    if (new Date(voucher.expiryDate).getTime() <= now) return 'expired';
    if (voucher.usageLimit !== null && voucher.usedCount >= voucher.usageLimit) return 'exhausted';
    const hours=voucher.deal?.hours;
    if(hours){
        const hhmm=new Date(now+7*3600000).toISOString().slice(11,16);
        const {start,end}=hours;
        if(!(start<end?hhmm>=start&&hhmm<end:hhmm>=start||hhmm<end))return 'outside';
    }
    return 'active';
}

const dateFormat = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});

function DealFields({deal,update,menu,tr}){
    const hours=deal?.hours,items=deal?.items;
    const set=(key,value)=>update('deal',{...deal,[key]:value});
    const line=()=>({id:'',quantity:1});
    function replace(index,change){
        set('items',items.map((row,i)=>i===index?{...row,...change}:row));
    }
    return <fieldset className="border rounded p-3 d-grid gap-2">
        <Form.Check id="deal-time" checked={!!hours} label="Happy Hour" onChange={e=>set('hours',e.target.checked?{start:'14:00',end:'17:00'}:undefined)}/>
        {hours&&<>
            <div className="d-flex gap-2">
                <label>{tr('Bắt đầu','Start')}<Form.Control type="time" required name="start" value={hours.start} onChange={e=>set('hours',{...hours,start:e.target.value})}/></label>
                <label>{tr('Kết thúc','End')}<Form.Control type="time" required name="end" value={hours.end} onChange={e=>set('hours',{...hours,end:e.target.value})}/></label>
            </div>
            <small>{tr('Hằng ngày theo giờ Việt Nam lúc đặt đơn. Giờ kết thúc sớm hơn nghĩa là qua đêm.','Daily Vietnam time at checkout. An earlier end means overnight.')}</small>
        </>}
        <Form.Check id="deal-combo" checked={!!items} label="Combo" onChange={e=>set('items',e.target.checked?[line(),line()]:undefined)}/>
        {items&&<>
            <small>{tr('Chọn ít nhất 2 món khác nhau có công thức. Mức giảm áp dụng cho từng bộ đủ món.','Choose at least two different dishes with recipes. Each complete set earns the discount.')}</small>
            {!menu.length&&<small role="alert">{tr('Không tải được thực đơn hoặc chưa có món.','Menu unavailable or empty.')}</small>}
            {items.map((item,i)=><div key={i} className="d-flex gap-2">
                <Form.Select required aria-label={tr('Món','Dish')+' '+(i+1)} value={item.id} onChange={e=>replace(i,{id:Number(e.target.value)})}>
                    <option value="">{tr('Chọn món','Choose dish')}</option>
                    {menu.map(m=><option key={m.id} value={m.id} disabled={items.some((other,j)=>i!==j&&other.id===m.id)}>{m.name}</option>)}
                </Form.Select>
                <Form.Control required type="number" min="1" max="20" aria-label={tr('Số lượng','Quantity')+' '+(i+1)} style={{width:76}} value={item.quantity} onChange={e=>replace(i,{quantity:e.target.value})}/>
                {items.length>2&&<Button variant="outline-danger" onClick={()=>set('items',items.filter((_,j)=>i!==j))}>{tr('Bỏ','Remove')}</Button>}
            </div>)}
            {items.length<12&&<Button variant="outline-secondary" onClick={()=>set('items',[...items,line()])}>{tr('Thêm món','Add dish')}</Button>}
        </>}
    </fieldset>;
}

export default function AdminVoucherPage() {
    const locale=useLocale();
    const tr=(vi,en)=>locale==='vi'?vi:en;
    const [menu,setMenu]=useState([]);
    useEffect(()=>{
        const controller=new AbortController();
        axios.get(import.meta.env.VITE_API_URL+'/api/menu',{signal:controller.signal,timeout:12000})
            .then(r=>setMenu(r.data)).catch(()=>{});
        return ()=>controller.abort();
    },[]);
    const voucherStates = { outside:tr('Ngoài giờ','Outside hours'), active: t('Đang hoạt động'), expired: t('Hết hạn'), exhausted: t('Hết lượt'), disabled: t('Đã tắt') };
    const [rows, setRows] = useState([]);
    const [editing, setEditing] = useState(null);
    const [busy, setBusy] = useState(false);
    const [loadError, setLoadError] = useState('');
    const live = useLiveReports('vouchers');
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
        axios.get(endpoint, { ...auth(), timeout: 12000, signal: controller.signal }).then(({ data }) => { if (!controller.signal.aborted) { setRows(data); setLoadError(''); } }).catch(err => {
            if (!axios.isCancel(err)) setLoadError(t(err.response?.data?.message) || t('Không tải được voucher.'));
        }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
        return () => controller.abort();
    }, [attempt,live]);

    const edit = row => setEditing({ ...row, expiryDate: dateFormat.format(new Date(row.expiryDate)).replace(' ', 'T'), usageLimit: row.usageLimit ?? '' });
    const change = (field, value) => setEditing(old => ({ ...old, [field]: value }));

    async function save(event) {
        event.preventDefault();
        setBusy(true);
        try {
            const { id, code, discountType, discountValue, minOrderValue, expiryDate, usageLimit, isActive, isPublic } = editing;
            const body = {
                deal:editing.deal?.hours||editing.deal?.items?editing.deal:null,
                code, discountType, discountValue: Number(discountValue), minOrderValue: Number(minOrderValue),
                expiryDate: new Date(expiryDate + '+07:00').toISOString(),
                usageLimit: usageLimit === '' ? null : Number(usageLimit), isActive, isPublic
            };
            const { data } = id ? await axios.put(endpoint + '/' + id, body, auth()) : await axios.post(endpoint, body, auth());
            setRows(current => id ? current.map(row => row.id === id ? data : row) : [data, ...current]);
            setEditing(null);
        } catch (err) {
            toast.error(t(err.response?.data?.message) || t('Không lưu được voucher.'));
        } finally { setBusy(false); }
    }

    async function disable(row) {
        setBusy(true);
        try {
            await axios.delete(endpoint + '/' + row.id, auth());
            setRows(current => current.map(item => item.id === row.id ? { ...item, isActive: false } : item));
        } catch (err) {
            toast.error(t(err.response?.data?.message) || t('Không tắt được voucher.'));
        } finally { setBusy(false); }
    }

    const visibleRows = rows.map(row => ({ row, state: getVoucherState(row, now) })).filter(({ row, state }) =>
        (filter === 'all' || state === filter) && row.code.toLowerCase().includes(query.trim().toLowerCase()));

    return <>
        <MyNavbar />
        <Container className="management offers">
                <ManagementHeader title={t("Ưu đãi")} stats={!loading && !loadError && [[t('mã đang dùng'),rows.filter(v => getVoucherState(v, now) === 'active').length],[t('mã đã hết hạn'),rows.filter(v => getVoucherState(v, now) === 'expired').length]]}>
                    <Button disabled={loading || !!loadError} onClick={() => setEditing(empty)}>{t("Tạo voucher")}</Button>
                </ManagementHeader>
                <div className="management-filters">
                <Form.Control type="search" className="w-auto flex-grow-1" aria-label={t("Tìm mã voucher")} placeholder={t("Tìm theo mã")}
                    value={query} onChange={e => setQuery(e.target.value)} />
                <Form.Select className="w-auto" aria-label={t("Lọc trạng thái voucher")} value={filter} onChange={e => setFilter(e.target.value)}>
                    <option value="all">{t("Mọi trạng thái")}</option>
                    {Object.entries(voucherStates).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </Form.Select>
            </div>
            {loading && <p role="status">{t("Đang tải voucher…")}</p>}
            {!loading && !loadError && !visibleRows.length && <div className="offer-empty" role="status">
                <h2>{rows.length ? t('Không tìm thấy mã phù hợp') : t('Chưa có mã ưu đãi')}</h2>
                {rows.length ? <button type="button" onClick={() => {setFilter('all'); setQuery('');}}>{t("Xóa bộ lọc")}</button>
                    : <p>{t("Chọn “Tạo voucher” để giảm theo phần trăm hoặc số tiền cho đơn hàng.")}</p>}
            </div>}
            {loadError && <p role="alert" className="alert alert-danger">{loadError}
                <Button variant="link" onClick={() => {
                    setLoadError('');
                    setLoading(true);
                    setAttempt(value => value + 1);
                }}>{t("Thử lại")}</Button></p>}
            {visibleRows.length > 0 && <Table responsive className="align-middle offer-list">
                <thead><tr><th>{t("Mã")}</th><th>{t("Mức giảm")}</th><th>{t("Hết hạn (giờ VN)")}</th><th>{t("Đã dùng")}</th><th>{t("Trạng thái")}</th><th>{t("Thao tác")}</th></tr></thead>
                <tbody>{visibleRows.map(({ row, state }) => <tr key={row.id}>
                    <td><strong className="offer-code">{row.code}</strong>
                        {row.deal?.hours&&<small className="d-block">Happy Hour · {row.deal.hours.start}–{row.deal.hours.end}</small>}
                        {row.deal?.items&&<small className="d-block">Combo · {row.deal.items.map(i=>i.quantity+' × '+(menu.find(m=>m.id===i.id)?.name||'#'+i.id)).join(' + ')}</small>}
                    </td><td>{row.discountValue.toLocaleString('vi-VN')}{row.discountType === 'PERCENT' ? '%' : ' ₫'}</td>
                    <td>{dateFormat.format(new Date(row.expiryDate))}</td><td>{row.usedCount} / {row.usageLimit ?? '∞'}</td>
                    <td><span className={state === 'active' ? 'tag14 enabled' : 'tag14'}>{voucherStates[state]}</span>{row.isPublic && <small className="d-block text-muted">{t("Được phép hiện trên trang chủ")}</small>}</td>
                    <td className="d-flex gap-2">
                        <Button size="sm" variant="outline-primary" disabled={busy} onClick={() => edit(row)}>{t("Sửa")}</Button>
                        {row.isActive && <Button size="sm" variant="outline-secondary" disabled={busy} onClick={() => disable(row)}>{t("Tắt")}</Button>}
                    </td>
                </tr>)}</tbody>
            </Table>}
        </Container>
        {editing && <Modal show onHide={() => !busy && setEditing(null)}>
            <Form onSubmit={save}>
                <Modal.Header closeButton={!busy}><Modal.Title>{editing.id ? t('Sửa voucher') : t('Tạo voucher')}</Modal.Title></Modal.Header>
                <Modal.Body className="d-grid gap-2">
                    <Form.Group controlId="voucher-admin-code"><Form.Label>{t("Mã")}</Form.Label>
                        <Form.Control required disabled={editing.usedCount>0} maxLength={40} value={editing.code} onChange={e => change('code', e.target.value)} /></Form.Group>
                    <Form.Group controlId="voucher-admin-type"><Form.Label>{t("Loại giảm")}</Form.Label>
                        <Form.Select value={editing.discountType} onChange={e => change('discountType', e.target.value)}><option value="PERCENT">{t("Phần trăm")}</option><option value="FIXED">{t("Số tiền VND")}</option></Form.Select></Form.Group>
                    <Form.Group controlId="voucher-admin-value"><Form.Label>{t("Mức giảm")}</Form.Label>
                        <Form.Control type="number" required min={1} max={editing.discountType === 'PERCENT' ? 100 : 2147483647} value={editing.discountValue} onChange={e => change('discountValue', e.target.value)} /></Form.Group>
                    <DealFields deal={editing.deal} update={change} menu={menu} tr={tr}/>
                    <Form.Group controlId="voucher-admin-min"><Form.Label>{t("Đơn tối thiểu (VND)")}</Form.Label>
                        <Form.Control type="number" required min={0} max={2147483647} value={editing.minOrderValue} onChange={e => change('minOrderValue', e.target.value)} /></Form.Group>
                    <Form.Group controlId="voucher-admin-expiry"><Form.Label>{t("Hết hạn (giờ Việt Nam)")}</Form.Label>
                        <Form.Control type="datetime-local" required value={editing.expiryDate} onChange={e => change('expiryDate', e.target.value)} /></Form.Group>
                    <Form.Group controlId="voucher-admin-limit"><Form.Label>{t("Giới hạn lượt (để trống nếu không giới hạn)")}</Form.Label>
                        <Form.Control type="number" min={1} max={2147483647} value={editing.usageLimit} onChange={e => change('usageLimit', e.target.value)} /></Form.Group>
                    <Form.Check id="voucher-admin-active" label={t("Bật voucher")} checked={editing.isActive} onChange={e => change('isActive', e.target.checked)} />
                    {(editing.deal?.hours||editing.deal?.items)&&<small>{tr('Ưu đãi công khai được tự áp dụng trong giỏ online. Một mã mỗi đơn.','Public deals apply automatically to online carts. One code per order.')}</small>}
                    <Form.Check id="voucher-admin-public" label={t("Hiển thị trên trang chủ")} checked={editing.isPublic} onChange={e => change('isPublic', e.target.checked)} />
                </Modal.Body>
                <Modal.Footer><Button type="submit" disabled={busy}>{t("Lưu")}</Button></Modal.Footer>
            </Form>
        </Modal>}
    </>;
}
