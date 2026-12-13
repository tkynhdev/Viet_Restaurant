import { useState } from 'react';
import { Form, Button, Modal } from 'react-bootstrap';
import axios from 'axios';
import { toast } from 'react-toastify';
import { useLocation, useNavigate } from 'react-router-dom';
import { signInWithPopup } from "firebase/auth";
import { auth, googleProvider } from "../firebase";
import './LoginPage.css'; // Giữ nguyên import CSS của bạn

const LoginPage = () => {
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
                toast.success('Đăng ký thành công! Vui lòng đăng nhập.');
                setIsRegister(false);
            } else {
                // Xử lý Đăng nhập
                const res = await axios.post(`${import.meta.env.VITE_API_URL}/api/auth/login`, { username, password });
                localStorage.setItem('token', res.data.token);
                localStorage.setItem('user', JSON.stringify(res.data.user));

                toast.success(`Chào mừng ${res.data.user.username}!`);

                // --- SỬA: Gọi hàm điều hướng mới ---
                setTimeout(() => {
                    redirectUser(res.data.user.role);
                }, 1000);
            }
        } catch (err) {
            toast.error(err.response?.data?.message || 'Có lỗi xảy ra');
        }
    };

    const finishGoogleLogin = async (idToken, currentPassword) => {
        const res = await axios.post(`${import.meta.env.VITE_API_URL}/api/auth/google`, {
            idToken,
            ...(currentPassword && { password: currentPassword })
        });

        localStorage.setItem('token', res.data.token);
        localStorage.setItem('user', JSON.stringify(res.data.user));
        toast.success('Đăng nhập Google thành công!');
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
            toast.error(err.response?.data?.message || 'Lỗi đăng nhập Google');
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
            toast.error(err.response?.data?.message || 'Không thể liên kết tài khoản.');
        } finally {
            setLinking(false);
        }
    };

    return (
        <div className="login-wrapper">
            <Modal show={Boolean(linkToken)} onHide={linking ? undefined : cancelLink}>
                <Form onSubmit={handleLink}>
                    <Modal.Header closeButton={!linking}>
                        <Modal.Title>Xác nhận liên kết Google</Modal.Title>
                    </Modal.Header>
                    <Modal.Body>
                        <Form.Group controlId="google-link-password">
                            <Form.Label>Mật khẩu tài khoản hiện tại</Form.Label>
                            <Form.Control type="password" autoComplete="current-password" required
                                value={linkPassword} onChange={event => setLinkPassword(event.target.value)} />
                        </Form.Group>
                    </Modal.Body>
                    <Modal.Footer>
                        <Button variant="secondary" onClick={cancelLink} disabled={linking}>Hủy</Button>
                        <Button type="submit" disabled={linking}>Liên kết tài khoản</Button>
                    </Modal.Footer>
                </Form>
            </Modal>
            <div className="login-container">
                {/* Cột hình ảnh (Branding) */}
                <div className="login-visual-side">
                    <div className="visual-overlay">
                        <div className="brand-content">
                            <h1 className="brand-title">VIET RESTAURANT</h1>
                            <p className="brand-slogan">Tinh hoa ẩm thực Việt</p>
                            <div className="brand-divider"></div>
                            <p className="brand-desc">Nguyễn Đức Thịnh - Đồ Án Chuyên Ngành 2025.</p>
                        </div>
                    </div>
                </div>

                {/* Cột Form */}
                <div className="login-form-side">
                    <div className="form-content">
                        <div className="form-header">
                            <h2 className="form-title">
                                {isRegister ? 'Tạo tài khoản mới' : 'Đăng nhập hệ thống'}
                            </h2>
                            <p className="form-subtitle">
                                {isRegister ? 'Nhập thông tin để bắt đầu quản lý' : 'Chào mừng bạn quay trở lại!'}
                            </p>
                        </div>

                        <Form onSubmit={handleSubmit}>
                            <Form.Group className="mb-4">
                                <Form.Label className="custom-label">Tên tài khoản</Form.Label>
                                <Form.Control
                                    type="text"
                                    placeholder="Nhập username..."
                                    value={username}
                                    onChange={(e) => setUsername(e.target.value)}
                                    className="custom-input"
                                    required
                                />
                            </Form.Group>
                            <Form.Group className="mb-4">
                                <Form.Label className="custom-label">Mật khẩu</Form.Label>
                                <Form.Control
                                    type="password"
                                    placeholder="••••••••"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    className="custom-input"
                                    required
                                />
                            </Form.Group>

                            <Button type="submit" className="btn-auth-submit">
                                {isRegister ? 'Đăng Ký Ngay' : 'Đăng Nhập'}
                            </Button>
                        </Form>

                        <div className="auth-separator">
                            <span>Hoặc tiếp tục với</span>
                        </div>

                        <Button className="btn-google-auth" onClick={handleGoogleLogin}>
                            <i className="bi bi-google"></i>
                            <span>Google Account</span>
                        </Button>

                        <div className="auth-footer">
                            <span className="text-muted">{isRegister ? 'Đã có tài khoản?' : 'Chưa có tài khoản?'}</span>
                            <span
                                className="auth-link"
                                onClick={() => setIsRegister(!isRegister)}
                            >
                                {isRegister ? 'Đăng nhập ngay' : 'Đăng ký miễn phí'}
                            </span>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default LoginPage;