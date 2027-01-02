import { useLiveReports } from '../utils/useLiveReports';
import { useEffect, useState } from 'react';
import { Alert, Button, Container, Form } from 'react-bootstrap';
import { History, RefreshCw, Search } from 'lucide-react';
import axios from 'axios';
import MyNavbar from '../components/MyNavbar';
import ManagementHeader from '../components/ManagementHeader';
import { useLocale, t } from '../locale';

const actions = {
    BACKUP_RETENTION:['Cấu hình lưu giữ bản sao','Backup retention'],
    BACKUP_SCHEDULE:['Cập nhật lịch sao lưu','Edit backup schedule'],
    BACKUP_AUTO:['Sao lưu tự động','Scheduled backup'],
    BACKUP_CREATE:['Tạo bản sao lưu','Create backup'],BACKUP_VERIFY:['Kiểm tra bản sao','Verify backup'],
    BACKUP_RESTORE:['Phục hồi bản sao','Restore copy'],
    SHIFT_PLAN:['Xếp hoặc sửa ca','Schedule or edit shift'],
    SHIFT_REMOVE:['Xóa ca','Delete shift'],SHIFT_OT:['Duyệt tăng ca','Approve overtime'],
    WAIT_ADD:['Thêm khách chờ','Join waitlist'],WAIT_SEAT:['Đón khách chờ','Seat party'],
    WAIT_CANCEL:['Hủy lượt chờ','Cancel queue entry'],TABLE_LAYOUT:['Sắp xếp bàn','Arrange tables'],
    ORDER_CANCEL:['Hủy đơn','Cancel order'],ORDER_STATUS:['Cập nhật đơn','Update order'],
    PAYMENT_REFUND:['Ghi nhận hoàn tiền','Record refund'],
    ORDER_POS:['Tạo đơn POS','Create POS order'],ORDER_TABLE:['Xếp bàn cho đơn','Assign order'],
    TABLE_GUESTS:['Đổi số khách','Change guest count'],TABLE_MERGE:['Gộp bàn','Merge tables'],TABLE_TRANSFER:['Chuyển bàn','Move table'],
    TABLE_PARTIAL:['Thu một phần','Partial receipt'],TABLE_CLOSE:['Chốt bàn','Close table'],
    MENU_CREATE:['Thêm món','Create dish'],MENU_EDIT:['Sửa món','Edit dish'],
    MENU_DELETE:['Xóa món','Delete dish'],MENU_AVAILABLE:['Đổi trạng thái bán','Change availability'],
    MENU_PRICE:['Đổi giá món','Change price'],VOUCHER_CREATE:['Tạo ưu đãi','Create voucher'],
    VOUCHER_EDIT:['Sửa ưu đãi','Update voucher'],VOUCHER_DISABLE:['Tắt ưu đãi','Disable voucher'],
    STOCK_CREATE:['Tạo nguyên liệu','Create ingredient'],
    STOCK_IN:['Nhập kho','Receive stock'],STOCK_OUT:['Xuất kho','Withdraw stock'],
    STOCK_WASTE:['Hao hụt','Waste'],STOCK_EDIT:['Sửa nguyên liệu','Edit ingredient'],
    RECIPE:['Cập nhật công thức','Update recipe'],PREP:['Sơ chế','Prepare batch']
};
const labels={
    keep:['Số bản giữ lại','Keep'],removed:['Đã xóa','Removed'],freed:['Đã giải phóng (byte)','Freed (bytes)'],
    warning:['Lỗi dọn bản cũ','Cleanup warning'],lowSpace:['Thiếu dung lượng','Low space'],
    frequency:['Tần suất','Frequency'],time:['Giờ','Time'],weekday:['Thứ (0 = CN)','Day (0 = Sun)'],
    archive:['Tệp sao lưu','Archive'],database:['Cơ sở dữ liệu','Database'],
    userId:['Mã nhân viên','Employee ID'],date:['Ngày công','Work date'],version:['Phiên bản','Version'],
    start:['Bắt đầu','Start'],end:['Kết thúc','End'],approved:['Phút đã duyệt','Approved minutes'],
    people:['Số khách','Guests'],zone:['Khu vực','Zone'],position:['Vị trí','Position'],
    name:['Tên','Name'],price:['Giá','Price'],oldPrice:['Giá cũ','Previous price'],
    oldCost:['Giá vốn cũ','Previous cost'],cost:['Giá vốn','Cost'],paid:['Đã thu','Paid'],
    tableId:['Bàn','Table'],fromTable:['Từ bàn','From table'],toTable:['Đến bàn','To table'],
    amount:['Số tiền','Amount'],remaining:['Còn lại','Remaining'],method:['Thanh toán','Method'],
    previousStatus:['Trước','Before'],status:['Sau','After'],previousPayment:['Trạng thái thu trước','Prior payment status'],
    payment:['Tình trạng thu','Payment status'],lines:['Dòng định lượng','Recipe lines'],
    delta:['Biến động','Change'],available:['Đang bán','Available'],code:['Mã','Code'],
    type:['Loại giảm','Type'],oldType:['Loại cũ','Old type'],oldValue:['Mức cũ','Old value'],
    value:['Mức giảm','Discount'],active:['Đang bật','Active'],actual:['Thực thu','Yield'],
    expected:['Dự kiến','Expected'],batch:['Mẻ','Batch']
};
const blank={actor:'',entityId:'',action:'',from:'',to:''};
export default function ActivityPage(){
    const vi=useLocale()==='vi';
    const pick=pair=>pair[vi?0:1];
    const live = useLiveReports('activity');
    const [draft,setDraft]=useState(blank);
    const [params,setParams]=useState({page:1});
    const [result,setResult]=useState(null);
    const [failed,setFailed]=useState(false);
    const loading=!result&&!failed;
    const search=next=>{setFailed(false);setResult(null);setParams(next);};
    useEffect(()=>{
        const abort=new AbortController();
        axios.get(import.meta.env.VITE_API_URL+'/api/activity',{
            params,signal:abort.signal,headers:{Authorization:'Bearer '+localStorage.getItem('token')}
        }).then(({data})=>{if(!abort.signal.aborted){setResult(data);setFailed(false);}})
          .catch(()=>{if(!abort.signal.aborted)setFailed(true);});
        return ()=>abort.abort();
    },[params,live]);
    const field=k=>({value:draft[k],onChange:e=>setDraft({...draft,[k]:e.target.value})});
    function format(k,v){
        if(v==null)return '—';
        if(typeof v==='boolean')return v?pick(['Có','Yes']):pick(['Không','No']);
        if(typeof v==='number')return v.toLocaleString('vi-VN',{maximumFractionDigits:4})+
            (['oldPrice','price','amount','remaining','cost','oldCost'].includes(k)?' ₫':'');
        return t(v);
    }
    return <>
        <MyNavbar/>
        <Container className="management pb-5">
            <ManagementHeader title={t('Nhật ký nhân viên')}>
                <Button variant="outline-secondary" disabled={loading} onClick={()=>search({...params})}><RefreshCw size={16}/> {t('Làm mới')}</Button>
            </ManagementHeader>
            <Form className="bg-white rounded-3 border p-3 mb-4" onSubmit={e=>{
                e.preventDefault();
                search({...Object.fromEntries(Object.entries(draft).map(([k,v])=>[k,v.trim()]).filter(([,v])=>v)),page:1});
            }}>
                <div className="row g-3 align-items-end">
                    <label className="col-sm-6 col-lg-3">{pick(['Tài khoản','Username'])}<Form.Control type="search" maxLength={100} {...field('actor')}/></label>
                    <label className="col-sm-6 col-lg-3">{pick(['Thao tác','Action'])}
                        <Form.Select {...field('action')}><option value="">{pick(['Tất cả','All'])}</option>
                            {Object.entries(actions).map(([key,title])=><option key={key} value={key}>{pick(title)}</option>)}
                        </Form.Select>
                    </label>
                    <label className="col-sm-4 col-lg-2">{pick(['ID đối tượng','Target ID'])}<Form.Control type="number" min="1" max="2147483647" {...field('entityId')}/></label>
                    <label className="col-sm-4 col-lg-2">{pick(['Từ ngày','From'])}<Form.Control type="date" max={draft.to} {...field('from')}/></label>
                    <label className="col-sm-4 col-lg-2">{pick(['Đến ngày','To'])}<Form.Control type="date" min={draft.from} {...field('to')}/></label>
                </div>
                <div className="d-flex gap-2 flex-wrap mt-3 align-items-center">
                    <Button type="submit"><Search size={16}/> {pick(['Tra cứu','Search'])}</Button>
                    <Button variant="outline-secondary" onClick={()=>{setDraft(blank);search({page:1});}}>{pick(['Xóa lọc','Reset'])}</Button>
                    <small className="text-secondary ms-auto">{pick(['Giờ Việt Nam · Chỉ ghi thao tác thành công từ khi bật nhật ký','Vietnam time · Successful changes since logging began'])}</small>
                </div>
            </Form>
            {failed&&<Alert variant="danger">{pick(['Không tải được nhật ký. Hãy thử làm mới.','Could not load activity. Try refreshing.'])}</Alert>}
            {loading&&<p role="status">{t('Đang tải')}</p>}
            {result&&<><div className="d-flex align-items-center gap-2 flex-wrap mb-2">
                <History size={18}/><strong>{result.total} {pick(['hoạt động','events'])}</strong>
                <Button size="sm" className="ms-auto" variant="outline-secondary" disabled={params.page<=1} onClick={()=>search({...params,page:params.page-1})}>{pick(['Trước','Previous'])}</Button>
                {params.page} / {result.pages||1}
                <Button size="sm" variant="outline-secondary" disabled={params.page>=result.pages} onClick={()=>search({...params,page:params.page+1})}>{pick(['Sau','Next'])}</Button>
            </div>
            {!result.rows.length&&<p className="text-center p-4">{pick(['Không có hoạt động phù hợp.','No matching activity.'])}</p>}
            {result.rows.map(row=><article key={row.id} className="bg-white border rounded-3 p-3 mb-2 text-break">
                <div className="d-flex flex-wrap gap-2 align-items-center">
                    <strong className={['ORDER_CANCEL','MENU_DELETE','STOCK_WASTE'].includes(row.action)?'text-danger':''}>{actions[row.action]?pick(actions[row.action]):row.action} #{row.entityId}</strong>
                    <span>{row.username} · {row.role}</span>
                    <time className="small text-secondary ms-auto" dateTime={row.createdAt}>{new Date(row.createdAt).toLocaleString(vi?'vi-VN':'en-GB',{timeZone:'Asia/Ho_Chi_Minh'})}</time>
                </div>
                <div className="d-flex flex-wrap gap-2 mt-2 small">
                    {Object.entries(row.details).map(([k,v])=><span key={k} className="bg-light rounded px-2 py-1">{labels[k]?pick(labels[k]):k} <b>{format(k,v)}</b></span>)}
                </div>
            </article>)}</>}
        </Container>
    </>;
}
