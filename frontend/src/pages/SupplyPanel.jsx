import { useState, useEffect } from 'react';
import { Alert, Button, Form, Modal } from 'react-bootstrap';
import ScrollableTable from '../components/ScrollableTable';
import axios from 'axios';

export default function SupplyPanel({data,tr,base,headers,refresh,money,loading}) {
    const {suppliers=[],ingredients,losses=[],today,warnUntil}=data;
    const [dialog,open]=useState(null);
    const [error,setError]=useState('');
    const [busy,setBusy]=useState(false);
    const [vendor,filter]=useState('');
    const [urgent,onlyUrgent]=useState(false);
    const [ingredientId,choose]=useState('');
    const {mode,item}=dialog||{};
    const vendors=new Map(suppliers.map(v=>[v.id,v]));
    const stock=new Map(ingredients.map(i=>[i.id,i]));
    const [page,setPage]=useState(1);
    const [result,show]=useState(null);
    useEffect(()=>{
        const ctrl=new AbortController();
        axios.get(base+'/lots',{headers:headers(),params:{page,supplierId:vendor||undefined,urgent},signal:ctrl.signal})
            .then(r=>{if(!ctrl.signal.aborted)show({...r.data,data,page,vendor,urgent});})
            .catch(()=>{if(!ctrl.signal.aborted)show({failed:true,data,page,vendor,urgent});});
        return ()=>ctrl.abort();
    },[base,headers,data,page,vendor,urgent]);
    const history=result?.data===data&&result.page===page&&result.vendor===vendor&&result.urgent===urgent?result:null;
    const rows=history?.rows||[];
    const receive=tr('Nhập theo lô','Receive lot'), add=tr('Thêm nhà cung cấp','Add supplier');
    const discard=tr('Ghi hủy','Record waste'), supplier=tr('Nhà cung cấp','Supplier');
    const start=(mode,item)=>{
        setError(''); choose('');
        open({mode,item,requestId:crypto.randomUUID()});
    };
    async function submit(e){
        e.preventDefault();
        if(busy)return;
        const f=Object.fromEntries(new FormData(e.currentTarget));
        let body, path;
        if(mode==='supplier'){
            path='/suppliers'+(item?'/'+item.id:'');
            body={...f,active:!!f.active};
        }else if(mode==='lot'){
            path='/lots';
            body={...f,unitCost:Number(f.unitCost),requestId:dialog.requestId};
        }else{
            path='/moves';
            body={...f,ingredientId:item.ingredientId,lotId:item.id,kind:'WASTE',requestId:dialog.requestId};
        }
        setBusy(true);setError('');
        try{
            await axios({method:mode==='supplier'&&item?'PUT':'POST',url:base+path,headers:headers(),data:body});
            open(null); refresh();
        }catch(err){setError(err.response?.data?.message||tr('Không lưu được.','Could not save.'));}
        finally{setBusy(false);}
    }
    return <>
        <div className="d-flex flex-wrap gap-2 mb-3">
            <Button disabled={loading} onClick={()=>start('supplier')}>{add}</Button>
            <Button variant="outline-primary" disabled={loading||!ingredients.length||!suppliers.some(v=>v.active)} onClick={()=>start('lot')}>{receive}</Button>
        </div>
        {!suppliers.some(v=>v.active)&&<p>{tr('Thêm nhà cung cấp đang hoạt động để nhập lô.','Add an active supplier to receive lots.')}</p>}
        <div className="d-flex flex-wrap gap-2 mb-3">
            {suppliers.map(v=><Button key={v.id} variant="outline-secondary" size="sm" disabled={loading} onClick={()=>start('supplier',v)}>
                {v.name} · {v.phone} · {v.active?tr('Sửa','Edit'):tr('Tạm ngưng','Inactive')}
            </Button>)}
        </div>
        <div className="p-3 bg-white border rounded mb-3">
            <div className="d-flex flex-wrap gap-3 align-items-center">
                <Form.Select style={{maxWidth:310}} aria-label={supplier} value={vendor} onChange={e=>{filter(e.target.value);setPage(1);}}>
                    <option value="">{tr('Tất cả nhà cung cấp','All suppliers')}</option>
                    {suppliers.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}
                </Form.Select>
                <strong>{tr('Tổng nhập theo lô','Total purchases')} · {history?.rows?money(history.purchases):'—'}</strong>
                <span>{tr('Hao hụt toàn kho','All inventory waste')} · {money(losses.reduce((s,l)=>s+Number(l.loss),0))}</span>
            </div>
            <Form.Check className="mt-3" id="urgentLots" checked={urgent} onChange={e=>{onlyUrgent(e.target.checked);setPage(1);}}
                label={tr('Chỉ hiện lô còn tồn đã hết hạn hoặc còn tối đa 7 ngày','Only remaining lots expired or due within 7 days')}/>
        </div>
        <ScrollableTable label={receive} className="align-middle bg-white">
            <thead><tr>{[tr('Lô / Ngày nhập','Lot / Received'),supplier,tr('Nguyên liệu','Ingredient'),tr('Sản xuất','Made'),tr('Hạn dùng','Use by'),tr('Còn / Nhập','Left / In'),tr('Đơn giá','Unit cost'),tr('Thành tiền','Cost'),tr('Thao tác','Action')].map(h=><th key={h}>{h}</th>)}</tr></thead>
            <tbody>{rows.map(l=><tr key={l.id}>
                <td><strong>{l.code}</strong><br/>{new Date(l.createdAt).toLocaleDateString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})}</td>
                <td>{vendors.get(l.supplierId)?.name}</td><td>{stock.get(l.ingredientId)?.name}</td>
                <td>{l.manufactured}</td><td>{l.expires}<br/>
                    {l.remaining>0&&l.expires<=warnUntil&&(l.expires<today?<span className="badge text-bg-danger">{tr('Hết hạn','Expired')}</span>:<span className="badge text-bg-warning">{tr('Sắp hết hạn','Due soon')}</span>)}</td>
                <td>{l.remaining} / {l.quantity} {stock.get(l.ingredientId)?.unit}</td>
                <td>{Number(l.unitCost).toLocaleString('vi-VN',{maximumFractionDigits:4})} ₫</td><td>{money(l.quantity*l.unitCost)}</td>
                <td>{l.remaining>0&&<Button variant="outline-danger" size="sm" disabled={loading} onClick={()=>start('waste',l)}>{discard}</Button>}</td>
            </tr>)}
            {!rows.length&&<tr><td colSpan={9}>{!history?'…':history.failed?tr('Lỗi tải lô. Hãy tải lại.','Could not load lots. Retry.'):tr('Không có lô phù hợp.','No matching lots.')}</td></tr>}</tbody>
        </ScrollableTable>
        {(page>1||history?.total>history?.size)&&<div className="d-flex gap-2 align-items-center">
            <Button disabled={page===1} onClick={()=>setPage(page-1)}>{tr('Trước','Previous')}</Button>
            {page}
            <Button disabled={!history?.rows||page*history.size>=history.total} onClick={()=>setPage(page+1)}>{tr('Sau','Next')}</Button>
        </div>}
        {dialog&&<Modal show centered scrollable onHide={()=>!busy&&open(null)}>
            <Modal.Header closeButton><Modal.Title>{mode==='supplier'?(item?supplier:add):mode==='lot'?receive:discard}</Modal.Title></Modal.Header>
            <Modal.Body>
                <Form id="lotForm" className="d-grid gap-3" onSubmit={submit}>
                    {mode==='supplier'?<>
                        <label>{supplier}<Form.Control name="name" required maxLength={100} defaultValue={item?.name}/></label>
                        <label>{tr('Điện thoại','Phone')}<Form.Control name="phone" required type="tel" maxLength={16} defaultValue={item?.phone}/></label>
                        <Form.Check id="supplierActive" name="active" defaultChecked={item?.active??true} label={tr('Đang hoạt động','Active')}/>
                    </>:mode==='lot'?<>
                        <label>{supplier}<Form.Select name="supplierId" required defaultValue="">
                            <option value="">—</option>{suppliers.filter(v=>v.active).map(v=><option key={v.id} value={v.id}>{v.name}</option>)}
                        </Form.Select></label>
                        <label>{tr('Nguyên liệu','Ingredient')}<Form.Select required name="ingredientId" value={ingredientId} onChange={e=>choose(e.target.value)}>
                            <option value="">—</option>{ingredients.map(i=><option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}
                        </Form.Select></label>
                        <label>{tr('Mã lô','Lot code')}<Form.Control required name="code" maxLength={48}/></label>
                        <label>{tr('Ngày sản xuất','Manufactured')}<Form.Control required type="date" name="manufactured" max={today}/></label>
                        <label>{tr('Hạn sử dụng','Use by')}<Form.Control required type="date" name="expires" min={today}/></label>
                        <label>{tr('Số lượng','Quantity')} {stock.get(+ingredientId)?.unit}<Form.Control required name="quantity" type="number" min="1" max="1000000000"/></label>
                        <label>{tr('Đơn giá','Unit cost')} ₫ / {stock.get(+ingredientId)?.unit}<Form.Control required type="number" min="0" max="10000000" step="0.0001" name="unitCost"/></label>
                    </>:<>
                        <strong>{stock.get(item.ingredientId)?.name} · {item.code} · {vendors.get(item.supplierId)?.name}</strong>
                        <label>{tr('Số lượng hủy','Discard quantity')} / {item.remaining} {stock.get(item.ingredientId)?.unit}<Form.Control required type="number" name="amount" min="1" max={item.remaining}/></label>
                        <label>{tr('Lý do','Reason')}<Form.Control name="note" required maxLength={160} pattern=".*\S.*"/></label>
                    </>}
                    {error&&<Alert variant="danger">{error}</Alert>}
                </Form>
            </Modal.Body>
            <Modal.Footer><Button variant="secondary" disabled={busy} onClick={()=>open(null)}>{tr('Đóng','Close')}</Button>
                <Button form="lotForm" type="submit" variant={mode==='waste'?'danger':'primary'} disabled={busy}>{mode==='waste'?discard:tr('Lưu','Save')}</Button>
            </Modal.Footer>
        </Modal>}
    </>;
}
