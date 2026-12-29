import { guides } from './kitchenGuides';
import { Modal, Form } from 'react-bootstrap';
import LanguageSwitch from '../components/LanguageSwitch';
import { t, useLocale } from '../locale';
import { useState, useEffect, useCallback, useRef } from 'react';
import { Container, Row, Col, Card, Button } from 'react-bootstrap';
import axios from 'axios';
import { toast } from 'react-toastify';
import { createAuthenticatedSocket } from '../utils/authenticatedSocket';
import { Link, useNavigate } from 'react-router-dom';
import { ScanFace } from 'lucide-react';

// Import file CSS tùy chỉnh
import { useClock, minutesSince } from '../utils/useClock';
import MyNavbar from '../components/MyNavbar';
import './KitchenPage.css';

const KitchenPage = ({ role }) => {
    const vi = useLocale()==='vi';
    const [guide,setGuide]=useState(null);
    const [guideMenus,setGuideMenus]=useState([]);
    const [selected,select]=useState(null);
    const [guideError,setGuideError]=useState(false);
    const instruction = guide && Object.hasOwn(guides,guide.name) && guides[guide.name];
    const guideTitle=vi?'Sổ tay bếp':'Kitchen guide';
    useEffect(()=>{
        if (!selected) return;
        const controller=new AbortController();
        const config={signal:controller.signal,headers:{Authorization:'Bearer '+localStorage.getItem('token')}};
        const api=import.meta.env.VITE_API_URL+'/api/';
        const fail=()=>{ if(!controller.signal.aborted) setGuideError(true); };
        if(!selected.id) {
            axios.get(api+'menu',config).then(({data})=>setGuideMenus(data)).catch(fail);
        } else {
            axios.get(api+'orders/kitchen/guide/'+selected.id,config)
                .then(({data})=>{if(!controller.signal.aborted)setGuide(data);}).catch(fail);
        }
        return ()=>controller.abort();
    },[selected]);
    function showGuide(item) {
        setGuide(null);setGuideError(false);select(item);
    }
    const [orders, setOrders] = useState([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [updating, setUpdating] = useState([]);
    const request = useRef(null);
    const navigate = useNavigate();

    const fetchOrders = useCallback(async () => {
        request.current?.abort();
        const controller = new AbortController();
        request.current = controller;
        try {
            const token = localStorage.getItem('token');
            const { data } = await axios.get(import.meta.env.VITE_API_URL + '/api/orders/kitchen', {
                headers: { Authorization: 'Bearer ' + token }, signal: controller.signal, timeout: 10000
            });
            if (controller.signal.aborted) return;
            setOrders(data.sort((a, b) => Number(b.orderStatus === 'COOKING') - Number(a.orderStatus === 'COOKING')));
            setLoadError('');
        } catch (err) {
            if (!controller.signal.aborted) setLoadError(err.response?.data?.message || 'Không tải được danh sách đơn bếp.');
        } finally {
            if (request.current === controller) request.current = null;
            if (!controller.signal.aborted) setLoading(false);
        }
    }, []);

    const updateStatus = async (id, status) => {
        setUpdating(current => [...current, id]);
        try {
            const token = localStorage.getItem('token');
            await axios.put(import.meta.env.VITE_API_URL + '/api/orders/' + id, { orderStatus: status }, {
                headers: { Authorization: 'Bearer ' + token }
            });
            toast.success(status === 'COMPLETED' ? t('Đã hoàn tất chế biến.') : t('Đã bắt đầu nấu.'));
            await fetchOrders();
        } catch (err) {
            toast.error(err.response?.data?.message || t('Không thể cập nhật đơn.'));
            if (err.response?.status === 409) await fetchOrders();
        } finally {
            setUpdating(current => current.filter(key => key !== id));
        }
    };

    useEffect(() => {
        let attached = true;
        queueMicrotask(() => { if (attached) void fetchOrders(); });

        const socket = createAuthenticatedSocket();
        let timer;
        const schedule = () => {
            if (!attached || timer) return;
            timer = setTimeout(() => {
                timer = null;
                if (request.current) schedule();
                else void fetchOrders();
            }, 200);
        };
        socket.on('connect', schedule);
        socket.on('new_order', schedule);
        socket.on('force_refetch_orders', schedule);
        socket.on('order_updated', schedule);
        let ticks = 0;
        const poll = setInterval(() => {
            if (!document.hidden && navigator.onLine && (!socket.connected || ++ticks % 4 === 0)) schedule();
        }, 15000);
        window.addEventListener('online', schedule);
        socket.connect();
        return () => {
            attached = false;
            clearInterval(poll);
            clearTimeout(timer);
            window.removeEventListener('online', schedule);
            socket.disconnect();
            request.current?.abort();
        };
    }, [fetchOrders]);

    const handleLogout = () => {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        navigate('/login');
    };

    const now = useClock();
    const lateMinutes = 20;
    const isLate = order => minutesSince(now, order.queuedAt ?? order.createdAt) >= lateMinutes;
    const cookingCount = orders.filter(order => order.orderStatus === 'COOKING').length;

    return (
        <div className="kitchen-layout">
            {role === 'ADMIN' && <MyNavbar />}
            <Container fluid as="main" className="kitchen-content">
                <header className="kitchen-heading">
                    {role === 'CHEF' && <LanguageSwitch />}
                <h1>{t("Màn hình bếp")}</h1>
                    <Button variant="outline-primary" onClick={()=>showGuide({})}>{guideTitle}</Button>
                    {role === 'CHEF' && (
                        <div className="d-flex align-items-center gap-2">
                            <Link to="/checkin" className="btn btn-outline-primary btn-sm d-inline-flex align-items-center gap-2" style={{ minHeight: 44 }}>
                                <ScanFace size={16} aria-hidden="true" /><span>{t("Chấm công")}</span>
                            </Link>
                            <Button variant="outline-secondary" size="sm" onClick={handleLogout} style={{ minHeight: 44 }}>{t("Đăng xuất")}</Button>
                        </div>
                    )}
                </header>

                <section className="kitchen-totals" aria-label={t("Tiến độ bếp")}>
                    <div className="kitchen-total">
                        <span>{t("Đang chờ")}</span>
                        <strong>{orders.length - cookingCount}</strong>
                    </div>
                    <div className="kitchen-total kitchen-total-cooking">
                        <span>{t("Đang nấu")}</span>
                        <strong>{cookingCount}</strong>
                    </div>
                    <div className="kitchen-total late-count">
                        <span>{t("Từ")} {lateMinutes} {t("phút")}</span><strong>{orders.filter(isLate).length}</strong>
                    </div>
                </section>

                {loadError && (
                    <div className="kitchen-empty" role="alert">
                        <p>{t(loadError)}</p>
                        <Button variant="outline-secondary" size="sm" onClick={fetchOrders}>{t("Thử lại")}</Button>
                    </div>
                )}
                {loading ? (
                    <p className="kitchen-empty" role="status">{t("Đang tải đơn bếp…")}</p>
                 ) : !loadError && orders.length === 0 ? (
                    <section className="kitchen-empty">
                        <h2>{t("Chưa có đơn cần nấu")}</h2>
                        <p>{t("Đơn mới sẽ xuất hiện tại đây.")}</p>
                    </section>
                ) : (
                    <Row className="g-3 g-xl-4">
                        {orders.map(order => {
                            const isCooking = order.orderStatus === 'COOKING';
                            return (
                                <Col key={order.id} sm={6} lg={4} xxl={3}>
                                    <Card as="article" className={`kitchen-ticket h-100 ${isLate(order) ? 'late-ticket' : ''} ${isCooking ? 'kitchen-ticket-cooking' : ''}`}>
                                        <Card.Header className="kitchen-ticket-header">
                                            <div>
                                                <h2>{t("Đơn #")}{order.id}</h2>
                                                {order.isAdditional && <span className="badge text-bg-warning">{t("Gọi thêm")}</span>}
                                                <div className="kitchen-ticket-table">
                                                    {order.table ? order.table.name : t('Chưa chọn bàn')}
                                                </div>
                                            </div>
                                            <div className="kitchen-ticket-meta">
                                                <span className="kitchen-ticket-state">{isCooking ? t('Đang nấu') : t('Đang chờ')}</span>
                                                <strong className="ticket-age">
                                                    {isLate(order) ? t('Chờ lâu · ') : ''}{minutesSince(now, order.queuedAt ?? order.createdAt)} {t("phút")}
                                                </strong>
                                                <small>{order.waitMinutes ? t('Còn khoảng')+' '+order.waitMinutes+' '+t('phút') : t('Quá thời gian dự kiến')}</small>
                                                <time dateTime={order.createdAt} title={new Date(order.createdAt).toLocaleString('vi-VN')}>
                                                    {new Date(order.createdAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' })}
                                                </time>
                                            </div>
                                        </Card.Header>
                                        <Card.Body className="kitchen-ticket-body">
                                            <ul className="kitchen-items">
                                                {order.items.map(item => (
                                                    <li key={item.id}>
                                                        <span>{item.menu.name}
                                                            <button type="button" className="btn btn-link btn-sm d-block px-0" onClick={()=>showGuide({...item.menu,note:item.note})}>{guideTitle}</button>
                                                            {item.note && <small className={item.note.startsWith('DỊ ỨNG:') ? 'd-block text-break alert alert-danger fw-bold p-2 my-1' : 'd-block text-break fw-bold'}>{item.note.replace(/^DỊ ỨNG:/, t('DỊ ỨNG') + ':')}</small>}
                                                        </span>
                                                        <strong>×{item.quantity}</strong>
                                                    </li>
                                                ))}
                                            </ul>
                                            {order.reservation?.note && <p className="kitchen-note"><strong>{t("Ghi chú")}</strong> {order.reservation.note}</p>}
                                            <div className={`kitchen-payment ${order.paymentStatus === 'PAID' ? 'kitchen-payment-paid' : ''}`}>
                                                {order.paymentStatus === 'PAID' ? t('Đã thanh toán') : t('Chưa thanh toán')}
                                            </div>
                                        </Card.Body>
                                        <Card.Footer className="kitchen-ticket-footer">
                                            <Button
                                                variant="kitchen"
                                                className={`kitchen-action ${isCooking ? 'kitchen-action-cooking' : ''}`}
                                                disabled={updating.includes(order.id)}
                                                onClick={() => updateStatus(order.id, isCooking ? 'COMPLETED' : 'COOKING')}
                                            >
                                                {updating.includes(order.id) ? t('Đang lưu…') : isCooking ? t('Hoàn tất') : t('Bắt đầu nấu')}
                                            </Button>
                                        </Card.Footer>
                                    </Card>
                                </Col>
                            );
                        })}
                    </Row>
                )}
            </Container>
            <Modal centered scrollable show={!!selected} onHide={()=>showGuide(null)}>
                <Modal.Header closeButton><Modal.Title>{guideTitle}</Modal.Title></Modal.Header>
                <Modal.Body>
                    {selected&&!selected.id&&<Form.Select aria-label={guideTitle} value="" onChange={e=>showGuide({id:Number(e.target.value),browse:true})}>
                        <option value="" disabled>{vi?'Chọn món':'Choose a dish'}</option>
                        {guideMenus.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
                    </Form.Select>}
                    {selected?.browse&&<Button className="mb-2" size="sm" variant="outline-secondary" onClick={()=>showGuide({})}>{vi?'Chọn món khác':'Change dish'}</Button>}
                    {selected?.note&&<div className="alert alert-warning text-break">{selected.note}</div>}
                    {guideError?<div role="alert">{vi?'Không tải được công thức.':'Guide unavailable.'}</div>:selected?.id&&!guide?<p>{t('Đang tải')}</p>:guide&&<>
                        <h4>{guide.name}</h4>
                        {instruction?<><p>{vi?'Sơ chế ~':'Prep ~'}{instruction[0]} min · {vi?'Chế biến ~':'Cook ~'}{instruction[1]} min</p>
                            <ol>{instruction[vi?2:3].split('. ').map(step=><li className="mb-1" key={step}>{step}</li>)}</ol>
                        </>:<p>{vi?'Chưa có hướng dẫn.':'No instructions yet.'}</p>}
                        <small>{vi?'Kiểm tra ghi chú dị ứng và thành phần của nước dùng, sốt trước khi làm món.':'Check allergy notes and the contents of sauces and stocks before preparing.'}</small>
                        {Object.entries({base:vi?'Một phần':'One portion',large:vi?'Thêm cho cỡ lớn':'Extra for large',egg:vi?'Thêm trứng':'Extra egg',pearls:vi?'Thêm trân châu':'Extra pearls'}).map(([code,label])=>{
                            const lines=guide.recipe.filter(r=>r.variant===code);
                            return lines.length>0&&<section key={code}><h6 className="mt-3">{label}</h6>
                                {lines.map(r=><div key={r.ingredient.name} className="d-flex justify-content-between border-bottom py-1">
                                    <span>{r.ingredient.name}</span><strong>{r.amount} {r.ingredient.unit}</strong></div>)}
                            </section>;
                        })}
                        {!guide.recipe.length&&<p>{vi?'Chưa có định lượng.':'No quantities yet.'}</p>}
                    </>}
                </Modal.Body>
            </Modal>
        </div>
    );
};

export default KitchenPage;
