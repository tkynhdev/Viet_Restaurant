import { useState } from 'react';
import { formatVnd, printTableDocument } from '../utils/tableOrder';
import { useLocale } from '../locale';

import { seatLabel } from '../utils/seatLabel';

export default function TableMembers({ledger,manage,admin,orders,table}) {
    const vi=useLocale()==='vi';
    const [reason,setReason]=useState('');
    const [seat,setSeat]=useState(0);
    if(!ledger?.rows?.length) return null;
    const label=r=>seatLabel(r,vi);
    const receipts=(orders||[]).flatMap(o=>o.payments||[]);
    function print(row){
        const content=document.createElement('pre');
        content.textContent=[table, label(row),
            ...receipts.filter(r=>r.payerSeat===row.seat).map(r=>r.bankCode+' · '+formatVnd(r.amount)),
            (vi?'Đã trả ':'Paid ')+formatVnd(receipts.filter(r=>r.payerSeat===row.seat).reduce((s,r)=>s+r.amount,0)),
            ledger.available?(vi?'Còn thiếu ':'Due ')+formatVnd(row.target-row.paid):''].join('\n');
        printTableDocument(vi?'Phiếu thanh toán':'Payment receipt',content);
    }
    return <section className="border-top py-2 small">
        <strong>{vi?'Thành viên tại bàn':'Table guests'}</strong>
        {ledger.rows.map(row=>{
            const m=ledger.members.find(m=>m.seat===row.seat);
            return <div className="py-1" key={row.seat}>
                <b>{label(row)}</b>
                {ledger.available && <div>{formatVnd(row.target)} · {vi?'Đã phân bổ':'Credited'} {formatVnd(row.paid)} · {vi?'Còn thiếu':'Due'} {formatVnd(row.target-row.paid)}</div>}
                {orders && <button type="button" className="btn btn-link btn-sm" onClick={()=>print(row)}>{vi?'In riêng':'Print'}</button>}
                {manage && m?.status==='APPROVED' && <button type="button" className="btn btn-outline-danger btn-sm" onClick={()=>manage({revoke:m.id})}>{vi?'Thu hồi quyền':'Revoke'}</button>}
            </div>;
        })}
        {manage && admin && receipts.length>0 && <details>
            <summary>{vi?'Sửa phân bổ phiếu thu':'Reassign receipt'}</summary>
            <select className="form-select" aria-label={vi?'Phân bổ cho':'Credit to'} value={seat} onChange={e=>setSeat(Number(e.target.value))}>
                <option value={0}>{vi?'Trả chung':'Shared'}</option>
                {ledger.rows.map(r=><option value={r.seat} key={r.seat}>{label(r)}</option>)}
            </select>
            <input className="form-control" maxLength={40} placeholder={vi?'Lý do điều chỉnh':'Reason'} value={reason} onChange={e=>setReason(e.target.value)}/>
            {receipts.map(r=><button type="button" className="btn btn-outline-primary btn-sm" key={r.id} disabled={!reason.trim()||seat===r.beneficiary}
                onClick={()=>manage({paymentId:r.id,previous:r.beneficiary,reason,seat})}>#{r.id} · {formatVnd(r.amount)} · {r.beneficiary} → {seat}</button>)}
        </details>}
    </section>;
}
