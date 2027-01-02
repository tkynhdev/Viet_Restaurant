import { useLiveReports } from '../utils/useLiveReports';
import {useEffect,useState} from 'react';
import {Award} from 'lucide-react';
import axios from 'axios';
import {Button,Container,Form,ProgressBar,Table} from 'react-bootstrap';
import MyNavbar from '../components/MyNavbar';
import ManagementHeader from '../components/ManagementHeader';
import {useLocale,t} from '../locale';

const names={MEMBER:['Thành viên','Member'],SILVER:['Bạc','Silver'],GOLD:['Vàng','Gold'],DIAMOND:['Kim cương','Diamond']};
const money=n=>n.toLocaleString('vi-VN')+' ₫';
function useMembers(path, history){
    const [data,setData]=useState(null);
    const live = useLiveReports(path === '/me' ? null : 'members');
    const [revision,refresh]=useState(0);
    const vi=useLocale()==='vi';
    useEffect(()=>{
        const ctrl=new AbortController();
        axios.get(import.meta.env.VITE_API_URL+'/api/loyalty'+path,{
            headers:{Authorization:'Bearer '+localStorage.getItem('token')},signal:ctrl.signal,timeout:15000
        }).then(r=>{if(!ctrl.signal.aborted)setData({path,value:r.data});})
          .catch(()=>{if(!ctrl.signal.aborted)setData({path,value:false});});
        return ()=>ctrl.abort();
    },[path,revision,live,history]);
    const value=data?.path===path?data.value:null;
    const feedback=value===false?<Button variant="link" onClick={()=>{setData(null);refresh(n=>n+1);}}>{vi?'Lỗi tải dữ liệu · Thử lại':'Could not load data · Retry'}</Button>:<p role="status">{t('Đang tải')}</p>;
    return {vi,value,feedback};
}
function Rules({vi}){
    return <small className="d-block my-2">{vi?'Mỗi 10.000 ₫ cộng dồn được 1 điểm. Chỉ tính đơn gắn tài khoản đã hoàn tất, thu đủ và không chờ hoàn tiền.':'Earn 1 point per cumulative 10,000 ₫ on completed, fully paid account orders without pending refunds.'}</small>;
}
export function MemberCard({ history }){
    const {vi,value:m,feedback}=useMembers('/me', history);
    if(!m)return feedback;
    const at=vi?0:1;
    return <section className="mt-3 p-3 rounded-3 text-start text-white" style={{background:'#14352a'}}>
        <div className="d-flex align-items-center gap-2"><Award size={22} color="#f8cc77"/>{names[m.tier][at]}</div>
        <strong className="fs-3">{m.points.toLocaleString()} {vi?'điểm':'points'}</strong>
        <div className="small mb-2">{m.orders} {vi?'đơn':'orders'} · {money(m.spend)}</div>
        <ProgressBar variant="warning" aria-label={vi?'Tiến độ nâng hạng':'Tier progress'} now={m.next?100*(m.points-m.minimum)/(m.threshold-m.minimum):100}/>
        <small>{m.next?(vi?'Còn '+(m.threshold-m.points)+' điểm lên hạng ': (m.threshold-m.points)+' points to ')+names[m.next][at]:vi?'Đã đạt hạng cao nhất':'Highest tier reached'}</small>
        <Rules vi={vi}/>
    </section>;
}
function MembershipTiers(){
    const [page,setPage]=useState(1);
    const [query,search]=useState('');
    const {vi,value,feedback}=useMembers('?page='+page+'&q='+encodeURIComponent(query));
    const tr=(vn,en)=>vi?vn:en;
    return <>
        <Rules vi={vi}/>
        <div className="row g-2 my-3">
            {Object.keys(names).map((k,j)=><div key={k} className="col-6 col-md-3">
                <div className="p-3 bg-white rounded border"><Award size={19} color="#a04413"/> <strong>{names[k][vi?0:1]}</strong>
                    <div className="mt-1">{[0,100,300,600][j]}+ {tr('điểm','points')}</div></div>
            </div>)}
        </div>
        <Form className="d-flex gap-2 mb-3" onSubmit={e=>{e.preventDefault();search(e.currentTarget.elements.q.value.trim());setPage(1);}}>
            <Form.Control name="q" type="search" maxLength={100} aria-label={tr('Tài khoản','Username')} placeholder={tr('Tìm theo tài khoản','Search username')} style={{maxWidth:330}}/>
            <Button type="submit">{tr('Tìm','Search')}</Button>
        </Form>
        {value?<><Table responsive hover><thead><tr>{(vi?['Tài khoản','Số đơn','Chi tiêu','Điểm','Hạng','Điểm còn thiếu']:['Account','Orders','Spend','Points','Tier','To next tier']).map(h=><th key={h}>{h}</th>)}</tr></thead>
            <tbody>{value.rows.map(m=><tr key={m.id}><th scope="row">{m.username}</th><td>{m.orders}</td>
                <td className="text-nowrap">{money(m.spend)}</td><td>{m.points}</td><td>{names[m.tier][vi?0:1]}</td>
                <td>{m.next?m.threshold-m.points:'—'}</td></tr>)}</tbody></Table>
            {!value.rows.length&&<p>{tr('Không tìm thấy khách hàng.','No matches.')}</p>}
            <div className="d-flex gap-3 align-items-center">
                <Button variant="outline-secondary" disabled={page<=1} onClick={()=>setPage(page-1)}>{tr('Trước','Previous')}</Button>
                {page}<Button variant="outline-secondary" disabled={!value.more} onClick={()=>setPage(page+1)}>{tr('Sau','Next')}</Button>
            </div></>:feedback}
    </>;
}

