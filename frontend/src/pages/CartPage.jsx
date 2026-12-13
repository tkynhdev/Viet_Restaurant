import { useRef, useState } from 'react';
import { v4 as uuid } from 'uuid';
import { Container, Row, Col, Table, Button, Form, Card, Image } from 'react-bootstrap';
import { useCart } from '../context/CartContext';
import { useNavigate, Link } from 'react-router-dom';
import axios from 'axios';
import { toast } from 'react-toastify';
import { checkoutKey, readCheckout, readCheckoutDraft, checkoutDraftKey, requestVnpayUrl, momoRecipient } from '../utils/checkoutPayment';
import { FALLBACK_FOOD_IMAGE, handleImageError } from '../utils/imageFallback';
import './CartPage.css';

const paymentMethods = [
    { value: 'BANK', label: 'Chuyển khoản (VietQR)', detail: 'Mã VietQR hiển thị sau khi tạo đơn.' },
    { value: 'VNPAY', label: 'Cổng VNPAY', detail: 'Bạn sẽ được chuyển sang VNPAY để thanh toán.' },
    { value: 'MOMO', label: 'MoMo cá nhân', detail: 'Chuyển vào số ' + momoRecipient + '. Số tiền và nội dung theo mã đơn hiển thị sau khi đặt món.' },
    { value: 'CASH', label: 'Tiền mặt tại quầy', detail: 'Thanh toán khi đến nhà hàng.' }
];

