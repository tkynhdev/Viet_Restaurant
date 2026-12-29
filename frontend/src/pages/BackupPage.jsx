import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Container, Form, Modal, Spinner } from 'react-bootstrap';
import { DatabaseBackup, Download, RefreshCw, RotateCcw, ShieldCheck } from 'lucide-react';
import axios from 'axios';
import MyNavbar from '../components/MyNavbar';
import ManagementHeader from '../components/ManagementHeader';
import { useLocale, t } from '../locale';

const api=import.meta.env.VITE_API_URL+'/api/backups';
const options=()=>({timeout:12000,headers:{Authorization:'Bearer '+localStorage.getItem('token')}});
const size=bytes=>(bytes/1048576).toFixed(2)+' MiB';

function StoragePanel({policy,disk,archives,disabled,onSave,vi}){
    const tr=(a,b)=>vi?a:b;
    const [draft,setDraft]=useState(null);
    const [preview,show]=useState(false);
    const [message,notify]=useState('');
    const fields=draft||policy;
    const amount=Number(fields.keep);
    const valid=Number.isInteger(amount)&&amount>=1&&amount<=365;
    const candidates=archives.slice(Math.max(0,amount-1));
    const gib=n=>(n/1073741824).toLocaleString(vi?'vi-VN':'en-GB',{maximumFractionDigits:2})+' GiB';
    function change(patch){notify('');setDraft({...fields,...patch});}
    async function save(){
        show(false);
        const status=await onSave({enabled:fields.enabled,keep:amount,revision:fields.revision,confirm:fields.enabled});
        if(status!=='failed')setDraft(null);
        notify(status);
    }
    return <section className="bg-white border rounded-3 p-3 mt-3">
        <div className="d-flex flex-wrap justify-content-between gap-2">
            <h2 className="h5 mb-0">{tr('Dung lượng & lưu giữ','Storage & retention')}</h2>
            {disk.level!=='unknown'&&<span>{tr('Còn trống','Free')} <b>{gib(disk.free)}</b> / {gib(disk.total)}</span>}
        </div>
        {disk.total>0&&<div className="progress mt-2" style={{height:9}}>
            <div role="progressbar" aria-label={tr('Ổ đĩa đã dùng','Disk used')} aria-valuenow={Math.round(100*(1-disk.free/disk.total))}
                aria-valuemin={0} aria-valuemax={100} style={{width:100*(1-disk.free/disk.total)+'%'}}
                className={'progress-bar '+(disk.level==='ok'?'bg-success':disk.level==='critical'?'bg-danger':'bg-warning')}/>
        </div>}
        <div className="small text-secondary mt-2">{tr('Ổ đĩa máy chủ · Cảnh báo khi còn dưới 10% hoặc 2 GiB.','Server disk · Warning below 10% or 2 GiB.')}</div>
        {disk.level!=='ok'&&<Alert className="mt-2 mb-0" variant={disk.level==='critical'?'danger':'warning'}>{{
            unknown:tr('Không đọc được dung lượng ổ đĩa.','Disk space unavailable.'),
            low:tr('Ổ đĩa sắp đầy. Hãy lưu bản sao ra ổ khác và giải phóng dung lượng.','Low disk space. Move backups to another drive and free space.'),
            critical:tr('Còn dưới 512 MiB. Tạm ngừng tạo, kiểm tra và phục hồi. Bạn vẫn có thể tải tệp.','Below 512 MiB. Backup, verification and restore paused. Downloads are available.')
        }[disk.level]}</Alert>}
        <Form className="row g-2 mt-2 align-items-end" onSubmit={e=>{e.preventDefault();if(valid&&!disabled){if(fields.enabled)show(true);else void save();}}}>
            <div className="col-12 col-md">
                <Form.Check id="retention-enabled" type="switch" checked={fields.enabled} disabled={disabled}
                    label={tr('Tự dọn bản sao cũ','Automatically remove older backups')} onChange={e=>change({enabled:e.target.checked,keep:valid?amount:policy.keep})}/>
            </div>
            <Form.Group className="col-12 col-md-4" controlId="retention-keep">
                <Form.Label>{tr('Số bản mới nhất cần giữ','Newest backups to keep')} (1–365)</Form.Label>
                <Form.Control type="number" min={1} max={365} step={1} required value={fields.keep}
                    disabled={disabled||!fields.enabled} onChange={e=>change({keep:e.target.value})}/>
            </Form.Group>
            <div className="col-12 col-md-auto">
                <Button type="submit" className="w-100" disabled={disabled||(!draft&&!policy.fault)||(fields.enabled&&!valid)}>
                    {tr('Lưu giới hạn','Save limit')}
                </Button>
            </div>
        </Form>
        <div className="small mt-2" role="status">
            <strong>{policy.fault?tr('Lỗi cấu hình. Đã tắt dọn tự động.','Invalid settings. Cleanup disabled.'):
                policy.enabled?tr('Đang giữ tối đa ','Current limit · ')+policy.keep+tr(' bản',' backups'):tr('Đang giữ tất cả bản sao','Keeping all backups')}</strong>
            <div className="text-secondary">{tr('Chỉ dọn sau khi tạo và kiểm tra thành công một bản mới qua Admin hoặc lịch. Lưu cài đặt không xóa tệp ngay.','Cleanup runs only after a verified new admin or scheduled backup. Saving does not delete files.')}</div>
            {message&&<span className={message==='saved'?'text-success':'text-danger'}>{{
                saved:tr('Đã lưu giới hạn.','Limit saved.'),changed:tr('Dữ liệu vừa thay đổi. Hãy kiểm tra lại.','Settings changed. Review again.'),
                failed:tr('Chưa lưu được giới hạn.','Unable to save limit.'),audit:tr('Đã lưu nhưng thiếu nhật ký.','Saved without an audit entry.')
            }[message]}</span>}
        </div>
        <Modal show={preview} onHide={()=>show(false)} centered scrollable>
            <Modal.Header closeButton><Modal.Title>{tr('Xác nhận dọn tự động','Confirm automatic cleanup')}</Modal.Title></Modal.Header>
            <Modal.Body>
                <p>{tr('Giữ số bản mới nhất','Keep newest backups')} · <b>{amount}</b></p>
                <p>{tr('Sau lần sao lưu thành công tiếp theo, các tệp cũ vượt giới hạn sẽ bị xóa vĩnh viễn, kể cả bản tạo thủ công. Hãy tải về tệp cần giữ.','After the next successful backup, older files beyond this limit will be permanently deleted, including manual backups. Download any copies you need.')}</p>
                <strong>{tr('Dự kiến xóa','Estimated removal')} · {candidates.length} {tr('tệp','files')} · {size(candidates.reduce((n,f)=>n+f.size,0))}</strong>
                <ul className="small text-break">{candidates.map(f=><li key={f.name}>{f.name}</li>)}</ul>
            </Modal.Body>
            <Modal.Footer><Button variant="outline-secondary" onClick={()=>show(false)}>{t('Hủy')}</Button>
                <Button variant="danger" disabled={disabled} onClick={save}>{tr('Xác nhận giới hạn','Confirm limit')}</Button></Modal.Footer>
        </Modal>
    </section>;
}

