import {useEffect,useState} from 'react';
import {Alert,Button,Form,Modal} from 'react-bootstrap';
import axios from 'axios';
import ScrollableTable from '../components/ScrollableTable';
import {useLocale} from '../locale';

const base=import.meta.env.VITE_API_URL+'/api/timekeeping';
const headers=()=>({Authorization:'Bearer '+localStorage.getItem('token')});
const money=value=>value.toLocaleString('vi-VN')+' ₫';
const duration=n=>Math.floor(n/60)+'h '+String(n%60).padStart(2,'0')+'m';

export default function PayrollPanel({month,refresh,revision}){
    const locale=useLocale();
    const tr=(vi,en)=>locale==='vi'?vi:en;
    const [data,setData]=useState(null);
    const [error,setError]=useState('');
    const [busy,setBusy]=useState(false);
    const [dialog,open]=useState(null);
    const [filter,setFilter]=useState('');
    const {mode,row}=dialog||{};
    const shift=row?.shift;
    const states={
        ready:tr('Đã tính','Calculated'),pending:tr('Còn phút chưa duyệt','Unapproved minutes'),
        missing:tr('Thiếu giờ ra','Missing checkout'),unscheduled:tr('Chưa xếp ca','Unscheduled'),
        absent:tr('Chưa chấm','No check-in'),invalid:tr('Kiểm tra giờ','Review times')
    };
    const labels={plan:shift?tr('Sửa ca','Edit shift'):tr('Phân ca','Assign shift'),
        remove:tr('Xóa ca','Delete shift'),approve:tr('Duyệt tăng ca','Approve overtime')};
    useEffect(()=>{
        const controller=new AbortController();
        axios.get(base+'/payroll',{params:{month},signal:controller.signal,headers:headers()})
            .then(r=>{if(!controller.signal.aborted){setData(r.data);setError("");}}).catch(e=>{if(!controller.signal.aborted)setError(e.response?.data?.message||'Không tải được bảng lương.');});
        return ()=>controller.abort();
    },[month,revision]);
    function start(mode,row){
        setError('');
        open({mode,row});
    }
    async function save(e){
        e.preventDefault();
        if(busy)return;
        const fields=Object.fromEntries(new FormData(e.currentTarget));
        const plan=mode==='plan';
        setBusy(true);setError('');
        try{
            await axios({url:base+'/shifts'+(plan?'':'/'+shift.id),headers:headers(),
                method:plan?'PUT':mode==='approve'?'PATCH':'DELETE',
                data:{...fields,version:shift?.version??0}});
            open(null);refresh();
        }catch(err){setError(err.response?.data?.message||tr('Không lưu được ca.','Could not save shift.'));}
        finally{setBusy(false);}
    }
    async function download(){
        setBusy(true);setError('');
        try{
            const response=await axios.get(base+'/payroll.xlsx',{headers:headers(),params:{month},responseType:'blob'});
            const link=document.createElement('a');
            link.href=URL.createObjectURL(response.data);
            link.download='luong-'+month+'.xlsx';
            link.click();
            setTimeout(()=>URL.revokeObjectURL(link.href),30000);
        }catch{setError(tr('Không tải được Excel.','Could not export workbook.'));}
        finally{setBusy(false);}
    }
    if(!data)return <p role="status">{error||tr('Đang tải bảng lương…','Loading payroll…')}</p>;
    const matches=r=>!filter||r.userId===Number(filter);
    const totals=data.totals.filter(matches), rows=data.rows.filter(matches);
    const staff=tr('Nhân viên','Employee'), regular=tr('Trong ca','Regular'), approved=tr('Đã duyệt','Approved');
    const total=tr('Tạm tính','Estimate');
    const table=(title,columns,body)=><section className="timekeeping-section">
        <h2 className="timekeeping-section-title">{title}</h2>
        {body.length?<ScrollableTable label={title} className="align-middle bg-white" hover>
            <thead><tr>{columns.map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>{body}</tbody>
        </ScrollableTable>:<p>{tr('Chưa có ca hoặc lượt chấm công.','No shifts or attendance yet.')}</p>}
    </section>;
    return <>
        <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
            <Button disabled={!data.staff.length||busy} onClick={()=>start('plan')}>{tr('Phân ca','Assign shift')}</Button>
            <Button variant="outline-primary" disabled={busy||!data.rows.length} onClick={download}>{tr('Xuất Excel cả tháng','Export full month')}</Button>
            <Form.Select aria-label={staff} style={{maxWidth:260}} value={filter} onChange={e=>setFilter(e.target.value)}>
                <option value="">{tr('Tất cả nhân viên','All employees')}</option>
                {data.totals.map(r=><option key={r.userId} value={r.userId}>{r.username}</option>)}
            </Form.Select>
            <strong className="ms-auto">{total} · {money(totals.reduce((s,r)=>s+r.total,0))}</strong>
        </div>
        {error&&!dialog&&<Alert variant="danger">{error}</Alert>}
        <p className="text-secondary">{tr('Tính theo phút trọn trong ca và số phút sau ca đã duyệt. Ca thiếu giờ vào, giờ ra hoặc chưa xếp lịch chưa được tính lương.','Only full minutes worked within the shift and approved minutes after it count. Missing logs and unscheduled work are excluded.')}</p>
        {table(tr('Bảng lương tháng','Monthly payroll')+' '+month,[staff,regular,approved,tr('Lương ca','Base pay'),tr('Lương tăng ca','Overtime pay'),total],
            totals.map(r=><tr key={r.userId}><td>{r.username}</td><td>{duration(r.regular)}</td><td>{duration(r.approved)}</td>
                <td>{money(r.basePay)}</td><td>{money(r.extraPay)}</td><td><strong>{money(r.total)}</strong></td></tr>))}
        {table(tr('Lịch làm việc và công thực tế','Schedule and attendance'),
            [tr('Ngày','Date'),staff,tr('Ca / Đơn giá giờ','Shift / hourly rates'),tr('Vào – ra','In – out'),regular,tr('Duyệt / sau ca','Approved / extra'),total,tr('Trạng thái','Status'),tr('Thao tác','Actions')],
            rows.map(r=><tr key={r.workDate+':'+r.userId}>
                <td>{r.workDate}</td><td>{r.username}</td>
                <td>{r.shift?<>{r.shift.start} – {r.shift.end}<small className="d-block">{money(r.shift.hourly)} · OT {money(r.shift.overtimeRate)}</small></>:'—'}</td>
                <td>{r.checkIn||'—'} – {r.checkOut||'—'}</td><td>{duration(r.regular)}</td>
                <td>{r.shift?.approved||0} / {r.extra} min</td><td>{money(r.total)}</td>
                <td><span className={'badge text-bg-'+(r.state==='ready'?'success':'warning')}>{states[r.state]}</span></td>
                <td><div className="d-flex flex-wrap gap-1">
                    {!r.shift?.approved&&data.staff.some(u=>u.id===r.userId)&&<Button variant="outline-primary" size="sm" onClick={()=>start('plan',r)}>{r.shift?tr('Sửa ca','Edit shift'):tr('Phân ca','Assign shift')}</Button>}
                    {r.extra>0&&<Button size="sm" onClick={()=>start('approve',r)}>{labels.approve}</Button>}
                    {r.shift&&!r.checkIn&&<Button size="sm" variant="outline-danger" onClick={()=>start('remove',r)}>{labels.remove}</Button>}
                </div></td>
            </tr>))}
        {dialog&&<Modal centered scrollable show onHide={()=>!busy&&open(null)}>
            <Modal.Header closeButton><Modal.Title>{labels[mode]}</Modal.Title></Modal.Header>
            <Modal.Body>
                <Form id="workShift" className="d-grid gap-3" onSubmit={save}>
                    {row&&<strong>{row.username} · {row.workDate}</strong>}
                    {mode==='plan'?<>
                        {row?<><input type="hidden" name="userId" value={row.userId}/><input type="hidden" name="workDate" value={row.workDate}/></>:<>
                            <label>{staff}<Form.Select required name="userId" defaultValue={filter}>
                                <option value="">—</option>{data.staff.map(u=><option key={u.id} value={u.id}>{u.username} · {u.role}</option>)}
                            </Form.Select></label>
                            <label>{tr('Ngày làm','Work date')}<Form.Control required type="date" name="workDate" min={month+'-01'} max={month+'-'+new Date(...month.split('-').map(Number),0).getDate()}/></label>
                        </>}
                        <div className="d-flex gap-2">
                            <label className="flex-fill">{tr('Bắt đầu','Start')}<Form.Control type="time" name="start" required defaultValue={shift?.start}/></label>
                            <label className="flex-fill">{tr('Kết thúc','End')}<Form.Control type="time" name="end" required defaultValue={shift?.end}/></label>
                        </div>
                        <label>{tr('Lương trong ca','Regular rate')} (₫/h)<Form.Control required type="number" name="hourly" min="1" max="10000000" defaultValue={shift?.hourly}/></label>
                        <label>{tr('Lương tăng ca','Overtime rate')} (₫/h)<Form.Control required type="number" name="overtimeRate" min="1" max="10000000" defaultValue={shift?.overtimeRate}/></label>
                        <small>{tr('Một ca mỗi ngày, không qua đêm. Sửa giờ bắt đầu sẽ cập nhật trạng thái đi trễ.','One same-day shift. Changing the start updates lateness.')}</small>
                    </>:mode==='approve'?<label>{tr('Số phút duyệt','Approved minutes')} / {row.extra}
                        <Form.Control required type="number" name="approved" min="0" max={row.extra} defaultValue={shift.approved||row.extra}/>
                    </label>:<p>{tr('Xóa lịch làm việc này?','Remove this scheduled shift?')}</p>}
                    {error&&<Alert variant="danger">{error}</Alert>}
                </Form>
            </Modal.Body>
            <Modal.Footer><Button variant="secondary" disabled={busy} onClick={()=>open(null)}>{tr('Đóng','Close')}</Button>
                <Button type="submit" form="workShift" variant={mode==='remove'?'danger':'primary'} disabled={busy}>{mode==='remove'?labels.remove:tr('Lưu','Save')}</Button></Modal.Footer>
        </Modal>}
    </>;
}
