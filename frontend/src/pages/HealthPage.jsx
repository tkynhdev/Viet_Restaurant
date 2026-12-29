import { useEffect, useState } from 'react';
import { Alert, Badge, Button, Container, Spinner } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import { Activity, Database, DatabaseBackup, HardDrive, RefreshCw, TriangleAlert } from 'lucide-react';
import axios from 'axios';
import MyNavbar from '../components/MyNavbar';
import ManagementHeader from '../components/ManagementHeader';
import { useLocale, t } from '../locale';

function Panel({icon,title,status,tone,children}){
    return <div className="col-md-6">
        <section className="bg-white border rounded-3 p-3 h-100">
            <div className="d-flex align-items-center justify-content-between flex-wrap gap-2 mb-3">
                <h2 className="h5 m-0 d-flex align-items-center gap-2">{icon}{title}</h2>
                <Badge bg={tone} text={tone==='warning'?'dark':'white'}>{status}</Badge>
            </div>
            {children}
        </section>
    </div>;
}

function useHealth(){
    const [state,set]=useState({busy:true});
    const [revision,refresh]=useState(0);
    useEffect(()=>{
        const controller=new AbortController();
        let pending=false;
        async function load(){
            if(pending||document.hidden)return;
            pending=true;
            set(prev=>({...prev,busy:true}));
            try{
                const start=performance.now();
                const {data}=await axios.get(import.meta.env.VITE_API_URL+'/api/admin/health',{
                    signal:controller.signal,timeout:10000,
                    headers:{Authorization:'Bearer '+localStorage.getItem('token')}
                });
                if(!data?.api||!data.database)throw Error();
                if(!controller.signal.aborted)set({data,ms:Math.round(performance.now()-start)});
            }catch(err){
                if(controller.signal.aborted)return;
                const status=err.response?.status;
                const error=[401,403].includes(status)?'auth':
                    err.response?.data?.code==='SESSION_UNAVAILABLE'?'session':'offline';
                set(prev=>({error,data:error==='auth'?null:prev.data,ms:prev.ms}));
            }finally{pending=false;}
        }
        load();
        const interval=setInterval(load,30000);
        document.addEventListener('visibilitychange',load);
        return ()=>{
            controller.abort();
            clearInterval(interval);
            document.removeEventListener('visibilitychange',load);
        };
    },[revision]);
    return [state,()=>refresh(n=>n+1)];
}