function SchedulePanel({plan,disabled,onSave,vi,date}){
    const [draft,setDraft]=useState(null);
    const [message,setMessage]=useState('');
    const tr=(a,b)=>vi?a:b;
    const fields=draft||plan;
    const days=vi?['Chủ nhật','Thứ hai','Thứ ba','Thứ tư','Thứ năm','Thứ sáu','Thứ bảy']:
        ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
    const states={running:tr('Đang chạy','Running'),done:tr('Thành công','Complete'),
        failed:tr('Thất bại','Failed'),interrupted:tr('Bị gián đoạn','Interrupted')};
    function change(patch){
        setMessage('');
        setDraft({...fields,...patch});
    }
    async function submit(event){
        event.preventDefault();
        const {enabled,frequency,weekday,time,revision}=fields;
        const result=await onSave({enabled,frequency,weekday,time,revision});
        if(result==='saved'||result==='audit'||result==='changed')setDraft(null);
        setMessage(result);
    }
    return <Form onSubmit={submit} className="bg-white rounded-3 border p-3 mt-3">
        <div className="d-flex align-items-center flex-wrap justify-content-between gap-2 mb-3">
            <h2 className="h5 m-0">{tr('Lịch sao lưu tự động','Automatic backups')}</h2>
            <Form.Check type="switch" id="schedule-enabled" checked={fields.enabled} disabled={disabled}
                onChange={e=>change({enabled:e.target.checked})}
                label={tr('Bật sao lưu tự động','Enable automatic backups')}/>
        </div>
        <div className="row g-2 align-items-end">
            <Form.Group className="col-12 col-md" controlId="schedule-frequency">
                <Form.Label>{tr('Tần suất','Frequency')}</Form.Label>
                <Form.Select value={fields.frequency} disabled={disabled} onChange={e=>change({frequency:e.target.value})}>
                    <option value="daily">{tr('Hằng ngày','Daily')}</option>
                    <option value="weekly">{tr('Hằng tuần','Weekly')}</option>
                </Form.Select>
            </Form.Group>
            {fields.frequency==='weekly'&&<Form.Group className="col-12 col-md" controlId="schedule-weekday">
                <Form.Label>{tr('Ngày trong tuần','Day of week')}</Form.Label>
                <Form.Select value={fields.weekday} disabled={disabled} onChange={e=>change({weekday:Number(e.target.value)})}>
                    {days.map((day,index)=><option key={day} value={index}>{day}</option>)}
                </Form.Select>
            </Form.Group>}
            <Form.Group className="col-12 col-md" controlId="schedule-time">
                <Form.Label>{tr('Giờ Việt Nam','Vietnam time')} (UTC+7)</Form.Label>
                <Form.Control required type="time" disabled={disabled} value={fields.time} onChange={e=>change({time:e.target.value})}/>
            </Form.Group>
            <div className="col-12 col-md-auto">
                <Button type="submit" className="w-100" disabled={disabled||(!draft&&!plan.fault)}>{tr('Lưu lịch','Save schedule')}</Button>
            </div>
        </div>
        <div className="mt-3 small" role="status">
            {plan.fault?<p className="text-danger">{tr('Lỗi lưu hoặc đọc lịch. Hãy kiểm tra cấu hình rồi lưu lại.','Schedule unavailable. Check settings and save again.')}</p>:
                <strong>{plan.enabled?tr('Lần tới · ','Next · ')+date(plan.next):tr('Lịch đang tắt','Schedule off')}</strong>}
            {plan.last&&<div className="text-break">{tr('Lần tự động gần nhất','Last scheduled run')} · {date(plan.last.started)} · <b>{states[plan.last.state]}</b> {plan.last.name}</div>}
            <div className="text-secondary">{tr('Cần mở backend và MySQL. Nếu bỏ lỡ nhiều kỳ, hệ thống chỉ chạy bù một lần.','Keep the backend and MySQL running. Missed runs are combined into one.')}</div>
            {draft&&!message&&<div>{tr('Có thay đổi chưa lưu.','Unsaved changes.')}</div>}
            {message&&<div className={message==='saved'?'text-success':'text-danger'}>{{
                saved:tr('Đã lưu lịch.','Schedule saved.'),audit:tr('Đã lưu lịch nhưng chưa ghi được nhật ký.','Schedule saved without an audit entry.'),
                changed:tr('Lịch hoặc tác vụ đã thay đổi. Hãy kiểm tra lại.','Schedule or job changed. Review and retry.'),
                failed:tr('Chưa xác nhận được lịch. Hãy làm mới để kiểm tra.','Refresh to check whether the schedule was saved.')
            }[message]}</div>}
        </div>
    </Form>;
}

