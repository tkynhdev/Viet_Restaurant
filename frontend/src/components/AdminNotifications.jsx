import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, Offcanvas, Spinner } from 'react-bootstrap';
import { Bell, Boxes, ClipboardList, DatabaseBackup, HeartPulse } from 'lucide-react';
import axios from 'axios';
import { useLocale } from '../locale';

const api=import.meta.env.VITE_API_URL+'/api/admin/notifications';
const icons={stock:Boxes,order:ClipboardList,backup:DatabaseBackup,backupFault:DatabaseBackup};

export default function AdminNotifications({userId}){
    const vi=useLocale()==='vi';
    const tr=(a,b)=>vi?a:b;
    const [seen,setSeen]=useState([]);
    const [alerts,setAlerts]=useState(null);
    const [failed,setFailed]=useState(false);
    const [open,setOpen]=useState(false);
    const [retry,setRetry]=useState(0);
    useEffect(()=>{
        const controller=new AbortController();
        let pending=false;
        async function load(){
            if(pending||document.hidden)return;
            pending=true;
            try{
                const {data}=await axios.get(api,{signal:controller.signal,timeout:10000,
                    headers:{Authorization:'Bearer '+localStorage.getItem('token')}});
                if(controller.signal.aborted)return;
                if(!Array.isArray(data?.alerts))throw Error();
                setSeen(data.seen||[]);
                setAlerts(data.alerts);
                setFailed(false);
            }catch{
                if(!controller.signal.aborted){setFailed(true);setAlerts(null);}
            }finally{pending=false;}
        }
        load();
        const timer=setInterval(load,30000);
        document.addEventListener('visibilitychange',load);
        return ()=>{
            controller.abort();
            clearInterval(timer);
            document.removeEventListener('visibilitychange',load);
        };
    },[userId,retry]);

    const read=new Set(seen);
    const count=alerts?.filter(a=>!read.has(a.key)).length||0;
    async function mark(keys){
        const next=[...new Set([...seen,...keys])];
        setSeen(next);
        try{
            for(let i=0;i<keys.length;i+=500){
                await axios.put(api+'/read',{keys:keys.slice(i,i+500)},{
                    headers:{Authorization:'Bearer '+localStorage.getItem('token')},timeout:10000
                });
            }
            setRetry(n=>n+1);
        }catch{setSeen(seen);setFailed(true);}
    }
    function describe(a){
        switch(a.kind){
            case 'booking':return [tr('Đặt bàn #','Booking #')+a.id+' · '+new Date(a.date).toLocaleTimeString(vi?'vi-VN':'en-GB',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Ho_Chi_Minh'}),
                a.phase==='release'?tr('Liên hệ khách trước khi giải phóng bàn','Contact guests before releasing the table'):
                    (a.phase==='soon'?tr('Còn ','Due in '):tr('Quá giờ ','Late by '))+Math.abs(a.minutes)+tr(' phút',' min'),
                '/admin/orders?tab=reservations&filter=arrivals'];
            case 'stock':return [a.name,tr('Còn ','Remaining ')+a.stock+' '+a.unit+' · '+tr('Tối thiểu ','Minimum ')+a.minimum+' '+a.unit,'/admin/inventory'];
            case 'order':return [tr('Đơn #','Order #')+a.id,tr('Chờ chế biến ','Waiting for preparation · ')+a.minutes+tr(' phút',' min'),'/admin/orders?order=%23'+a.id];
            case 'backup':return [tr('Tác vụ sao lưu gặp lỗi','Backup task failed'),
                ({automatic:tr('Lịch tự động','Scheduled backup'),backup:tr('Tạo bản sao','Create backup'),
                    verify:tr('Kiểm tra','Verify'),restore:tr('Phục hồi','Restore')})[a.mode],'/admin/backups'];
            case 'backupFault':return [tr('Kiểm tra sao lưu','Review backups'),tr('Kiểm tra cấu hình và nhật ký','Check configuration and logs'),'/admin/backups'];
            case 'disk':return [tr('Ổ đĩa sao lưu','Backup drive'),a.level==='unknown'?tr('Không đọc được dung lượng','Storage unavailable'):
                a.level==='critical'?tr('Dưới 512 MiB, đã tạm ngừng sao lưu','Below 512 MiB, backups paused'):tr('Sắp đầy','Low space'),'/admin/health'];
            default:return [tr('Lỗi máy chủ','Server error')+' · HTTP '+a.status,new Date(a.at).toLocaleString(vi?'vi-VN':'en-GB'),'/admin/health'];
        }
    }
    const title=tr('Thông báo','Notifications');
    return <>
        <button type="button" className="btn btn-light position-relative rounded-circle p-0 admin-bell64"
            aria-label={title+' · '+(failed?tr('Mất kết nối','Unavailable'):count+tr(' chưa đọc',' unread'))}
            aria-expanded={open} onClick={()=>{setOpen(true);setRetry(n=>n+1);}}>
            <Bell size={20} aria-hidden="true"/>
            {(failed||count>0)&&<span className="position-absolute top-0 end-0 badge bg-danger rounded-pill">{failed?'!':count>99?'99+':count}</span>}
        </button>
        <Offcanvas placement="end" show={open} onHide={()=>setOpen(false)} aria-labelledby="notifications-title">
            <Offcanvas.Header closeButton closeLabel={tr('Đóng','Close')}>
                <Offcanvas.Title id="notifications-title">{title}</Offcanvas.Title>
            </Offcanvas.Header>
            <Offcanvas.Body className="pt-0">
                {failed?<Alert variant="warning">{tr('Không tải được thông báo.','Notifications unavailable.')}
                    <Button variant="link" onClick={()=>setRetry(n=>n+1)}>{tr('Thử lại','Retry')}</Button></Alert>:
                    !alerts?<Spinner aria-label={tr('Đang tải','Loading')}/>:<>
                        <div className="d-flex align-items-center justify-content-between flex-wrap mb-2">
                            <strong aria-live="polite">{count} {tr('chưa đọc','unread')}</strong>
                            <Button size="sm" variant="outline-secondary" disabled={!count} onClick={()=>mark(alerts.map(a=>a.key))}>
                                {tr('Đánh dấu đã đọc tất cả','Mark all as read')}</Button>
                        </div>
                        <p className="small text-secondary">{tr('Cảnh báo tự ẩn khi đã xử lý. Kiểm tra mỗi 30 giây.','Resolved alerts disappear. Checks every 30 seconds.')}</p>
                        {!alerts.length&&<p>{tr('Không có cảnh báo.','No active alerts.')}</p>}
                        {alerts.map(a=>{
                            const [label,detail,to]=describe(a);
                            const Icon=icons[a.kind]||HeartPulse;
                            const unread=!read.has(a.key);
                            return <Link key={a.key} to={to} className="d-flex gap-3 py-3 border-top text-body text-decoration-none"
                                onClick={()=>{mark([a.key]);setOpen(false);}}>
                                <Icon className={'flex-shrink-0 '+(a.urgent?'text-danger':'text-secondary')} size={20}/>
                                <span className="text-break">
                                    <span className={unread?'fw-bold':''}>{label}</span>
                                    {unread&&<span className="badge text-bg-light ms-2">{tr('Mới','New')}</span>}
                                    <small className="d-block text-secondary">{detail}</small>
                                </span>
                            </Link>;
                        })}
                    </>}
            </Offcanvas.Body>
        </Offcanvas>
    </>;
}
