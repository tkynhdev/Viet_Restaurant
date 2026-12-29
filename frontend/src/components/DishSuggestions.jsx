import {useRef,useState} from 'react';
import {Form} from 'react-bootstrap';
import axios from 'axios';
import {useLocale} from '../locale';
import {useCart} from '../context/CartContext';

const price=n=>n.toLocaleString('vi-VN')+' ₫';
const api=import.meta.env.VITE_API_URL+'/api';
function customer(){
    try{return localStorage.getItem('token')&&JSON.parse(localStorage.getItem('user'))?.role==='CUSTOMER';}
    catch{return false;}
}

export default function DishSuggestions({initial,back}){
    const vi=useLocale()==='vi';
    const tr=(a,b)=>vi?a:b;
    const {cart,addToCart}=useCart();
    const [result,show]=useState(null);
    const [busy,setBusy]=useState(false);
    const [notice,notify]=useState('');
    const [added,select]=useState(null);
    const list=useRef(null);
    const choices={
        any:tr('Tất cả món ăn','All food'),beef:tr('Bò','Beef'),chicken:tr('Gà','Chicken'),
        seafood:tr('Hải sản','Seafood'),veg:tr('Rau và nấm','Vegetables and mushrooms'),drink:tr('Đồ uống','Drinks')
    };
    const reasons={
        repeat:tr('Bạn từng gọi món này','You ordered this before'),
        similar:tr('Gần với món bạn từng gọi','Similar to a previous order'),
        rated:tr('Được đánh giá cao','Highly rated'),budget:tr('Trong ngân sách','Within budget')
    };
    async function request(params){
        const token=localStorage.getItem('token');
        const {data}=await axios.post(api+'/ai/recommendations',params,{
            timeout:9000,headers:params.personal&&token?{Authorization:'Bearer '+token}:{}
        });
        return data;
    }
    async function search(e){
        e.preventDefault();
        if(busy)return;
        const f=new FormData(e.currentTarget);
        const params={people:Number(f.get('people')),budget:Number(f.get('budget')),preference:f.get('preference'),personal:f.has('personal')};
        setBusy(true);notify('');select(null);show(null);
        try{
            const data=await request(params);
            show({...data,params});
            requestAnimationFrame(()=>list.current?.scrollIntoView({block:'start'}));
        }catch(err){
            notify(err.response?.status===429?tr('Vui lòng thử lại sau một phút.','Try again in one minute.'):
                tr('Chưa tải được gợi ý. Thử lại hoặc bỏ chọn lịch sử.','Try again or turn off order history.'));
        }finally{setBusy(false);}
    }
    async function add(dish){
        if(busy||added)return;
        const qty=result.people;
        if((cart.find(i=>i.id===dish.id)?.quantity||0)+qty>99){
            notify(tr('Giỏ hàng giới hạn 99 phần mỗi món.','Maximum 99 portions per dish.'));return;
        }
        setBusy(true);notify('');
        try{
            const fresh=await request(result.params);
            const match=fresh.items.find(i=>i.id===dish.id&&i.price===dish.price);
            const {data}=await axios.get(api+'/menu',{timeout:9000});
            const product=data.find(i=>i.id===dish.id&&i.price===dish.price&&i.isAvailable);
            if(!match||!product){
                show(null);notify(tr('Thực đơn đã thay đổi. Hãy tìm lại.','Menu changed. Please search again.'));return;
            }
            for(let i=0;i<qty;i++)addToCart(product);
            select(dish.id);
            notify(tr('Đã thêm vào giỏ','Added to cart')+' · '+qty+' × '+dish.name);
        }catch{notify(tr('Chưa thêm món. Thử lại sau.','Not added. Try again later.'));}
        finally{setBusy(false);}
    }
    return <div className="chat-body dish-suggestions">
        <button type="button" className="dish-back" onClick={back} disabled={busy}>← {tr('Trở lại trò chuyện','Back to chat')}</button>
        <h3>{tr('Gợi ý theo sở thích','Dish suggestions')}</h3>
        <Form onSubmit={search} onChange={()=>{show(null);notify('');select(null);}}>
            <fieldset disabled={busy} className="d-grid gap-2">
                <label>{tr('Số người','People')}
                    <Form.Control name="people" type="number" min="1" max="20" required defaultValue={initial.people||1}/>
                </label>
                <label>{tr('Tổng ngân sách','Total budget')} (₫)
                    <Form.Control name="budget" type="number" min="1" max="100000000" required defaultValue={initial.budget||''} placeholder="300000"/>
                </label>
                <label>{tr('Sở thích','Preference')}
                    <Form.Select name="preference">{Object.entries(choices).map(([key,text])=><option key={key} value={key}>{text}</option>)}</Form.Select>
                </label>
                {customer()&&<Form.Check id="use-history" name="personal" label={tr('Ưu tiên theo lịch sử gọi món','Use my order history')}/>}
                <button className="dish-submit" type="submit">{busy?tr('Đang kiểm tra…','Checking…'):tr('Tìm món phù hợp','Find dishes')}</button>
            </fieldset>
        </Form>
        <div ref={list} aria-live="polite">
            {result&&(result.items.length?<p className="mt-3">{tr('Chọn một phương án, mỗi người một phần.','Choose one option, one serving per person.')}</p>:
                <p className="mt-3">{tr('Chưa có món đủ phần trong mức này. Thử đổi sở thích hoặc tăng ngân sách.','No match. Try a different preference or a larger budget.')}</p>)}
            {result?.items.map(d=><article key={d.id}>
                <strong>{d.name}</strong>
                <small>{reasons[d.reason]}</small>
                <div>{result.people} × {price(d.price)} = <b>{price(d.total)}</b></div>
                {!added&&<button type="button" disabled={busy} onClick={()=>add(d)}>{tr('Thêm vào giỏ','Add to cart')} · {result.people}</button>}
            </article>)}
            {notice&&<p className="mt-2" role="status">{notice}</p>}
            {added&&<a href="/cart" target="_top">{tr('Xem giỏ hàng','View cart')}</a>}
        </div>
    </div>;
}
