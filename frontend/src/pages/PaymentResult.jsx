import LanguageSwitch from '../components/LanguageSwitch';
import { t, useLocale } from '../locale';
import { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { Container, Card, Button, Spinner } from 'react-bootstrap';
import axios from 'axios';
import { checkoutKey, readCheckout } from '../utils/checkoutPayment';
import './PaymentResult.css'; // Import CSS

const PaymentResult = () => {
    useLocale();
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();
    const signedIn = Boolean(localStorage.getItem('token'));
    const [checkNumber, setCheckNumber] = useState(0);
    const [status, setStatus] = useState('loading'); // loading, success, failed

    useEffect(() => {
        const controller = new AbortController();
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
                const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/payment/vnpay_return`, { params, signal: controller.signal, timeout: 12000 });
                if (controller.signal.aborted) return;

                if (['success', 'refund_required','refunded'].includes(res.data.status)) {
                    setStatus(res.data.status);
                    const pending = readCheckout();
                    if (pending && String(pending.id) === params.vnp_TxnRef) {
                        sessionStorage.removeItem(checkoutKey());
                    }
                } else {
                    setStatus(['pending', 'failed'].includes(res.data.status) ? res.data.status : 'unknown');
                }
            } catch {
                if (!controller.signal.aborted) setStatus('unknown');
            }
        };

        // Chạy hàm check ngay khi vào trang
        verifyPayment();
        return () => controller.abort();
    }, [checkNumber, navigate, searchParams]);

    return (
        <div className="payment-result-wrapper">
            <Container className="d-flex justify-content-center align-items-center h-100">
                <Card className="payment-card"><LanguageSwitch />
                <div className="payment-brand">{import.meta.env.CULINARY_LOCAL ? 'Culinary Delights' : 'VIET RESTAURANT'}</div>
                    <Card.Body className="p-0">

                        {/* TRẠNG THÁI: LOADING */}
                        {status === 'loading' && (
                            <div className="status-content loading-state">
                                <Spinner animation="border" className="custom-spinner mb-4" />
                                <h4 className="status-title">{t("Đang xác thực giao dịch...")}</h4>
                                <p className="status-desc">{t("Hệ thống đang xử lý kết quả thanh toán từ ngân hàng.")} <br />{t("Vui lòng không tắt trình duyệt.")}</p>
                            </div>
                        )}

                        {/* TRẠNG THÁI: THÀNH CÔNG */}
                        {status === 'success' && (
                            <div className="status-content success-state">
                                <div className="icon-circle success-icon mb-4">
                                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
                                </div>
                                <h3 className="status-title text-success">{t("Thanh toán thành công")}</h3>
                                <p className="status-desc">
                                    {t("Cảm ơn bạn đã đặt món.")} <br />
                                    {t("Đơn hàng đã được chuyển xuống bếp để chế biến ngay.")}
                                </p>

                                <div className="action-buttons">
                                    {signedIn && <Button className="btn-primary-action" onClick={() => navigate('/profile')}>
                                        {t("Xem đơn hàng của tôi")}
                                    </Button>}
                                    <Button className="btn-secondary-action" onClick={() => navigate('/')}>
                                        {t("Quay về trang chủ")}
                                    </Button>
                                </div>
                            </div>
                        )}

                        {status === 'refunded' && <div className="status-content">
                            <h3>{t('Nhà hàng đã ghi nhận hoàn tiền')}</h3>
                            <Button onClick={()=>navigate('/')}>{t('Quay về trang chủ')}</Button>
                        </div>}
                        {status === 'refund_required' && (
                            <div className="status-content failed-state">
                                <h3>{t("Giao dịch cần đối soát")}</h3>
                                <p>{t("VNPAY đã ghi nhận giao dịch. Nhà hàng cần kiểm tra khoản tiền này để xử lý hoàn tiền.")}</p>
                                <Button onClick={() => navigate(signedIn ? '/profile' : '/#footer-section')}>
                                    {signedIn ? t('Xem đơn hàng của tôi') : t('Liên hệ nhà hàng')}
                                </Button>
                            </div>
                        )}

                        {status === 'unknown' && (
                            <div className="status-content" role="alert">
                                <h3>{t("Chưa xác minh được giao dịch")}</h3>
                                <p>{t("Vui lòng kiểm tra lại kết quả. Nếu tài khoản đã bị trừ tiền, hãy liên hệ nhà hàng và không thanh toán lần nữa.")}</p>
                                <Button onClick={() => { setStatus('loading'); setCheckNumber(value => value + 1); }}>{t("Kiểm tra lại")}</Button>
                            </div>
                        )}
                        {status === 'pending' && (
                            <div className="status-content loading-state">
                                <h3>{t("Đang chờ VNPAY xác nhận")}</h3>
                                <p>{t("Hệ thống sẽ cập nhật đơn khi nhận đối soát từ VNPAY.")}</p>
                                <Button onClick={() => { setStatus('loading'); setCheckNumber(value => value + 1); }}>{t("Kiểm tra lại")}</Button>
                            </div>
                        )}
                        {/* TRẠNG THÁI: THẤT BẠI */}
                        {status === 'failed' && (
                            <div className="status-content failed-state">
                                <div className="icon-circle failed-icon mb-4">
                                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                                </div>
                                <h3 className="status-title text-danger">{t("Giao dịch thất bại")}</h3>
                                <p className="status-desc">
                                    {t("Quá trình thanh toán bị lỗi hoặc đã bị hủy.")} <br />
                                    {t("Vui lòng kiểm tra lại hoặc chọn phương thức khác.")}
                                </p>

                                <div className="action-buttons">
                                    <Button className="btn-primary-action btn-retry" onClick={() => navigate(signedIn ? '/profile' : '/cart')}>
                                        {signedIn ? t('Xem đơn để thanh toán lại') : t('Quay lại giỏ hàng')}
                                    </Button>
                                    <Button className="btn-secondary-action" onClick={() => navigate('/')}>
                                        {t("Về trang chủ")}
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