export default function BackupPage(){
    const vi=useLocale()==='vi';
    const tr=(a,b)=>vi?a:b;
    const date=value=>new Date(value).toLocaleString(vi?'vi-VN':'en-GB',{timeZone:'Asia/Ho_Chi_Minh'});
    const [result,setResult]=useState(null);
    const [refresh,setRefresh]=useState(0);
    const [error,setError]=useState('');
    const [busy,setBusy]=useState(false);
    const [selection,select]=useState(null);
    const [confirm,setConfirm]=useState(false);
    const lock=useRef(false);
    const reload=()=>setRefresh(n=>n+1);
    const {archives=[],job}=result||{};
    const running=job?.state==='running';
    const disabled=running||busy||!result;
    const blocked=disabled||result?.disk?.level==='critical';
    const labels={
        backup:tr('Tạo bản sao lưu','Create backup'),
        verify:tr('Kiểm tra','Verify'),
        restore:tr('Phục hồi bản riêng','Restore a copy')
    };
    useEffect(()=>{
        const abort=new AbortController();
        let timer;
        async function load(){
            try{
                const {data}=await axios.get(api,{...options(),signal:abort.signal});
                if(abort.signal.aborted)return;
                setResult(data);
                timer=setTimeout(load,data.job?.state==='running'?1200:15000);
            }catch(e){
                if(abort.signal.aborted)return;
                setResult(null);
                setError(e.response?.status===403||e.response?.status===404?'local':'list');
            }
        }
        void load();
        return ()=>{abort.abort();clearTimeout(timer);};
    },[refresh]);
    async function start(mode,name){
        if(lock.current||disabled)return;
        lock.current=true;
        setBusy(true);
        setError('');
        select(null);
        try{
            const {data}=await axios.post(api,{mode,name,confirm:mode==='restore'&&confirm},options());
            setResult(prev=>({...prev,job:data}));
        }catch(e){setError(e.response?.status===409?'conflict':'start');}
        finally{lock.current=false;setBusy(false);reload();}
    }
    async function saveSettings(settings,field='schedule'){
        if(lock.current||disabled)return 'changed';
        lock.current=true;
        setBusy(true);
        setError('');
        try{
            const {data}=await axios.put(api+'/'+field,settings,options());
            setResult(prev=>({...prev,[field]:data[field]}));
            return data.auditFailed?'audit':'saved';
        }catch(e){return e.response?.status===409?'changed':'failed';}
        finally{lock.current=false;setBusy(false);reload();}
    }
    async function download(name){
        if(lock.current)return;
        lock.current=true;setBusy(true);setError('');
        try{
            const {data}=await axios.get(api+'/download/'+encodeURIComponent(name),{...options(),responseType:'blob',timeout:60000});
            const a=document.createElement('a');
            a.href=URL.createObjectURL(data);
            a.download=name;
            a.click();
            setTimeout(()=>URL.revokeObjectURL(a.href),30000);
        }catch{setError('download');}
        finally{lock.current=false;setBusy(false);}
    }
    const messages={
        local:tr('Chỉ dùng trên máy chủ local với tài khoản Admin.','Available on the local server to admins only.'),
        list:tr('Không tải được danh sách. Hãy kiểm tra kết nối và làm mới.','Check the connection and refresh the list.'),
        start:tr('Chưa xác nhận được thao tác. Hãy làm mới trước khi thử lại.','Refresh before retrying to check the operation.'),
        download:tr('Không tải được tệp. Hãy làm mới danh sách.','Download failed. Refresh the list.'),
        conflict:tr('Đang có thao tác khác chạy.','Another operation is in progress.')
    };
    return <><MyNavbar/><Container className="management pb-5">
        <ManagementHeader title={t('Sao lưu & phục hồi')} stats={result?[
            [tr('bản sao','backups'),archives.length],
            [tr('tổng dung lượng','total size'),size(archives.reduce((n,f)=>n+f.size,0))]
        ]:[]}>
            <Button disabled={blocked} onClick={()=>start('backup')}><DatabaseBackup size={18}/> {labels.backup}</Button>
        </ManagementHeader>
        {result?.retention&&<StoragePanel policy={result.retention} disk={result.disk} archives={archives} disabled={disabled}
            onSave={settings=>saveSettings(settings,'retention')} vi={vi}/>}
        {result?.schedule&&<SchedulePanel plan={result.schedule} disabled={disabled} vi={vi} date={date} onSave={saveSettings}/>}
        <div className="d-flex align-items-center justify-content-between flex-wrap gap-2 my-3">
            <h2 className="h5 m-0">{tr('Bản sao trên máy chủ','Server backups')}</h2>
            <Button variant="outline-secondary" disabled={busy} onClick={()=>{setError('');reload();}}><RefreshCw size={16}/> {t('Làm mới')}</Button>
        </div>
        {error&&<Alert variant="warning">{messages[error]}</Alert>}
        {!result&&!error&&<Spinner role="status" aria-label={t('Đang tải')}/>}
        {job&&<Alert role="status" className="text-break" variant={running?'info':job.state==='done'?'success':'danger'}>
            {running&&<Spinner size="sm" className="me-2"/>}
            <strong>{job.automatic?tr("Sao lưu tự động","Automatic backup"):labels[job.mode]} · {running?tr('Đang xử lý…','In progress…'):job.state==='done'?tr('Hoàn tất','Complete'):tr('Thất bại','Failed')}</strong>
            <div>{job.name}</div>
            {job.state==='done'&&<div>{date(job.createdAt)} · {job.tables} {tr('bảng','tables')} · {job.files} {tr('tệp','files')}</div>}
            {job.database&&<div>{tr('Database mới','New database')} <b>{job.database}</b>
                <div>{tr('SQL và ảnh','SQL and images')} · %LOCALAPPDATA%/VietRestaurant/Restores/{job.database}</div></div>}
            {job.state==='failed'&&<div>{tr('Kiểm tra XAMPP, khóa phục hồi, tệp sao lưu và dung lượng ổ đĩa. Thử lại khi ít giao dịch.','Check XAMPP, recovery key, archive and disk space. Retry during a quiet period.')}</div>}
            {job.cleanup?.removed>0&&<div>{tr('Đã dọn','Removed')} {job.cleanup.removed} {tr('tệp','files')} · {size(job.cleanup.freed)}</div>}
            {job.cleanup?.warning&&<div role="alert">{tr('Không thể dọn hết bản cũ. Hãy kiểm tra thư mục Backups.','Cleanup incomplete. Check the Backups folder.')}</div>}
            {job.auditFailed&&<div>{tr('Chưa lưu được nhật ký.','Audit entry could not be saved.')}</div>}
        </Alert>}
        {result&&!archives.length&&<p>{tr('Chưa có bản sao.','No backups yet.')}</p>}
        {archives.map(file=><article key={file.name} className="bg-white border rounded-3 p-3 mb-2 d-flex flex-wrap align-items-center justify-content-between gap-3">
            <div className="text-break"><strong>{file.name}</strong>
                <div className="small text-secondary">{tr('Cập nhật','Modified')} {date(file.modified)} · {size(file.size)} · AES-256-GCM</div></div>
            <div className="d-flex flex-wrap gap-2">
                <Button disabled={blocked} variant="outline-primary" onClick={()=>start('verify',file.name)}><ShieldCheck size={17}/> {labels.verify}</Button>
                <Button disabled={disabled} variant="outline-secondary" onClick={()=>download(file.name)}><Download size={17}/> {tr('Tải về','Download')}</Button>
                <Button disabled={blocked} onClick={()=>{setConfirm(false);select(file);}}><RotateCcw size={17}/> {labels.restore}</Button>
            </div>
        </article>)}
        <p className="small text-secondary my-3 text-break">{tr('Bản sao gồm MySQL và thư mục uploads. Kiểm tra sẽ phục hồi thử rồi tự dọn. Giữ khóa riêng tại','Includes MySQL and uploads. Verify runs a temporary restore. Keep the key separately at')} %LOCALAPPDATA%/VietRestaurant/Keys/recovery-v1.key</p>
        <Modal centered show={!!selection} onHide={()=>select(null)}>
            <Modal.Header closeButton><Modal.Title>{labels.restore}</Modal.Title></Modal.Header>
            <Modal.Body>
                <p className="text-break fw-bold">{selection?.name}</p>
                <p>{tr('Tạo database mới cùng bản SQL và ảnh không mã hóa trên máy chủ. Web vẫn dùng database hiện tại.','Creates a new database and unencrypted SQL and images on the server. The active database stays unchanged.')}</p>
                <Form.Check id="confirm-restore" checked={confirm} onChange={e=>setConfirm(e.target.checked)} label={tr('Tôi muốn giữ bản phục hồi riêng trên máy này.','Keep the restored copy on this computer.')}/>
            </Modal.Body>
            <Modal.Footer><Button variant="outline-secondary" onClick={()=>select(null)}>{t('Hủy')}</Button>
                <Button disabled={!confirm||blocked} onClick={()=>start('restore',selection.name)}>{tr('Xác nhận phục hồi','Confirm restore')}</Button></Modal.Footer>
        </Modal>
    </Container></>;
}
