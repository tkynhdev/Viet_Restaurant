import { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { Container, Card, Button, Spinner } from 'react-bootstrap';
import axios from 'axios';
import { checkoutKey, readCheckout } from '../utils/checkoutPayment';
import './PaymentResult.css'; // Import CSS

const PaymentResult = () => {
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();
    const signedIn = Boolean(localStorage.getItem('token'));
    const [checkNumber, setCheckNumber] = useState(0);
    const [status, setStatus] = useState('loading'); // loading, success, failed

    useEffect(() => {
        const verifyPayment = async () => {
            try {
                // Lấy tất cả tham số trên URL
                const params = Object.fromEntries([...searchParams]);

                // Nếu không có tham số nào (user tự gõ link) thì về trang chủ
                if (Object.keys(params).length === 0) {
                    navigate('/');
                    return;
                }

                // Gọi Backend kiểm tra chữ ký bảo mật
                const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/payment/vnpay_return`, { params });

                if (['success', 'refund_required'].includes(res.data.status)) {
                    setStatus(res.data.status);
                    const pending = readCheckout();
                    if (pending && String(pending.id) === params.vnp_TxnRef) {
                        sessionStorage.removeItem(checkoutKey());
                    }
                } else {
                    setStatus(res.data.status === 'pending' ? 'pending' : 'failed');
                }
            } catch (err) {
                console.error(err);
                setStatus('failed');
            }
        };

        // Chạy hàm check ngay khi vào trang
        verifyPayment();
    }, [checkNumber, navigate, searchParams]);

    return (
        <div className="payment-result-wrapper">
            <Container className="d-flex justify-content-center align-items-center h-100">
                <Card className="payment-card">
                    <Card.Body className="p-0">

                        {/* TRẠNG THÁI: LOADING */}
                        {status === 'loading' && (
                            <div className="status-content loading-state">
                                <Spinner animation="border" className="custom-spinner mb-4" />
                                <h4 className="status-title">Đang xác thực giao dịch...</h4>
                                <p className="status-desc">Hệ thống đang xử lý kết quả thanh toán từ ngân hàng. <br />Vui lòng không tắt trình duyệt.</p>
                            </div>
                        )}

                        {/* TRẠNG THÁI: THÀNH CÔNG */}
                        {status === 'success' && (
                            <div className="status-content success-state">
                                <div className="icon-circle success-icon mb-4">
                                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
                                </div>
                                <h3 className="status-title text-success">Thanh toán Thành công!</h3>
                                <p className="status-desc">
                                    Cảm ơn bạn đã đặt món. <br />
                                    Đơn hàng đã được chuyển xuống bếp để chế biến ngay.
                                </p>

                                <div className="action-buttons">
                                    {signedIn && <Button className="btn-primary-action" onClick={() => navigate('/profile')}>
                                        Xem đơn hàng của tôi
                                    </Button>}
                                    <Button className="btn-secondary-action" onClick={() => navigate('/')}>
                                        Quay về trang chủ
                                    </Button>
                                </div>
                            </div>
                        )}

                        {status === 'refund_required' && (
                            <div className="status-content failed-state">
                                <h3>Giao dịch cần đối soát</h3>
                                <p>VNPAY đã ghi nhận giao dịch. Nhà hàng cần kiểm tra khoản tiền này để xử lý hoàn tiền.</p>
                                <Button onClick={() => navigate(signedIn ? '/profile' : '/#footer-section')}>
                                    {signedIn ? 'Xem đơn hàng của tôi' : 'Liên hệ nhà hàng'}
                                </Button>
                            </div>
                        )}

                        {status === 'pending' && (
                            <div className="status-content loading-state">
                                <h3>Đang chờ VNPAY xác nhận</h3>
                                <p>Hệ thống sẽ cập nhật đơn khi nhận đối soát từ VNPAY.</p>
                                <Button onClick={() => { setStatus('loading'); setCheckNumber(value => value + 1); }}>Kiểm tra lại</Button>
                            </div>
                        )}
                        {/* TRẠNG THÁI: THẤT BẠI */}
                        {status === 'failed' && (
                            <div className="status-content failed-state">
                                <div className="icon-circle failed-icon mb-4">
                                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                                </div>
                                <h3 className="status-title text-danger">Giao dịch Thất bại</h3>
                                <p className="status-desc">
                                    Quá trình thanh toán bị lỗi hoặc đã bị hủy. <br />
                                    Vui lòng kiểm tra lại hoặc chọn phương thức khác.
                                </p>

                                <div className="action-buttons">
                                    <Button className="btn-primary-action btn-retry" onClick={() => navigate(signedIn ? '/profile' : '/cart')}>
                                        {signedIn ? 'Xem đơn để thanh toán lại' : 'Quay lại giỏ hàng'}
                                    </Button>
                                    <Button className="btn-secondary-action" onClick={() => navigate('/')}>
                                        Về trang chủ
                                    </Button>
                                </div>
                            </div>
                        )}

                    </Card.Body>
                </Card>
            </Container>
        </div>
    );
};

export default PaymentResult;