import { t, useLocale } from '../locale';
import LanguageSwitch from '../components/LanguageSwitch';
import { useState } from 'react';
import { Form, Button, Modal } from 'react-bootstrap';
import axios from 'axios';
import { toast } from 'react-toastify';
import { useLocation, useNavigate } from 'react-router-dom';
import { signInWithPopup } from "firebase/auth";
import { auth, googleProvider } from "../firebase";
import { ArrowLeft } from 'lucide-react';
import './LoginPage.css'; // Giữ nguyên import CSS của bạn

const LoginPage = () => {
    useLocale();
    const [reveal, setReveal] = useState(false);
    const [isRegister, setIsRegister] = useState(false);
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const navigate = useNavigate();
    const location = useLocation();
    const [linkToken, setLinkToken] = useState(null);
    const [linkPassword, setLinkPassword] = useState('');
    const [linking, setLinking] = useState(false);

    // --- HÀM ĐIỀU HƯỚNG MỚI (Logic thông minh) ---
    const redirectUser = (role) => {
        if (location.state?.from === '/profile' && role !== 'CHEF') {
            navigate('/profile', { replace: true });
            return;
        }
        switch (role) {
            case 'ADMIN':
                navigate('/dashboard'); // Admin vào Báo cáo
                break;
            case 'CASHIER':
                navigate('/admin/orders'); // Thu ngân vào Vận hành
                break;
            case 'CHEF':
                navigate('/kitchen'); // Bếp vào Màn hình bếp
                break;
            case 'STAFF': // Dự phòng cho các tài khoản cũ
                navigate('/admin/orders');
                break;
            default:
                navigate('/'); // Khách hàng về trang chủ
                break;
        }
    };

    // HÀM XỬ LÝ LOGIN BẰNG TÀI KHOẢN THƯỜNG
    const handleSubmit = async (e) => {
        e.preventDefault();
        try {
            if (isRegister) {
                // Xử lý Đăng ký
                await axios.post(`${import.meta.env.VITE_API_URL}/api/auth/register`, { username, password });
                toast.success(t('Đăng ký thành công! Vui lòng đăng nhập.'));
                setIsRegister(false);
            } else {
                // Xử lý Đăng nhập
                const res = await axios.post(`${import.meta.env.VITE_API_URL}/api/auth/login`, { username, password });
                localStorage.setItem('token', res.data.token);
                localStorage.setItem('user', JSON.stringify(res.data.user));

                toast.success(t('Chào mừng') + ' ' + res.data.user.username + '!');

                // --- SỬA: Gọi hàm điều hướng mới ---
                setTimeout(() => {
                    redirectUser(res.data.user.role);
                }, 1000);
            }
        } catch (err) {
            toast.error(t(err.response?.data?.message) || t('Có lỗi xảy ra'));
        }
    };

    const finishGoogleLogin = async (idToken, currentPassword) => {
        const res = await axios.post(`${import.meta.env.VITE_API_URL}/api/auth/google`, {
            idToken,
            ...(currentPassword && { password: currentPassword })
        });

        localStorage.setItem('token', res.data.token);
        localStorage.setItem('user', JSON.stringify(res.data.user));
        toast.success(t('Đăng nhập Google thành công!'));
        redirectUser(res.data.user.role);
    };

    const handleGoogleLogin = async () => {
        try {
            const result = await signInWithPopup(auth, googleProvider);
            const idToken = await result.user.getIdToken();
            try {
                await finishGoogleLogin(idToken);
            } catch (err) {
                if (err.response?.data?.code !== 'LINK_PASSWORD_REQUIRED') throw err;
                setLinkToken(idToken);
            }
        } catch (err) {
            toast.error(t(err.response?.data?.message) || t('Lỗi đăng nhập Google'));
        }
    };

    const cancelLink = () => {
        setLinkToken(null);
        setLinkPassword('');
    };

    const handleLink = async (event) => {
        event.preventDefault();
        if (linking) return;
        setLinking(true);
        try {
            await finishGoogleLogin(linkToken, linkPassword);
            cancelLink();
        } catch (err) {
            toast.error(t(err.response?.data?.message) || t('Không thể liên kết tài khoản.'));
        } finally {
            setLinking(false);
        }
    };

    return (
        <div className="login-wrapper">
            <Modal show={Boolean(linkToken)} onHide={linking ? undefined : cancelLink}>
                <Form onSubmit={handleLink}>
                    <Modal.Header closeButton={!linking}>
                        <Modal.Title>{t("Xác nhận liên kết Google")}</Modal.Title>
                    </Modal.Header>
                    <Modal.Body>
                        <Form.Group controlId="google-link-password">
                            <Form.Label>{t("Mật khẩu tài khoản hiện tại")}</Form.Label>
                            <Form.Control type="password" autoComplete="current-password" required
                                value={linkPassword} onChange={event => setLinkPassword(event.target.value)} />
                        </Form.Group>
                    </Modal.Body>
                    <Modal.Footer>
                        <Button variant="secondary" onClick={cancelLink} disabled={linking}>{t("Hủy")}</Button>
                        <Button type="submit" disabled={linking}>{t("Liên kết tài khoản")}</Button>
                    </Modal.Footer>
                </Form>
            </Modal>
            <div className="login-container">
                <div className="login-visual-side" style={{backgroundImage: `linear-gradient(0deg, rgba(40, 27, 29, 0.95) 0%, rgba(92, 25, 46, 0.42) 56%, rgba(92, 25, 46, 0.06) 100%),url("${import.meta.env.VITE_API_URL || ''}/uploads/seed/bun-cha.jpg")`}}>
                    <p>{import.meta.env.CULINARY_LOCAL ? 'Culinary Delights' : 'Viet Restaurant'}</p>
                    <h1>{t("Một bữa ngon,")}<br/>{t("một buổi sum vầy.")}</h1>
                </div>
                <div className="login-form-side">
                    <div className="form-content">
                        <LanguageSwitch /><a href="/" className="auth-home"><ArrowLeft size={16} aria-hidden="true" /><span>{t("Về trang chủ")}</span></a>
                        <div className="form-header">
                            <h2 className="form-title">
                                {isRegister ? t('Tạo tài khoản mới') : t('Chào bạn trở lại')}
                            </h2>
                            <p className="form-subtitle">
                                {isRegister ? t('Lưu lịch đặt bàn và theo dõi những món bạn đã gọi.') : t('Đăng nhập vào Viet Restaurant.').replace('Viet Restaurant', import.meta.env.CULINARY_LOCAL ? 'Culinary Delights' : 'Viet Restaurant')}
                            </p>
                        </div>

                        <Form onSubmit={handleSubmit}>
                            <Form.Group className="mb-4" controlId="login-name">
                                <Form.Label className="custom-label">{t("Tên tài khoản")}</Form.Label>
                                <Form.Control
                                    type="text" autoComplete="username"
                                    placeholder={t("Tên tài khoản")}
                                    value={username}
                                    onChange={(e) => setUsername(e.target.value)}
                                    className="custom-input"
                                    required
                                />
                            </Form.Group>
                            <Form.Group className="mb-4" controlId="login-password">
                                <button type="button" className="auth-link float-end" onClick={() => setReveal(!reveal)}>{reveal ? t('Ẩn') : t('Hiện')} {t("mật khẩu")}</button>
                                <Form.Label className="custom-label">{t("Mật khẩu")}</Form.Label>
                                <Form.Control
                                    type={reveal ? 'text' : 'password'} autoComplete={isRegister ? 'new-password' : 'current-password'}
                                    placeholder="••••••••"
                                    minLength={isRegister ? 8 : 6} maxLength={isRegister ? 72 : 256}
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    className="custom-input"
                                    required
                                />
                            </Form.Group>

                            <Button type="submit" className="btn-auth-submit">
                                {isRegister ? t('Tạo tài khoản') : t('Đăng nhập')}
                            </Button>
                        </Form>

                        <div className="auth-separator">
                            <span>{t("hoặc")}</span>
                        </div>

                        <Button variant="light" className="btn-google-auth" onClick={handleGoogleLogin}>
                            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                                <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.2-1.5 3.6-5.5 3.6-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.1 14.6 2 12 2 6.5 2 2 6.5 2 12s4.5 10 10 10c5.8 0 9.6-4.1 9.6-9.8 0-.7-.1-1.2-.2-2H12z" />
                            </svg>
                            <span>{t("Tiếp tục với Google")}</span>
                        </Button>

                        <div className="auth-footer">
                            <span className="text-muted">{isRegister ? t('Đã có tài khoản?') : t('Chưa có tài khoản?')}</span>
                            <button type="button" className="auth-link" onClick={() => { setReveal(false); setIsRegister(!isRegister); }}>
                                {isRegister ? t('Đăng nhập') : t('Tạo tài khoản')}
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default LoginPage;