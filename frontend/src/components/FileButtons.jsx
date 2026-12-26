import { useState } from 'react';
import axios from 'axios';
import {Button} from 'react-bootstrap';
import {FileSpreadsheet,FileText} from 'lucide-react';
import {useLocale} from '../locale';

export default function FileButtons({endpoint,params,demo}){
    const vi=useLocale()==='vi';
    const [busy,setBusy]=useState('');
    const [error,setError]=useState(false);
    const dishes=endpoint==='dish-report';
    async function download(format){
        setBusy(format);
        setError(false);
        try{
            const {data}=await axios.get(import.meta.env.VITE_API_URL+'/api/'+endpoint,{
                params:{...params,format},headers:{Authorization:'Bearer '+localStorage.getItem('token')},
                responseType:'blob',timeout:30000
            });
            if(!data.size||!data.type.includes(format==='pdf'?'pdf':'spreadsheet'))throw Error();
            const a=document.createElement('a');
            a.href=URL.createObjectURL(data);
            a.download=(dishes?'dishes-'+params.days+'d':'sales-'+params.from+'-'+params.to)+'.'+format;
            document.body.appendChild(a);
            a.click();a.remove();
            setTimeout(()=>URL.revokeObjectURL(a.href),30000);
        }catch{setError(true);}
        finally{setBusy('');}
    }
    return <div className="d-flex align-items-center flex-wrap gap-2 my-3">
        <span className="me-auto small">{dishes?(vi?'Xuất tất cả món trong kỳ':'Export all dishes for this period'):(vi?'Xuất kỳ đã chọn':'Export selected period')}
            {demo>0&&<strong className="d-block text-secondary">{vi?'Bao gồm ':'Includes '}{demo} {dishes?(vi?'phần bán mẫu':'demo portions'):(vi?'đơn mẫu':'demo orders')}</strong>}
        </span>
        <Button variant="outline-success" disabled={!!busy} onClick={()=>download('xlsx')}><FileSpreadsheet size={17}/> Excel {busy==='xlsx'?'…':''}</Button>
        <Button variant="outline-danger" disabled={!!busy} onClick={()=>download('pdf')}><FileText size={17}/> PDF {busy==='pdf'?'…':''}</Button>
        {error&&<span role="alert" className="text-danger">{vi?'Tải báo cáo thất bại. Vui lòng thử lại.':'Download failed. Please retry.'}</span>}
    </div>;
}
