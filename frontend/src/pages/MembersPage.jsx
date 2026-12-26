import {useEffect,useState} from 'react';
import {Award} from 'lucide-react';
import axios from 'axios';
import {Button,Container,Form,ProgressBar,Table} from 'react-bootstrap';
import MyNavbar from '../components/MyNavbar';
import ManagementHeader from '../components/ManagementHeader';
import {useLocale,t} from '../locale';

const names={MEMBER:['Thành viên','Member'],SILVER:['Bạc','Silver'],GOLD:['Vàng','Gold'],DIAMOND:['Kim cương','Diamond']};
const money=n=>n.toLocaleString('vi-VN')+' ₫';
function useMembers(path){
    const [data,setData]=useState(null);
    const [revision,refresh]=useState(0);
    const vi=useLocale()==='vi';
    useEffect(()=>{
        const ctrl=new AbortController();
        axios.get(import.meta.env.VITE_API_URL+'/api/loyalty'+path,{
            headers:{Authorization:'Bearer '+localStorage.getItem('token')},signal:ctrl.signal,timeout:15000
        }).then(r=>{if(!ctrl.signal.aborted)setData({path,value:r.data});})
          .catch(()=>{if(!ctrl.signal.aborted)setData({path,value:false});});
        return ()=>ctrl.abort();
    },[path,revision]);
    const value=data?.path===path?data.value:null;
    const feedback=value===false?<Button variant="link" onClick={()=>{setData(null);refresh(n=>n+1);}}>{vi?'Lỗi tải điểm · Thử lại':'Could not load points · Retry'}</Button>:<p role="status">{t('Đang tải')}</p>;
    return {vi,value,feedback};
}
function Rules({vi}){
    return <small className="d-block my-2">{vi?'Mỗi 10.000 ₫ cộng dồn được 1 điểm. Chỉ tính đơn gắn tài khoản đã hoàn tất, thu đủ và không chờ hoàn tiền.':'Earn 1 point per cumulative 10,000 ₫ on completed, fully paid account orders without pending refunds.'}</small>;
}
export function MemberCard(){
    const {vi,value:m,feedback}=useMembers('/me');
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
export default function MembersPage(){
    const [page,setPage]=useState(1);
    const [query,search]=useState('');
    const {vi,value,feedback}=useMembers('?page='+page+'&q='+encodeURIComponent(query));
    const tr=(vn,en)=>vi?vn:en;
    return <><MyNavbar/><Container className="management pb-5">
        <ManagementHeader title={t('Khách hàng thân thiết')}/>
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
    </Container></>;
}
