import { useLiveReports } from '../utils/useLiveReports';
import {getCurrentUser} from '../utils/savedState';
import ScrollableTable from '../components/ScrollableTable';
import { useEffect, useState } from 'react';
import axios from 'axios';
import { Alert, Button, Container, Form, Modal, Table } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import MyNavbar from '../components/MyNavbar';
import ManagementHeader from '../components/ManagementHeader';
import { t, useLocale } from '../locale';

const url = import.meta.env.VITE_API_URL + '/api/shifts';
const auth = () => ({headers:{Authorization:'Bearer '+localStorage.getItem('token')}});
const money = value => Number(value).toLocaleString('vi-VN')+' ₫';

export default function CashShiftPage() {
    const lang = useLocale();
    const tr = (vi,en) => lang === 'vi' ? vi : en;
    const date = value => new Date(value).toLocaleString(lang==='vi'?'vi-VN':'en-GB',{timeZone:'Asia/Ho_Chi_Minh'});
    const [data,setData] = useState(null);
    const [filters,setFilters]=useState({page:1});
    function filter(key,value){
        setFilters(prev=>({...prev,page:1,[key]:value||undefined}));
        refresh();
    }
    async function download(){
        try{
            const response=await axios.get(url+'/outside.xlsx',{...auth(),params:filters,responseType:'blob'});
            const link=document.createElement('a');
            link.href=URL.createObjectURL(response.data);
            link.download='thu-ngoai-ca.xlsx';
            link.click();
            setTimeout(()=>URL.revokeObjectURL(link.href),30000);
        }catch{setError(tr('Không xuất được Excel. Kiểm tra bộ lọc và giới hạn 10.000 dòng.','Check filters and 10,000 row export limit.'));}
    }
    const [version,setVersion] = useState(0);
    const [busy,setBusy] = useState(true);
    const [error,setError] = useState('');
    const [modal,setModal] = useState(false);
    const live = useLiveReports('shifts', modal);
    const [amount,setAmount] = useState('');
    const [note,setNote] = useState('');
    const active = data?.active;
    const diff = active && amount!=='' ? Number(amount)-active.expectedCash : null;
    const methods = {CASH:t('Tiền mặt'),BANK:t('Chuyển khoản'),MOMO:'MoMo',OTHER:tr('Khác','Other')};
    const start = tr('Mở ca','Open shift');
    const close = tr('Chốt ca','Close shift');
    const opening = tr('Tiền đầu ca','Opening cash');
    const expected = tr('Tiền mặt dự kiến','Expected cash');
    const counted = tr('Tiền mặt thực đếm','Counted cash');
    const difference = tr('Chênh lệch','Difference');
    const refresh = () => {
        setError('');
        setBusy(true);
        setVersion(n=>n+1);
    };
    useEffect(()=>{
        const controller = new AbortController();
        axios.get(url,{...auth(),params:filters,signal:controller.signal,timeout:12000})
            .then(res=>{if(!controller.signal.aborted){setData(res.data);setError('');}})
            .catch(err=>{if(!controller.signal.aborted)setError(err.response?.data?.message || 'Không xử lý được ca thu ngân.');})
            .finally(()=>{if(!controller.signal.aborted)setBusy(false);});
        return ()=>controller.abort();
    },[version,filters,live]);
    async function submit(event) {
        event.preventDefault();
        if (busy) return;
        setBusy(true);
        const body = active ? { id:active.id, receiptCount:active.receiptCount, countedCash:Number(amount), note } : {openingCash:Number(amount)};
        try {
            await axios.post(url+(active?'/close':'/open'),body,{...auth(),timeout:12000});
            setModal(false);
            setAmount('');
            setNote('');
            refresh();
        } catch(err) {
            setError(err.response?.data?.message || 'Không xử lý được ca thu ngân.');
            setModal(false);
            setBusy(false);
        }
    }
    const history = data?.history ?? [];
    return <>
        <MyNavbar/>
        <Container className="management pb-5">
            <ManagementHeader title={t('Ca thu ngân')}>
                <Button variant="outline-secondary" disabled={busy} onClick={refresh}>{t('Làm mới')}</Button>
                <Link to="/tables" className="btn btn-outline-primary">{t('Bàn và thu ngân')}</Link>
            </ManagementHeader>
            {error && <Alert variant="danger">{t(error)}</Alert>}
            {busy && <p role="status">{t('Đang tải')}</p>}
            {data && <section className="bg-white border rounded-4 p-3 p-md-4 mb-4">
                <div className="d-flex gap-3 align-items-center justify-content-between flex-wrap mb-3">
                    <h2 className="h5 mb-0">{active ? tr('Ca đang mở','Open shift')+' #'+active.id+' · '+date(active.openedAt) : tr('Bạn chưa mở ca','No open shift')}</h2>
                    <Button disabled={busy || !!error} onClick={()=>setModal(true)}>{active ? close : start}</Button>
                </div>
                {!active ? <p className="mb-0">{tr('Mở ca trước khi nhận tiền. Khoản thu ngoài ca vẫn ghi nhận doanh thu nhưng không cộng vào ca tiếp theo.','Open a shift before collecting payments. Receipts outside a shift still count as revenue but are not included in the next shift.')}</p> :
                <>
                    <div className="row g-2">{[[opening,active.openingCash],[methods.CASH,active.totals.CASH],[expected,active.expectedCash]].map(([name,value],i)=>
                        <div key={name} className="col-md-4"><div className={'rounded-3 p-3 '+(i===2?'bg-dark text-white':'bg-light')}>
                            <small>{name}</small><strong className="d-block fs-4">{money(value)}</strong>
                        </div></div>)}</div>
                    <p className="my-3">{Object.keys(methods).slice(1).map(k=>methods[k]+' '+money(active.totals[k])).join(' · ')}</p>
                    <small>{tr('Chỉ gồm các khoản do bạn xác nhận. VNPAY tự động được đối soát riêng.','Only payments you recorded. Automated VNPAY payments are reconciled separately.')}</small>
                    <details className="mt-3"><summary>{tr('Chi tiết khoản thu','Receipt details')} ({active.receiptCount})</summary>
                        <Table responsive><thead><tr>{[tr('Thời gian','Time'),t('Mã đơn'),t('Phương thức thanh toán'),t('Số tiền')].map(h=><th key={h}>{h}</th>)}</tr></thead>
                            <tbody>{active.payments.map(p=><tr key={p.id}><td>{date(p.createdAt)}</td><td>#{p.orderId}</td><td>{methods[p.bankCode] || p.bankCode}</td><td>{money(p.amount)}</td></tr>)}</tbody>
                        </Table>
                    </details>
                </>}
            </section>}
            {data?.outside&&<details className="mb-4 bg-white border rounded p-3">
                <summary>{tr('Thu ngoài ca','Outside shifts')} · {data.outside.count} · {money(data.outside.total)}</summary>
                <div className="d-flex flex-wrap gap-2 my-3 align-items-end">
                    {[['from',tr('Từ ngày','From')],['to',tr('Đến ngày','To')]].map(([key,label])=>
                        <label key={key}>{label}<Form.Control type="date" value={filters[key]||''} onChange={e=>filter(key,e.target.value)}/></label>)}
                    {getCurrentUser()?.role==='ADMIN'&&<label>{tr('Mã nhân viên','Staff ID')}
                        <Form.Control type="number" min="1" value={filters.staff||''} onChange={e=>filter('staff',e.target.value)}/></label>}
                    <label>{tr('Hình thức','Method')}<Form.Select value={filters.method||''} onChange={e=>filter('method',e.target.value)}>
                        <option value="">{tr('Tất cả','All')}</option>
                        {['CASH','BANK','MOMO'].map(m=><option key={m} value={m}>{methods[m]}</option>)}
                    </Form.Select></label>
                    <Button variant="outline-primary" disabled={busy||!!error||!data.outside.count} onClick={download}>{tr('Xuất Excel','Export Excel')}</Button>
                </div>
                <ScrollableTable label={tr('Thu ngoài ca','Outside shifts')}>
                    <thead><tr>{[tr('Thời gian','Time'),tr('Đơn','Order'),tr('Mã nhân viên','Staff ID'),tr('Hình thức','Method'),tr('Số tiền','Amount')].map(h=><th key={h}>{h}</th>)}</tr></thead>
                    <tbody>{data.outside.rows.map(p=><tr key={p.id}><td>{date(p.createdAt)}</td><td>#{p.orderId}</td><td>{p.cashierId??'—'}</td><td>{methods[p.bankCode]||p.bankCode}</td><td>{money(p.amount)}</td></tr>)}</tbody>
                </ScrollableTable>
                {filters.page>1||data.outside.count>30?<div className="d-flex gap-2 align-items-center">
                    <Button disabled={busy||filters.page===1} onClick={()=>filter('page',filters.page-1)}>‹</Button>
                    {filters.page} / {Math.max(1,Math.ceil(data.outside.count/30))}
                    <Button disabled={busy||filters.page*30>=data.outside.count} onClick={()=>filter('page',filters.page+1)}>›</Button>
                </div>:null}
            </details>}
            <h2 className="h5">{tr('30 ca gần nhất','Latest 30 shifts')}</h2>
            <ScrollableTable label={tr('30 ca gần nhất','Latest 30 shifts')} className="bg-white align-middle">
                <thead><tr>{[t('Thu ngân'),start,close,opening,expected,counted,difference,t('Ghi chú')].map(h=><th key={h}>{h}</th>)}</tr></thead>
                <tbody>{history.map(row=><tr key={row.id}>
                    <td>#{row.id} · {row.cashier.username}</td><td>{date(row.openedAt)}</td>
                    <td>{row.closedAt?date(row.closedAt):tr('Đang mở','Open')}</td>
                    <td>{money(row.openingCash)}</td><td>{money(row.expectedCash)}</td>
                    <td>{row.closedAt?money(row.countedCash):'—'}</td>
                    <td className={row.difference?'text-danger fw-bold':''}>{row.closedAt?money(row.difference):'—'}</td><td className="text-break">{row.note}</td>
                </tr>)}</tbody>
            </ScrollableTable>
        </Container>
        <Modal centered show={modal} onHide={()=>!busy && setModal(false)}>
            <Form onSubmit={submit}>
                <Modal.Header closeButton={!busy}><Modal.Title>{active?close:start}</Modal.Title></Modal.Header>
                <Modal.Body>
                    {active && <p>{expected} · <strong>{money(active.expectedCash)}</strong></p>}
                    <Form.Group controlId="shiftCash"><Form.Label>{active?counted:opening} (VND)</Form.Label>
                        <Form.Control required type="number" min="0" step="1" max={active?Number.MAX_SAFE_INTEGER:2147483647} value={amount} onChange={e=>setAmount(e.target.value)}/>
                    </Form.Group>
                    {diff!==null && <div className={'my-2 fw-bold '+(diff?'text-danger':'text-success')}>{difference} · {money(diff)}</div>}
                    {active && <Form.Group controlId="shiftNote"><Form.Label>{diff?t('Hãy ghi lý do chênh lệch.'):t('Ghi chú')}</Form.Label>
                        <Form.Control maxLength={240} value={note} required={!!diff} onChange={e=>setNote(e.target.value)}/>
                    </Form.Group>}
                </Modal.Body>
                <Modal.Footer><Button variant="light" disabled={busy} onClick={()=>setModal(false)}>{t('Hủy')}</Button>
                    <Button type="submit" disabled={busy || (!!diff && !note.trim())}>{t('Xác nhận')}</Button></Modal.Footer>
            </Form>
        </Modal>
    </>;
}
