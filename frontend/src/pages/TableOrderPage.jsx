import TableMembers from '../components/TableMembers';
import PayerTotals from '../components/PayerTotals';
import { restoreTableCart } from '../utils/savedState';
import { dishName, dishFilter } from '../dishes';
import { t, useLocale } from '../locale';
import LanguageSwitch from '../components/LanguageSwitch';
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { io } from 'socket.io-client';
import axios from 'axios';
import { v4 as uuid } from 'uuid';
import { AlertCircle, CheckCircle2, ReceiptText, Search, ShoppingBag, UtensilsCrossed, X } from 'lucide-react';
import './TableOrderPage.css';
import TableBillSplit from '../components/TableBillSplit';
import { payableLines } from '../utils/splitBill';
import { formatVnd } from '../utils/tableOrder';
import { FALLBACK_FOOD_IMAGE, handleImageError } from '../utils/imageFallback';

function refreshedMenu(previous, data, endpoint) {
    if (previous?.endpoint !== endpoint || previous.visitId !== data.visitId) return previous;
    const available = new Set(data.menu.map(item => item.id));
    const removed = previous.menu.filter(item => !available.has(item.id))
        .map(item => ({ ...item, soldOut: true }));
    return { ...data, endpoint, menu: [...data.menu, ...removed] };
}

const orderLabels = {
    PENDING: 'Chờ xác nhận', CONFIRMED: 'Đã xác nhận', COOKING: 'Đang nấu',
    COMPLETED: 'Đã hoàn tất', FAILED: 'Đã hủy'
};
const serviceLabels = { SERVICE: 'Gọi nhân viên', PAYMENT: 'Yêu cầu thanh toán' };