export default function HealthPage(){
    const vi=useLocale()==='vi';
    const tr=(a,b)=>vi?a:b;
    const [{data,error,busy,ms},reload]=useHealth();
    const time=value=>new Date(value).toLocaleString(vi?'vi-VN':'en-GB',{timeZone:'Asia/Ho_Chi_Minh'});
    const {database,api,local,uptime}=data||{};
    const {disk,backup}=local||{};
    const gib=n=>(n/1073741824).toFixed(2)+' GiB';
    const ok=tr('Hoạt động','Online');
    const warn=tr('Cần kiểm tra','Check required');
    const unknown=tr('Chưa có dữ liệu','Unavailable');
    const diskKnown=disk&&disk.level!=='unknown';
    const states={done:tr('Hoàn tất','Completed'),running:tr('Đang chạy','Running'),
        failed:tr('Thất bại','Failed'),interrupted:tr('Gián đoạn','Interrupted')};
    const modes={backup:tr('Tạo bản sao','Create backup'),verify:tr('Kiểm tra','Verify'),restore:tr('Phục hồi','Restore')};
    const issue=backup&&(backup.fault||!backup.count||backup.task?.state==='failed'||
        ['failed','interrupted'].includes(backup.automatic));
    const errors={
        auth:tr('Vui lòng đăng nhập lại bằng tài khoản Admin.','Sign in again as an administrator.'),
        session:tr('Không thể xác minh phiên. Kiểm tra kết nối MySQL.','Cannot verify session. Check MySQL connectivity.'),
        offline:tr('Không lấy được trạng thái. Kiểm tra mạng và backend.','Status unavailable. Check the network and backend.')
    };
    return <><MyNavbar/><Container className="management pb-5">
        <ManagementHeader title={t('Sức khỏe hệ thống')}>
            <Button onClick={reload} disabled={!!busy}>{busy?<Spinner size="sm"/>:<RefreshCw size={17}/>} {tr('Kiểm tra lại','Refresh')}</Button>
        </ManagementHeader>
        {error&&<Alert variant="danger">{errors[error]}</Alert>}
        <p className="small text-secondary" aria-live="polite">
            {data&&<strong>{error?tr('Dữ liệu cũ','Stale data'):tr('Cập nhật','Updated')} · {time(data.checkedAt)} (UTC+7) · </strong>}
            {tr('Tự kiểm tra mỗi 30 giây khi mở trang','Refreshes every 30 seconds while visible')}
        </p>
        {data&&<div className="row g-3">
            <Panel icon={<Activity/>} title="API" tone={error?'secondary':'success'} status={error?unknown:ok}>
                <strong className="fs-4">{ms} ms</strong>
                <div>{tr('Thời gian phản hồi toàn bộ lượt kiểm tra','Full health request duration')}</div>
                <div className="small text-secondary mt-2">{tr('Backend đã chạy','Backend uptime')} · {Math.floor(uptime/3600)} h {Math.floor(uptime/60)%60} min</div>
            </Panel>
            <Panel icon={<Database/>} title="MySQL" tone={database.ok?'success':'danger'} status={database.ok?ok:warn}>
                {database.ok?<><strong className="fs-4">{database.ms} ms</strong><div>{tr('Thời gian truy vấn thử','Test query time')}</div></>:
                    tr('Truy vấn thất bại hoặc quá 3 giây. Kiểm tra MySQL.','Query failed or exceeded 3 seconds. Check MySQL.')}
            </Panel>
            <Panel icon={<HardDrive/>} title={tr('Ổ đĩa sao lưu','Backup drive')} tone={!diskKnown?'secondary':disk.level==='critical'?'danger':disk.level==='low'?'warning':'success'}
                status={!diskKnown?unknown:disk.level==='ok'?tr('Đủ chỗ','Available'):tr('Sắp đầy','Low space')}>
                {diskKnown?<><strong>{gib(disk.free)} {tr('còn trống trên','free of')} {gib(disk.total)}</strong>
                    <progress className="w-100 my-2" aria-label={tr('Đã dùng','Used')} max={disk.total} value={disk.total-disk.free}/>
                    {disk.level==='critical'?tr('Dưới 512 MiB, tạm ngừng sao lưu.','Below 512 MiB, backups paused.'):
                        tr('Cảnh báo dưới 10% hoặc 2 GiB trống.','Warning below 10% or 2 GiB free.')}</>:tr('Chỉ theo dõi trên máy chủ local.','Local server monitoring only.')}
            </Panel>
            <Panel icon={<DatabaseBackup/>} title={tr('Sao lưu','Backups')} tone={!backup?'secondary':issue?'warning':'success'}
                status={!backup?unknown:issue?warn:tr('Có bản sao','Available')}>
                {backup&&<>
                    <strong>{backup.count} {tr('bản sao','backups')} · {(backup.bytes/1048576).toFixed(2)} MiB</strong>
                    <div>{backup.modified?tr('Tệp mới nhất','Latest file')+' · '+time(backup.modified):tr('Chưa có bản sao.','No backups yet.')}</div>
                    <div>{backup.scheduled?tr('Lần tới','Next')+' · '+time(backup.next):tr('Lịch đang tắt','Schedule off')}</div>
                    {backup.automatic&&<div>{tr('Lần tự động gần nhất','Last scheduled run')} · {states[backup.automatic]}</div>}
                    {backup.task&&<div>{modes[backup.task.mode]} · {states[backup.task.state]}</div>}
                    {backup.fault&&<div>{tr('Kiểm tra cấu hình và nhật ký sao lưu.','Check backup settings and logs.')}</div>}
                </>}
                {local?<Link to="/admin/backups">{t('Sao lưu & phục hồi')}</Link>:tr('Chỉ theo dõi trên máy chủ local.','Local server monitoring only.')}
            </Panel>
            <div className="col-12"><section className="bg-white border rounded-3 p-3">
                <h2 className="h5"><TriangleAlert size={20}/> {tr('Lỗi máy chủ','Server errors')} · HTTP 5xx</h2>
                <strong>{api.failures} / {api.requests} {tr('yêu cầu API kể từ khi backend khởi động','API requests since backend startup')}</strong>
                <div className="small text-secondary">{tr('Tối đa 5 lỗi gần nhất. Không tính lượt giám sát và OPTIONS.','Last 5 errors at most. Excludes monitoring and OPTIONS.')}</div>
                {api.recent.map(({status,at},i)=><div className="border-top py-2 mt-2" key={i}><Badge bg="danger">HTTP {status}</Badge> · {time(at)}</div>)}
            </section></div>
        </div>}
    </Container></>;
}