function CustomerSegments(){
    const [page,setPage]=useState(1);
    const [query,search]=useState('');
    const [group,select]=useState('ALL');
    const {vi,value,feedback}=useMembers('/rfm?page='+page+'&segment='+group+'&q='+encodeURIComponent(query));
    const tr=(vn,en)=>vi?vn:en;
    const labels={
        ALL:tr('Tất cả','All'),VIP:'VIP',LOYAL:tr('Trung thành','Loyal'),NEW:tr('Khách mới','New'),
        RETURNING:tr('Quay lại','Returning'),RISK:tr('Nguy cơ rời bỏ','At risk'),NONE:tr('Chưa mua','No purchases')
    };
    const actions={
        VIP:tr('Tri ân khách bằng ưu đãi riêng.','Consider a personal reward.'),
        LOYAL:tr('Gợi ý món mới theo sở thích.','Suggest a new dish based on preferences.'),
        NEW:tr('Giới thiệu ưu đãi cho lần mua thứ hai.','Suggest a second-order offer.'),
        RETURNING:tr('Giới thiệu quyền lợi tích điểm.','Explain loyalty benefits.'),
        RISK:tr('Xem lại trải nghiệm gần nhất trước khi mời khách quay lại.','Review their last visit before inviting them back.'),
        NONE:tr('Giới thiệu thực đơn và ưu đãi lần đầu.','Show the menu and first-order offers.')
    };
    return <section>
        <h2 className="h5 mt-3">{tr('Hành vi mua hàng','Purchase behavior')}</h2>
        <p>{tr('R là số ngày từ lần mua gần nhất. F là số đơn và M là tổng chi tiêu trong 90 ngày tính đến hôm nay.',
            'R is days since the last purchase. F is order count and M is spending in the last 90 days including today.')}</p>
        <details className="mb-3">
            <summary>{tr('Cách phân nhóm','Segment rules')}</summary>
            <p className="my-2">{tr('Chỉ tính đơn tài khoản đã hoàn tất, thu đủ và không chờ hoàn tiền. Dùng thời điểm thu cuối cùng theo giờ Việt Nam, hoặc ngày tạo đơn nếu thiếu phiếu thu.',
                'Only completed, fully paid account orders without pending refunds count. Uses the last receipt in Vietnam time or order date if missing.')}</p>
            <p>{tr('Chưa mua nếu chưa có đơn hợp lệ. Quá 30 ngày chưa mua lại thuộc nhóm nguy cơ rời bỏ. Với khách còn lại, ưu tiên VIP từ 5 đơn và 1.000.000 ₫, sau đó trung thành từ 3 đơn trong 90 ngày. Khách mới chỉ có 1 đơn từ trước tới nay. Các khách khác thuộc nhóm quay lại.',
                'No purchases means no eligible orders. More than 30 days inactive means at risk. Otherwise, VIP requires 5 orders and ₫1,000,000, then loyal requires 3 orders within 90 days. New customers have one lifetime purchase. All others are returning.')}</p>
        </details>
        <Form className="d-flex gap-2 mb-3" onSubmit={e=>{e.preventDefault();search(e.currentTarget.elements.q.value.trim());select('ALL');setPage(1);}}>
            <Form.Control type="search" name="q" maxLength={100} style={{maxWidth:330}} aria-label={tr('Tài khoản','Account')} placeholder={tr('Tìm theo tài khoản','Search username')}/>
            <Button type="submit">{tr('Tìm','Search')}</Button>
        </Form>
        {!value?feedback:<>
            <div className="d-flex gap-2 flex-wrap mb-3">
                {Object.entries(labels).map(([k,label])=><Button key={k} variant={group===k?'primary':'outline-secondary'}
                    aria-pressed={group===k} onClick={()=>{select(k);setPage(1);}}>{label} · {value.counts[k]}</Button>)}
            </div>
            {actions[group]&&<p className="bg-white rounded border p-3">{actions[group]}</p>}
            <small role="status">{value.asOf} · {value.total} {tr('tài khoản','accounts')}{query&&' · '+query}</small>
            {value.rows.length?<Table responsive hover className="mt-2 align-middle bg-white">
                <thead><tr>{(vi?['Tài khoản','Nhóm','R · Ngày','F · Đơn','M · Chi tiêu','Tổng đơn từ trước đến nay']:
                    ['Account','Segment','R · Days','F · Orders','M · Spend','Lifetime orders']).map(h=><th key={h}>{h}</th>)}</tr></thead>
                <tbody>{value.rows.map(r=><tr key={r.id}>
                    <th scope="row">{r.username}</th>
                    <td><span className={'badge text-bg-'+({RISK:'warning',VIP:'success',NONE:'secondary'}[r.segment]||'light')}>{labels[r.segment]}</span></td>
                    <td>{r.recency??'—'}</td><td>{r.frequency}</td><td className="text-nowrap">{money(r.monetary)}</td><td>{r.lifetime}</td>
                </tr>)}</tbody>
            </Table>:<p className="my-3">{tr('Không tìm thấy khách hàng.','No matches.')}</p>}
            {(page>1||value.more)&&<div className="d-flex gap-3 align-items-center">
                <Button variant="outline-secondary" disabled={page<=1} onClick={()=>setPage(page-1)}>{tr('Trước','Previous')}</Button>
                {page}<Button variant="outline-secondary" disabled={!value.more} onClick={()=>setPage(page+1)}>{tr('Sau','Next')}</Button>
            </div>}
        </>}
    </section>;
}

export default function MembersPage(){
    const vi=useLocale()==='vi';
    const [rfm,setRfm]=useState(false);
    return <><MyNavbar/><Container className="management pb-5">
        <ManagementHeader title={t('Khách hàng thân thiết')}/>
        <div className="d-flex flex-wrap gap-2 mb-2">
            <Button variant={rfm?'outline-secondary':'primary'} aria-pressed={!rfm} onClick={()=>setRfm(false)}>{vi?'Hạng thành viên':'Membership tiers'}</Button>
            <Button variant={rfm?'primary':'outline-secondary'} aria-pressed={rfm} onClick={()=>setRfm(true)}>{vi?'Phân tích RFM':'RFM analysis'}</Button>
        </div>
        {rfm?<CustomerSegments/>:<MembershipTiers/>}
    </Container></>;
}
