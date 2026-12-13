import { useState, useEffect, useRef } from 'react';
import { Container, Row, Col, Button, Navbar, Nav, Spinner, Modal } from 'react-bootstrap';
import { Link, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { toast } from 'react-toastify';
import { useCart } from '../context/CartContext';
import { FALLBACK_FOOD_IMAGE, handleImageError } from '../utils/imageFallback';
import './HomePage.css';
// 1. Import model-viewer (Cho AR món ăn)
import '@google/model-viewer';
// 2. Import VirtualTour (Cho VR nhà hàng)
import VirtualTour from '../components/VirtualTour';
import HomeBookingForm from '../components/HomeBookingForm';
import HomeHighlights from '../components/HomeHighlights';
import { v4 as uuid } from 'uuid';

const HomePage = () => {
    const { addToCart, totalItems } = useCart();
    const [menus, setMenus] = useState([]);
    const [offers, setOffers] = useState([]);
    const [bookingOpen, setBookingOpen] = useState(false);
    const [bookingSending, setBookingSending] = useState(false);
    const bookingAttempt = useRef(null);
    const submittingBooking = useRef(false);
    const [loading, setLoading] = useState(true);
    const navigate = useNavigate();

    const [searchTerm, setSearchTerm] = useState('');
    const [filterCategory, setFilterCategory] = useState('ALL');

    const user = JSON.parse(localStorage.getItem('user') || 'null');

    // State cho Modal AR (Món ăn 3D)
    const [showARModal, setShowARModal] = useState(false);
    const [selectedModel, setSelectedModel] = useState('');

    // --- State cho Modal VR (Tham quan nhà hàng) ---
    const [showVRModal, setShowVRModal] = useState(false);

    const [booking, setBooking] = useState({
        name: '', phone: '', date: '', people: 2, note: ''
    });

    useEffect(() => {
        const controller = new AbortController();
        const api = import.meta.env.VITE_API_URL;
        axios.get(api + '/api/menu', { signal: controller.signal })
            .then(({ data }) => setMenus(data.filter(item => item.isAvailable)))
            .catch(err => { if (!axios.isCancel(err)) toast.error('Không tải được thực đơn.'); })
            .finally(() => { if (!controller.signal.aborted) setLoading(false); });
        axios.get(api + '/api/vouchers/public', { signal: controller.signal })
            .then(({ data }) => setOffers(data))
            .catch(err => { if (!axios.isCancel(err)) console.warn('Không tải được ưu đãi công khai.'); });
        return () => controller.abort();
    }, []);

    const handleLogout = () => {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        window.location.reload();
    };

    const handleBookingSubmit = async (e) => {
        e.preventDefault();
        if (submittingBooking.current) return;
        submittingBooking.current = true;
        setBookingSending(true);
        try {
            const token = localStorage.getItem('token');
            const config = token ? { headers: { Authorization: `Bearer ${token}` } } : {};

            const fields = {
                ...booking,
                date: new Date(booking.date + '+07:00').toISOString(),
                people: Number(booking.people)
            };
            const fingerprint = JSON.stringify(fields);
            if (bookingAttempt.current?.fingerprint !== fingerprint) {
                bookingAttempt.current = { fingerprint, id: uuid() };
            }
            const { data } = await axios.post(import.meta.env.VITE_API_URL + '/api/reservations', {
                ...fields, requestId: bookingAttempt.current.id
            }, { ...config, timeout: 15000 });

            toast.success('Đã gửi yêu cầu #' + data.data.id + '. Vui lòng chờ nhà hàng duyệt.');
            bookingAttempt.current = null;
            setBookingOpen(false);
            setBooking({ name: '', phone: '', date: '', people: 2, note: '' });
        } catch (err) {
            toast.error(err.response?.data?.message || 'Chưa gửi được yêu cầu. Vui lòng thử lại.');
        } finally {
            submittingBooking.current = false;
            setBookingSending(false);
        }
    };

    const addDish = item => {
        addToCart(item);
        toast.success('Đã thêm: ' + item.name);
    };

    const filteredMenus = menus.filter(item => {
        const matchSearch = item.name.toLowerCase().includes(searchTerm.toLowerCase());
        const matchCategory = filterCategory === 'ALL' || item.category === filterCategory;
        return matchSearch && matchCategory;
    });

    const openAR = (modelUrl) => {
        setSelectedModel(modelUrl);
        setShowARModal(true);
    };

    return (
        <div className="homepage-wrapper">
            {/* 1. NAVBAR CLIENT */}
            <Navbar expand="lg" className="client-navbar fixed-top">
                <Container>
                    <Navbar.Brand as={Link} to="/" className="brand-logo-client">
                        <div className="logo-icon">
                            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" width="24" height="24"><path d="M11 9H9V2H7v7H5V2H3v7c0 2.12 1.66 3.84 3.75 3.97V22h2.5v-9.03C11.34 12.84 13 11.12 13 9V2h-2v7zm5-3v8h2.5v8H21V2c-2.76 0-5 2.24-5 4z" /></svg>
                        </div>
                        <span>VIET RESTAURANT</span>
                    </Navbar.Brand>

                    <Button type="button" className="client-quick-book d-lg-none ms-auto me-2" onClick={() => setBookingOpen(true)}>Đặt bàn</Button>
                    <Navbar.Toggle aria-controls="basic-navbar-nav" className="toggler-client">
                        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="3" y1="12" x2="21" y2="12"></line><line x1="3" y1="6" x2="21" y2="6"></line><line x1="3" y1="18" x2="21" y2="18"></line></svg>
                    </Navbar.Toggle>

                    <Navbar.Collapse id="basic-navbar-nav">
                        <Nav className="ms-auto align-items-center nav-client-items">
                            <Nav.Link href="#menu" className="nav-link-client">Thực đơn</Nav.Link>
                            {offers.length > 0 && <Nav.Link href="#offers" className="nav-link-client">Ưu đãi</Nav.Link>}
                            <Button type="button" className="client-quick-book d-none d-lg-inline-flex" onClick={() => setBookingOpen(true)}>Đặt bàn</Button>
                            <Nav.Link href="#footer-section" className="nav-link-client">Liên hệ</Nav.Link>

                            <Nav.Link as={Link} to="/cart" className="cart-btn-client">
                                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="9" cy="21" r="1"></circle><circle cx="20" cy="21" r="1"></circle><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"></path></svg>
                                <span>Giỏ hàng</span>
                                {totalItems > 0 && <span className="cart-badge-pulse">{totalItems}</span>}
                            </Nav.Link>

                            <div className="auth-separator-client"></div>

                            {user ? (
                                <div className="user-menu-client">
                                    <Link to="/profile" className="user-name-pill" aria-label="Hồ sơ của tôi">
                                        <div className="avatar-circle">
                                            {user.username.charAt(0).toUpperCase()}
                                        </div>
                                        <span>Hồ sơ</span>
                                    </Link>

                                    {['ADMIN', 'CASHIER', 'CHEF', 'STAFF'].includes(user.role) && (
                                        <button
                                            className="btn-icon-action"
                                            onClick={() => navigate(
                                                user.role === 'CHEF' ? '/kitchen' : (user.role === 'ADMIN' ? '/dashboard' : '/admin/orders')
                                            )}
                                            title="Quản lý"
                                        >
                                            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>
                                        </button>
                                    )}

                                    <button className="btn-icon-action logout" onClick={handleLogout} title="Đăng xuất">
                                        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>
                                    </button>
                                </div>
                            ) : (
                                <Link to="/profile" className="btn-client-login text-decoration-none">Hồ sơ · Đăng nhập</Link>
                            )}
                        </Nav>
                    </Navbar.Collapse>
                </Container>
            </Navbar>

            {/* 2. HERO BANNER */}
            <section className="hero-banner">
                <div className="hero-overlay">
                    <Container className="text-center">
                        <span className="hero-subtitle">Chào mừng đến với Viet Restaurant</span>
                        <h1 className="hero-title">Hương Vị Việt <br /> Tinh Tế & Đẳng Cấp</h1>
                        <p className="hero-desc">Trải nghiệm ẩm thực tuyệt vời ngay tại không gian sang trọng.</p>
                        <div className="hero-actions">
                            <Button type="button" onClick={() => setBookingOpen(true)} className="btn-hero-primary">ĐẶT BÀN NGAY</Button>
                            <Button href="#menu" className="btn-hero-secondary">XEM THỰC ĐƠN</Button>
                        </div>
                    </Container>
                </div>
            </section>

            <HomeHighlights menus={menus} offers={offers} onAdd={addDish} />

            {/* 3. MENU SECTION */}
            <section className="menu-section" id="menu">
                <Container>
                    <div className="text-center mb-5">
                        <h2 className="section-title">Thực Đơn Hôm Nay</h2>
                        <div className="title-underline"></div>
                    </div>

                    <div className="menu-toolbar">
                        <div className="search-box">
                            <input
                                type="text"
                                placeholder="Bạn muốn ăn gì hôm nay?"
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                            />
                        </div>

                        <div className="filter-group">
                            <button className={`filter-btn ${filterCategory === 'ALL' ? 'active' : ''}`} onClick={() => setFilterCategory('ALL')}>Tất cả</button>
                            <button className={`filter-btn ${filterCategory === 'DoAn' ? 'active' : ''}`} onClick={() => setFilterCategory('DoAn')}>Đồ ăn</button>
                            <button className={`filter-btn ${filterCategory === 'DoUong' ? 'active' : ''}`} onClick={() => setFilterCategory('DoUong')}>Đồ uống</button>
                        </div>
                    </div>

                    {loading ? (
                        <div className="text-center py-5"><Spinner animation="border" variant="danger" /></div>
                    ) : (
                        <div className="menu-grid">
                            {filteredMenus.length > 0 ? filteredMenus.map((item) => (
                                <div key={item.id} className="menu-card">
                                    <div className="card-img-top">
                                        <img src={item.imageUrl || FALLBACK_FOOD_IMAGE} alt={item.name} onError={handleImageError} />
                                        <span className={`category-tag ${item.category === 'DoAn' ? 'tag-food' : 'tag-drink'}`}>
                                            {item.category === 'DoAn' ? 'Đồ ăn' : 'Đồ uống'}
                                        </span>

                                        {/* Nút Xem 3D AR */}
                                        {item.model3dUrl && (
                                            <button
                                                className="btn-3d-view"
                                                onClick={() => openAR(item.model3dUrl)}
                                                title="Xem mô hình 3D"
                                            >
                                                <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>
                                            </button>
                                        )}
                                    </div>
                                    <div className="card-content">
                                        <h3 className="card-title">{item.name}</h3>
                                        <small>{item.ratingCount ? `★ ${item.ratingAverage.toFixed(1)} (${item.ratingCount} đánh giá)` : 'Chưa có đánh giá'}</small>
                                        <div className="d-flex justify-content-between align-items-center">
                                            <span className="price-tag">{item.price.toLocaleString()}đ</span>
                                            <button
                                                className="btn-add-cart"
                                                aria-label={'Thêm ' + item.name + ' vào giỏ'}
                                                onClick={() => addDish(item)}
                                            >
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            )) : (
                                <div className="text-center w-100 text-muted">
                                    <h5>Không tìm thấy món ăn nào phù hợp!</h5>
                                </div>
                            )}
                        </div>
                    )}
                </Container>
            </section>

            {/* 4. BOOKING SECTION */}
            <section className="booking-section" id="booking">
                <Container>
                    <div className="booking-card-wrapper">
                        <div className="booking-info">
                            <h3>ĐẶT BÀN TRỰC TUYẾN</h3>
                            <p>Gửi yêu cầu và chờ nhà hàng xác nhận giữ chỗ.</p>
                            <ul className="contact-list">
                                <li><i>📍</i> Hutech Khu Công Nghệ Cao</li>
                                <li><i>📞</i> 0967877911</li>
                            </ul>
                        </div>

                        <div className="booking-form-area">
                            <HomeBookingForm booking={booking} onChange={setBooking} onSubmit={handleBookingSubmit} sending={bookingSending} />
                        </div>
                    </div>
                </Container>
            </section>

            {/* --- 5. NÚT KÍCH HOẠT VR360 (MỚI) --- */}
            <section className="vr-trigger-section text-center text-white py-5" style={{
                background: 'linear-gradient(rgba(0,0,0,0.7), rgba(0,0,0,0.7)), url(https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?q=80&w=2070&auto=format&fit=crop)',
                backgroundSize: 'cover',
                backgroundPosition: 'center',
                backgroundAttachment: 'fixed',
                marginTop: '60px'
            }}>
                <Container>
                    <h2 className="fw-bold mb-3 display-5">Khám Phá Không Gian 360°</h2>
                    <p className="lead mb-4">Trải nghiệm thực tế ảo không gian nhà hàng sang trọng trước khi đặt bàn.</p>
                    <Button
                        variant="outline-light"
                        size="lg"
                        className="rounded-pill px-5 py-3 fw-bold border-2"
                        onClick={() => setShowVRModal(true)}
                    >
                        <i className="bi bi-goggles fs-4 me-2"></i> BẮT ĐẦU THAM QUAN
                    </Button>
                </Container>
            </section>

            {/* --- 6. FOOTER CÓ GOOGLE MAP --- */}
            <footer className="client-footer" id="footer-section">
                <Container>
                    <Row className="gy-4">
                        {/* Cột 1: Thông tin */}
                        <Col lg={5} md={6} className="text-start">
                            <h2 className="footer-brand mb-3">Liên hệ Viet Restaurant</h2>
                            <address className="footer-contact mb-0">
                                <p><i className="bi bi-geo-alt me-2 text-warning" aria-hidden="true"></i> Hutech Khu Công Nghệ Cao, TP.HCM</p>
                                <p><i className="bi bi-telephone me-2 text-warning" aria-hidden="true"></i> <a href="tel:0967877911">0967.877.911</a></p>
                                <p><i className="bi bi-envelope me-2 text-warning" aria-hidden="true"></i> <a href="mailto:thinhdev6604@gmail.com">thinhdev6604@gmail.com</a></p>
                            </address>
                            <div className="d-flex gap-3 mt-3">
                                <Button variant="outline-light" className="rounded-circle btn-social"><i className="bi bi-facebook"></i></Button>
                                <Button variant="outline-light" className="rounded-circle btn-social"><i className="bi bi-instagram"></i></Button>
                                <Button variant="outline-light" className="rounded-circle btn-social"><i className="bi bi-youtube"></i></Button>
                            </div>
                        </Col>

                        {/* Cột 2: Google Map */}
                        <Col lg={7} md={6}>
                            <div className="map-container shadow rounded overflow-hidden" style={{ height: '250px' }}>
                                <iframe
                                    title="Bản đồ vị trí Viet Restaurant"
                                    src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3918.4206639968345!2d106.78291407469842!3d10.855574757730994!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x3175276e7ea103df%3A0xb6cf10bb7d719327!2sHUTECH%20University%20-%20Saigon%20Hi-Tech%20Park%20Campus!5e0!3m2!1sen!2s!4v1715423887500!5m2!1sen!2s"
                                    width="100%"
                                    height="100%"
                                    style={{ border: 0 }}
                                    allowFullScreen=""
                                    loading="lazy"
                                    referrerPolicy="no-referrer-when-downgrade"
                                ></iframe>
                            </div>
                        </Col>
                    </Row>
                    <hr className="border-secondary my-4" />
                    <p className="footer-copyright mb-0">© 2025 Đồ án Tốt nghiệp CNTT - Viet Restaurant.</p>
                </Container>
            </footer>

            <Modal show={bookingOpen} onHide={() => !bookingSending && setBookingOpen(false)} centered scrollable>
                <Modal.Header closeButton={!bookingSending}><Modal.Title>Đặt bàn trực tuyến</Modal.Title></Modal.Header>
                <Modal.Body>
                    <HomeBookingForm booking={booking} onChange={setBooking} onSubmit={handleBookingSubmit} sending={bookingSending} />
                </Modal.Body>
            </Modal>

            {/* --- MODAL HIỂN THỊ VR360 --- */}
            <Modal
                show={showVRModal}
                onHide={() => setShowVRModal(false)}
                size="xl"
                centered
                className="vr-modal"
            >
                <Modal.Header closeButton className="bg-dark text-white border-0">
                    <Modal.Title><i className="bi bi-arrows-move"></i> Tham quan Nhà hàng</Modal.Title>
                </Modal.Header>
                <Modal.Body className="p-0 bg-black">
                    {showVRModal && <VirtualTour />}
                </Modal.Body>
            </Modal>

            {/* MODAL HIỂN THỊ AR/3D */}
            <Modal show={showARModal} onHide={() => setShowARModal(false)} centered size="lg">
                <Modal.Header closeButton className="border-0">
                    <Modal.Title className="fw-bold">Trải nghiệm món ăn 3D</Modal.Title>
                </Modal.Header>
                <Modal.Body className="p-0 bg-light rounded-bottom overflow-hidden" style={{ height: '500px', position: 'relative' }}>
                    <model-viewer
                        src={selectedModel}
                        alt="Mô hình món ăn 3D"
                        ar
                        ar-modes="webxr scene-viewer quick-look"
                        camera-controls
                        auto-rotate
                        shadow-intensity="1"
                        style={{ width: '100%', height: '100%' }}
                        background-color="#f5f5f5"
                    >
                        <div className="progress-bar hide" slot="progress-bar">
                            <div className="update-bar"></div>
                        </div>
                        <Button slot="ar-button" variant="dark" className="position-absolute bottom-0 start-50 translate-middle-x mb-4 rounded-pill px-4 shadow">
                            <i className="bi bi-phone-vibrate me-2"></i> Xem bằng AR
                        </Button>
                    </model-viewer>
                </Modal.Body>
            </Modal>
        </div>
    );
};

export default HomePage;