import QrQueue from '../components/QrQueue';
import { useClock } from '../utils/useClock';
import ShiftWarning from '../components/ShiftWarning';
import { getCurrentUser } from '../utils/savedState';
import { t, useLocale } from '../locale';
import { useState, useEffect, useCallback, useRef, useEffectEvent } from 'react';
import { Container, Table, Button, Modal, Row, Col, Dropdown, Badge, Tabs, Tab, Form, Alert } from 'react-bootstrap';
import { useSearchParams } from 'react-router-dom';
import axios from 'axios';
import { toast } from 'react-toastify';
import { Printer } from 'lucide-react';
import MyNavbar from '../components/MyNavbar';
import ConfirmModal from '../components/ConfirmModal';
import { createAuthenticatedSocket } from '../utils/authenticatedSocket';
import './AdminOrderPage.css';


const dateTimeInVietnam = new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh'
});

const needsRefund = order => order.payments?.some(payment => payment.status === 'REFUND_REQUIRED');
const terminal = order => ['COMPLETED', 'FAILED'].includes(order.orderStatus);
const awaitingVnpay = order => order.paymentMethod === 'VNPAY' && order.paymentStatus !== 'PAID';
const canAssign = order => !order.table && !terminal(order) && !awaitingVnpay(order);

const hasReceipt = order => order.payments?.some(payment => payment.status === 'TABLE_RECEIPT');

const manualTransfer = order => !order.tableVisitId && ['BANK', 'MOMO'].includes(order.paymentMethod);

function getOrderActions(order) {
    const canReceive = !order.tableVisitId && ['ADMIN','CASHIER'].includes((getCurrentUser() ?? {})?.role);
    const awaitingPayment = awaitingVnpay(order);
    const actions = [];
    if (!awaitingPayment && order.orderStatus === 'PENDING') {
        actions.push({ label: t('Duyệt'), updates: { orderStatus: 'CONFIRMED' } });
    }
    if (canReceive && !hasReceipt(order) && !awaitingPayment && order.orderStatus !== 'FAILED' && order.paymentStatus !== 'PAID') {
        actions.push({ label: t('Xác nhận đã nhận tiền'), updates: {
            paymentStatus: 'PAID', ...(order.orderStatus === 'PENDING' && { orderStatus: 'CONFIRMED' })
        } });
    }
    if (!awaitingPayment && ['PENDING', 'CONFIRMED'].includes(order.orderStatus)) {
        actions.push({ label: t('Bắt đầu nấu'), updates: { orderStatus: 'COOKING' } });
    }
    if (!awaitingPayment && ['CONFIRMED', 'COOKING'].includes(order.orderStatus)) {
        actions.push({ label: t('Hoàn tất chế biến'), updates: { orderStatus: 'COMPLETED' } });
    }
    if (!hasReceipt(order) && ['PENDING', 'CONFIRMED'].includes(order.orderStatus) && (order.paymentStatus !== 'PAID' || order.totalPrice === 0)) {
        actions.push({ label: t('Hủy đơn'), updates: { orderStatus: 'FAILED', paymentStatus: 'FAILED' }, destructive: true });
    }
    return actions;
}

const AdminOrderPage = () => {
    useLocale();
    const [params] = useSearchParams();
    const orderId = params.get('order') || '';
    const showAll = params.get('view') === 'all';
    return <OrderWorkspace key={orderId + ':' + showAll} orderId={orderId} showAll={showAll} />;
};

function OrderApprovals({ token, refresh }) {
    const [queue, setQueue] = useState([]);
    const [failed, setFailed] = useState(false);
    const [busy, setBusy] = useState(null);
    const now = useClock();
    const sequence = useRef(0);
    const load = useCallback(async () => {
        const current = ++sequence.current;
        try {
            const { data } = await axios.get(import.meta.env.VITE_API_URL + '/api/tables/qr-approvals',
                { headers: { Authorization: 'Bearer ' + token }, timeout: 10000 });
            if (current === sequence.current) { setQueue(data); setFailed(false); }
        } catch { if (current === sequence.current) setFailed(true); }
    }, [token]);
    useEffect(() => {
        queueMicrotask(load);
        const timer = setInterval(() => { if (!document.hidden) load(); }, 15000);
        const socket=createAuthenticatedSocket();
        socket.on('connect',load);
        socket.on('table_service_requests_updated',load);
        socket.connect();
        return () => { clearInterval(timer); socket.disconnect(); };
    }, [load]);
    async function decide(request, approve) {
        if (busy !== null) return;
        setBusy(request.id);
        try {
            await axios.patch(import.meta.env.VITE_API_URL + '/api/tables/' + request.visit.table.id +
                '/visit/qr-approvals/' + request.id, { approve }, { headers: { Authorization: 'Bearer ' + token } });
            toast.success(t(approve ? (request.joinOnly ? 'Đã duyệt tham gia bàn.' : 'Đã chuyển đơn xuống bếp.') : 'Đã từ chối đơn.'));
            refresh();
        } catch (error) { toast.error(t(error.response?.data?.message || 'Không thể cập nhật đơn QR.')); }
        finally { await load(); setBusy(null); }
    }
    if (failed) return <Alert variant="warning">{t('Không tải được danh sách yêu cầu.')} <Button onClick={load}>{t('Thử lại')}</Button></Alert>;
    return <QrQueue approvalQueue={queue} deciding={busy} decideApproval={decide} now={now} />;
}

