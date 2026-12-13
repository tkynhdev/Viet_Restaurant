/* global __QR_LAN_HOST__ */
import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Container, Button, Modal, Form } from 'react-bootstrap';
import axios from 'axios';
import { toast } from 'react-toastify';
import MyNavbar from '../components/MyNavbar';
import { createAuthenticatedSocket } from '../utils/authenticatedSocket';
import PosModal from '../components/PosModal';
import QRCode from 'qrcode';
import { formatVnd, printTableDocument } from '../utils/tableOrder';
import './TableManagerPage.css';

// Kết nối đến server
const TableManagerPage = () => {
    const [pos, setPos] = useState(null);
    const [manageTables, setManageTables] = useState(false);
    const [params, setParams] = useSearchParams();
    const tableFilter = ['OCCUPIED', 'EMPTY'].includes(params.get('status')) ? params.get('status') : 'all';
    const [tables, setTables] = useState([]);
    const [showAddModal, setShowAddModal] = useState(false);
    const [newTable, setNewTable] = useState({ name: '', capacity: 4 });

    const token = localStorage.getItem('token');
    const isAdmin = JSON.parse(localStorage.getItem('user') || '{}').role === 'ADMIN';
    const config = { headers: { Authorization: `Bearer ${token}` } };

    useEffect(() => {
        // Lắng nghe tín hiệu cập nhật trạng thái bàn
        const handleTableUpdate = (updatedTable) => {
            toast.info(`Bàn ${updatedTable.name} đã được cập nhật!`);

            // Cập nhật giao diện mà không cần gọi API (thêm mới nếu chưa có)
            setTables(prevTables => {
                const exists = prevTables.some(table => table.id === updatedTable.id);
                return exists
                    ? prevTables.map(table => table.id === updatedTable.id ? updatedTable : table)
                    : [...prevTables, updatedTable];
            });
        };

        const handleTableDelete = ({ id }) => {
            setTables(prevTables => prevTables.filter(table => table.id !== id));
        };

        const socket = createAuthenticatedSocket();
        socket.on('connect', fetchTables);
        queueMicrotask(fetchTables);
        socket.on('table_status_updated', handleTableUpdate);
        socket.on('table_deleted', handleTableDelete);

        // Dọn dẹp
        socket.connect();
        return () => {
            socket.disconnect();
            socket.off('table_status_updated', handleTableUpdate);
            socket.off('table_deleted', handleTableDelete);
        };
    }, []);

    const fetchTables = async () => {
        try {
            const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/tables`);
            setTables(res.data);
        } catch (err) {
            console.error(err);
        }
    };

    const handleAddTable = async () => {
        if (!newTable.name) return toast.warning('Nhập tên bàn!');
        try {
            await axios.post(`${import.meta.env.VITE_API_URL}/api/tables`, newTable, config);
            toast.success('Thêm bàn thành công');
            setShowAddModal(false);
            setNewTable({ name: '', capacity: 4 });
            fetchTables();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Lỗi thêm bàn');
        }
    };

    const [qr, setQr] = useState(null);
    const [visit, setVisit] = useState(null);
    const [settling, setSettling] = useState(false);
    const [openingTable, setOpeningTable] = useState(false);

    const showQr = async table => {
        try {
            const { data } = await axios.get(import.meta.env.VITE_API_URL + '/api/tables/' + table.id + '/qr-code', config);
            const url = new URL('/table-order/' + table.id + '/' + data.code,
                import.meta.env.VITE_QR_PUBLIC_ORIGIN || location.origin);
            if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && __QR_LAN_HOST__) {
                url.hostname = __QR_LAN_HOST__;
            }
            const image = await QRCode.toDataURL(url.href, { width: 320, margin: 4 });
            setQr({
                name: table.name, url: url.href, image,
                localOnly: ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
            });
        } catch (error) {
            toast.error(error.response?.data?.message || 'Không thể tạo QR.');
        }
    };

    const loadVisit = async table => {
        const { data } = await axios.get(import.meta.env.VITE_API_URL + '/api/tables/' + table.id + '/visit', config);
        setPaymentMethod('CASH');
        const history = await axios.get(import.meta.env.VITE_API_URL + '/api/tables/' + table.id + '/history', config);
        setVisit({ ...data, table, history: history.data });
    };

    const [paymentMethod, setPaymentMethod] = useState('CASH');
    const settle = async () => {
        setSettling(true);
        try {
            const { data } = await axios.post(import.meta.env.VITE_API_URL + '/api/tables/' + visit.table.id + '/visit/checkout', {
                visitId: visit.visitId, expectedDue: due, paymentMethod, orderIds: visit.orders.map(order => order.id)
            }, config);
            setVisit({ ...visit, orders: data.orders, closed: true });
            fetchTables();
        } catch (error) {
            toast.error(error.response?.data?.message || 'Không thể thanh toán lượt.');
            if (error.response?.status === 409) await loadVisit(visit.table).catch(() => setVisit(null));
        } finally {
            setSettling(false);
        }
    };

    const printVisit = () => {
        const content = document.createElement('div');
        content.textContent = visit.orders.filter(order => order.orderStatus !== 'FAILED').flatMap(order => [
            'Đơn #' + order.id + ' · ' + ({ CASH: 'Tiền mặt', BANK: 'Chuyển khoản' }[order.paymentMethod] || order.paymentMethod), ...order.items.map(item => item.quantity + ' × ' + item.menu.name + ' — ' + formatVnd(item.quantity * item.price)),
            ...(order.discount > 0 ? ['Giảm giá (' + order.voucherCode + '): −' + formatVnd(order.discount)] : []), ''
        ]).concat('Tổng hóa đơn: ' + formatVnd(visitTotal)).join('\n');
        printTableDocument('Hóa đơn · ' + visit.table.name, content);
    };

    const visitTotal = (visit?.orders ?? []).filter(order => order.orderStatus !== 'FAILED').reduce((sum, order) => sum + order.totalPrice, 0);
    const due = (visit?.orders ?? []).filter(order => order.orderStatus !== 'FAILED' && order.paymentStatus !== 'PAID').reduce((sum, order) => sum + order.totalPrice, 0);

    const openTable = async () => {
        if (openingTable || !visit) return;
        setOpeningTable(true);
        try {
            await axios.put(import.meta.env.VITE_API_URL + '/api/tables/' + visit.table.id, { status: 'OCCUPIED' }, config);
            await loadVisit(visit.table);
            await fetchTables();
        } catch (error) {
            toast.error(error.response?.data?.message || 'Không thể mở bàn.');
        } finally {
            setOpeningTable(false);
        }
    };

    const showTableDetails = table => loadVisit(table).catch(error => {
        toast.error(error.response?.data?.message || 'Không thể tải thông tin bàn.');
    });

    const tablesToShow = tables.filter(table => tableFilter === 'all' || table.status === tableFilter)
        .sort((a, b) => a.name.localeCompare(b.name, 'vi', { numeric: true }));

    const deleteTable = async (id) => {
        if (!window.confirm('Xóa bàn này?')) return;
        try {
            await axios.delete(`${import.meta.env.VITE_API_URL}/api/tables/${id}`, config);
            toast.success('Đã xóa');
            setTables(previous => previous.filter(table => table.id !== id));
        } catch (err) {
            toast.error(err.response?.data?.message || 'Không thể xóa bàn này');
        }
    }

    return (
        <>
            <MyNavbar />
            {pos && <PosModal tables={tables} initialTableId={pos.tableId} close={created => {
                setPos(null);
                if (created) {
                    fetchTables();
                    if (visit) showTableDetails(visit.table);
                }
            }} />}
            <Modal show={Boolean(qr)} onHide={() => setQr(null)}>
                <Modal.Header closeButton><Modal.Title>QR gọi món · {qr?.name}</Modal.Title></Modal.Header>
                <Modal.Body className="text-center">{qr && <>
                    {qr.localOnly && <p className="alert alert-warning">Mã hiện dùng localhost. Mở trang này bằng địa chỉ LAN hoặc cấu hình VITE_QR_PUBLIC_ORIGIN để quét bằng điện thoại.</p>}
                    <img src={qr.image} alt={"QR " + qr.name} className="img-fluid" />
                    <div><a href={qr.url} target="_blank" rel="noreferrer">Mở thực đơn tại bàn</a></div>
                </>}</Modal.Body>
                <Modal.Footer><Button onClick={() => {
                    const image = document.createElement("img");
                    image.width = 320;
                    image.onload = () => printTableDocument(qr.name, image);
                    image.src = qr.image;
                }}>In mã QR</Button></Modal.Footer>
            </Modal>
            <Modal show={Boolean(visit) && !qr && !pos} onHide={settling || openingTable ? undefined : () => setVisit(null)} scrollable>
                <Modal.Header closeButton={!settling && !openingTable}><Modal.Title>{visit?.table.name}</Modal.Title></Modal.Header>
                <Modal.Body>
                    {Boolean(visit?.history?.length) && <Form.Select aria-label="Mở lại hóa đơn" value={visit.closed ? visit.visitId : ''} onChange={async event => {
                        try {
                            if (!event.target.value) return await loadVisit(visit.table);
                            const { data } = await axios.get(import.meta.env.VITE_API_URL + '/api/tables/' + visit.table.id + '/history/' + event.target.value, config);
                            setVisit({ ...visit, ...data });
                        } catch { toast.error('Không tải được hóa đơn.'); }
                    }}>
                        <option value="">Lượt hiện tại</option>
                        {visit.history.map(row => <option key={row.id} value={row.id}>Hóa đơn · {new Date(row.closedAt).toLocaleString('vi-VN')}</option>)}
                    </Form.Select>}
                    {!visit?.visitId && <p>Bàn đang trống. Mở bàn để nhận đơn gọi món bằng QR.</p>}
                    {visit?.visitId && <>
                        <h3 className="h6">{visit.closed ? 'Hóa đơn đã chốt' : 'Đơn trong lượt phục vụ'}</h3>
                        {visit.orders.length === 0 && <p className="text-muted">Bàn chưa gọi món.</p>}
                    </>}
                    {visit?.orders.map(order => <div key={order.id} className="border-bottom py-2">
                        <strong>Đơn #{order.id} · {formatVnd(order.totalPrice)}</strong>
                        {order.orderStatus === "FAILED" && " · Đã hủy"}
                        {order.paymentStatus === "PAID" && " · Đã thanh toán"}
                        {order.discount > 0 && <div>Giảm giá {order.voucherCode} · {formatVnd(order.discount)}</div>}
                        <ul className="mb-0">{order.items.map(item => <li key={item.id}>{item.quantity} × {item.menu.name}</li>)}</ul>
                    </div>)}
                    {visit?.visitId && <div className="mt-3 border-top pt-3">
                        <div>Tổng hóa đơn <strong>{formatVnd(visitTotal)}</strong></div>
                        <div>Đã thanh toán <strong>{formatVnd(visitTotal - due)}</strong></div>
                        {!visit.closed && due > 0 && <Form.Group className="my-2" controlId="settlementMethod">
                            <Form.Label>Phương thức thực nhận</Form.Label>
                            <Form.Select value={paymentMethod} disabled={settling} onChange={event => setPaymentMethod(event.target.value)}>
                                <option value="CASH">Tiền mặt</option><option value="BANK">Chuyển khoản</option>
                            </Form.Select>
                        </Form.Group>}
                        <div>Còn phải thu <strong>{formatVnd(due)}</strong></div>
                    </div>}
                </Modal.Body>
                <Modal.Footer>
                    {visit && !visit.closed && <Button variant="outline-secondary" disabled={settling || openingTable}
                        onClick={() => showQr(visit.table)}>Xem mã QR</Button>}
                    {visit && !visit.visitId && <Button disabled={openingTable} onClick={openTable}>
                        {openingTable ? 'Đang mở bàn…' : 'Mở bàn'}
                    </Button>}
                    {visit?.visitId && !visit.closed && <>
                        <Button variant="outline-primary" disabled={settling} onClick={() => setPos({ tableId: visit.table.id })}>Thêm món</Button>
                        <Button disabled={settling} onClick={settle}>
                            {settling ? 'Đang xử lý…' : due ? 'Thu ' + formatVnd(due) + ' và trả bàn' : 'Trả bàn'}
                        </Button>
                    </>}
                    {visit?.closed && <Button onClick={printVisit}>In hóa đơn</Button>}
                </Modal.Footer>
            </Modal>
            <Container className="page-container">
                <div className="page-header flex-wrap gap-3">
                    <h1 className="page-title">Bàn và thu ngân</h1>
                    <div className="d-flex flex-wrap gap-2">
                        <Button onClick={() => setPos({})}>Tạo đơn mang về</Button>
                        {isAdmin && <Button variant="outline-secondary" onClick={() => setManageTables(previous => !previous)}>
                            {manageTables ? 'Xong quản lý bàn' : 'Quản lý bàn'}
                        </Button>}
                    </div>
                </div>
                <div className="d-flex flex-wrap gap-2 align-items-center mb-3">
                    <Form.Select className="w-auto" aria-label="Lọc trạng thái bàn" value={tableFilter} onChange={e => setParams(e.target.value === 'all' ? {} : { status: e.target.value }, { replace: true })}>
                        <option value="all">Tất cả bàn</option><option value="EMPTY">Bàn trống</option><option value="OCCUPIED">Bàn đang phục vụ</option>
                    </Form.Select>
                    {isAdmin && manageTables && <Button variant="outline-primary" onClick={() => setShowAddModal(true)}>Thêm bàn mới</Button>}
                </div>
                {tablesToShow.length === 0 && <p role="status">Không có bàn phù hợp.</p>}
                <div className="table-map-grid">
                    {tablesToShow.map(table => (
                        <div key={table.id} className="table-card">
                            {/* Header hiển thị trạng thái màu sắc */}
                            <div className={`table-card-header ${table.status === 'EMPTY' ? 'status-empty' : 'status-occupied'}`}>
                                <div className="status-icon">
                                    {/* Icon bàn ăn (có thể thay bằng icon svg nếu muốn) */}
                                    <i className="bi bi-display"></i>
                                </div>
                                <span className="status-label">
                                    {table.status === 'EMPTY' ? 'TRỐNG' : 'ĐANG DÙNG'}
                                </span>
                            </div>

                            <div className="table-card-body">
                                <h5 className="table-name">{table.name}</h5>
                                <div className="table-meta">
                                    <span className="capacity-badge">
                                        <i className="bi bi-people-fill"></i> {table.capacity} ghế
                                    </span>
                                </div>
                            </div>

                            <div className="table-card-footer">
                                <Button variant={table.status === 'EMPTY' ? 'outline-primary' : 'primary'}
                                    onClick={() => showTableDetails(table)}>
                                    {table.status === 'EMPTY' ? 'Xem bàn' : 'Xem lượt phục vụ'}
                                </Button>
                                {isAdmin && manageTables && table.status === 'EMPTY' &&
                                    <Button variant="outline-danger" onClick={() => deleteTable(table.id)}>Xóa bàn</Button>}
                            </div>
                        </div>
                    ))}
                </div>

                {/* Modal Thêm Bàn */}
                <Modal show={showAddModal} onHide={() => setShowAddModal(false)} centered className="modal-custom">
                    <Modal.Header closeButton>
                        <Modal.Title>Thêm bàn mới</Modal.Title>
                    </Modal.Header>
                    <Modal.Body>
                        <Form>
                            <Form.Group className="mb-3">
                                <Form.Label>Tên bàn</Form.Label>
                                <Form.Control
                                    type="text"
                                    placeholder="Ví dụ: Bàn 1, VIP 2..."
                                    onChange={e => setNewTable({ ...newTable, name: e.target.value })}
                                />
                            </Form.Group>
                            <Form.Group className="mb-3">
                                <Form.Label>Số ghế tối đa</Form.Label>
                                <Form.Control
                                    type="number"
                                    value={newTable.capacity}
                                    onChange={e => setNewTable({ ...newTable, capacity: e.target.value })}
                                />
                            </Form.Group>
                        </Form>
                    </Modal.Body>
                    <Modal.Footer>
                        <Button className="btn-save-modal" onClick={handleAddTable}>Lưu bàn mới</Button>
                    </Modal.Footer>
                </Modal>
            </Container>
        </>
    );
};

export default TableManagerPage;