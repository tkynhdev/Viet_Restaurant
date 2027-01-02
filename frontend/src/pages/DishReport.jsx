import { useLiveReports } from '../utils/useLiveReports';
import FileButtons from '../components/FileButtons';
import { useEffect, useState } from 'react';
import axios from 'axios';
import { Alert, Button, Container, Form, Table } from 'react-bootstrap';
import MyNavbar from '../components/MyNavbar';
import ManagementHeader from '../components/ManagementHeader';
import { useLocale, t } from '../locale';

const money = n => Math.round(n).toLocaleString('vi-VN')+' ₫';
export default function DishReport(){
    const vi=useLocale()==='vi';
    const tr=(vn,en)=>vi?vn:en;
    const [days,period]=useState(30);
    const [query,search]=useState('');
    const [sort,rank]=useState('sold');
    const [page,setPage]=useState(1);
    const pageSize=20;
    const [data,setData]=useState(null);
    const live = useLiveReports('dishes');
    const [revision,refresh]=useState(0);
    const reload=()=>{setData(null);refresh(v=>v+1);};
    useEffect(()=>{
        const controller=new AbortController();
        axios.get(import.meta.env.VITE_API_URL+'/api/dish-report',{
            signal:controller.signal,timeout:15000,params:{days},
            headers:{Authorization:'Bearer '+localStorage.getItem('token')}
        }).then(r=>{if(!controller.signal.aborted)setData(r.data);})
          .catch(()=>{if(!controller.signal.aborted)setData(false);});
        return ()=>controller.abort();
    },[days,revision,live]);
    const rows=(data||[]).map(r=>({...r,profit:r.revenue-r.cost,margin:r.revenue?(r.revenue-r.cost)/r.revenue:null}));
    const sum=key=>rows.reduce((a,r)=>a+r[key],0);
    const tracked=sum('tracked'),sold=sum('sold');
    const average=tracked?sum('profit')/tracked:0;
    const popular=rows.length?sold/rows.length:0;
    function hint(r){
        if(!r.sold)return tr('Chưa bán','No sales');
        if(r.tracked<r.sold)return tr('Thiếu giá vốn','Incomplete costs');
        if(r.profit<0)return tr('Kiểm tra giá bán','Review price');
        const high=r.profit/r.tracked>=average;
        if(r.sold>=popular)return high?tr('Món chủ lực','Top performer'):tr('Rà định lượng','Review portions');
        return high?tr('Nên giới thiệu','Promote'):tr('Rà thực đơn','Review offering');
    }
    const shown=rows.filter(r=>r.name.toLowerCase().includes(query.trim().toLowerCase()))
        .sort((a,b)=>sort==='sold'?b.sold-a.sold:
            Number(b.tracked>0)-Number(a.tracked>0)||(b[sort]??-Infinity)-(a[sort]??-Infinity));
    const maxPage=Math.max(1,Math.ceil(shown.length/pageSize));
    const currentPage=Math.min(page,maxPage);
    const displayed=shown.slice((currentPage-1)*pageSize,currentPage*pageSize);
    return <><MyNavbar/><Container className="management mobile-actions pb-5">
        <ManagementHeader title={t('Hiệu quả món ăn')} stats={data?[
            [tr('phần bán','sold'),sold],[tr('có giá vốn','costed'),tracked],
            [tr('lãi gộp đã ghi nhận','recorded gross profit'),tracked?money(sum('profit')):'—']
        ]:undefined}>
            <Form.Select className="w-auto" aria-label={tr('Kỳ báo cáo','Period')} value={days} onChange={e=>{period(+e.target.value);reload();}}>
                {[7,30,90].map(d=><option value={d} key={d}>{d} {tr('ngày qua','days')}</option>)}
            </Form.Select>
            <Button onClick={reload} variant="outline-secondary">{t('Làm mới')}</Button>
        </ManagementHeader>
        <p>{tr('Tính theo ngày thu đủ tiền, giờ Việt Nam. Doanh thu sau giảm giá, giá vốn và lãi gộp chỉ tính trên phần có định lượng khi bán.','By final payment date in Vietnam. Net sales, costs and gross profit include only portions costed at sale.')}</p>
        {data&&<FileButtons endpoint="dish-report" params={{days}} demo={sum('demo')} />}
        {sold>tracked&&<Alert variant="warning">{sold-tracked} {tr('phần chưa có giá vốn lúc bán. Không dùng giá hiện tại để tính ngược.','portions lack historical costs. Current prices are not substituted.')}</Alert>}
        {sum('estimated')>0&&<p>{tr('Đơn cũ thiếu biên nhận dùng ngày tạo đơn.','Legacy orders without receipts use the order date.')}</p>}
        <div className="d-flex gap-2 flex-wrap mb-3">
            <Form.Control style={{maxWidth:320}} type="search" aria-label={tr('Tên món','Dish')} placeholder={tr('Tìm món…','Find a dish…')} value={query} onChange={e=>{search(e.target.value);setPage(1);}}/>
            <Form.Select className="w-auto" aria-label={tr('Xếp hạng','Rank')} value={sort} onChange={e=>{rank(e.target.value);setPage(1);}}>
                <option value="sold">{tr('Bán nhiều nhất','Most sold')}</option>
                <option value="profit">{tr('Lãi gộp cao nhất','Highest gross profit')}</option>
                <option value="margin">{tr('Biên lãi cao nhất','Highest margin')}</option>
            </Form.Select>
        </div>
        {data===null?<p role="status">{t('Đang tải')}</p>:data===false?<Alert variant="danger">{tr('Không tải được báo cáo.','Report unavailable.')}</Alert>:
        <Table responsive hover className="align-middle">
            <thead><tr>{(vi?['Món','Có giá vốn / đã bán','Doanh thu','Giá vốn','Lãi gộp','Biên lãi','Gợi ý']:['Dish','Costed / sold','Net sales','Cost','Gross profit','Margin','Suggestion']).map(label=><th key={label}>{label}</th>)}</tr></thead>
            <tbody>{displayed.map(r=><tr key={r.id}><th scope="row">{r.name}</th><td>{r.tracked} / {r.sold}</td>
                {[r.revenue,r.cost,r.profit].map((v,k)=><td className={v<0?'text-danger text-nowrap':'text-nowrap'} key={k}>{r.tracked?money(v):'—'}</td>)}
                <td>{r.margin===null?'—':(r.margin*100).toFixed(1)+'%'}</td>
                <td><span className={r.profit<0?'text-danger':'fw-semibold'}>{hint(r)}</span></td></tr>)}
                {!shown.length&&<tr><td colSpan={7}>{tr('Không có món phù hợp.','No matches.')}</td></tr>}
            </tbody>
        </Table>}
        {Array.isArray(data)&&maxPage>1&&<div className="d-flex gap-2 justify-content-end align-items-center mb-3">
            <Button variant="outline-secondary" size="sm" aria-label={tr("Trang trước","Previous page")} disabled={currentPage<=1} onClick={()=>setPage(currentPage-1)}>‹</Button>
            <span>{currentPage}/{maxPage}</span>
            <Button variant="outline-secondary" size="sm" aria-label={tr("Trang sau","Next page")} disabled={currentPage>=maxPage} onClick={()=>setPage(currentPage+1)}>›</Button>
        </div>}
        {!!tracked&&<small>{tr('Gợi ý so sánh số phần bán với trung bình thực đơn và lãi mỗi phần với trung bình các phần có giá vốn.','Suggestions compare sales with the menu average and profit per serving with the average across costed portions.')} {popular.toFixed(1)} · {money(average)}</small>}
    </Container></>;
}