const CartPage = () => {
    const { cart, decreaseQuantity, addToCart, removeFromCart, toggleCheck, totalPrice, removeOrderedItems } = useCart();
    const navigate = useNavigate();
    const user = JSON.parse(localStorage.getItem('user') || '{}');

    const [isLoading, setIsLoading] = useState(false);
    const sending = useRef(false);
    const [code, setCode] = useState('');
    const [preview, setPreview] = useState(null);
    const [checkingCode, setCheckingCode] = useState(false);
    const [placedOrder, setPlacedOrder] = useState(readCheckout);
    const [draft, setDraft] = useState(readCheckoutDraft);
    const [checkoutError, setCheckoutError] = useState('');
    const selectedItems = cart.filter(item => item.checked);
    const fingerprint = JSON.stringify(selectedItems.map(({ id, quantity }) => ({ id, quantity })));
    const applied = preview?.fingerprint === fingerprint && preview.voucherCode === code.trim().toUpperCase() ? preview : null;
    const amountDue = applied?.totalPrice ?? totalPrice;

    const applyVoucher = async () => {
        setCheckingCode(true);
        try {
            const { data } = await axios.post(import.meta.env.VITE_API_URL + '/api/vouchers/apply', {
                code, cartItems: selectedItems
            });
            setPreview({ ...data, fingerprint });
        } catch (err) {
            setPreview(null);
            toast.error(err.response?.data?.message || 'Không kiểm tra được mã.');
        } finally {
            setCheckingCode(false);
        }
    };
    const [info, setInfo] = useState({
        name: user.username || '',
        phone: '',
        date: '',
        people: 2,
        note: '',
        paymentMethod: 'BANK'
    });

    // CẤU HÌNH TÀI KHOẢN NHẬN TIỀN 
    const BANK_INFO = {
        BANK_ID: 'BIDV',
        ACCOUNT_NO: '1110558996',
        ACCOUNT_NAME: 'NGUYEN DUC THINH',
        TEMPLATE: 'compact2'
    };

    const handleCheckout = async (e) => {
        e.preventDefault();
        if (sending.current || checkingCode) return;
        if (!placedOrder && !draft && code.trim() && !applied) return toast.info('Hãy áp dụng lại hoặc xóa mã trước khi đặt món.');
        if (!placedOrder && !draft && selectedItems.length === 0) return toast.error('Vui lòng tick chọn món!');

        sending.current = true;
        setIsLoading(true);
        setCheckoutError('');

        try {
            const token = localStorage.getItem('token');
            const config = token ? { headers: { Authorization: `Bearer ${token}` } } : {};

            let order = placedOrder;
            if (!order) {
                const payload = draft || {
                    requestId: uuid(),
                    cartItems: selectedItems.map(({ id, quantity }) => ({ id, quantity })),
                    expectedTotal: amountDue,
                    voucherCode: applied?.voucherCode,
                    paymentMethod: info.paymentMethod,
                    bookingInfo: {
                        name: info.name,
                        phone: info.phone,
                        date: new Date(info.date + '+07:00').toISOString(),
                        people: Number(info.people),
                        note: info.note
                    }
                };
                sessionStorage.setItem(checkoutDraftKey(), JSON.stringify(payload));
                setDraft(payload);
                const response = await axios.post(import.meta.env.VITE_API_URL + '/api/orders', payload, { ...config, timeout: 12000 });
                order = response.data;
                sessionStorage.removeItem(checkoutDraftKey());
                setDraft(null);
                removeOrderedItems(payload.cartItems);
            }
            if (order.paymentStatus !== 'PAID' && ['VNPAY', 'BANK', 'MOMO'].includes(order.paymentMethod)) {
                const { id, totalPrice, paymentMethod, paymentStatus, paymentToken } = order;
                const pending = { id, totalPrice, paymentMethod, paymentStatus, paymentToken };
                setPlacedOrder(pending);
                sessionStorage.setItem(checkoutKey(), JSON.stringify(pending));
            }

            // XỬ LÝ THEO TỪNG PHƯƠNG THỨC
            if (order.paymentMethod === 'VNPAY' && order.paymentStatus !== 'PAID' && order.totalPrice > 0) {
                window.location.assign(await requestVnpayUrl(order));

            } else if (order.paymentStatus === 'PAID') {
                toast.success('Đã đặt món. Đơn không cần thu thêm.');
                navigate(token ? '/profile' : '/');

            } else if (order.paymentMethod === 'CASH') {
                toast.success('Đặt món thành công! Vui lòng thanh toán tại quầy.');
                navigate(token ? '/profile' : '/');
            }

        } catch (err) {
            if (!placedOrder && [400, 409].includes(err.response?.status)) {
                sessionStorage.removeItem(checkoutDraftKey());
                setDraft(null);
            }
            setCheckoutError(err.response?.data?.message || 'Không thể xử lý đơn. Vui lòng thử lại.');
        } finally {
            sending.current = false;
            setIsLoading(false);
        }
    };

    const leaveCheckout = () => {
        sessionStorage.removeItem(checkoutKey());
        setPlacedOrder(null);
        setCheckoutError('');
    };

    if (placedOrder) return (
        <Container className="py-4">
            <h2>Đơn #{placedOrder.id}</h2>
            {checkoutError && <p role="alert" className="alert alert-danger">{checkoutError}</p>}
            <p>Số tiền phải trả <strong>{placedOrder.totalPrice.toLocaleString('vi-VN')} ₫</strong></p>
            {placedOrder.paymentMethod === 'VNPAY' && placedOrder.totalPrice > 0 && (
                <Form onSubmit={handleCheckout}>
                    <Button type="submit" disabled={isLoading}>{isLoading ? 'Đang mở VNPAY…' : 'Mở cổng thanh toán VNPAY'}</Button>
                </Form>
            )}
            {placedOrder.paymentMethod === 'BANK' && placedOrder.paymentStatus !== 'PAID' && <>
                <p>Chuyển khoản cho {BANK_INFO.ACCOUNT_NAME}, nội dung ORDER {placedOrder.id}.</p>
                <Image alt="QR chuyển khoản của đơn" width={220} src={`https://img.vietqr.io/image/${BANK_INFO.BANK_ID}-${BANK_INFO.ACCOUNT_NO}-${BANK_INFO.TEMPLATE}.png?amount=${placedOrder.totalPrice}&addInfo=${encodeURIComponent('ORDER ' + placedOrder.id)}`} />
            </>}
            {placedOrder.paymentMethod === 'MOMO' && placedOrder.paymentStatus !== 'PAID' && (
                <div className="alert alert-light">
                    <h3 className="h5">Chuyển tiền qua MoMo</h3>
                    <p className="mb-1">Số nhận <strong>{momoRecipient}</strong></p>
                    <p className="mb-1">Nội dung <strong>ORDER {placedOrder.id}</strong></p>
                    <p className="mb-0">Nhà hàng sẽ xác nhận sau khi nhận tiền.</p>
                </div>
            )}
            <div className="mt-3 d-flex flex-wrap gap-3 align-items-center">
                {localStorage.getItem('token')
                    ? <Link to="/profile" onClick={placedOrder.paymentMethod === 'VNPAY' ? undefined : leaveCheckout}>Xem đơn hàng trong Hồ sơ</Link>
                    : <Link to="/" onClick={placedOrder.paymentMethod === 'VNPAY' ? undefined : leaveCheckout}>Về trang chủ</Link>}
                {placedOrder.paymentMethod === 'VNPAY' && <Button variant="outline-secondary" disabled={isLoading} onClick={leaveCheckout}>
                    Quay lại giỏ hàng
                </Button>}
            </div>
        </Container>
    );

    if (draft) return (
        <Container className="py-4">
            <h2>Kiểm tra lại đơn đang gửi</h2>
            <p>Giỏ hàng đang chờ xác nhận {draft.cartItems.reduce((sum, item) => sum + item.quantity, 0)} phần.
                Gửi lại sẽ kiểm tra đơn từ lần trước và chỉ tạo đơn nếu chưa có.</p>
            {checkoutError && <p role="alert" className="alert alert-danger">{checkoutError}</p>}
            <Form onSubmit={handleCheckout}>
                <Button type="submit" disabled={isLoading}>{isLoading ? 'Đang kiểm tra…' : 'Gửi lại yêu cầu'}</Button>
            </Form>
        </Container>
    );

    if (cart.length === 0) return (
        <Container className="empty-cart-container">
            <div className="empty-cart-content">
                <i className="bi bi-cart-x empty-icon"></i>
                <h3>Giỏ hàng của bạn đang trống</h3>
                <p>Hãy chọn những món ăn ngon tuyệt từ thực đơn của chúng tôi nhé!</p>
                <Link to="/" className="btn-back-home">Quay lại chọn món</Link>
            </div>
        </Container>
    );

    return (
        <Container className="cart-page-container">
            <h2 className="page-title">🛒 Giỏ Hàng Của Bạn</h2>
            <Row className="g-4">
                {/* CỘT TRÁI: DANH SÁCH MÓN */}
                <Col lg={7}>
                    <div className="cart-list-wrapper">
                        <Table responsive className="cart-table align-middle">
                            <thead>
                                <tr>
                                    <th style={{ width: '50px' }}>#</th>
                                    <th>Món ăn</th>
                                    <th>Đơn giá</th>
                                    <th className="text-center">Số lượng</th>
                                    <th className="text-end">Thành tiền</th>
                                    <th style={{ width: '50px' }}></th>
                                </tr>
                            </thead>
                            <tbody>
                                {cart.map(item => (
                                    <tr key={item.id} className={!item.checked ? 'item-unchecked' : ''}>
                                        <td className="text-center">
                                            <Form.Check
                                                type="checkbox"
                                                checked={item.checked}
                                                onChange={() => toggleCheck(item.id)}
                                                className="custom-checkbox"
                                            />
                                        </td>
                                        <td>
                                            <div className="cart-item-info">
                                                <div className="item-img-wrapper">
                                                    <Image src={item.imageUrl || FALLBACK_FOOD_IMAGE} className="item-img" onError={handleImageError} />
                                                </div>
                                                <span className="item-name">{item.name}</span>
                                            </div>
                                        </td>
                                        <td className="item-price">{item.price.toLocaleString()}đ</td>
                                        <td className="text-center">
                                            <div className="quantity-control">
                                                <button className="btn-qty" onClick={() => decreaseQuantity(item.id)}>-</button>
                                                <span className="qty-value">{item.quantity}</span>
                                                <button className="btn-qty" onClick={() => addToCart(item)}>+</button>
                                            </div>
                                        </td>
                                        <td className="item-total text-end">{(item.price * item.quantity).toLocaleString()}đ</td>
                                        <td className="text-end">
                                            <button className="btn-remove" onClick={() => removeFromCart(item.id)}>
                                                <i className="bi bi-trash"></i>
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </Table>
                    </div>

                    <div className="cart-summary-bar">
                        <Link to="/" className="continue-link">
                            <i className="bi bi-arrow-left"></i> Tiếp tục chọn món
                        </Link>
                        <div className="total-display">
                            <span>Tổng cộng:</span>
                            <span className="total-amount">{amountDue.toLocaleString('vi-VN')}đ</span>
                        </div>
                    </div>
                </Col>

                {/* CỘT PHẢI: FORM THANH TOÁN */}
                <Col lg={5}>
                    <Card className="checkout-card">
                        <Card.Header className="checkout-header">
                            THÔNG TIN THANH TOÁN
                        </Card.Header>
                        <Card.Body className="checkout-body">
                            <Form onSubmit={handleCheckout}>
                                <Form.Label htmlFor="voucher-code">Mã giảm giá</Form.Label>
                                <div className="d-flex gap-2 mb-2">
                                    <Form.Control id="voucher-code" value={code} onChange={event => { setCode(event.target.value); setPreview(null); }} maxLength={40} disabled={checkingCode || isLoading} />
                                    <Button type="button" variant="outline-primary" onClick={applyVoucher} disabled={!code.trim() || !selectedItems.length || checkingCode || isLoading}>Áp dụng</Button>
                                </div>
                                {applied && <p>Đã giảm {applied.discount.toLocaleString('vi-VN')}đ</p>}
                                <div className="form-section">
                                    <h6 className="section-label">Thông tin khách hàng</h6>
                                    <Row className="g-2 mb-2">
                                        <Col>
                                            <Form.Control className="form-input" type="text" value={info.name} onChange={e => setInfo({ ...info, name: e.target.value })} required placeholder="Họ tên" />
                                        </Col>
                                        <Col>
                                            <Form.Control className="form-input" type="text" value={info.phone} onChange={e => setInfo({ ...info, phone: e.target.value })} required placeholder="Số điện thoại" />
                                        </Col>
                                    </Row>
                                </div>

                                <div className="form-section">
                                    <h6 className="section-label">Thời gian & Số lượng</h6>
                                    <Row className="g-2 mb-2">
                                        <Col>
                                            <Form.Control className="form-input" type="datetime-local" value={info.date} onChange={e => setInfo({ ...info, date: e.target.value })} required />
                                        </Col>
                                        <Col xs={4}>
                                            <Form.Control className="form-input" type="number" min="1" value={info.people} onChange={e => setInfo({ ...info, people: e.target.value })} required placeholder="Khách" />
                                        </Col>
                                    </Row>
                                </div>

                                <fieldset className="form-section">
                                    <legend className="section-label">Phương thức thanh toán</legend>
                                    {paymentMethods.map(({ value, label, detail }) => {
                                        const checked = info.paymentMethod === value;
                                        return <label key={value} className={`payment-option d-block ${checked ? 'selected' : ''}`}>
                                            <span className="option-header">
                                                <input className="form-check-input" type="radio" name="paymentMethod" value={value}
                                                    checked={checked} disabled={isLoading}
                                                    onChange={() => setInfo(current => ({ ...current, paymentMethod: value }))} />
                                                <span className="option-name">{label}</span>
                                            </span>
                                            {checked && <span className="option-detail d-block">{detail}</span>}
                                        </label>;
                                    })}
                                </fieldset>

                                {checkoutError && <p role="alert" className="alert alert-danger">{checkoutError}</p>}
                                <Button className="btn-checkout" type="submit" disabled={isLoading || checkingCode}>
                                    {isLoading ? 'Đang xử lý...' : (info.paymentMethod === 'VNPAY' ? 'THANH TOÁN ONLINE' : 'XÁC NHẬN ĐẶT MÓN')}
                                </Button>
                            </Form>
                        </Card.Body>
                    </Card>
                </Col>
            </Row>
        </Container>
    );
};

export default CartPage;