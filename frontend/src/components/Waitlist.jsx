import {useEffect,useState} from 'react';
import {Alert,Button,Form,Modal} from 'react-bootstrap';
import {Users,MapPinned} from 'lucide-react';
import axios from 'axios';
import {toast} from 'react-toastify';
import {useLocale,t} from '../locale';
import {minutesSince} from '../utils/useClock';

const base=import.meta.env.VITE_API_URL+'/api/waitlist';
const config=()=>({headers:{Authorization:'Bearer '+localStorage.getItem('token')},timeout:12000});
export default function Waitlist({tables,now,refresh,admin,zone,setZone}){
    const vi=useLocale()==='vi';
    const tr=(vn,en)=>vi?vn:en;
    const [queue,update]=useState({rows:[],available:[]});
    const [failure,fail]=useState(false);
    const [revision,reload]=useState(0);
    const [dialog,open]=useState(null);
    const [busy,save]=useState(false);
    const [selection,choose]=useState({});
    const [unfold,expand]=useState(false);
    const [layout,edit]=useState(null);
    const zones=[...new Set(tables.map(r=>r.zone))].sort();
    const ready=queue.rows.filter(r=>r.suggestion).length;
    useEffect(()=>{
        const controller=new AbortController();
        axios.get(base,{...config(),signal:controller.signal}).then(({data})=>{
            if(!controller.signal.aborted){update(data);fail(false);}
        }).catch(()=>{if(!controller.signal.aborted) fail(true);});
        return ()=>controller.abort();
    },[tables,revision]);
    async function submit(event){
        event.preventDefault();
        if(busy)return;
        const form=Object.fromEntries(new FormData(event.currentTarget));
        save(true);
        try{
            if(dialog.mode==='add'){
                await axios.post(base,{...form,people:Number(form.people),requestId:dialog.key},config());
                expand(true);
            }else if(dialog.mode==='layout'){
                await axios.put(base+'/layout/'+layout.id,{zone:form.zone,position:Number(form.position)},config());
                setZone(form.zone.trim());
            }else{
                const body=dialog.table?{status:'SEATED',tableId:dialog.table.id}:{status:'CANCELLED'};
                await axios.patch(base+'/'+dialog.row.id,body,config());
            }
            toast.success(tr('Đã cập nhật.','Updated.'));
            open(null);
            choose({});
        }catch(err){
            if(err.response?.status===409)open(null);
            toast.error(err.response?.data?.message||tr('Không thể lưu. Kiểm tra lại hàng chờ.','Could not save. Check the queue.'));
        }finally{
            save(false);reload(n=>n+1);refresh();
        }
    }
    const add=tr('Thêm khách chờ','Add walk-in');
    const arrange=tr('Sắp xếp bàn','Arrange tables');
    const seat=tr('Xếp bàn','Seat party');
    const cancel=tr('Hủy lượt','Cancel entry');
    return <section className="mb-3 bg-white border rounded-3 p-3">
        <div className="d-flex gap-2 flex-wrap align-items-center">
            <Button variant="outline-primary" aria-expanded={unfold} onClick={()=>expand(!unfold)}>
                <Users size={17}/> {tr('Hàng chờ','Waitlist')} ({queue.rows.length})
            </Button>
            <Button onClick={()=>open({mode:'add',key:crypto.randomUUID()})}>{add}</Button>
            <Form.Select className="w-auto mw-100 ms-auto" aria-label={tr('Khu vực','Zone')} value={zone} onChange={e=>setZone(e.target.value)}>
                <option value="">{tr('Tất cả khu vực','All zones')}</option>
                {zones.map(z=><option key={z} value={z}>{z}</option>)}
            </Form.Select>
            {admin&&<Button disabled={!tables.length} variant="outline-secondary" onClick={()=>{edit(tables[0]);open({mode:'layout'});}}>
                <MapPinned size={17}/> {arrange}
            </Button>}
        </div>
        {failure?<Alert variant="warning" className="mt-2 mb-0">{tr('Chưa tải được hàng chờ.','Queue unavailable.')} <Button variant="link" onClick={()=>reload(n=>n+1)}>{t('Thử lại')}</Button></Alert>:
            ready>0&&<div role="status" className="alert alert-success mt-2 mb-0">{ready} {tr('nhóm có bàn phù hợp. Mở hàng chờ để xếp bàn.','parties can be seated. Open the waitlist.')}</div>}
        {unfold&&!failure&&<>
            <p className="mt-3 small text-secondary">{tr('Ưu tiên nhóm đến trước và bàn vừa đủ ghế. Gợi ý không giữ bàn và loại bàn có lịch trong 90 phút tới.','Arrival order, smallest fitting table first. Suggestions do not hold tables and exclude bookings within 90 minutes.')}</p>
            {!queue.rows.length&&<p>{tr('Chưa có khách chờ.','No waiting parties.')}</p>}
            {queue.rows.map(r=>{
                const suitable=queue.available.filter(a=>a.capacity>=r.people);
                const chosen=suitable.find(a=>a.id===(selection[r.id]??r.suggestion));
                const wait=minutesSince(now,r.createdAt);
                return <div key={r.id} className="d-flex flex-wrap gap-2 align-items-center border-top py-2">
                    <div className="me-auto text-break"><strong>#{r.id} · {r.alias}</strong> · {r.people} {tr('khách','guests')}
                        <div className={wait>=20?'text-danger':'text-secondary'}>{wait} {tr('phút chờ','min waiting')}</div>
                    </div>
                    <Form.Select aria-label={seat+' #'+r.id} className="w-auto mw-100" value={chosen?.id||''} onChange={e=>choose({...selection,[r.id]:+e.target.value})}>
                        <option value="">{suitable.length?tr('Chọn bàn','Select table'):tr('Chưa có bàn','No available table')}</option>
                        {suitable.map(a=><option key={a.id} value={a.id}>{a.name} · {a.zone} · {a.capacity} {tr('ghế','seats')}{a.id===r.suggestion?' ★':''}</option>)}
                    </Form.Select>
                    <Button disabled={!chosen} onClick={()=>open({mode:'seat',row:r,table:chosen})}>{seat}</Button>
                    <Button variant="outline-danger" onClick={()=>open({mode:'cancel',row:r})}>{cancel}</Button>
                </div>;
            })}
        </>}
        <Modal show={!!dialog} centered onHide={()=>{if(!busy)open(null);}}>
            <Form onSubmit={submit}>
                <Modal.Header closeButton={!busy}><Modal.Title>{{add,layout:arrange,seat,cancel}[dialog?.mode]}</Modal.Title></Modal.Header>
                <Modal.Body className="d-grid gap-3">
                    {dialog?.mode==='add'&&<>
                        <label>{tr('Tên gọi hoặc biệt danh','Party name')}<Form.Control required name="alias" maxLength={60} pattern=".*\S.*"/></label>
                        <label>{tr('Số khách','Guests')}<Form.Control type="number" required name="people" min="1" max="100" defaultValue="2"/></label>
                    </>}
                    {dialog?.mode==='layout'&&<>
                        <Form.Select aria-label={tr('Bàn','Table')} value={layout.id} onChange={e=>edit(tables.find(a=>a.id===+e.target.value))}>
                            {tables.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}
                        </Form.Select>
                        <div key={layout.id} className="d-grid gap-3">
                            <label>{tr('Khu vực','Zone')}<Form.Control name="zone" required maxLength={50} list="zones" defaultValue={layout.zone}/></label>
                            <datalist id="zones">{zones.map(z=><option key={z} value={z}/>)}</datalist>
                            <label>{tr('Thứ tự trong khu vực','Order within zone')}<Form.Control name="position" required type="number" min="0" max="999" defaultValue={layout.position}/></label>
                            <small>{tr('Bàn có số nhỏ hơn hiện trước. Nếu trùng, xếp theo tên.','Lower numbers appear first. Ties are sorted by name.')}</small>
                        </div>
                    </>}
                    {dialog?.row&&<><strong>#{dialog.row.id} · {dialog.row.alias} · {dialog.row.people} {tr('khách','guests')}</strong>
                        {dialog.table?tr('Mở lượt phục vụ tại ','Start service at ')+dialog.table.name+' · '+dialog.table.zone+'?':tr('Xóa nhóm này khỏi hàng chờ?','Remove this party from the queue?')}</>}
                </Modal.Body>
                <Modal.Footer><Button disabled={busy} variant="outline-secondary" onClick={()=>open(null)}>{t('Đóng')}</Button>
                    <Button disabled={busy} type="submit" variant={dialog?.mode==='cancel'?'danger':'primary'}>{dialog?.mode==='cancel'?cancel:dialog?.mode==='seat'?seat:t('Lưu')}</Button></Modal.Footer>
            </Form>
        </Modal>
    </section>;
}
