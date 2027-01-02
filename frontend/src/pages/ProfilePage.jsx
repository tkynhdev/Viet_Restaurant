import { getCurrentUser } from '../utils/savedState';
import { dishName } from '../dishes';
import { MemberCard } from './MembersPage';
import { t, useLocale } from '../locale';
import LanguageSwitch from '../components/LanguageSwitch';
import BankTransfer from '../components/BankTransfer';
import { canShowBankTransfer } from '../utils/bankTransfer';
import { useState, useEffect, useCallback, useRef } from 'react';
import { Container, Table, Badge, Card, Row, Col, Tab, Tabs, Button, Modal, Form } from 'react-bootstrap';
import axios from 'axios';
import { toast } from 'react-toastify';
import { useNavigate } from 'react-router-dom';
import { createAuthenticatedSocket } from '../utils/authenticatedSocket';
import { checkoutKey, readCheckout, requestVnpayUrl, momoRecipient } from '../utils/checkoutPayment';
import { ArrowLeft, CalendarX, CheckCheck, CheckCircle2, Flame, KeyRound, Users } from 'lucide-react';
import { summarizeBookingStatus, summarizeOrderStatus } from '../utils/profileStatus';
import './ProfilePage.css';

const STATUS_ICONS = {
    check: CheckCircle2,
    'check-double': CheckCheck,
    flame: Flame
};

