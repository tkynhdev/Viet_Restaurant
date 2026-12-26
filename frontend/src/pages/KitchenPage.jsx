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
    useLocale();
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
    const isLate = order => minutesSince(now, order.createdAt) >= lateMinutes;
    const cookingCount = orders.filter(order => order.orderStatus === 'COOKING').length;

    return (
        <div className="kitchen-layout">
            {role === 'ADMIN' && <MyNavbar />}
            <Container fluid as="main" className="kitchen-content">
                <header className="kitchen-heading">
                    {role === 'CHEF' && <LanguageSwitch />}
                <h1>{t("Màn hình bếp")}</h1>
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
                                                    {isLate(order) ? t('Chờ lâu · ') : ''}{minutesSince(now, order.createdAt)} {t("phút")}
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
        </div>
    );
};

export default KitchenPage;
