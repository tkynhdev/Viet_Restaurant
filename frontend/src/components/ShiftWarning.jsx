import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { getCurrentUser } from '../utils/savedState';
import { useLocale } from '../locale';

export default function ShiftWarning(){
    const vi=useLocale()==='vi';
    const role=getCurrentUser()?.role;
    const [status,setStatus]=useState(null);
    useEffect(()=>{
        if(!['ADMIN','CASHIER'].includes(role))return;
        const controller=new AbortController();
        async function update(){
            if(document.hidden)return;
            try{
                const {data}=await axios.get(import.meta.env.VITE_API_URL+'/api/shifts/status',{
                    headers:{Authorization:'Bearer '+localStorage.getItem('token')},signal:controller.signal,timeout:8000
                });
                if(!controller.signal.aborted)setStatus(data.active?'open':'closed');
            }catch{if(!controller.signal.aborted)setStatus('error');}
        }
        update();
        const timer=setInterval(update,30000);
        window.addEventListener('focus',update);
        return ()=>{controller.abort();clearInterval(timer);window.removeEventListener('focus',update);};
    },[role]);
    if(!status||status==='open')return null;
    return <div role="status" className="alert alert-warning py-2">
        {status==='error'?(vi?'Chưa kiểm tra được ca.':'Shift status unavailable.'):
            (vi?'Chưa mở ca. Khoản thu sẽ được ghi ngoài ca.':'No open shift. Receipts will be recorded outside a shift.')}
        {' '}<Link className="alert-link" to="/shifts" target="_blank" rel="noopener">{vi?'Xem ca thu ngân':'View shifts'}</Link>
    </div>;
}