const ProfilePage = () => {
    const locale = useLocale();
    const [myBookings, setMyBookings] = useState([]);
    const [myOrders, setMyOrders] = useState([]);
    const [waitingVnpay, setWaitingVnpay] = useState(null);
    const [bankOrderId, setBankOrderId] = useState(null);
    const bankOrder = myOrders.find(order => order.id === bankOrderId && canShowBankTransfer(order));
    const [showMomo, setShowMomo] = useState(null);
    const historyRequest = useRef(0);
    const lastStatuses = useRef(null);
    const [historyReady, setHistoryReady] = useState(false);
    const [historyError, setHistoryError] = useState('');
    const navigate = useNavigate();
    const user = (getCurrentUser() ?? {});
    const userId = user?.id;

    const [review, setReview] = useState(null);
    const [savingReview, setSavingReview] = useState(false);
    const reviewApi = import.meta.env.VITE_API_URL + '/api/reviews';
    const reviewAuth = () => ({ headers: { Authorization: 'Bearer ' + localStorage.getItem('token') } });

    const openReview = async menu => {
        try {
            const { data } = await axios.get(reviewApi + '/mine', reviewAuth());
            const previous = data.find(item => item.menuId === menu.id);
            setReview({ menu, rating: previous?.rating ?? 5, comment: previous?.comment ?? '' });
        } catch (err) { toast.error(t(err.response?.data?.message) || t('Không tải được đánh giá.')); }
    };

    const saveReview = async event => {
        event.preventDefault();
        setSavingReview(true);
        try {
            await axios.put(reviewApi + '/' + review.menu.id, { rating: review.rating, comment: review.comment }, reviewAuth());
            setReview(null);
            toast.success(t('Đã lưu đánh giá.'));
        } catch (err) {
            toast.error(t(err.response?.data?.message) || t('Không lưu được đánh giá.'));
        } finally { setSavingReview(false); }
    };

    // State cho Modal đổi mật khẩu
    const [showChangePasswordModal, setShowChangePasswordModal] = useState(false);
    const [passwordData, setPasswordData] = useState({
        oldPassword: '', newPassword: '', confirmPassword: ''
    });

    const fetchData = useCallback(async () => {
        const request = ++historyRequest.current;
        setHistoryError('');
        try {
            const token = localStorage.getItem('token');
            if (!token) return navigate('/login');
            const config = { timeout: 12000, headers: { Authorization: `Bearer ${token}` } };
            const [bookings, orders] = await Promise.all([
                axios.get(`${import.meta.env.VITE_API_URL}/api/reservations/mine`, config),
                axios.get(`${import.meta.env.VITE_API_URL}/api/orders/mine`, config)
            ]);
            if (request !== historyRequest.current) return;
            setHistoryReady(true);
            const previous = lastStatuses.current;
            const next = new Map();
            for (const order of orders.data) {
                const state = order.orderStatus + ':' + order.paymentStatus + ':' + order.payments?.length;
                next.set(order.id, state);
                if (previous?.has(order.id) && previous.get(order.id) !== state) {
                    const labels = summarizeOrderStatus(order).map(b => t(b.label));
                    toast.info(t('Đơn hàng') + ' #' + order.id + ' · ' + labels.join(' · '));
                }
            }
            for (const booking of bookings.data) {
                const key = 'booking:' + booking.id;
                next.set(key, booking.status);
                if (previous?.has(key) && previous.get(key) !== booking.status)
                    toast.info(t('Đặt bàn') + ' #' + booking.id + ' · ' + t(summarizeBookingStatus(booking.status).label));
            }
            lastStatuses.current = next;
            setMyBookings(bookings.data);
            setMyOrders(orders.data);
            setShowMomo(previous => previous && (orders.data.find(order => order.id === previous.id &&
                !order.tableVisitId && order.paymentMethod === 'MOMO' && order.paymentStatus === 'UNPAID' && order.orderStatus !== 'FAILED') || null));
            setHistoryError('');
            const pending = readCheckout();
            if (pending && orders.data.some(order => order.id === pending.id &&
                (order.paymentStatus === 'PAID' || order.orderStatus === 'FAILED'))) {
                sessionStorage.removeItem(checkoutKey());
            }
        } catch (err) {
            if (request !== historyRequest.current) return;
            setHistoryReady(false);
            setBankOrderId(null);
            setShowMomo(null);
            if ([401, 403].includes(err.response?.status)) {
                localStorage.removeItem('token');
                localStorage.removeItem('user');
                navigate('/login', { replace: true, state: { from: '/profile' } });
                return;
            }
            setHistoryError(t('Không tải được lịch sử đơn hàng và đặt bàn.'));
        }
    }, [navigate]);

    const invalidateHistory = useCallback(() => { ++historyRequest.current; }, []);

    useEffect(() => {
        let active = true;
        queueMicrotask(() => { if (active) void fetchData(); });

        if (userId) {
            const socket = createAuthenticatedSocket();
            let timer;
            let lastEvent = 0;
            const handleUpdate = () => {
                lastEvent = Date.now();
                clearTimeout(timer);
                timer = setTimeout(() => {
                    if (active && navigator.onLine && !document.hidden) void fetchData();
                }, 100);
            };
            socket.on('order_status_updated', handleUpdate);
            socket.on('reservation_status_updated', handleUpdate);

            const refresh = handleUpdate;
            socket.on('connect', refresh);
            let ticks = 0;
            const fallback = setInterval(() => {
                ticks++;
                if ((!socket.connected || ticks % 2 === 0) && Date.now() - lastEvent > 5000) refresh();
            }, 15000);
            window.addEventListener('online', refresh);
            document.addEventListener('visibilitychange', refresh);
            socket.connect();
            return () => {
                active = false;
                invalidateHistory();
                clearTimeout(timer);
                clearInterval(fallback);
                window.removeEventListener('online', refresh);
                document.removeEventListener('visibilitychange', refresh);
                socket.off('connect', refresh);
                socket.off('order_status_updated', handleUpdate);
                socket.off('reservation_status_updated', handleUpdate);
                socket.disconnect();
            };
        }
        return () => { active = false; };
    }, [userId, fetchData, invalidateHistory]);

    const retryVnpay = async order => {
        setWaitingVnpay(order.id);
        try {
            window.location.assign(await requestVnpayUrl(order));
        } catch (err) {
            toast.error(t(err.response?.data?.message) || t('Không mở được VNPAY. Vui lòng thử lại.'));
        } finally {
            setWaitingVnpay(null);
        }
    };

    const handleChangePassword = async (e) => {
        e.preventDefault();
        if (passwordData.newPassword !== passwordData.confirmPassword) {
            return toast.error(t('Mật khẩu mới không khớp!'));
        }
        try {
            const token = localStorage.getItem('token');
            await axios.post(`${import.meta.env.VITE_API_URL}/api/auth/change-password`,
                { oldPassword: passwordData.oldPassword, newPassword: passwordData.newPassword },
                { headers: { Authorization: `Bearer ${token}` } }
            );
            toast.success(t('Đổi mật khẩu thành công!'));
            setShowChangePasswordModal(false);
            setPasswordData({ oldPassword: '', newPassword: '', confirmPassword: '' });
            localStorage.removeItem('token');
            localStorage.removeItem('user');
            navigate('/login',{replace:true,state:{from:'/profile'}});
        } catch (err) {
            toast.error(t(err.response?.data?.message) || t('Có lỗi xảy ra'));
        }
    };

    const handleInputChange = (e) => {
        setPasswordData({ ...passwordData, [e.target.name]: e.target.value });
    };

    return (
        <div className="profile-page-wrapper">
            {review && <Modal show onHide={() => !savingReview && setReview(null)}>
                <Form onSubmit={saveReview}>
                    <Modal.Header closeButton={!savingReview}><Modal.Title>{t("Đánh giá")} {dishName(review.menu.name, locale)}</Modal.Title></Modal.Header>
                    <Modal.Body>
                        <Form.Group controlId="review-rating"><Form.Label>{t("Điểm")}</Form.Label>
                            <Form.Select value={review.rating} onChange={e => setReview({ ...review, rating: Number(e.target.value) })}>
                                {[5, 4, 3, 2, 1].map(value => <option key={value} value={value}>{value} sao</option>)}
                            </Form.Select></Form.Group>
                        <Form.Group controlId="review-comment" className="mt-3"><Form.Label>{t("Nhận xét")}</Form.Label>
                            <Form.Control as="textarea" maxLength={500} value={review.comment} onChange={e => setReview({ ...review, comment: e.target.value })} />
                        </Form.Group>
                    </Modal.Body>
                    <Modal.Footer><Button type="submit" disabled={savingReview}>{t("Lưu đánh giá")}</Button></Modal.Footer>
                </Form>
            </Modal>}
            {bankOrder && <Modal show centered onHide={() => setBankOrderId(null)}>
                <Modal.Header closeButton><Modal.Title>{t("VietQR · Đơn #")}{bankOrder.id}</Modal.Title></Modal.Header>
                <Modal.Body><BankTransfer key={bankOrder.id} order={bankOrder} /></Modal.Body>
            </Modal>}
            {showMomo && <Modal show onHide={() => setShowMomo(null)}>
                <Modal.Header closeButton><Modal.Title>{t("Thanh toán MoMo · Đơn #")}{showMomo.id}</Modal.Title></Modal.Header>
                <Modal.Body>
                    <p>{t("Số nhận")} <strong>{momoRecipient}</strong></p>
                    <p>{t("Số tiền")} <strong>{showMomo.totalPrice.toLocaleString('vi-VN')} ₫</strong></p>
                    <p>{t("Nội dung")} <strong>ORDER {showMomo.id}</strong></p>
                    <p className="mb-0">{t("Nhà hàng sẽ xác nhận sau khi nhận tiền.")}</p>
                </Modal.Body>
            </Modal>}
            {/* Header */}
            <div className="profile-header">
                <Container className="d-flex justify-content-between align-items-center">
                    <LanguageSwitch /><div><small>{import.meta.env.CULINARY_LOCAL ? 'Culinary Delights' : 'VIET RESTAURANT'}</small><h1 className="profile-title">{t("Hồ sơ của tôi")}</h1></div>
                    <button className="btn-back-home" onClick={() => navigate('/')}>
                        <ArrowLeft size={16} aria-hidden="true" /><span>{t("Về trang chủ")}</span>
                    </button>
                </Container>
            </div>

            <Container className="profile-content">
                <Row className="g-4">
                    {/* Cột trái: Thông tin user & Nút Đổi mật khẩu */}
                    <Col lg={3}>
                        <Card id="membership" className="user-info-card">
                            <Card.Body className="text-center">
                                <div className="user-avatar">
                                    <span>{user.username ? user.username.charAt(0).toUpperCase() : 'U'}</span>
                                </div>
                                <h5 className="user-name">{user.username}</h5>
                                <p className="user-email">{user.email || t('Chưa liên kết email')}</p>
                                <span className={`user-role-badge role-${user.role?.toLowerCase()}`}>
                                    {{ CUSTOMER: t('Khách hàng'), STAFF: t('Nhân viên'), CASHIER: t('Thu ngân'), ADMIN: t('Quản trị viên'), CHEF: t('Đầu bếp') }[user.role] || user.role}
                                </span>

                                {user.role==='CUSTOMER'&&<MemberCard history={myOrders
                                    .filter(o => o.orderStatus === 'COMPLETED' && o.paymentStatus === 'PAID')
                                    .map(o => [o.id,o.totalPrice,...(o.payments || []).map(p => p.status)].join(':')).join('|')}/>}
                                <div className="user-actions">
                                    {import.meta.env.CULINARY_LOCAL && <Button variant="outline-secondary" onClick={()=>{
                                        localStorage.removeItem('token');
                                        localStorage.removeItem('user');
                                        window.location.replace('/');
                                    }}>{t('Đăng xuất')}</Button>}
                                    <Button className="btn-change-pass" onClick={() => setShowChangePasswordModal(true)}>
                                        <KeyRound size={16} aria-hidden="true" /><span>{t("Đổi mật khẩu")}</span>
                                    </Button>
                                </div>
                            </Card.Body>
                        </Card>
                    </Col>

                    {/* Cột phải: Lịch sử */}
                    <Col lg={9}>
                        <div className="profile-shortcuts">
                            <a href={import.meta.env.CULINARY_LOCAL ? "/thuc-don.html" : "/#menu"}>{t("Xem thực đơn")} <span aria-hidden="true">→</span></a>
                            <a href={import.meta.env.CULINARY_LOCAL ? "/dat-ban.html" : "/#booking"}>{t("Đặt bàn")} <span aria-hidden="true">→</span></a>
                            <a href="/cart">{t("Giỏ hàng")} <span aria-hidden="true">→</span></a>
                        </div>
                        <Card id="history" className="history-card">
                            <Card.Body>
                                {historyError && <p role="alert" className="alert alert-danger">{historyError}
                                    <Button variant="link" onClick={fetchData}>{t("Thử lại")}</Button></p>}
                                {!historyReady && !historyError && <p role="status">{t("Đang tải đơn hàng và lịch đặt bàn…")}</p>}
                                {historyReady && <Tabs defaultActiveKey={new URLSearchParams(window.location.search).get('tab')==='bookings'?'bookings':'orders'} className="custom-tabs mb-4">
                                    {/* TAB ĐƠN HÀNG */}
                                    <Tab eventKey="orders" title={<>{t("Đơn hàng")} <Badge bg="secondary" pill>{myOrders.length}</Badge></>}>
                                        {myOrders.length === 0 ? (
                                            <div className="empty-state">
                                                <img alt="" src={(import.meta.env.VITE_API_URL || '') + '/uploads/seed/pho-bo.jpg'} />
                                                <p>{t("Bạn chưa có đơn hàng nào.")}</p><a href={import.meta.env.CULINARY_LOCAL ? "/thuc-don.html" : "/#menu"}>{t("Chọn món đầu tiên →")}</a>
                                            </div>
                                        ) : (
                                            <div className="table-responsive">
                                                <Table hover className="history-table align-middle order-history">
                                                    <thead>
                                                        <tr>
                                                            <th>{t("Mã đơn")}</th>
                                                            <th>{t("Ngày đặt")}</th>
                                                            <th>{t("Tổng tiền")}</th>
                                                            <th>{t("Trạng thái")}</th>
                                                            <th>{t("Chi tiết món")}</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        {myOrders.map(order => {
                                                            const badges = summarizeOrderStatus(order);
                                                            return (
                                                            <tr key={order.id}>
                                                                <td className="fw-bold text-muted">#{order.id}</td>
                                                                <td className="text-secondary">{new Date(order.createdAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}</td>
                                                                <td className="fw-bold text-primary">{order.totalPrice.toLocaleString('vi-VN')} ₫</td>
                                                                <td>
                                                                    <div className="status-stack">
                                                                        {badges.map(badge => {
                                                                            const Icon = badge.icon ? STATUS_ICONS[badge.icon] : null;
                                                                            return (
                                                                                <span key={badge.label} className={`status-pill status-${badge.tone}`}>
                                                                                    {Icon && <Icon size={13} aria-hidden="true" />}
                                                                                    <span>{t(badge.label)}</span>
                                                                                </span>
                                                                            );
                                                                        })}
                                                                    </div>
                                                                    {order.orderStatus !== 'FAILED' && order.paymentStatus !== 'PAID' && order.totalPrice > 0 && (
                                                                        <div className="status-actions">
                                                                            {order.paymentMethod === 'VNPAY' && <Button size="sm" variant="outline-primary"
                                                                                disabled={waitingVnpay !== null} onClick={() => retryVnpay(order)}>
                                                                                {waitingVnpay === order.id ? t('Đang mở…') : t('Thanh toán VNPAY')}
                                                                            </Button>}
                                                                            {canShowBankTransfer(order) && <Button size="sm" variant="outline-primary"
                                                                                onClick={() => setBankOrderId(order.id)}>{t("Xem mã VietQR")}</Button>}
                                                                            {!order.tableVisitId && order.paymentMethod === 'MOMO' && order.paymentStatus === 'UNPAID' && <Button size="sm" variant="outline-secondary"
                                                                                onClick={() => setShowMomo(order)}>{t("Xem thông tin MoMo")}</Button>}
                                                                        </div>
                                                                    )}
                                                                </td>
                                                                <td>
                                                                    <ul className="item-list">
                                                                        {order.items.map((item, idx) => (
                                                                            <li key={idx}>
                                                                                <span className="item-qty">{item.quantity}x</span> {dishName(item.menu?.name, locale) || t('Món đã xóa')}
                                                                                {user.role === 'CUSTOMER' && order.orderStatus === 'COMPLETED' && item.menu && (
                                                                                    <Button variant="link" size="sm" onClick={() => openReview(item.menu)}>{t("Đánh giá")}</Button>
                                                                                )}
                                                                            </li>
                                                                        ))}
                                                                    </ul>
                                                                </td>
                                                            </tr>
                                                            );
                                                        })}
                                                    </tbody>
                                                </Table>
                                            </div>
                                        )}
                                    </Tab>

                                    {/* TAB ĐẶT BÀN */}
                                    <Tab eventKey="bookings" title={<>{t("Lịch đặt bàn")} <Badge bg="secondary" pill>{myBookings.length}</Badge></>}>
                                        {myBookings.length === 0 ? (
                                            <div className="empty-state">
                                                <CalendarX size={44} className="mb-2 text-secondary" aria-hidden="true" />
                                                <p>{t("Bạn chưa đặt bàn lần nào.")}</p><a href={import.meta.env.CULINARY_LOCAL ? "/dat-ban.html" : "/#booking"}>{t("Đặt bàn ngay →")}</a>
                                            </div>
                                        ) : (
                                            <div className="table-responsive">
                                                <Table hover className="history-table align-middle booking-history">
                                                    <thead>
                                                        <tr>
                                                            <th>{t("Thời gian đến")}</th>
                                                            <th>{t("Số khách")}</th>
                                                            <th>{t("Trạng thái")}</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        {myBookings.map((item) => {
                                                            const bookingStatus = summarizeBookingStatus(item.status);
                                                            return (
                                                            <tr key={item.id}>
                                                                <td className="fw-medium">{new Date(item.date).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}</td>
                                                                <td>
                                                                    <span className="people-badge d-inline-flex align-items-center gap-1"><Users size={14} aria-hidden="true" /> {item.people}</span>
                                                                </td>
                                                                <td>
                                                                    <span className={`status-pill status-${bookingStatus.tone}`}>{t(bookingStatus.label)}</span>
                                                                </td>
                                                            </tr>
                                                            );
                                                        })}
                                                    </tbody>
                                                </Table>
                                            </div>
                                        )}
                                    </Tab>
                                </Tabs>}
                            </Card.Body>
                        </Card>
                    </Col>
                </Row>
            </Container>

            {/* Modal đổi mật khẩu */}
            <Modal show={showChangePasswordModal} onHide={() => setShowChangePasswordModal(false)} centered className="modal-custom">
                <Modal.Header closeButton>
                    <Modal.Title>{t("Đổi mật khẩu bảo mật")}</Modal.Title>
                </Modal.Header>
                <Form onSubmit={handleChangePassword}>
                    <Modal.Body>
                        <Form.Group className="mb-3">
                            <Form.Label>{t("Mật khẩu hiện tại")}</Form.Label>
                            <Form.Control type="password" name="oldPassword" value={passwordData.oldPassword} onChange={handleInputChange} required className="form-control-custom" />
                        </Form.Group>
                        <Form.Group className="mb-3">
                            <Form.Label>{t("Mật khẩu mới")}</Form.Label>
                            <Form.Control type="password" name="newPassword" minLength={8} maxLength={72} value={passwordData.newPassword} onChange={handleInputChange} required className="form-control-custom" />
                        </Form.Group>
                        <Form.Group className="mb-3">
                            <Form.Label>{t("Xác nhận mật khẩu mới")}</Form.Label>
                            <Form.Control type="password" name="confirmPassword" minLength={8} maxLength={72} value={passwordData.confirmPassword} onChange={handleInputChange} required className="form-control-custom" />
                        </Form.Group>
                    </Modal.Body>
                    <Modal.Footer>
                        <Button variant="light" onClick={() => setShowChangePasswordModal(false)}>{t("Hủy bỏ")}</Button>
                        <Button className="btn-save-pass" type="submit">{t("Cập nhật mật khẩu")}</Button>
                    </Modal.Footer>
                </Form>
            </Modal>
        </div>
    );
};

export default ProfilePage;