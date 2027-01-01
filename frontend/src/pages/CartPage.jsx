import { getCurrentUser } from '../utils/savedState';
import { orderNote, validBookingPhone } from '../../culinary/cart-state.js';
import { dishName } from '../dishes';
import { t, useLocale } from '../locale';
import LanguageSwitch from '../components/LanguageSwitch';
import { useEffect, useRef, useState } from 'react';
import { v4 as uuid } from 'uuid';
import { Container, Row, Col, Button, Form, Card, Image } from 'react-bootstrap';
import { useCart } from '../context/CartContext';
import { useNavigate, Link } from 'react-router-dom';
import axios from 'axios';
import { toast } from 'react-toastify';
import { checkoutKey, readCheckout, readCheckoutDraft, checkoutDraftKey, requestVnpayUrl, momoRecipient } from '../utils/checkoutPayment';
import { FALLBACK_FOOD_IMAGE, handleImageError } from '../utils/imageFallback';
import BankTransfer from '../components/BankTransfer';
import VoucherPicker from '../components/VoucherPicker';
import { canShowBankTransfer } from '../utils/bankTransfer';
import { ShoppingBag } from 'lucide-react';
import './CartPage.css';

const CartPage = () => {
    const locale = useLocale();
const paymentMethods = [
    { value: 'BANK', label: t('Chuyển khoản (VietQR)'), detail: t('Mã VietQR hiển thị sau khi tạo đơn.') },
    { value: 'VNPAY', label: t('Cổng VNPAY'), detail: t('Bạn sẽ được chuyển sang VNPAY để thanh toán.') },
    { value: 'MOMO', label: t('MoMo cá nhân'), detail: t('Chuyển vào số ') + momoRecipient + t('. Số tiền và nội dung theo mã đơn hiển thị sau khi đặt món.') },
    { value: 'CASH', label: t('Tiền mặt tại quầy'), detail: t('Thanh toán khi đến nhà hàng.') }
];
    const { cart, decreaseQuantity, addToCart, removeFromCart, toggleCheck, setAllChecked, totalPrice, removeOrderedItems, refreshCatalog } = useCart();
    const navigate = useNavigate();
    const user = (getCurrentUser() ?? {});

    useEffect(()=>{
        const controller=new AbortController();
        let loading=false;
        const sync=async()=>{
            if(loading || document.hidden || !navigator.onLine)return;
            loading=true;
            try{
                const {data}=await axios.get(import.meta.env.VITE_API_URL + '/api/menu',{signal:controller.signal,timeout:8000});
                if(!controller.signal.aborted)refreshCatalog(data);
            }catch{ /* Retain the basket for the next sync. */ }
            finally{loading=false;}
        };
        sync();
        const timer=setInterval(sync,60000);
        window.addEventListener('online',sync);
        document.addEventListener('visibilitychange',sync);
        return ()=>{
            controller.abort();
            clearInterval(timer);
            window.removeEventListener('online',sync);
            document.removeEventListener('visibilitychange',sync);
        };
    },[refreshCatalog]);
    const [isLoading, setIsLoading] = useState(false);
    const sending = useRef(false);
    const [code, setCode] = useState('');
    const [preview, setPreview] = useState(null);
    const [checkingCode, setCheckingCode] = useState(false);
    const [placedOrder, setPlacedOrder] = useState(readCheckout);
    const [sync, setSync] = useState(null);
    const [retry, setRetry] = useState(0);
    useEffect(() => {
        if (!placedOrder) return;
        const controller = new AbortController();
        let timer, busy = false, done = false;
        const refresh = async () => {
            if (document.hidden || busy || done) return;
            clearTimeout(timer);
            busy = true;
            try {
                const token = localStorage.getItem('token');
                const { data } = await axios.post(import.meta.env.VITE_API_URL + '/api/orders/payment-status',
                    { orderId: placedOrder.id, paymentToken: placedOrder.paymentToken },
                    { signal: controller.signal, timeout: 8000, headers: token ? { Authorization: 'Bearer ' + token } : {} });
                if (controller.signal.aborted) return;
                if (data.id !== placedOrder.id) throw new Error();
                done = data.paymentStatus === 'PAID' || data.orderStatus === 'FAILED';
                if (done && readCheckout()?.id === data.id) sessionStorage.removeItem(checkoutKey());
                setSync({ source: placedOrder, data });
            } catch (error) {
                if (controller.signal.aborted) return;
                done = [401, 403, 404].includes(error.response?.status);
                setSync({ source: placedOrder, error: done
                    ? t('Không xác minh được đơn trong phiên này. Hãy kiểm tra với nhà hàng trước khi thanh toán.')
                    : t('Chưa kết nối được với nhà hàng. Hệ thống sẽ tự thử lại.') });
            } finally {
                busy = false;
                if (!done && !controller.signal.aborted) timer = setTimeout(refresh, 15000);
            }
        };
        refresh();
        document.addEventListener('visibilitychange', refresh);
        return () => {
            controller.abort();
            clearTimeout(timer);
            document.removeEventListener('visibilitychange', refresh);
        };
    }, [placedOrder, retry]);
    const [draft, setDraft] = useState(readCheckoutDraft);
    const [checkoutError, setCheckoutError] = useState('');
    const selectedItems = cart.filter(item => item.checked && item.isAvailable !== false);
    const eligibleItems = cart.filter(item=>item.isAvailable !== false);
    const allChecked = eligibleItems.length > 0 && eligibleItems.every(item => Boolean(item.checked));
    const someChecked = selectedItems.length > 0 && !allChecked;
    const selectAllRef = useRef(null);
    useEffect(() => {
        if (selectAllRef.current) {
            selectAllRef.current.indeterminate = someChecked;
        }
    }, [someChecked]);
    const fingerprint = JSON.stringify(selectedItems.map(({ id, quantity, price }) => ({ id, quantity, price })));
    const [automatic,setAutomatic]=useState(null);
    const [dealRevision,refreshDeal]=useState(0);
    const autoKey=!code.trim()&&!draft&&!placedOrder&&selectedItems.length?fingerprint:null;
    const skipDeal=Boolean(autoKey && automatic?.skipped && automatic.key===autoKey+':'+dealRevision);
    const autoVersion=autoKey+':'+dealRevision;
    useEffect(()=>{
        if(!autoKey||skipDeal)return;
        const ctrl=new AbortController();
        const timer=setTimeout(async()=>{
            try{
                const {data}=await axios.post(import.meta.env.VITE_API_URL+'/api/vouchers/best',
                    {cartItems:JSON.parse(autoKey).map(({id,quantity})=>({id,quantity}))},{signal:ctrl.signal,timeout:10000});
                if(!ctrl.signal.aborted)setAutomatic({key:autoVersion,best:data.best});
            }catch{
                if(!ctrl.signal.aborted)setAutomatic({key:autoVersion,failed:true});
            }
        },200);
        const poll=setTimeout(()=>refreshDeal(n=>n+1),60000);
        return ()=>{ctrl.abort();clearTimeout(timer);clearTimeout(poll);};
    },[autoKey,autoVersion,skipDeal]);
    const autoPending=autoKey&&automatic?.key!==autoVersion;
    const autoFailed=autoKey&&automatic?.key===autoVersion&&automatic.failed;
    const applied = autoKey ? (automatic?.key===autoVersion?automatic.best:null)
        : preview?.fingerprint === fingerprint && preview.voucherCode === code.trim().toUpperCase() ? preview : null;
    const amountDue = applied?.totalPrice ?? totalPrice;

    const applyVoucher = async (requestedCode = code) => {
        if (!requestedCode.trim() || !selectedItems.length || checkingCode || isLoading) return false;
        setCode(requestedCode);
        setPreview(null);
        setAutomatic(null);
        setCheckingCode(true);
        try {
            const { data } = await axios.post(import.meta.env.VITE_API_URL + '/api/vouchers/apply', {
                code: requestedCode, cartItems: selectedItems
            }, { timeout: 10000 });
            setPreview({ ...data, fingerprint });
            return true;
        } catch (err) {
            setPreview(null);
            toast.error(t(err.response?.data?.message) || t('Không kiểm tra được mã.'));
            return false;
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
    const handleCheckout = async (e) => {
        e.preventDefault();
        if (sending.current || checkingCode || autoPending || autoFailed) return;
        if (!placedOrder && !draft && code.trim() && !applied) return toast.info(t('Hãy áp dụng lại hoặc xóa mã trước khi đặt món.'));
        if (!placedOrder && !draft && selectedItems.some(item=>orderNote(item).length>160)) return toast.error(t('Ghi chú quá dài, vui lòng chỉnh lại trước khi đặt món.'));
        if (!placedOrder && !draft && selectedItems.length === 0) return toast.error(t('Vui lòng tick chọn món!'));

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
                    cartItems: selectedItems.map(item => ({ id:item.id, quantity:item.quantity, note:orderNote(item) })),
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
            if (order.paymentToken) {
                sessionStorage.setItem('viet-receipt-'+order.id, order.paymentToken);
                sessionStorage.setItem('viet-last-guest',String(order.id));
            }
            if (order.paymentStatus !== 'PAID' && ['VNPAY', 'BANK', 'MOMO'].includes(order.paymentMethod)) {
                const { id, totalPrice, paymentMethod, paymentStatus, paymentToken } = order;
                const pending = { id, totalPrice, paymentMethod, paymentStatus, paymentToken };
                setPlacedOrder(pending);
                sessionStorage.setItem(checkoutKey(), JSON.stringify(pending));
            }

            // XỬ LÝ THEO TỪNG PHƯƠNG THỨC
            if (order.paymentMethod === 'VNPAY' && order.paymentStatus !== 'PAID' && order.totalPrice > 0) {
                try {
                    window.location.assign(await requestVnpayUrl(order));
                } catch (error) {
                    const detail = t(error.response?.data?.message) || t('Chưa mở được cổng VNPAY.');
                    setCheckoutError(t('Đơn #') + order.id + ' ' + t('đã được tạo.') + ' ' + detail + ' ' + t('Bạn có thể mở lại VNPAY cho đơn này, không cần đặt món lại.'));
                }

            } else if (order.paymentStatus === 'PAID') {
                toast.success(t('Đã đặt món. Đơn không cần thu thêm.'));
                if (!token && import.meta.env.CULINARY_LOCAL && order.paymentToken) window.location.assign('/theo-doi-don.html?ma='+order.id);
                else navigate(token ? '/profile' : '/');

            } else if (order.paymentMethod === 'CASH') {
                toast.success(t('Đặt món thành công! Vui lòng thanh toán tại quầy.'));
                if (!token && import.meta.env.CULINARY_LOCAL && order.paymentToken) window.location.assign('/theo-doi-don.html?ma='+order.id);
                else navigate(token ? '/profile' : '/');
            }

        } catch (err) {
            if (!placedOrder && [400, 409].includes(err.response?.status)) {
                sessionStorage.removeItem(checkoutDraftKey());
                setDraft(null);
                refreshDeal(n=>n+1);
            }
            setCheckoutError(t(err.response?.data?.message) || t('Không thể xử lý đơn. Vui lòng thử lại.'));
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

    if (placedOrder) {
        const result = sync?.source === placedOrder ? sync : null;
        const current = result?.data;
        const message = !current ? (result?.error || t('Đang kiểm tra thanh toán…'))
            : current.orderStatus === 'FAILED' ? t('Đơn đã hủy. Vui lòng không chuyển tiền.')
            : current.paymentStatus === 'PAID' ? t('Nhà hàng đã xác nhận thanh toán.')
            : current.tableVisitId && current.paymentMethod !== 'VNPAY' ? t('Vui lòng thanh toán tại quầy theo hóa đơn bàn.')
            : null;
        if (message) return <Container className="py-4 receipt14">
            <h2>{t("Đơn #")}{placedOrder.id}</h2>
            <p role="status">{message}</p>
            {result?.error && <Button className="me-2" onClick={() => setRetry(value => value + 1)}>{t("Kiểm tra lại")}</Button>}
            {result && <Button variant="outline-secondary" onClick={leaveCheckout}>{t("Quay lại giỏ hàng")}</Button>}
        </Container>;
        return (
        <Container className="py-4 receipt14">
            <h2>{t("Đơn #")}{current.id}</h2>
            {checkoutError && <p role="alert" className="alert alert-danger">{checkoutError}</p>}
            <p>{t("Số tiền phải trả")} <strong>{current.totalPrice.toLocaleString('vi-VN')} ₫</strong></p>
            {current.paymentMethod === 'VNPAY' && current.totalPrice > 0 && (
                <Form onSubmit={handleCheckout}>
                    <Button type="submit" disabled={isLoading}>{isLoading ? t('Đang mở VNPAY…') : t('Mở cổng thanh toán VNPAY')}</Button>
                </Form>
            )}
            {canShowBankTransfer(current) && <BankTransfer order={current} />}
            {current.paymentMethod === 'MOMO' && current.paymentStatus !== 'PAID' && (
                <div className="alert alert-light">
                    <h3 className="h5">{t("Chuyển tiền qua MoMo")}</h3>
                    <p className="mb-1">{t("Số nhận")} <strong>{momoRecipient}</strong></p>
                    <p className="mb-1">{t("Nội dung")} <strong>ORDER {current.id}</strong></p>
                    <p className="mb-0">{t("Nhà hàng sẽ xác nhận sau khi nhận tiền.")}</p>
                </div>
            )}
            <div className="mt-3 d-flex flex-wrap gap-3 align-items-center">
                {localStorage.getItem('token')
                    ? <Link to="/profile" onClick={current.paymentMethod === 'VNPAY' ? undefined : leaveCheckout}>{t("Xem đơn hàng trong Hồ sơ")}</Link>
                    : <Link to="/" onClick={current.paymentMethod === 'VNPAY' ? undefined : leaveCheckout}>{t("Về trang chủ")}</Link>}
                {current.paymentMethod === 'VNPAY' && <Button variant="outline-secondary" disabled={isLoading} onClick={leaveCheckout}>
                    {t("Quay lại giỏ hàng")}
                </Button>}
            </div>
        </Container>
        );
    }

    if (draft) return (
        <Container className="py-4 receipt14">
            <h2>{t("Kiểm tra lại đơn đang gửi")}</h2>
            <p>{t("Giỏ hàng đang chờ xác nhận")} {draft.cartItems.reduce((sum, item) => sum + item.quantity, 0)} {t("phần. Gửi lại sẽ kiểm tra đơn từ lần trước và chỉ tạo đơn nếu chưa có.")}</p>
            {checkoutError && <p role="alert" className="alert alert-danger">{checkoutError}</p>}
            <Form onSubmit={handleCheckout}>
                <Button type="submit" disabled={isLoading}>{isLoading ? t('Đang kiểm tra…') : t('Gửi lại yêu cầu')}</Button>
            </Form>
        </Container>
    );

    if (cart.length === 0) return (
        <Container className="empty-cart-container">
            <div className="empty-cart-content"><img src={(import.meta.env.VITE_API_URL || '') + '/uploads/seed/pho-bo.jpg'} alt="" />
                <div className="d-flex justify-content-center mb-3 text-secondary" aria-hidden="true">
                    <ShoppingBag size={40} strokeWidth={1.75} />
                </div>
                <h3>{t("Giỏ hàng của bạn đang trống")}</h3>
                <p>{t("Hãy chọn những món ăn ngon tuyệt từ thực đơn của chúng tôi nhé!")}</p>
                {import.meta.env.CULINARY_LOCAL ? <a href="/thuc-don.html" className="btn-back-home">{t("Quay lại chọn món")}</a> : <Link to="/#menu" className="btn-back-home">{t("Quay lại chọn món")}</Link>}
            </div>
        </Container>
    );

    return (
        <Container className="cart-page-container">
            <header className="basket-intro"><LanguageSwitch /><div><small>{import.meta.env.CULINARY_LOCAL ? 'Culinary Delights' : 'VIET RESTAURANT'}</small><h1>{t("Giỏ hàng của bạn")}</h1></div>
                {import.meta.env.CULINARY_LOCAL ? <a href="/thuc-don.html">{t("+ Chọn thêm món")}</a> : <Link to="/#menu">{t("+ Chọn thêm món")}</Link>}</header>
            <Row className="g-4">
                {/* CỘT TRÁI: DANH SÁCH MÓN */}
                <Col lg={7}>
                    <section className="basket-list">
                        <div className="basket-list-header">
                            <h2>{t("Món đã chọn ·")} {selectedItems.length}/{cart.length}</h2>
                            <label className="basket-select-all">
                                <input
                                    ref={selectAllRef}
                                    type="checkbox"
                                    checked={allChecked}
                                    onChange={() => setAllChecked(!allChecked)}
                                />
                                <span>{t("Chọn tất cả")}</span>
                            </label>
                        </div>
                        {cart.map(item => <article key={item.id} className="basket-row">
                            <input type="checkbox" checked={Boolean(item.checked)} disabled={item.isAvailable === false} onChange={() => toggleCheck(item.id)} aria-label={t('Chọn ') + dishName(item.name, locale)} />
                            <Image src={item.imageUrl || FALLBACK_FOOD_IMAGE} alt="" onError={handleImageError}/>
                            <div><strong>{dishName(item.name, locale)}</strong>{item.isAvailable === false && <small role="status">Món tạm hết hàng</small>}{orderNote(item) && <small className="d-block text-muted">{orderNote(item)}</small>}<small>{item.price.toLocaleString('vi-VN')} {t("₫ / phần")}</small></div>
                            <div className="stepper14">
                                <button type="button" aria-label={t('Giảm ') + dishName(item.name, locale)} onClick={() => decreaseQuantity(item.id)}>−</button>
                                <output>{item.quantity}</output>
                                <button type="button" aria-label={t('Tăng ') + dishName(item.name, locale)} disabled={item.isAvailable === false} onClick={() => addToCart(item)}>+</button>
                            </div>
                            <strong>{(item.price * item.quantity).toLocaleString('vi-VN')} ₫</strong>
                            <button type="button" className="remove14" aria-label={t('Xóa ') + dishName(item.name, locale)} onClick={() => removeFromCart(item.id)}>{t("Xóa")}</button>
                        </article>)}
                    </section>
                    <div className="basket-bill" aria-label={t("Tóm tắt đơn hàng")}>
                        <div className="basket-bill-rows">
                            <div><span>{t("Tạm tính (")}{selectedItems.length} {t("món)")}</span><strong>{totalPrice.toLocaleString('vi-VN')} ₫</strong></div>
                            {autoPending&&<small role="status">{t('Đang tải')}</small>}
                            {autoFailed&&<Button type="button" variant="link" onClick={()=>{setAutomatic(null);refreshDeal(n=>n+1);}}>{t('Thử lại')}</Button>}
                            {autoFailed&&<Button type="button" variant="link" onClick={()=>setAutomatic({key:autoVersion,skipped:true})}>{locale==='vi'?'Tiếp tục với giá gốc':'Continue at regular prices'}</Button>}
                            {skipDeal&&<small role="status">{locale==='vi'?'Đang dùng giá gốc':'Using regular prices'}</small>}
                            {applied && <div><span>{t("Giảm giá (")}{applied.voucherCode})</span><strong>−{applied.discount.toLocaleString('vi-VN')} ₫</strong></div>}
                            <div className="basket-bill-total"><span>{t("Thanh toán")}</span><strong>{amountDue.toLocaleString('vi-VN')} ₫</strong></div>
                        </div>
                        <a href="#cart-checkout-card" className="basket-bill-jump d-lg-none">
                            {t("Tiếp tục đặt món")}
                        </a>
                    </div>
                </Col>

                {/* CỘT PHẢI: FORM THANH TOÁN */}
                <Col lg={5}>
                    <Card id="cart-checkout-card" className="checkout-card">
                        <Card.Header className="checkout-header">
                            {t("Thông tin đặt bàn")}
                        </Card.Header>
                        <Card.Body className="checkout-body">
                            <Form onSubmit={handleCheckout}>
                                <VoucherPicker items={selectedItems} subtotal={totalPrice} locale={locale}
                                    disabled={checkingCode || isLoading} appliedCode={applied?.voucherCode} onSelect={applyVoucher} />
                                <Form.Label htmlFor="voucher-code">{t("Mã giảm giá")}</Form.Label>
                                <div className="d-flex gap-2 mb-2">
                                    <Form.Control id="voucher-code" value={code} onChange={event => { setCode(event.target.value); setPreview(null); setAutomatic(null); }} maxLength={40} disabled={checkingCode || isLoading} />
                                    <Button type="button" variant="outline-primary" onClick={() => applyVoucher()} disabled={!code.trim() || !selectedItems.length || checkingCode || isLoading}>{t("Áp dụng")}</Button>
                                </div>
                                {applied && <p>{t("Đã giảm")} {applied.discount.toLocaleString('vi-VN')} ₫</p>}
                                <div className="form-section">
                                    <h6 className="section-label">{t("Thông tin khách hàng")}</h6>
                                    <Row className="g-2 mb-2">
                                        <Col>
                                            <label className="small mb-1" htmlFor="cart-name">{t("Họ tên")}</label>
                                            <Form.Control id="cart-name" className="form-input" type="text" value={info.name} onChange={e => setInfo({ ...info, name: e.target.value })} required placeholder={t("Họ tên")} />
                                        </Col>
                                        <Col>
                                            <label className="small mb-1" htmlFor="cart-phone">{t("Điện thoại")}</label>
                                            <Form.Control id="cart-phone" className="form-input" type="tel" autoComplete="tel" maxLength={30} onInput={e=>e.target.setCustomValidity(validBookingPhone(e.target.value)?'':t('Nhập số Việt Nam hợp lệ bắt đầu bằng 0 hoặc +84.'))} value={info.phone} onChange={e => setInfo({ ...info, phone: e.target.value })} required placeholder={t("Số điện thoại")} />
                                        </Col>
                                    </Row>
                                </div>

                                <div className="form-section">
                                    <h6 className="section-label">{t("Giờ đến và số khách")}</h6>
                                    <Row className="g-2 mb-2">
                                        <Col>
                                            <label className="small mb-1" htmlFor="cart-date">{t("Ngày giờ đến")}</label>
                                            <Form.Control id="cart-date" className="form-input" type="datetime-local" value={info.date} onChange={e => setInfo({ ...info, date: e.target.value })} required />
                                        </Col>
                                        <Col xs={4}>
                                            <label className="small mb-1" htmlFor="cart-people">{t("Số khách")}</label>
                                            <Form.Control id="cart-people" className="form-input" type="number" min="1" value={info.people} onChange={e => setInfo({ ...info, people: e.target.value })} required placeholder={t("Khách")} />
                                        </Col>
                                    </Row>
                                </div>

                                <fieldset className="form-section">
                                    <legend className="section-label">{t("Phương thức thanh toán")}</legend>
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
                                <div className="checkout-total-bar">
                                    <span>{t("Tổng thanh toán (")}{selectedItems.length} {t("món)")}</span>
                                    <strong>{amountDue.toLocaleString('vi-VN')} ₫</strong>
                                </div>
                                <Button className="btn-checkout" type="submit" disabled={Boolean(isLoading || checkingCode || autoPending || autoFailed || !selectedItems.length)}>
                                    {isLoading ? t('Đang xử lý...') : (info.paymentMethod === 'VNPAY' ? t('Mở VNPAY') : t('Xác nhận đặt món'))}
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