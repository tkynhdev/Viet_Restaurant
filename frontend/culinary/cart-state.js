export const CART_KEY = 'cart';
export function readCart(storage) {
  try { return normalizeCart(JSON.parse(storage.getItem(CART_KEY) || '[]')); } catch { return []; }
}
export function partsOf(row) {
  const source = Array.isArray(row.lineParts) ? row.lineParts : [];
  const parts = source.filter(p => Number.isInteger(p.qty) && p.qty > 0).map((p,i)=>({
    key: /^[a-z0-9-]{2,32}$/i.test(p.key||'') ? p.key : 'part-'+row.id+'-'+i,
    qty:p.qty, note:typeof p.note==='string'?p.note:''
  }));
  if(parts.reduce((n,p)=>n+p.qty,0)===row.quantity) return parts;
  return [{key:'line-'+row.id,qty:row.quantity,note:typeof row.note==='string'?row.note:''}];
}
export function orderNote(row) {
  const parts=partsOf(row);
  if(parts.length===1) return parts[0].note;
  return parts.filter(p=>p.note).map(p=>p.qty+' × '+p.note).join(', ');
}
export function normalizeCart(raw) {
  if(!Array.isArray(raw)) return [];
  const rows=new Map();
  for(const row of raw) {
    if(!row || !Number.isInteger(row.id)||row.id<1||!Number.isInteger(row.quantity)||row.quantity<1) continue;
    const previous=rows.get(row.id);
    const lineParts=partsOf(row);
    if(previous){previous.quantity+=row.quantity;previous.lineParts.push(...lineParts);previous.note=orderNote(previous);}
    else rows.set(row.id,{...row,checked:row.checked!==false,lineParts,note:orderNote(row)});
  }
  return [...rows.values()];
}
export function adjustQuantity(row,delta) {
  const qty=row.quantity+delta;
  if(qty<1) return {...row,quantity:0,lineParts:[],note:''};
  let lineParts=partsOf(row).map(p=>({...p}));
  if(delta>0) lineParts.at(-1).qty+=delta;
  else {
    let remaining=-delta;
    while(remaining && lineParts.length){
      const p=lineParts.at(-1),take=Math.min(p.qty,remaining);
      p.qty-=take;remaining-=take;if(!p.qty)lineParts.pop();
    }
  }
  const next={...row,quantity:qty,lineParts};
  return {...next,note:orderNote(next)};
}
export function fromTemplate(cart, lines, menu) {
  const byId=new Map(menu.map(row=>[row.id,row]));
  const parts=new Map();
  for(const line of lines){
    const id=Number(String(line.id).replace(/^viet-/,''));
    if(!byId.get(id)?.isAvailable||!Number.isInteger(line.qty)||line.qty<1) continue;
    const list=parts.get(id)||[];
    list.push({key:line.key,qty:line.qty,note:line.note||''});parts.set(id,list);
  }
  const prior=new Map(cart.map(row=>[row.id,row]));
  const next=[];
  for(const [id,lineParts] of parts){
    const row={...byId.get(id),checked:prior.get(id)?.checked!==false,
      quantity:lineParts.reduce((n,p)=>n+p.qty,0),lineParts};
    next.push({...row,note:orderNote(row)});
  }
  // Keep unavailable items visible in the React basket, but do not buy them.
  for(const row of cart) if(!byId.get(row.id)?.isAvailable)
    next.push({...row,isAvailable:false,checked:false});
  return next;
}
export function toTemplate(cart,menu) {
  const available=new Set(menu.filter(row=>row.isAvailable).map(row=>row.id));
  return cart.filter(row=>available.has(row.id)).flatMap(row=>partsOf(row).flatMap((part,index)=>{
    // Template rows are limited to 20; split longer React rows instead of truncating.
    const lines=[];let qty=part.qty;let suffix=0;
    while(qty>0){
      const n=Math.min(qty,20);
      lines.push({id:'viet-'+row.id,key:suffix===0?part.key:'line-'+row.id+'-'+index+'-'+suffix,qty:n,note:part.note});
      qty-=n;suffix++;
    }return lines;
  }));
}
export function uuidV4(cryptoApi=globalThis.crypto) {
  const bytes=cryptoApi.getRandomValues(new Uint8Array(16));
  bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
  const h=Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
  return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20);
}

export function reconcileMenu(cart,menu) {
  if(!Array.isArray(menu)) return cart;
  const byId=new Map(menu.map(row=>[row.id,row]));
  return cart.map(row=>{
    const actual=byId.get(row.id);
    if(!actual || !actual.isAvailable)return {...row,checked:false,isAvailable:false};
    return {...row,...actual,quantity:row.quantity,checked:row.checked!==false,lineParts:partsOf(row),note:orderNote(row)};
  });
}

export function validBookingPhone(value) {
  const digits = value.trim().replace(/[ .-]/g, '').replace(/^\+84/, '0');
  return /^0(?:[35789][0-9]{8}|2[0-9]{9})$/.test(digits);
}

export function savedBookingCode(record, now = Date.now()) {
  return Number.isSafeInteger(record?.id) && record.id > 0 &&
    Number.isFinite(record.expiresAt) && record.expiresAt > now ? String(record.id) : '';
}
