import { useEffect, useRef, useState } from 'react';
import { Button } from 'react-bootstrap';
import QRCode from 'qrcode';
import axios from 'axios';
import { formatVnd } from '../utils/tableOrder';

export default function PayosPanel({ visit, due, blocked, token, refresh, vi }) {
    const bill = visit.payos.bill;
    const [image, setImage] = useState(null);
    const [message, setMessage] = useState('');
    const [busy, setBusy] = useState(false);
    const [expired, setExpired] = useState(false);
    const lock = useRef(false);
    const text = (vn, en) => vi ? vn : en;
    useEffect(() => {
        if (!bill?.qr) return;
        let live = true;
        QRCode.toDataURL(bill.qr, {width:280, margin:4}).then(url => {
            if (live) setImage({code:bill.code, url});
        }).catch(() => { if (live) setMessage(vi ? 'Không tạo được ảnh QR.' : 'QR rendering failed.'); });
        const timer = setTimeout(() => setExpired(true), Math.max(0,Date.parse(bill.expiresAt)-Date.now()));
        return () => { live = false; clearTimeout(timer); };
    }, [bill?.qr,bill?.code,bill?.expiresAt,vi]);

    async function request(action) {
        if (lock.current) return;
        lock.current = true;
        setBusy(true);
        setMessage('');
        try {
            const endpoint = import.meta.env.VITE_API_URL + '/api/tables/' + visit.table.id + '/visit/payos';
            const { data } = await axios.post(action ? endpoint + '/' + bill.code + '/' + action : endpoint,
                { visitId:visit.visitId, expectedDue:due, orderIds:visit.orders.map(o=>o.id) },
                { headers:{Authorization:'Bearer '+token}, timeout:20000 });
            if (action && data.status === 'PENDING') setMessage(text('Chưa nhận được tiền.', 'Payment pending.'));
            await refresh();
        } catch (error) {
            setMessage(error.response?.data?.message || text('Kiểm tra lại giao dịch trước khi thu tiền.', 'Check payment before collecting.'));
            await refresh().catch(() => {});
        } finally { lock.current=false; setBusy(false); }
    }
    return <div className="my-3 p-3 bg-light rounded border text-center">
        {!bill ? <Button variant="outline-primary" disabled={blocked || busy} onClick={()=>request('')}>
            {text('Tạo QR payOS · Trả chung','Create payOS QR · Whole bill')} · {formatVnd(due)}
        </Button> : <>
            <strong>payOS · {bill.code} · {formatVnd(bill.amount)}</strong>
            {bill.status==='REVIEW' || expired || bill.amount!==due ?
                <p className="text-danger">{text('Dừng quét, kiểm tra giao dịch. Không thu lại khi chưa đối soát.', 'Stop scanning. Verify before collecting again.')}</p>
                : <>
                    {image?.code===bill.code && <img className="d-block mx-auto img-fluid" src={image.url} alt="QR payOS" />}
                    <p>{text('Chờ chuyển khoản đến','Awaiting payment until')} {new Date(bill.expiresAt).toLocaleTimeString()}</p>
                </>}
            <div className="d-flex gap-2 justify-content-center flex-wrap">
                <Button disabled={busy} onClick={()=>request('check')}>{text('Kiểm tra giao dịch','Check payment')}</Button>
                {bill.status==='PENDING' && <Button disabled={busy} variant="outline-danger" onClick={()=>request('cancel')}>{text('Hủy mã payOS','Cancel payOS QR')}</Button>}
            </div>
        </>}
        {message && <div role="status" className="mt-2">{message}</div>}
    </div>;
}