const OrderWorkspace = ({ orderId, showAll }) => {
    const [params, setParams] = useSearchParams();
    const vi=useLocale()==='vi';
    const canCollect = ['ADMIN','CASHIER'].includes(getCurrentUser()?.role);
    const activeTab = params.get('tab') === 'reservations' ? 'reservations' : 'orders';
    const [page, setPage] = useState(1);
    const [total, setTotal] = useState(0);
    const [activeCount, setActiveCount] = useState(0);
    const [orderDay, setOrderDay] = useState('');
    const [orderQuery, setOrderQuery] = useState(orderId);
    const [orderFilter, setOrderFilter] = useState(showAll || orderId ? 'all' : 'active');
    const [reservationQuery, setReservationQuery] = useState('');
    const reservationFilter = params.get('filter') || 'upcoming';
    const [ordersState, setOrdersState] = useState('loading');
    const [reservationsState, setReservationsState] = useState('loading');
    const [busy, setBusy] = useState(false);
    const [orders, setOrders] = useState([]);
    const [reservations, setReservations] = useState([]);
    const [bookingNow, setBookingNow] = useState(Date.now);
    useEffect(() => {
        if (activeTab !== 'reservations') return;
        const refreshClock = () => setBookingNow(Date.now());
        const timer = setInterval(refreshClock, 15000);
        document.addEventListener('visibilitychange', refreshClock);
        return () => {
            clearInterval(timer);
            document.removeEventListener('visibilitychange', refreshClock);
        };
    }, [activeTab]);
    const [tables, setTables] = useState([]);
    const [selectedOrder, setSelectedOrder] = useState(null);
    const [showDetailModal, setShowDetailModal] = useState(false);
    const [assignGuests,setAssignGuests]=useState(1);
    const [showAssignModal, setShowAssignModal] = useState(false);
    const [transfer, setTransfer] = useState(null);
    const [confirmDialog, setConfirmDialog] = useState(null);

    const [slot, setSlot] = useState(null);
    const [bookingPage, setBookingPage] = useState(1);
    const [bookingTotal, setBookingTotal] = useState(0);
    const [pendingReservationsCount, setPendingCount] = useState(0);
    const [available, setAvailable] = useState([]);
    const [scheduleDay, setScheduleDay] = useState('');
    const saveSlot = async arriving => {
        setBusy(true);
        try {
            await axios.put(import.meta.env.VITE_API_URL + '/api/reservations/' + slot.booking.id + (arriving ? '/arrival' : '/schedule'),
                { tableId: Number(slot.tableId), minutes: slot.minutes }, config);
            setSlot(null);
            await Promise.all([fetchReservations(), fetchOrders()]);
            toast.success(arriving ? t('Đã mở lượt phục vụ.') : t('Đã lưu lịch bàn.'));
        } catch (error) { toast.error(t(error.response?.data?.message) || t('Không lưu được lịch.')); }
        finally { setBusy(false); }
    };
    const token = localStorage.getItem('token');
    const config = { headers: { Authorization: `Bearer ${token}` } };

    // --- CÁC HÀM FETCH ---
    const ordersRequest = useRef(0);
    const bookingsRequest = useRef(0);
    const fetchOrders = useCallback(async () => {
        const request = ++ordersRequest.current;
        try {
            const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/orders`, { params: { page, q: orderQuery, filter: orderFilter, day: orderDay }, headers: { Authorization: `Bearer ${token}` } });
            if (request !== ordersRequest.current) return;
            const last=Math.max(1,Math.ceil(res.data.total/20));
            if(page>last){setPage(last);return;}
            const sortedOrders = res.data.orders;
            setTotal(res.data.total);
            setActiveCount(res.data.activeCount);
            setOrders(sortedOrders);
            setSelectedOrder(current => current && (sortedOrders.find(order => order.id === current.id) || current));
            setOrdersState('ready');
        } catch {
            if (request === ordersRequest.current) setOrdersState('error');
        }
    }, [token, page, orderQuery, orderFilter, orderDay]);

    const fetchReservations = useCallback(async () => {
        const request = ++bookingsRequest.current;
        try {
            const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/reservations`, { params: { page: bookingPage, filter: reservationFilter, day: scheduleDay, q: reservationQuery }, headers: { Authorization: `Bearer ${token}` } });
            if (request !== bookingsRequest.current) return;
            setBookingNow(Date.now());
            const last=Math.max(1,Math.ceil(res.data.total/20));
            if(bookingPage>last){setBookingPage(last);return;}
            setReservations(res.data.list);
            setBookingTotal(res.data.total);
            setPendingCount(res.data.pending);
            setReservationsState('ready');
        } catch {
            if (request === bookingsRequest.current) setReservationsState('error');
        }
    }, [token, bookingPage, reservationFilter, scheduleDay, reservationQuery]);

    const fetchTables = async () => {
        try {
            const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/tables`);
            setTables(res.data);
        } catch (err) {
            console.error(err);
            toast.error(t('Lỗi tải danh sách bàn'));
        }
    };

    // --- LOGIC XỬ LÝ ---
    const executeOrderUpdate = async (id, updates) => {
        setBusy(true);
        try {
            await axios.put(`${import.meta.env.VITE_API_URL}/api/orders/${id}`, updates, config);
            setTransfer(null);
            toast.success(t('Cập nhật thành công'));
            await fetchOrders();
        } catch (err) {
            toast.error(t(err.response?.data?.message) || t('Lỗi cập nhật'));
            if (err.response?.status === 409) await fetchOrders();
        } finally {
            setBusy(false);
        }
    };

    const updateStatus = (id, updates) => {
        if (busy) return;
        const current = orders.find(order => order.id === id) || selectedOrder;
        if (updates.paymentStatus === 'PAID' && current && manualTransfer(current)) {
            setTransfer({order:current, updates});
            return;
        }
        if (updates.orderStatus === 'FAILED') {
            setConfirmDialog({
                title: t('Xác nhận hủy đơn'),
                message: t('Hủy đơn #') + id + '?',
                confirmLabel: t('Hủy đơn'),
                variant: 'danger',
                onConfirm: () => executeOrderUpdate(id, updates)
            });
            return;
        }
        void executeOrderUpdate(id, updates);
    };

    const executeReservationUpdate = async (id, status) => {
        setBusy(true);
        try {
            await axios.put(`${import.meta.env.VITE_API_URL}/api/reservations/${id}`, { status }, config);
            toast.success(t('Cập nhật trạng thái đặt bàn thành công'));
            await Promise.all([fetchReservations(), fetchOrders()]);
        } catch (err) {
            toast.error(t(err.response?.data?.message) || t('Lỗi cập nhật đặt bàn'));
        } finally {
            setBusy(false);
        }
    };

    const updateReservationStatus = (id, status) => {
        if (busy) return;
        if (status === 'NO_SHOW') {
            setConfirmDialog({
                title: t('Xác nhận khách không đến'),
                message: t('Xác nhận khách không đến và hủy các đơn đủ điều kiện?'),
                confirmLabel: t('Xác nhận'),
                variant: 'danger',
                onConfirm: () => executeReservationUpdate(id, status)
            });
            return;
        }
        if (status === 'REJECTED') {
            setConfirmDialog({
                title: t('Xác nhận từ chối đặt bàn'),
                message: t('Từ chối lượt đặt bàn #') + id + '?',
                confirmLabel: t('Từ chối'),
                variant: 'danger',
                onConfirm: () => executeReservationUpdate(id, status)
            });
            return;
        }
        void executeReservationUpdate(id, status);
    };

    const handleAssignTable = async (tableId) => {
        if (!selectedOrder || busy) return;
        setBusy(true);
        try {
            await axios.put(`${import.meta.env.VITE_API_URL}/api/orders/${selectedOrder.id}/assign-table`, { tableId,guestCount:Number(assignGuests) }, config);
            toast.success(t('Đã xếp bàn cho đơn #') + selectedOrder.id);
            setShowAssignModal(false);
            await fetchOrders();
        } catch (err) {
            toast.error(t(err.response?.data?.message) || t("Lỗi khi xếp bàn"));
        } finally {
            setBusy(false);
        }
    };

    const openAssignModal = (order) => {
        setAssignGuests(order.reservation?.people??1);
        setSelectedOrder(order);
        fetchTables();
        setShowAssignModal(true);
    };

    // --- HÀM IN HÓA ĐƠN ---
    const handleOpenInvoice = () => {
        if (selectedOrder) {
            window.open(`/print-invoice/${selectedOrder.id}`, '_blank');
        }
    };

    useEffect(() => {
        const timer = setTimeout(fetchOrders, 350);
        return () => clearTimeout(timer);
    }, [fetchOrders]);

    useEffect(() => {
        const timer = setTimeout(fetchReservations, 350);
        return () => clearTimeout(timer);
    }, [fetchReservations]);

    const reloadOrders = useEffectEvent(() => fetchOrders());
    const reloadBookings = useEffectEvent(() => fetchReservations());
    useEffect(()=>{
        if(activeTab!=='reservations')return;
        const refresh=()=>{if(!document.hidden)reloadBookings();};
        const timer=setInterval(refresh,30000);
        document.addEventListener('visibilitychange',refresh);
        return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};
    },[activeTab]);
    useEffect(() => {
        const socket = createAuthenticatedSocket();
        socket.io.on('reconnect', () => { reloadOrders(); reloadBookings(); });
        socket.on('new_order', () => {
            toast.info(t('Có đơn hàng mới!'));
            reloadOrders();
        });
        socket.on('order_updated', () => reloadOrders());
        socket.on('force_refetch_orders', () => reloadOrders());
        socket.on('new_reservation', () => {
            toast.info(t('Có yêu cầu đặt bàn mới!'));
            reloadBookings();
        });
        socket.on('reservation_status_updated', () => reloadBookings());
        socket.connect();
        return () => { socket.disconnect(); };
    }, []);

    const slotId = slot?.booking.id;
    const minutes = slot?.minutes;
    useEffect(() => {
        if (!slotId) return;
        const controller = new AbortController();
        axios.get(import.meta.env.VITE_API_URL + '/api/reservations/' + slotId + '/available', {
            params: { minutes }, signal: controller.signal, headers: { Authorization: 'Bearer ' + token }
        }).then(({ data }) => setAvailable(data)).catch(() => {
            if (!controller.signal.aborted) { setAvailable([]); toast.error(t('Không tải được danh sách bàn phù hợp.')); }
        });
        return () => controller.abort();
    }, [slotId, minutes, token]);
    const ordersToShow = orders;
    const reservationsToShow = reservations;
    async function recordRefund(event,paymentId){
        event.preventDefault();
        if(busy)return;
        const reference=event.currentTarget.elements.reference.value.trim();
        setBusy(true);
        try{
            await axios.patch(import.meta.env.VITE_API_URL+'/api/orders/'+selectedOrder.id+'/payments/'+paymentId+'/refund',{reference},config);
            setShowDetailModal(false);
            setSelectedOrder(null);
            toast.success(t('Đã ghi nhận hoàn tiền'));
            await fetchOrders();
        }catch(err){toast.error(err.response?.data?.message||t('Không ghi nhận được hoàn tiền'));}
        finally{setBusy(false);}
    }
    const selectedActions = selectedOrder ? getOrderActions(selectedOrder) : [];

    return (
        <>
            <MyNavbar />
            <Modal show={Boolean(slot)} onHide={() => !busy && setSlot(null)}>
                <Modal.Header closeButton><Modal.Title>{t("Xếp bàn cho")} {slot?.booking.name}</Modal.Title></Modal.Header>
                {slot && <Modal.Body>
                    <Form.Label htmlFor="slot-duration">{t("Thời lượng dự kiến")}</Form.Label>
                    <Form.Select id="slot-duration" value={slot.minutes} onChange={e => setSlot({ ...slot, minutes: Number(e.target.value), tableId: '' })}>
                        {[60, 90, 120, 180].map(n => <option key={n} value={n}>{n} {t("phút")}</option>)}
                    </Form.Select>
                    <Form.Label htmlFor="slot-table" className="mt-3">{t("Bàn đủ chỗ cho")} {slot.booking.people} {t("khách")}</Form.Label>
                    <Form.Select id="slot-table" value={slot.tableId} onChange={e => setSlot({ ...slot, tableId: e.target.value })}>
                        <option value="">{t("Chọn bàn")}</option>
                        {available.map(table =>
                            <option key={table.id} value={table.id}>{table.name} · {table.capacity} {t("ghế")}{table.status === 'OCCUPIED' ? t(' · đang phục vụ') : ''}</option>)}
                    </Form.Select>
                </Modal.Body>}
                <Modal.Footer><Button disabled={busy || !slot?.tableId} onClick={() => saveSlot(false)}>{t("Lưu lịch")}</Button>
                    <Button variant="success" disabled={busy || !slot?.tableId} onClick={() => saveSlot(true)}>{t("Khách đã đến")}</Button></Modal.Footer>
            </Modal>
            <Container fluid className="admin-page-container">
                {activeTab==='orders'&&<ShiftWarning/>}
                {activeTab==='orders' && <OrderApprovals token={token} refresh={fetchOrders} />}
                <div className="page-header">
                    <h1 className="page-title">{t("Đơn hàng và đặt bàn")}</h1>
                </div>

                <Tabs activeKey={activeTab} onSelect={tab => setParams(tab === 'reservations' ? { tab } : {})} className="mb-3">
                    <Tab eventKey="orders" title={<>{t("Đơn hàng")} <Badge bg="primary" pill>{activeCount}</Badge></>}>
                        <div className="order-filters d-flex flex-wrap gap-2 mb-3">
                            <Form.Control className="w-auto flex-grow-1" type="search" aria-label={t("Tìm đơn hàng")}
                                placeholder={t("Mã đơn, tên khách, số điện thoại hoặc bàn")} value={orderQuery} onChange={e => { setPage(1); setOrderQuery(e.target.value); }} />
                            <Form.Control type="date" className="w-auto" aria-label={t("Ngày tạo đơn")} value={orderDay} onChange={e => { setPage(1); setOrderDay(e.target.value); }} />
                            <Form.Select className="w-auto" aria-label={t("Lọc đơn hàng")} value={orderFilter} onChange={e => { setPage(1); setOrderFilter(e.target.value); }}>
                                <option value="active">{t("Cần xử lý")}</option><option value="all">{t("Tất cả")}</option>
                                <option value="PENDING">{t("Chờ xác nhận")}</option><option value="CONFIRMED">{t("Đã xác nhận")}</option>
                                <option value="COOKING">{t("Đang nấu")}</option>
                                <option value="COMPLETED">{t("Đã chế biến")}</option><option value="FAILED">{t("Đã hủy")}</option>
                            </Form.Select>
                        </div>
                        {ordersState === 'loading' && <p role="status">{t("Đang tải đơn hàng…")}</p>}
                        {ordersState === 'error' && <Alert variant="danger">{t("Không tải được đơn hàng.")} <Button variant="link" onClick={fetchOrders}>{t("Thử lại")}</Button></Alert>}
                        {ordersState === 'ready' && ordersToShow.length === 0 && <p role="status">{t("Không có đơn phù hợp.")}</p>}
                        {ordersState === 'ready' && ordersToShow.length > 0 && <>
                        <div className="table-responsive-custom">

                            <Table hover responsive className="admin-table align-middle orders-list">
                                <thead>
                                    <tr>
                                        <th>{t("Mã đơn")}</th>
                                        <th>{t("Khách hàng")}</th>
                                        <th>{t("Chi tiết đặt bàn")}</th>
                                        <th>{t("Vị trí")}</th>
                                        <th className="text-center">{t("Thanh toán")}</th>
                                        <th className="text-center">{t("Trạng thái bếp")}</th>
                                        <th className="text-center">{t("Hành động")}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {ordersToShow.map((order) => {
                                        const isPending = order.orderStatus === 'PENDING';
                                        return (
                                            <tr key={order.id} className={isPending ? 'row-pending' : ''}>
                                                <td><span className="order-id-badge">#{order.id}</span></td>
                                                <td>
                                                    <div className="customer-name">
                                                        {order.user?.username || order.reservation?.name || t('Khách vãng lai')}
                                                    </div>
                                                    <div className="customer-phone">{order.reservation?.phone}</div>
                                                    <div className="text-muted small mt-1">
                                                        {dateTimeInVietnam.format(new Date(order.createdAt))}
                                                    </div>
                                                </td>
                                                <td>
                                                    {order.reservation ? (
                                                        <div className="reservation-info">
                                                            <span>{dateTimeInVietnam.format(new Date(order.reservation.date))}</span>
                                                            <span className="reservation-note">
                                                                {order.reservation.people} {t("người •")} {order.reservation.note || t('Không ghi chú')}
                                                            </span>
                                                        </div>
                                                    ) : <span className="text-muted">--</span>}
                                                </td>
                                                <td>
                                                    {order.table ?
                                                        <span className="table-badge">{order.table.name}</span>
                                                        : <span className="text-muted">--</span>
                                                    }
                                                </td>

                                                {/* Cột Thanh toán */}
                                                <td className="text-center">
                                                    {manualTransfer(order) && <div>{order.paymentMethod === 'MOMO' ? 'MoMo' : 'VietQR'} · ORDER {order.id}</div>}
                                                    {needsRefund(order) && <span className="status-badge badge-pending d-block mb-1">{t("Cần đối soát hoàn tiền")}</span>}
                                                    {order.paymentStatus === 'PAID' ?
                                                        <span className="status-badge badge-paid">{t("Đã thanh toán")}</span> :
                                                        <span className="status-badge badge-unpaid">{hasReceipt(order) ? t('Đã thu một phần') : t('Chờ thanh toán')}</span>
                                                    }
                                                </td>

                                                {/* Cột Trạng thái Bếp */}
                                                <td className="text-center">
                                                    {order.orderStatus === 'COOKING' && <span className="status-badge badge-cooking">{t("Đang nấu")}</span>}
                                                    {order.orderStatus === 'COMPLETED' && <span className="status-badge badge-completed">{t("Hoàn tất")}</span>}
                                                    {order.orderStatus === 'FAILED' && <span className="status-badge badge-failed">{t("Đã hủy")}</span>}
                                                    {order.orderStatus === 'CONFIRMED' && <span className="status-badge badge-paid">{t("Đã xác nhận")}</span>}
                                                    {order.orderStatus === 'PENDING' && <span className="status-badge badge-pending">{t("Chờ xác nhận")}</span>}
                                                </td>

                                                {/* Cột Hành động nhanh */}
                                                <td className="text-center">
                                                    <div className="action-group">
                                                        <Button size="sm" className="btn-detail" onClick={() => { setSelectedOrder(order); setShowDetailModal(true); }}>
                                                            {t("Chi tiết")}
                                                        </Button>
                                                        {canCollect && order.tableVisitId && order.table?.id && order.orderStatus !== 'FAILED' && order.paymentStatus !== 'PAID' &&
                                                            <a className="btn btn-sm btn-outline-success" href={`/tables?table=${order.table.id}&visit=${encodeURIComponent(order.tableVisitId)}`}>
                                                                {vi ? 'Thanh toán bàn' : 'Table checkout'}
                                                            </a>}
                                                        {(getOrderActions(order).length > 0 || canAssign(order)) && (
                                                            <Dropdown align="end">
                                                                <Dropdown.Toggle className="btn-dropdown-toggle" size="sm" aria-label={t('Thao tác đơn ') + order.id} disabled={busy} />
                                                                <Dropdown.Menu className="dropdown-menu-custom">
                                                                    {canAssign(order) && <Dropdown.Item onClick={() => openAssignModal(order)}>{t("Xếp bàn")}</Dropdown.Item>}
                                                                    {getOrderActions(order).map(action => (
                                                                        <Dropdown.Item key={action.label} className={action.destructive ? 'text-danger' : undefined}
                                                                            onClick={() => updateStatus(order.id, action.updates)}>{action.label}</Dropdown.Item>
                                                                    ))}
                                                                </Dropdown.Menu>
                                                            </Dropdown>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </Table>
                        </div>
                        <div className="d-flex gap-3 align-items-center">
                            <Button disabled={page <= 1} onClick={() => setPage(page - 1)}>{t("Trước")}</Button>
                            <span>Trang {page} / {Math.max(1, Math.ceil(total / 20))}</span>
                            <Button disabled={page * 20 >= total} onClick={() => setPage(page + 1)}>Sau</Button>
                        </div>
                        </>}
                    </Tab>

                    <Tab
                        eventKey="reservations"
                        title={
                            <>
                                {t("Lịch đặt bàn")} <Badge bg={pendingReservationsCount > 0 ? 'danger' : 'secondary'} pill>{pendingReservationsCount}</Badge>
                            </>
                        }
                    >
                        <div className="order-filters d-flex flex-wrap gap-2 mb-3">
                            <Form.Control className="w-auto flex-grow-1" type="search" aria-label={t("Tìm lượt đặt bàn")}
                                placeholder={t("Mã đặt bàn, tên khách hoặc số điện thoại")} value={reservationQuery} onChange={e => { setBookingPage(1); setReservationQuery(e.target.value); }} />
                            <Form.Control className="w-auto" type="date" aria-label={t("Lịch bàn theo ngày")} value={scheduleDay} onChange={e => { setBookingPage(1); setScheduleDay(e.target.value); }} />
                            <Form.Select disabled={Boolean(scheduleDay)} className="w-auto" aria-label={t("Lọc đặt bàn")} value={reservationFilter} onChange={e => { setBookingPage(1); setParams({ tab: 'reservations', filter: e.target.value }, { replace: true }); }}>
                                <option value="arrivals">{vi?'Sắp đến và trễ hẹn':'Due and late arrivals'}</option>
                                <option value="upcoming">{t("Sắp đến và chờ duyệt")}</option><option value="today">{t("Khách đến hôm nay")}</option>
                                <option value="PENDING">{t("Chờ duyệt")}</option><option value="overdue">{t("Chờ duyệt quá giờ")}</option><option value="all">{t("Tất cả")}</option>
                            </Form.Select>
                        </div>
                        {reservationsState === 'loading' && <p role="status">{t("Đang tải lượt đặt bàn…")}</p>}
                        {reservationsState === 'error' && <Alert variant="danger">{t("Không tải được lượt đặt bàn.")} <Button variant="link" onClick={fetchReservations}>{t("Thử lại")}</Button></Alert>}
                        {reservationsState === 'ready' && !reservationsToShow.length && <p role="status">{t("Không có lịch đặt bàn phù hợp.")}</p>}
                        {reservationsState === 'ready' && reservationsToShow.length > 0 && <>
                        <div className="table-responsive-custom">
                            <Table hover responsive className="admin-table align-middle reservations-list">
                                <thead>
                                    <tr>
                                        <th>ID</th>
                                        <th>{t("Khách hàng")}</th>
                                        <th>{t("Số điện thoại")}</th>
                                        <th>{t("Thời gian đến")}</th>
                                        <th className="text-center">{t("Số khách")}</th>
                                        <th>{t("Ghi chú")}</th>
                                        <th className="text-center">{t("Trạng thái")}</th>
                                        <th className="text-center">{t("Hành động")}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {reservationsToShow.map((res) => (
                                        <tr key={res.id} className={res.status === 'PENDING' ? 'row-pending' : ''}>
                                            <td><span className="order-id-badge">#{res.id}</span></td>
                                            <td className="fw-medium">
                                                {res.name}
                                                {res.orders?.map(linked => <Button key={linked.id} className="d-block p-0" variant="link" onClick={async () => {
                                                    try {
                                                        const { data } = await axios.get(import.meta.env.VITE_API_URL + '/api/orders/' + linked.id, config);
                                                        setSelectedOrder(data); setShowDetailModal(true);
                                                    } catch { toast.error(t('Không tải được đơn.')); }
                                                }}>{t("Đơn #")}{linked.id}</Button>)}
                                            </td>
                                            <td>{res.phone}</td>
                                            <td>{dateTimeInVietnam.format(new Date(res.date))}
                                                {res.endAt && <div>{t("đến")} {dateTimeInVietnam.format(new Date(res.endAt))} · {res.scheduledTable?.name}</div>}
                                            </td>
                                            <td className="text-center">{res.people} {t("người")}</td>
                                            <td>{res.note || <span className="text-muted">--</span>}</td>
                                            <td className="text-center">
                                                {res.status === 'PENDING' && <span className="status-badge badge-pending">{t("Chờ duyệt")}</span>}
                                                {res.status === 'CONFIRMED' && <span className="status-badge badge-paid">{t("Đã xác nhận")}</span>}
                                                {res.status === 'COMPLETED' && <span className="status-badge badge-completed">{t("Hoàn tất")}</span>}
                                                {res.status === 'NO_SHOW' && <span>{t("Khách không đến")}</span>}
                                                {['CONFIRMED','PENDING'].includes(res.status) && !res.seatedVisitId && Date.parse(res.date) <= bookingNow &&
                                                    <div className="text-danger">{t("Quá giờ hẹn")} · {Math.floor((bookingNow-Date.parse(res.date))/60000)} {vi?'phút':'min'}
                                                        {res.status==='CONFIRMED'&&bookingNow-Date.parse(res.date)>=900000&&
                                                            <div>{vi?'Liên hệ khách trước khi xác nhận không đến để giải phóng bàn.':'Contact guests before marking a no-show to release the table.'}</div>}
                                                    </div>}
                                                {res.status==='CONFIRMED'&&!res.seatedVisitId&&Date.parse(res.date)>bookingNow&&Date.parse(res.date)<=bookingNow+1800000&&
                                                    <div className="text-warning-emphasis">{vi?'Sắp đến giờ · còn ':'Due in '}{Math.ceil((Date.parse(res.date)-bookingNow)/60000)} {vi?'phút':'min'}</div>}
                                                {res.status === 'REJECTED' && <span className="status-badge badge-failed">{t("Đã từ chối")}</span>}
                                            </td>
                                            <td className="text-center">
                                                <div className="d-flex justify-content-center gap-2">
                                                    {res.status === 'PENDING' && (
                                                        <>
                                                            {Date.parse(res.date) > bookingNow ?
                                                                <Button size="sm" variant="success" disabled={busy} onClick={() => updateReservationStatus(res.id, 'CONFIRMED')}>
                                                                    {t("Duyệt")}
                                                                </Button> :
                                                                <small className="text-muted">{t("Liên hệ khách để hẹn lại")}</small>}
                                                            <Button size="sm" variant="danger" disabled={busy} onClick={() => updateReservationStatus(res.id, 'REJECTED')}>
                                                                {t("Từ chối")}
                                                            </Button>
                                                        </>
                                                    )}
                                                    {res.status === 'CONFIRMED' && !res.seatedVisitId && <Button size="sm" disabled={busy} onClick={() => {
                                                        setAvailable([]);
                                                        setSlot({ booking: res, tableId: res.scheduledTableId || '', minutes: res.endAt ? Math.round((Date.parse(res.endAt) - Date.parse(res.date)) / 60000) : 90 });
                                                    }}>{res.scheduledTableId ? t('Lịch bàn / Đón khách') : t('Chọn bàn')}</Button>}
                                                    {res.status === 'CONFIRMED' && !res.seatedVisitId && Date.parse(res.date) + 900000 <= bookingNow &&
                                                        <Button size="sm" variant="outline-danger" disabled={busy} onClick={() => updateReservationStatus(res.id, 'NO_SHOW')}>{t("Không đến")}</Button>}
                                                    {res.seatedVisitId && res.status==='CONFIRMED' && <span>{t("Đã nhận bàn")}</span>}
                                                    {res.status === 'CONFIRMED' && (!res.seatedVisitId || res.seatedVisit?.closedAt) && (
                                                        <Button size="sm" variant="dark" disabled={busy} onClick={() => updateReservationStatus(res.id, 'COMPLETED')}>
                                                            {t("Hoàn tất")}
                                                        </Button>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </Table>
                        </div>
                        <div className="d-flex gap-3 align-items-center">
                            <Button disabled={bookingPage <= 1} onClick={() => setBookingPage(bookingPage - 1)}>{t("Trước")}</Button>
                            <span>Trang {bookingPage} / {Math.max(1, Math.ceil(bookingTotal / 20))}</span>
                            <Button disabled={bookingPage * 20 >= bookingTotal} onClick={() => setBookingPage(bookingPage + 1)}>Sau</Button>
                        </div>
                        </>}
                    </Tab>
                </Tabs>

                {/* MODAL 1: CHI TIẾT ĐƠN HÀNG */}
                <Modal show={showDetailModal && !showAssignModal && !confirmDialog && !transfer} onHide={() => setShowDetailModal(false)} size="lg" centered className="modal-custom">
                    <Modal.Header closeButton>
                        <Modal.Title>{t("Chi tiết đơn hàng #")}{selectedOrder?.id}</Modal.Title>
                    </Modal.Header>
                    <Modal.Body>
                        {selectedOrder && (
                            <Row>
                                <Col md={7}>
                                    <h5 className="modal-section-title">{t("Danh sách món ăn")}</h5>
                                    <Table striped className="detail-table">
                                        <tbody>
                                            {selectedOrder.items?.map((item) => (
                                                <tr key={item.id}>
                                                    <td className="fw-medium">{item.menu ? item.menu.name : t('Món đã xóa')}</td>
                                                    <td className="text-center">x{item.quantity}</td>
                                                    <td className="text-end fw-bold">{(item.price * item.quantity).toLocaleString('vi-VN')} ₫</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                        <tfoot>
                                            <tr className="total-row">
                                                <td colSpan={2}>{t("Tổng cộng")}</td>
                                                <td className="text-end total-price">{selectedOrder.totalPrice.toLocaleString('vi-VN')} ₫</td>
                                            </tr>
                                        </tfoot>
                                    </Table>
                                </Col>
                                <Col md={5} className="bg-light p-3 rounded">
                                    <div className="info-card">
                                        <h6 className="info-card-title">{t("Thông tin Khách hàng")}</h6>
                                        <div className="info-item">
                                            <span className="label">{t("Tên:")}</span>
                                            <span className="value">{selectedOrder.user?.username || selectedOrder.reservation?.name}</span>
                                        </div>
                                        <div className="info-item">
                                            <span className="label">{t("SĐT:")}</span>
                                            <span className="value">{selectedOrder.reservation?.phone}</span>
                                        </div>

                                        {selectedOrder.reservation && <>
                                            <hr className="divider" />
                                            <h6 className="info-card-title">{t("Yêu cầu Đặt bàn")}</h6>
                                            <div className="info-item">
                                                <span className="label">{t("Giờ:")}</span>
                                                <span className="value">{dateTimeInVietnam.format(new Date(selectedOrder.reservation.date))}</span>
                                            </div>
                                            <div className="info-item">
                                                <span className="label">{t("Khách:")}</span>
                                                <span className="value">{selectedOrder.reservation.people} {t("người")}</span>
                                            </div>
                                            <div className="info-item">
                                                <span className="label">{t("Ghi chú:")}</span>
                                                <span className="value note">{selectedOrder.reservation.note || t('Không có')}</span>
                                            </div>
                                        </>}
                                    </div>

                                    {/* --- NÚT IN HÓA ĐƠN --- */}
                                    <div className="action-buttons-stack mt-3">
                                        <Button
                                            variant="dark"
                                            className="w-100 mb-2 d-inline-flex align-items-center justify-content-center gap-2"
                                            onClick={handleOpenInvoice}
                                        >
                                            <Printer size={17} aria-hidden="true" />
                                            <span>{t("Xem & In Hóa Đơn")}</span>
                                        </Button>

                                        <div className="mb-2">
                                            <strong>{t("Thanh toán")}</strong>
                                            {selectedOrder.payments?.filter(payment => payment.status === 'REFUND_REQUIRED').map(payment => (
                                                <div className="text-danger" key={payment.id}>{t("Cần đối soát")} {payment.amount.toLocaleString('vi-VN')} ₫ · VNPAY #{payment.transactionNo}
                                                    {(getCurrentUser() ?? {})?.role==='ADMIN'&&
                                                        <Form onSubmit={event=>recordRefund(event,payment.id)}>
                                                            <Form.Label>{t('Chỉ ghi nhận sau khi đã hoàn tiền bên ngoài VNPAY. Nhập mã chứng từ')}</Form.Label>
                                                            <Form.Control name="reference" required minLength={4} maxLength={80}/>
                                                            <Button type="submit" disabled={busy} variant="outline-danger">{t('Ghi nhận đã hoàn tiền')}</Button>
                                                        </Form>}
                                                </div>
                                            ))}
                                            {selectedOrder.payments?.filter(p=>p.status==='REFUNDED').map(p=><div key={p.id}>{t('Đã ghi nhận hoàn tiền')} · VNPAY #{p.transactionNo}</div>)}
                                            <div>{selectedOrder.paymentStatus === 'PAID' ? t('Đã thanh toán') :
                                                selectedOrder.paymentStatus === 'FAILED' ? t('Thanh toán thất bại') :
                                                selectedOrder.paymentMethod === 'VNPAY' ? t('Chờ VNPAY xác nhận') : hasReceipt(selectedOrder) ? t('Đã thu một phần') : t('Chưa thu tiền')}</div>
                                        </div>
                                        <div className="mb-2">
                                            <strong>{t("Chế biến")}</strong>
                                            <div>{{ PENDING: t('Chờ xác nhận'), CONFIRMED: t('Đã xác nhận'), COOKING: t('Đang nấu'),
                                                COMPLETED: t('Hoàn tất'), FAILED: t('Đã hủy') }[selectedOrder.orderStatus]}</div>
                                        </div>
                                        {canAssign(selectedOrder) &&
                                            <Button className="w-100 mb-2" variant="outline-secondary" disabled={busy}
                                                onClick={() => openAssignModal(selectedOrder)}>{t("Xếp bàn")}</Button>}
                                        {selectedActions.map(action => (
                                            <Button key={action.label} className="w-100 mb-2" disabled={busy}
                                                variant={action.destructive ? 'outline-danger' : 'outline-primary'}
                                                onClick={() => updateStatus(selectedOrder.id, action.updates)}>{action.label}</Button>
                                        ))}
                                    </div>
                                </Col>
                            </Row>
                        )}
                    </Modal.Body>
                </Modal>

                {/* MODAL 2: XẾP BÀN */}
                <Modal show={showAssignModal} onHide={() => setShowAssignModal(false)} size="lg" centered className="modal-custom">
                    <Modal.Header closeButton>
                        <Modal.Title>{t("Xếp bàn đơn #")}{selectedOrder?.id}</Modal.Title>
                    </Modal.Header>
                    <Modal.Body>
                        <Form.Group controlId="assign-guests" className="mb-3">
                            <Form.Label>{vi?'Số khách':'Guests'}</Form.Label>
                            <Form.Control type="number" min={1} value={assignGuests} disabled={!!selectedOrder?.reservation?.people} onChange={e=>setAssignGuests(e.target.value)}/>
                        </Form.Group>
                        <div className="table-selection-grid">
                            {tables.length > 0 ? tables.map(table => (
                                <button type="button" key={table.id} disabled={busy || table.status !== 'EMPTY'||!Number.isInteger(+assignGuests)||+assignGuests<1||+assignGuests>table.capacity}
                                    className={`table-select-card text-start ${table.status === 'EMPTY' ? 'card-free' : 'card-busy'}`}
                                    onClick={() => handleAssignTable(table.id)}>
                                    <span className="select-card-body d-block">
                                        <span className="select-card-name d-block">{table.name}</span>
                                        <span className="select-card-info d-block">{table.capacity} {t("ghế")}</span>
                                        <span className="select-card-status d-block">{table.status === 'EMPTY' ? t('Sẵn sàng') : t('Đang dùng')}</span>
                                    </span>
                                </button>
                            )) : <p>{t("Chưa có bàn nào trong hệ thống.")}</p>}
                        </div>
                    </Modal.Body>
                </Modal>

                {transfer && <Modal centered show onHide={() => !busy && setTransfer(null)}>
                    <Form onSubmit={event => {
                        event.preventDefault();
                        if (busy) return;
                        const values = new FormData(event.currentTarget);
                        const receivedAmount = Number(values.get('receivedAmount'));
                        const transferMemo = values.get('transferMemo').trim().toUpperCase().replace(/\s+/g, ' ');
                        if (receivedAmount !== transfer.order.totalPrice || transferMemo !== 'ORDER ' + transfer.order.id) {
                            toast.error(t('Số tiền hoặc nội dung chuyển khoản không khớp.'));
                            return;
                        }
                        void executeOrderUpdate(transfer.order.id, {...transfer.updates, receivedAmount, transferMemo});
                    }}>
                        <Modal.Header closeButton><Modal.Title>{t('Đối chiếu chuyển khoản')} · {transfer.order.paymentMethod === 'MOMO' ? 'MoMo' : 'VietQR'}</Modal.Title></Modal.Header>
                        <Modal.Body>
                            <strong>ORDER {transfer.order.id} · {transfer.order.totalPrice.toLocaleString('vi-VN')} ₫</strong>
                            <p>{t('Kiểm tra giao dịch trong tài khoản nhận tiền rồi nhập thông tin thực nhận.')}</p>
                            <Form.Group controlId="receivedAmount">
                                <Form.Label>{t('Số tiền thực nhận')} (₫)</Form.Label>
                                <Form.Control name="receivedAmount" required autoFocus type="number" min="1" step="1" autoComplete="off" />
                            </Form.Group>
                            <Form.Group className="mt-3" controlId="transferMemo">
                                <Form.Label>{t('Nội dung chuyển khoản')}</Form.Label>
                                <Form.Control name="transferMemo" required autoComplete="off" maxLength={100} />
                            </Form.Group>
                        </Modal.Body>
                        <Modal.Footer>
                            <Button disabled={busy} variant="secondary" onClick={() => setTransfer(null)}>{t('Hủy')}</Button>
                            <Button disabled={busy} type="submit">{t('Xác nhận đã nhận')}</Button>
                        </Modal.Footer>
                    </Form>
                </Modal>}
                <ConfirmModal
                    show={Boolean(confirmDialog)}
                    title={confirmDialog?.title}
                    message={confirmDialog?.message}
                    confirmLabel={confirmDialog?.confirmLabel}
                    variant={confirmDialog?.variant}
                    busy={busy}
                    onCancel={() => setConfirmDialog(null)}
                    onConfirm={async () => {
                        if (!confirmDialog || busy) return;
                        await confirmDialog.onConfirm();
                        setConfirmDialog(null);
                    }}
                />
            </Container>
        </>
    );
};

export default AdminOrderPage;