export default function TableOrderPage() {
    const locale = useLocale();
    const { id, code } = useParams();
    const apiOrigin = import.meta.env.DEV ? '' : (import.meta.env.VITE_API_URL || '');
    const endpoint = apiOrigin + '/api/tables/' + id + '/qr/' + code;
    const apiBase = new URL('/', new URL(endpoint, window.location.href));
    const [guestSession, setGuestSession] = useState(null);
    const openingKey='qr-opening:'+endpoint;
    const [opening,setOpening]=useState(null);
    const [guests,setGuests]=useState('1');
    const [nickname,setNickname]=useState('');
    const [activeTab, setActiveTab] = useState('menu');

    function handleTabKey(event) {
        const tab = event.target.closest('[role="tab"]');
        if (!tab) return;
        let nextTab;
        switch (event.key) {
            case 'Home':
                nextTab = 'menu';
                break;
            case 'End':
                nextTab = 'orders';
                break;
            case 'ArrowLeft':
            case 'ArrowRight':
                nextTab = tab.id === 'qr-tab-menu' ? 'orders' : 'menu';
                break;
            default:
                return;
        }
        event.preventDefault();
        setActiveTab(nextTab);
        event.currentTarget.querySelector('#qr-tab-' + nextTab)?.focus();
    }
    const [search, setSearch] = useState('');
    const [category, setCategory] = useState('');
    const [cartOnly, setCartOnly] = useState(false);
    const [snapshot, setSnapshot] = useState(null);
    const [snapshotError, setSnapshotError] = useState(false);
    const [requestBusy, setRequestBusy] = useState(null);
    const [requestMessage, setRequestMessage] = useState('');
    const refreshSnapshot = useRef(null);
    const [visitEnded, setVisitEnded] = useState(false);
    const [menu, setMenu] = useState(null);
    const [choices, setChoices] = useState({});
    const [notes, setNotes] = useState({});
    const [quantities, setQuantities] = useState({});
    const [message, setMessage] = useState('');
    const [notice, setBottomNotice] = useState(null);
    const approvalStatus = snapshot?.approval?.status;
    const bottomNotice = notice?.waiting && approvalStatus !== 'PENDING'
        ? approvalStatus === 'APPROVED' ? { type: 'success', text: t('Thu ngân đã duyệt. Bếp đã nhận đơn.') } : null
        : notice;
    const [pending, setPending] = useState(null);
    const [busy, setBusy] = useState(false);
    const sending = useRef(false);
    const storageKey = 'table-order:' + id + ':' + menu?.visitId;

    const visitId = menu?.visitId;
    const tokenKey = 'table-device:' + endpoint + ':' + visitId;
    const token = guestSession?.key === tokenKey ? guestSession.token : null;

    useEffect(() => {
        const controller = new AbortController();
        let retry;
        let waiting = true;
        let initialized=false;
        try {
            const saved=JSON.parse(sessionStorage.getItem(openingKey));
            setOpening(saved?.ticket && saved?.body ? saved : null);
        } catch { setOpening(null); }
        let inFlight = false;
        const resume = () => {
            if (!waiting || inFlight || controller.signal.aborted) return;
            clearTimeout(retry);
            load();
        };
        const load = () => {
            inFlight = true;
            return axios.get(endpoint, { signal: controller.signal, timeout: 12000 }).then(({ data }) => {
                if (controller.signal.aborted) return;
                waiting = !data.visitId && !sessionStorage.getItem(openingKey);
                if (waiting) retry = setTimeout(resume, 8000);
                if(initialized){
                    if(!sending.current && !sessionStorage.getItem(openingKey))
                        setMenu(previous=>data.visitId ? {...data,endpoint} : refreshedMenu(previous,data,endpoint));
                    return;
                }
                initialized=true;
                const draft = data.visitId && sessionStorage.getItem('table-order:' + id + ':' + data.visitId);
                const saved = data.visitId && sessionStorage.getItem('qr-cart:' + id + ':' + data.visitId);
                const {items,previous,uncertain}=restoreTableCart(draft,saved,data.visitId);
                const key = 'table-device:' + endpoint + ':' + data.visitId;
                const savedToken = data.visitId && localStorage.getItem(key);
                setGuestSession(savedToken ? { key, token: savedToken } : null);
                setActiveTab('menu');
                setVisitEnded(false);
                setSnapshot(null);
                setSnapshotError(false);
                setRequestMessage('');
                setBottomNotice(null);
                setMenu({ ...data, endpoint });
                setChoices(Object.fromEntries(items.map(item => [item.id, item.choices])));
                setNotes(Object.fromEntries(items.map(item => [item.id, item.note || ''])));
                setPending(previous);
                setQuantities(Object.fromEntries(items.map(item => [item.id, item.quantity])));
                setMessage(uncertain?t('Không đọc được đơn đã gửi. Hãy kiểm tra với nhân viên trước khi gọi lại.'):'');
            }).catch(error => {
                if (controller.signal.aborted || axios.isCancel(error)) return;
                setMessage(t(error.response?.data?.message) || t('Không thể tải thực đơn.'));
                const status = error.response?.status;
                waiting = !status || status >= 500 || status === 429;
                if (waiting) retry = setTimeout(resume, status === 429 ? 60000 : 5000);
            }).finally(() => { inFlight = false; });
        };
        window.addEventListener('online', resume);
        load();
        return () => {
            window.removeEventListener('online', resume);
            clearTimeout(retry);
            controller.abort();
        };
    }, [endpoint, id, openingKey]);

    useEffect(()=>{
        if(!opening || !menu || menu.endpoint!==endpoint)return;
        const controller=new AbortController();
        const {signal}=controller;
        let running=false;
        const poll=async()=>{
            if(running || document.hidden || !navigator.onLine)return;
            running=true;
            try{
                const {data}=await axios.get(endpoint+'/opening',{signal,timeout:8000,
                    headers:{'X-Table-Visit-Token':opening.ticket}});
                if(signal.aborted)return;
                if(data.status==='PENDING'){
                    if(!opening.id){
                        const saved={...opening,id:data.id};
                        sessionStorage.setItem(openingKey,JSON.stringify(saved));
                        setOpening(saved);
                    }
                    return;
                }
                const current=(await axios.get(endpoint,{signal,timeout:8000})).data;
                if(signal.aborted)return;
                if(data.status==='APPROVED' && data.visitId===current.visitId){
                    const key='table-device:'+endpoint+':'+data.visitId;
                    localStorage.setItem(key,data.token);
                    setGuestSession({key,token:data.token});
                    setActiveTab('orders');
                    setMessage(t('Nhân viên đã duyệt. Bếp đã nhận đơn.'));
                }else{
                    setMessage(t(data.status==='EXPIRED'?'Yêu cầu đã hết hạn. Vui lòng chọn lại món.':'Yêu cầu không còn hiệu lực. Vui lòng liên hệ nhân viên.'));
                }
                sessionStorage.removeItem(openingKey);
                setOpening(null);
                setMenu({...current,endpoint});
                setQuantities({});setNotes({});setChoices({});setCartOnly(false);
            }catch(error){
                if(!signal.aborted && error.response?.status===404){
                    sessionStorage.removeItem(openingKey);
                    setOpening(null);
                    setMessage(t('Không tìm thấy yêu cầu. Vui lòng kiểm tra với nhân viên.'));
                }
            }finally{running=false;}
        };
        void poll();
        const interval=setInterval(poll,4000);
        window.addEventListener('online',poll);
        document.addEventListener('visibilitychange',poll);
        return ()=>{controller.abort();clearInterval(interval);window.removeEventListener('online',poll);document.removeEventListener('visibilitychange',poll);};
    },[opening,menu,endpoint,openingKey]);

    useEffect(() => {
        if (!visitId || visitEnded || busy || pending) return;
        const controller = new AbortController();
        let loading = false;
        async function refreshMenu() {
            if (loading || document.hidden || !navigator.onLine || sending.current) return;
            loading = true;
            try {
                const { data } = await axios.get(endpoint, { signal: controller.signal, timeout: 12000 });
                if (controller.signal.aborted || sending.current) return;
                if (data.visitId !== visitId) setVisitEnded(true);
                else setMenu(previous => refreshedMenu(previous, data, endpoint));
            } catch {
                // Keep the cart and retry on the next tick. Server rechecks stock at submission.
            } finally {
                loading = false;
            }
        }
        const timer = setInterval(refreshMenu, 60000);
        window.addEventListener('online', refreshMenu);
        document.addEventListener('visibilitychange', refreshMenu);
        return () => {
            controller.abort();
            clearInterval(timer);
            window.removeEventListener('online', refreshMenu);
            document.removeEventListener('visibilitychange', refreshMenu);
        };
    }, [endpoint, visitId, visitEnded, busy, pending]);

    useEffect(() => {
        if (!token || !visitId || visitEnded) return;
        const controller = new AbortController();
        let requestNumber = 0;
        let awaitingApproval = true;
        async function refresh() {
            const request = ++requestNumber;
            try {
                const { data } = await axios.get(endpoint + '/visits/' + visitId + '/orders', {
                    headers: { 'X-Table-Visit-Token': token }, signal: controller.signal, timeout: 12000
                });
                if (request !== requestNumber || controller.signal.aborted) return;
                awaitingApproval = data.approval?.status !== 'APPROVED';
                setSnapshot(data);
                setSnapshotError(false);
            } catch (error) {
                if (request !== requestNumber || controller.signal.aborted) return;
                if ([403, 404].includes(error.response?.status)) {
                    localStorage.removeItem(tokenKey);
                    sessionStorage.removeItem(storageKey);
                    setVisitEnded(true);
                } else {
                    setSnapshotError(true);
                }
            }
        }
        refreshSnapshot.current = refresh;
        const socket = io(apiOrigin || location.origin, { autoConnect: !document.querySelector('meta[name=qr-lan]'), auth: { visitId, visitToken: token } });
        window.addEventListener('online', refresh);
        socket.on('connect', refresh);
        socket.on('visit_updated', refresh);
        socket.on('connect_error', refresh);
        const onVisible = () => { if (document.visibilityState === 'visible') void refresh(); };
        document.addEventListener('visibilitychange', onVisible);
        void refresh();
        let ticks = 0;
        const fallback = setInterval(() => {
            ticks++;
            if (!document.hidden && (awaitingApproval || !socket.connected || ticks % 12 === 0)) void refresh();
        }, 5000);
        return () => {
            refreshSnapshot.current = null;
            controller.abort();
            clearInterval(fallback);
            window.removeEventListener('online', refresh);
            document.removeEventListener('visibilitychange', onVisible);
            socket.disconnect();
        };
    }, [apiOrigin, endpoint, storageKey, token, tokenKey, visitEnded, visitId]);

    async function ensureDevice() {
        if (token) return token;
        const { data } = await axios.post(endpoint + '/join', { visitId }, { timeout: 12000 });
        localStorage.setItem(tokenKey, data.token);
        setGuestSession({ key: tokenKey, token: data.token });
        return data.token;
    }

    async function updateGroup(action, payload) {
        if (requestBusy) return;
        setRequestBusy(action);
        setRequestMessage('');
        try {
            const deviceToken = await ensureDevice();
            await axios.post(endpoint + '/visits/' + visitId + '/' + action, payload, {
                headers: { 'X-Table-Visit-Token': deviceToken }, timeout: 12000
            });
            setActiveTab('orders');
            setBottomNotice(null);
        } catch (error) {
            setRequestMessage(t(error.response?.data?.message) || t('Chưa gửi được yêu cầu. Vui lòng thử lại.'));
        } finally {
            await refreshSnapshot.current?.();
            setRequestBusy(null);
        }
    }

    async function requestService(kind) {
        setRequestBusy(kind);
        setRequestMessage('');
        try {
            await axios.post(endpoint + '/visits/' + visitId + '/requests', { kind }, {
                headers: { 'X-Table-Visit-Token': token }, timeout: 12000
            });
            await refreshSnapshot.current?.();
            setRequestMessage(t('Đã gửi yêu cầu tới nhân viên.'));
        } catch (error) {
            if (error.response?.status === 409) await refreshSnapshot.current?.();
            setRequestMessage(t(error.response?.data?.message) || t('Chưa gửi được yêu cầu. Vui lòng thử lại.'));
        } finally {
            setRequestBusy(null);
        }
    }

    function changeChoice(id, key, value) {
        setChoices(old => ({ ...old, [id]: { ...old[id], [key]: value || undefined } }));
    }

    function unitPrice(item) {
        const choice = choices[item.id];
        if (!choice || !quantities[item.id]) return item.price;
        const extra = item.options?.toppings.find(row => row.code === choice.topping);
        return item.price + (choice.large ? item.options?.large || 0 : 0) + (extra?.price || 0);
    }

    function noteTooLong(item) {
        const choice = choices[item.id];
        const allergy = choice?.allergy?.trim();
        const topping = item.options?.toppings.find(row => row.code === choice?.topping);
        return [allergy && 'DỊ ỨNG: ' + allergy, choice?.large && 'Size L', topping?.name,
            notes[item.id]?.trim()].filter(Boolean).join(' · ').length > 160;
    }
    const soldOutSelection = !pending && menu?.menu.some(item => item.soldOut && quantities[item.id] > 0);
    const invalidNote = !pending && menu?.menu.some(item => quantities[item.id] > 0 && noteTooLong(item));
    const cartItems = (menu?.menu ?? []).filter(item => quantities[item.id] > 0)
        .map(item => ({ id: item.id, quantity: quantities[item.id], choices: choices[item.id], note: notes[item.id]?.trim() || undefined }));
    useEffect(() => {
        if (!visitId || menu?.endpoint !== endpoint) return;
        const key = 'qr-cart:' + id + ':' + visitId;
        const selected = menu.menu.filter(item => quantities[item.id] > 0)
            .map(item => ({ id: item.id, quantity: quantities[item.id], choices: choices[item.id], note: notes[item.id] }));
        if (visitEnded || !selected.length) sessionStorage.removeItem(key);
        else sessionStorage.setItem(key, JSON.stringify(selected));
    }, [menu, endpoint, id, visitId, visitEnded, quantities, notes, choices]);
    const total = (menu?.menu ?? []).reduce((sum, item) => sum + unitPrice(item) * (quantities[item.id] || 0), 0);

    async function requestOpening(){
        if(sending.current || opening || !menu || !cartItems.length || soldOutSelection || invalidNote)return;
        const body={guestCount:Number(guests),nickname,cartItems,expectedTotal:total};
        const saved={ticket:uuid(),body,lines:cartItems.map(item=>menu.menu.find(m=>m.id===item.id).name+' × '+item.quantity)};
        sending.current=true;
        setBusy(true);
        setMessage('');
        try{
            sessionStorage.setItem(openingKey,JSON.stringify(saved));
            const accountToken=localStorage.getItem('token');
            const {data}=await axios.post(endpoint+'/opening',body,{timeout:12000,headers:{
                'X-Table-Visit-Token':saved.ticket,...(accountToken&&{Authorization:'Bearer '+accountToken})
            }});
            saved.id=data.id;
            sessionStorage.setItem(openingKey,JSON.stringify(saved));
            setOpening(saved);
        }catch(error){
            if(!error.response || error.response.status>=500){
                setOpening(saved);
                setMessage(t('Đang kiểm tra yêu cầu vừa gửi…'));
            }else{
                sessionStorage.removeItem(openingKey);
                setMessage(t(error.response.data.message));
                const fresh=await axios.get(endpoint,{timeout:8000}).catch(()=>null);
                if(fresh)setMenu(previous=>fresh.data.visitId?{...fresh.data,endpoint}:refreshedMenu(previous,fresh.data,endpoint));
            }
        }finally{sending.current=false;setBusy(false);}
    }

    async function send(event) {
        event.preventDefault();
        if(!visitId)return requestOpening();
        if (soldOutSelection || invalidNote || requestBusy || sending.current || snapshot?.approval?.status === 'PENDING' || visitEnded || !menu?.visitId || (!pending && cartItems.length === 0)) return;
        sending.current = true;
        setBusy(true);
        setMessage('');
        setBottomNotice(null);
        const body = pending || { visitId: menu.visitId, requestId: uuid(), nickname, cartItems, expectedTotal: total };
        try {
            const deviceToken = await ensureDevice();
            sessionStorage.setItem(storageKey, JSON.stringify(body));
            setPending(body);
            const accountToken = localStorage.getItem('token');
            const { data } = await axios.post(endpoint, body, {
                timeout: 12000, headers: {
                    'X-Table-Visit-Token': deviceToken,
                    ...(accountToken && { Authorization: 'Bearer ' + accountToken })
                }
            });
            sessionStorage.removeItem(storageKey);
            setPending(null);
            setCartOnly(false);
            setChoices({});
            setNotes({});
            setQuantities({});
            if (data.approval === 'PENDING') {
                setSnapshot(previous => ({ ...previous, approval: { status: 'PENDING', items:body.cartItems, totalPrice:pending?undefined:total }, orders: [],
                    bill: { total: 0, paid: 0, due: 0 }, pendingRequests: [] }));
                setBottomNotice({ type: 'success', waiting: true, text: t('Đã gửi đơn. Vui lòng chờ thu ngân xác nhận.') });
            } else if (data.approval === 'REJECTED') {
                setBottomNotice({ type: 'error', text: t('Đơn này đã bị từ chối. Vui lòng kiểm tra với thu ngân.') });
            } else {
                setBottomNotice({ type: 'success', text: t('Bếp đã nhận đơn #') + data.id + t('. Bạn có thể gọi thêm món.') });
            }
            void refreshSnapshot.current?.();
        } catch (error) {
            if ([400, 401, 403, 409].includes(error.response?.status)) {
                sessionStorage.removeItem(storageKey);
                setPending(null);
            }
            if (error.response?.status === 403) {
                localStorage.removeItem(tokenKey);
                setGuestSession(null);
            }
            if (error.response?.status === 409) void refreshSnapshot.current?.();
            if (error.response?.data?.code === 'QR_PRICE_CHANGED' || [400, 409].includes(error.response?.status)) {
                // Keep the editable cart, but never submit the revised total automatically.
                try {
                    const { data } = await axios.get(endpoint, { timeout: 12000 });
                    if (data.visitId !== visitId) setVisitEnded(true);
                    else setMenu(previous => refreshedMenu(previous, data, endpoint));
                } catch {
                    setBottomNotice({ type: 'error', text: t('Không thể tải thực đơn.') });
                    return;
                }
            }
            setBottomNotice({
                type: 'error',
                text: t(error.response?.data?.message) || t('Chưa xác nhận được đơn. Chọn Gửi lại để kiểm tra.')
            });
        } finally {
            sending.current = false;
            setBusy(false);
        }
    }

    const matchesDish = dishFilter(search);
    const visibleItems = (menu?.menu ?? []).filter(item => item.soldOut || cartOnly
        ? quantities[item.id] > 0
        : (!category || item.category === category) && matchesDish(item.name));
    const itemCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);
    const lines = payableLines(snapshot?.orders ?? []);

    return <main className="container qr14">
        <header className="qr-intro"><div className="qr-brand-row"><span className="qr-brand"><UtensilsCrossed size={18} aria-hidden="true" /> {import.meta.env.CULINARY_LOCAL ? 'Culinary Delights' : 'VIET RESTAURANT'}</span><LanguageSwitch /></div>
            <h1>{menu ? menu.table.name : t('Gọi món tại bàn')}</h1>
            <p className="qr-intro-copy">{t("Gọi món tại bàn · Thanh toán tại quầy")}</p>
            {visitId && !visitEnded && (snapshot?.waitMinutes ?? menu?.waitMinutes) > 0 &&
                <div className="qr-wait-estimate">
                    {t('Đơn mới dự kiến sau khi duyệt')} · ~{snapshot?.waitMinutes ?? menu.waitMinutes} {t('phút')}
                    {(snapshot?.fallback ?? menu.fallback) && <small className="d-block fw-normal qr-estimate-detail">{t('Ước tính theo hàng đợi và thời lượng mặc định')}</small>}
                </div>}
        </header>
        {message && !visitEnded && <p role="status" className="alert alert-info">{message}</p>}
        {opening && <section className="alert alert-info" role="status">
            <strong>{t('Chờ nhân viên duyệt mở bàn')} {opening.id && '#'+opening.id}</strong>
            <p>{opening.body.guestCount} {t('khách')} · {formatVnd(opening.body.expectedTotal)}</p>
            <ul>{opening.lines?.map(line=><li key={line}>{line}</li>)}</ul>
            {t('Đối chiếu mã yêu cầu với nhân viên. Bếp chỉ nhận món sau khi duyệt.')}
        </section>}
        {menu && !visitId && !opening && <section className="alert alert-info">
            <p>{t('Chọn món ngay. Nhân viên sẽ xác nhận và mở bàn trước khi chuyển món xuống bếp.')}</p>
            <div className="d-flex gap-2 align-items-end flex-wrap">
                <label>{t('Số khách cả bàn')}
                    <select className="form-select" value={guests} disabled={busy} onChange={event=>setGuests(event.target.value)}>
                        {Array.from({length:menu.table.capacity},(_,i)=><option key={i+1}>{i+1}</option>)}
                    </select>
                </label>
                <input className="form-control flex-fill w-auto" aria-label={t('Tên của bạn (tùy chọn)')} placeholder={t('Tên của bạn (tùy chọn)')} maxLength={40} disabled={busy} value={nickname} onChange={e=>setNickname(e.target.value)}/>
            </div>
        </section>}
        {visitEnded && <p role="status" className="alert alert-warning">
            {t("Lượt phục vụ đã kết thúc. Nếu chuyển bàn, hãy quét mã QR tại bàn mới.")}
            <button type="button" className="btn btn-link" onClick={() => location.reload()}>{t("Tải lại trang")}</button>
        </p>}
        {visitId && !opening && !visitEnded && snapshot?.approval?.status !== 'APPROVED' &&
            <p role="status" className="alert alert-info">
                {snapshot?.approval?.joinOnly
                    ? approvalStatus === 'PENDING'
                        ? t('Chờ thu ngân xác nhận tham gia. Đối chiếu mã yêu cầu') + ' #' + snapshot.approval.id
                        : t('Yêu cầu tham gia đã bị từ chối.')
                    : approvalStatus === 'PENDING'
                        ? t('Đơn đầu tiên đang chờ thu ngân xác nhận.')
                        : approvalStatus === 'REJECTED'
                            ? t('Thu ngân đã từ chối đơn vừa gửi. Bạn có thể chọn món và gửi lại.')
                            : t('Đơn đầu tiên sẽ được thu ngân xác nhận trước khi chuyển xuống bếp.')}
                {(!token || snapshot) && approvalStatus !== 'PENDING' && !pending && <><input className="form-control mt-2" maxLength={40} aria-label={t("Tên của bạn (tùy chọn)")} placeholder={t("Tên của bạn (tùy chọn)")} value={nickname} onChange={e=>setNickname(e.target.value)}/>
                    <button type="button" className="btn btn-outline-primary d-block mt-2" disabled={busy || !!requestBusy}
                    onClick={() => updateGroup('participate', {nickname})}>{t('Yêu cầu tham gia bàn')}</button></>}
                {requestMessage && <span className="d-block">{requestMessage}</span>}
            </p>}
        {token && !visitEnded && (
            <div className="qr-tabs" role="tablist" aria-label={t("Chế độ xem tại bàn")} onKeyDown={handleTabKey}>
                <button
                    type="button"
                    role="tab"
                    id="qr-tab-menu"
                    aria-selected={activeTab === 'menu'}
                    tabIndex={activeTab === 'menu' ? 0 : -1}
                    aria-controls="qr-panel-menu"
                    className={`qr-tab-btn${activeTab === 'menu' ? ' active' : ''}`}
                    onClick={() => setActiveTab('menu')}
                >
                    <UtensilsCrossed size={16} aria-hidden="true" />
                    <span>{t("Thực đơn")}</span>
                    {itemCount > 0 && <span className="qr-tab-badge">{itemCount}</span>}
                </button>
                <button
                    type="button"
                    role="tab"
                    id="qr-tab-orders"
                    aria-selected={activeTab === 'orders'}
                    tabIndex={activeTab === 'orders' ? 0 : -1}
                    aria-controls="qr-panel-orders"
                    className={`qr-tab-btn${activeTab === 'orders' ? ' active' : ''}`}
                    onClick={() => setActiveTab('orders')}
                >
                    <ReceiptText size={16} aria-hidden="true" />
                    <span>{t("Món đã gọi & Chia tiền")}</span>
                    {approvalStatus==='PENDING'&&<span className="qr-tab-badge">{t('Chờ duyệt')}</span>}
                    {snapshot?.orders?.length > 0 && (
                        <span className="qr-tab-badge">{snapshot.orders.length}</span>
                    )}
                </button>
            </div>
        )}
        {token && !visitEnded && <section
            id="qr-panel-orders"
            role="tabpanel"
            aria-labelledby="qr-tab-orders"
            hidden={activeTab !== 'orders'}
            className="card card-body mb-4"
        >
            <h2 id="table-orders" className="h5">{snapshot?.approval?.joinOnly && approvalStatus!=='APPROVED' ? t('Yêu cầu tham gia bàn') : approvalStatus==='PENDING'?(locale==='vi'?'Món bạn vừa gửi':'Your request'):t("Món cả bàn đã gọi")}</h2>
            {snapshotError && <p role="alert" className="alert alert-warning">
                {t("Chưa cập nhật được hóa đơn.")} <button type="button" className="btn btn-link p-0"
                    onClick={() => refreshSnapshot.current?.()}>{t("Thử lại")}</button>
            </p>}
            {snapshot === null && !snapshotError && <p className="mb-0 text-muted">{t("Đang tải món đã gọi…")}</p>}
            {snapshot?.approval?.joinOnly && approvalStatus==='PENDING' && <p>{t('Sau khi được duyệt, bạn có thể xem món, gọi thêm và chia tiền cùng bàn.')}</p>}
            {!snapshot?.approval?.joinOnly && approvalStatus==='PENDING'&&<div role="status" className="qr-waiting-order">
                <strong className="text-warning-emphasis">{t('Đơn đầu tiên đang chờ thu ngân xác nhận.')}</strong>
                <ul className="my-2">{snapshot.approval.items?.map(item=>
                    <li key={item.id}>{item.quantity} × {dishName(item.name??menu?.menu.find(m=>m.id===item.id)?.name,locale)||t('Món đã xóa')}
                        {item.note&&<small className="d-block text-break">{item.note}</small>}
                    </li>)}</ul>
                {snapshot.approval.totalPrice!=null&&<div className="d-flex justify-content-between border-top pt-2">
                    <span>{t('Tổng tạm tính')}</span><strong>{formatVnd(snapshot.approval.totalPrice)}</strong>
                </div>}
                <p className="small text-muted mb-0">{locale==='vi'?'Bạn có thể chia tiền sau khi thu ngân duyệt đơn.':'Split the bill after cashier approval.'}</p>
            </div>}
            {!snapshot?.approval?.joinOnly && approvalStatus==='REJECTED'&&<p role="status">{t('Thu ngân đã từ chối đơn vừa gửi. Bạn có thể chọn món và gửi lại.')}</p>}
            {!['PENDING','REJECTED'].includes(approvalStatus)&&snapshot?.orders.length === 0 && <p className="mb-0 text-muted">{approvalStatus==='APPROVED'?t('Bàn chưa gọi món.'):t('Chưa có quyền xem hóa đơn của bàn.')}</p>}
            {snapshot?.orders.map(order => <div key={order.id} className="border-top pt-2">
                <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
                    <strong>{t("Đơn #")}{order.id}</strong>
                    <span>{order.orderStatus === 'COMPLETED' ? t('Sẵn sàng phục vụ') : t(orderLabels[order.orderStatus]) || order.orderStatus}
                        {order.waitMinutes != null && (order.waitMinutes ? ' · ~'+order.waitMinutes+' '+t('phút') : ' · '+t('Quá thời gian dự kiến'))}</span>
                </div>
                <ul>{order.items.map(item => <li key={item.id}>{item.quantity} × {dishName(item.menu?.name, locale) || t('Món đã xóa')}{item.note && <small className="d-block text-break">{item.note}</small>}</li>)}</ul>
            </div>)}
            {snapshot?.approval?.status === 'APPROVED' && <>
                <TableMembers ledger={snapshot.ledger} />
                <PayerTotals totals={snapshot.payerTotals} />
                <dl className="border-top pt-3 mb-3">
                    <div className="d-flex justify-content-between"><dt>{t("Tổng tạm tính")}</dt><dd>{formatVnd(snapshot.bill.total)}</dd></div>
                    <div className="d-flex justify-content-between"><dt>{t("Đã thanh toán")}</dt><dd>{formatVnd(snapshot.bill.paid)}</dd></div>
                    <div className="d-flex justify-content-between"><dt>{t("Còn phải trả")}</dt><dd>{formatVnd(snapshot.bill.due)}</dd></div>
                </dl>
                <div className="d-flex flex-wrap gap-2">
                    {Object.entries(serviceLabels).map(([kind, label]) => {
                        const pendingReq = snapshot.pendingRequests.includes(kind);
                        return <button key={kind} type="button" className="btn btn-outline-primary"
                            disabled={Boolean(requestBusy) || pendingReq} onClick={() => requestService(kind)}>
                            {pendingReq ? t(label) + t(' · Đang chờ') : requestBusy === kind ? t('Đang gửi…') : t(label)}
                        </button>;
                    })}
                </div>
                {snapshot.bill.due > 0 && <div hidden={snapshotError}>
                    <TableBillSplit key={snapshot.revision} bill={snapshot.bill} lines={lines} members={snapshot.ledger?.rows} shared={snapshot.split}
                        busy={!!requestBusy} onShare={plan => updateGroup('split', {revision:snapshot.revision, plan})} />
                </div>}
                {requestMessage && <p role="status" className="alert alert-info py-2 px-3 mt-3 mb-0 small">{requestMessage}</p>}
            </>}
        </section>}
        {!opening && !visitEnded && <div
            id="qr-panel-menu"
            role={token ? 'tabpanel' : undefined}
            aria-labelledby={token ? 'qr-tab-menu' : undefined}
            hidden={Boolean(token) && activeTab !== 'menu'}
        >
        {menu && !cartOnly && <div className="qr-menu-tools"><h2 className="qr-section-title">{t("Thực đơn hôm nay")}</h2><div className="qr-search"><Search size={20} aria-hidden="true" />
            <input type="search" aria-label={t("Tìm món")} placeholder={t("Tìm món ăn, đồ uống")} className="form-control" name="menu-search" autoComplete="off"
                value={search} onChange={event => setSearch(event.target.value)} /></div><div className="qr-categories">
            {[['', t('Tất cả')], ['DoAn', t('Đồ ăn')], ['DoUong', t('Đồ uống')]].map(([value, label]) =>
                <button key={value} type="button" aria-pressed={category === value}
                    className={'btn rounded-pill ' + (category === value ? 'btn-dark' : 'btn-outline-secondary')}
                    onClick={() => setCategory(value)}>{label}</button>)}
        </div></div>}
        <form onSubmit={send} className={bottomNotice ? 'has-bottom-notice' : ''}>
            {cartOnly && <h2 className="qr-section-title">{t('Giỏ hàng của bạn')}</h2>}
            {menu && !visibleItems.length && <p className="qr-empty" role="status">{cartOnly ? t('Giỏ hàng trống.') : t('Không tìm thấy món phù hợp.')}</p>}
            <div className="qr-dish-grid">
            {visibleItems.map(item => <article className={`qr-dish${quantities[item.id] > 0 ? ' is-selected' : ''}`} key={item.id}>
                <div className="qr-dish-photo">
                    <img
                        src={item.image ? new URL(item.image, apiBase).href : FALLBACK_FOOD_IMAGE}
                        alt="" width={112} height={112} loading="lazy" decoding="async"
                        className="rounded object-fit-cover flex-shrink-0"
                        onError={handleImageError}
                    />
                </div>
                <div className="qr-dish-info"><h3>{dishName(item.name, locale)}</h3><div className="qr-price">{item.soldOut ? t('Có món không tồn tại hoặc đã hết hàng.') : formatVnd(unitPrice(item))}</div></div>
                <div className="stepper14 qr-quantity">
                    <button type="button" aria-label={t('Giảm ') + dishName(item.name, locale)}
                        disabled={busy || !!pending || !quantities[item.id]}
                        onClick={() => setQuantities(old => ({ ...old, [item.id]: Math.max(0, old[item.id] - 1) }))}>−</button>
                    <input type="number" inputMode="numeric"
                    aria-label={t('Số lượng ') + dishName(item.name, locale)} name={'quantity-' + item.id} autoComplete="off" min="0" max="99" step="1"
                    value={quantities[item.id] ?? 0} disabled={visitEnded || busy || Boolean(pending) || item.soldOut}
                    onChange={event => setQuantities(previous => ({ ...previous, [item.id]: Number(event.target.value) }))} />
                    <button type="button" aria-label={t('Thêm ') + dishName(item.name, locale)}
                        disabled={busy || item.soldOut || !!pending || quantities[item.id] >= 99}
                        onClick={() => setQuantities(old => ({ ...old, [item.id]: Math.min(99, (old[item.id] || 0) + 1) }))}>+</button>
                </div>
                {quantities[item.id] > 0 && <fieldset className="qr-dish-options" disabled={busy || Boolean(pending) || item.soldOut}>
                    <legend className="visually-hidden">{dishName(item.name, locale)}</legend>
                    <div className="d-flex flex-wrap gap-3">
                        {item.options?.large > 0 && <label className="py-2">
                            <input type="checkbox" className="form-check-input me-2" checked={!!choices[item.id]?.large}
                                onChange={e => changeChoice(item.id, 'large', e.target.checked)} />
                            {t('Cỡ lớn')} (+{formatVnd(item.options.large)})
                        </label>}
                        {item.options?.toppings.map(extra => <label key={extra.code} className="py-2">
                            <input type="checkbox" className="form-check-input me-2" checked={choices[item.id]?.topping === extra.code}
                                onChange={e => changeChoice(item.id, 'topping', e.target.checked && extra.code)} />
                            {t(extra.name)} (+{formatVnd(extra.price)})
                        </label>)}
                    </div>
                    {quantities[item.id] > 1 && <small>{t('Tùy chọn áp dụng cho tất cả phần món này.')}</small>}
                    <input className="form-control w-100" type="text"
                    aria-label={t('Ghi chú ') + dishName(item.name, locale)} name={'note-' + item.id} autoComplete="off" placeholder={t("Ghi chú món, ví dụ ít cay")}
                    maxLength={160} disabled={busy || Boolean(pending) || item.soldOut} value={notes[item.id] ?? ''}
                    onChange={event => {
                        const value = event.target.value;
                        setNotes(old => ({ ...old, [item.id]: value }));
                    }} />
                    <details className="mt-2" open={choices[item.id]?.allergy ? true : undefined}>
                        <summary className="fw-semibold text-danger">{t('Dị ứng thực phẩm')}</summary>
                        <label className="w-100 small">{t('Hãy báo trực tiếp cho nhân viên nếu bạn có dị ứng.')}
                            <input className="form-control" name={'allergy-' + item.id} autoComplete="off" maxLength={60} placeholder={t('Ví dụ: đậu phộng')}
                                value={choices[item.id]?.allergy || ''}
                                onChange={e => changeChoice(item.id, 'allergy', e.target.value)} />
                        </label>
                    </details>
                    {noteTooLong(item) && <div role="alert" className="text-danger">
                        {t('Ghi chú và tùy chọn vượt quá 160 ký tự.')}
                    </div>}
                </fieldset>}
            </article>)}</div>
            <div className="fixed-bottom qr-bottom-dock mx-auto">
                {bottomNotice && (
                    <div
                        role={bottomNotice.type === 'error' ? 'alert' : 'status'}
                        className={`qr-bottom-notice qr-bottom-notice-${bottomNotice.type}`}
                    >
                        <div className="qr-bottom-notice-content">
                            {bottomNotice.type === 'error'
                                ? <AlertCircle size={18} aria-hidden="true" />
                                : <CheckCircle2 size={18} aria-hidden="true" />}
                            <span>{bottomNotice.text}</span>
                        </div>
                        <div className="qr-bottom-notice-actions">
                            {bottomNotice.type === 'success' && (
                                <button
                                    type="button"
                                    className="qr-notice-link"
                                    onClick={() => {
                                        setActiveTab('orders');
                                        setBottomNotice(null);
                                    }}
                                >
                                    {t("Xem đơn đã gọi")}
                                </button>
                            )}
                            <button
                                type="button"
                                className="qr-notice-close"
                                aria-label={t("Đóng thông báo")}
                                onClick={() => setBottomNotice(null)}
                            >
                                <X size={16} aria-hidden="true" />
                            </button>
                        </div>
                    </div>
                )}
                <div className="qr-bottom-bar">
                    <button type="button" className="btn qr-cart-button" aria-pressed={cartOnly} onClick={event => {
                        setCartOnly(!cartOnly);
                        event.currentTarget.form.scrollIntoView();
                    }}><ShoppingBag size={20} aria-hidden="true" /><span>{cartOnly ? t('Thực đơn') : t('Giỏ (') + itemCount + ')'}</span></button>
                    <div className="qr-total" aria-live="polite"><span>{t('Tạm tính')}</span><strong>{formatVnd(total)}</strong></div>
                    <button className="btn btn-primary" disabled={soldOutSelection || invalidNote || busy || !!requestBusy || snapshot?.approval?.status === 'PENDING' || visitEnded || !menu || (!pending && !cartItems.length)}>
                        {busy ? t('Đang gửi…') : snapshot?.approval?.status === 'PENDING' ? t('Chờ duyệt') : pending ? t('Gửi lại') : visitId ? t('Gửi món') : t('Gửi yêu cầu mở bàn')}
                    </button>
                </div>
            </div>
        </form>
        </div>}
    </main>;
}
