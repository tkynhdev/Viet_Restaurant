import { dishName, dishFilter } from '../dishes';
import { t, useLocale } from '../locale';
import LanguageSwitch from '../components/LanguageSwitch';
import { useState, useEffect, useRef } from 'react';
import { Container, Row, Col, Button, Navbar, Nav, Modal } from 'react-bootstrap';
import { Link, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { toast } from 'react-toastify';
import { useCart } from '../context/CartContext';
import { FALLBACK_FOOD_IMAGE, handleImageError } from '../utils/imageFallback';
import './HomePage.css';
// 1. Import model-viewer (Cho AR món ăn)
import { formatVnd } from '../utils/tableOrder';
// 2. Import VirtualTour (Cho VR nhà hàng)
import VirtualTour from '../components/VirtualTour';
import HomeBookingForm from '../components/HomeBookingForm';
import HomeHighlights from '../components/HomeHighlights';
import { v4 as uuid } from 'uuid';
import { Compass, Mail, MapPin, MessageCircle, Minus, Move, Phone, Plus, Smartphone, Star } from 'lucide-react';


const HomePage = () => {
    const locale = useLocale();
    const { cart, addToCart, decreaseQuantity, totalItems } = useCart();
    const cartQuantities = new Map(cart.map(item => [item.id, item.quantity]));
    const storefrontRef = useRef(null);
    const headerRef = useRef(null);
    const [navOpen, setNavOpen] = useState(false);

    useEffect(() => {
        const header = headerRef.current;
        const storefront = storefrontRef.current;
        const syncHeight = () => storefront.style.setProperty('--store-nav-height', header.offsetHeight + 'px');
        syncHeight();
        const observer = new ResizeObserver(syncHeight);
        observer.observe(header);
        return () => observer.disconnect();
    }, []);
    const [menus, setMenus] = useState([]);
    const [offers, setOffers] = useState([]);
    const [bookingOpen, setBookingOpen] = useState(false);
    const [bookingSending, setBookingSending] = useState(false);
    const bookingAttempt = useRef(null);
    const submittingBooking = useRef(false);
    const [menuError, setMenuError] = useState(false);
    const [attempt, setAttempt] = useState(0);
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
        axios.get(api + '/api/menu', { timeout: 12000, signal: controller.signal })
            .then(({ data }) => setMenus(data.filter(item => item.isAvailable)))
            .catch(err => { if (!axios.isCancel(err)) setMenuError(true); })
            .finally(() => { if (!controller.signal.aborted) setLoading(false); });
        axios.get(api + '/api/vouchers/public', { signal: controller.signal })
            .then(({ data }) => setOffers(data))
            .catch(err => { if (!axios.isCancel(err)) console.warn(t('Không tải được ưu đãi công khai.')); });
        return () => controller.abort();
    }, [attempt]);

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

            toast.success(t('Đã gửi yêu cầu #') + data.data.id + t('. Vui lòng chờ nhà hàng duyệt.'));
            bookingAttempt.current = null;
            setBookingOpen(false);
            setBooking({ name: '', phone: '', date: '', people: 2, note: '' });
        } catch (err) {
            toast.error(t(err.response?.data?.message) || t('Chưa gửi được yêu cầu. Vui lòng thử lại.'));
        } finally {
            submittingBooking.current = false;
            setBookingSending(false);
        }
    };

    const addDish = item => {
        addToCart(item);
        toast.success(t('Đã thêm: ') + dishName(item.name, locale));
    };

    const matchesDish = dishFilter(searchTerm);
    const filteredMenus = menus.filter(item => {
        const matchSearch = matchesDish(item.name);
        const matchCategory = filterCategory === 'ALL' || item.category === filterCategory;
        return matchSearch && matchCategory;
    });

    const openAR = (modelUrl) => {
        void import('@google/model-viewer');
        setSelectedModel(modelUrl);
        setShowARModal(true);
    };

    return (
        <div className="homepage-wrapper editorial-home" ref={storefrontRef}>
            {/* 1. NAVBAR CLIENT */}
            <Navbar ref={headerRef} expand="lg" expanded={navOpen} onToggle={setNavOpen} className="client-navbar">
                <Container>
                    <Navbar.Brand as={Link} to="/" className="brand-logo-client">
                        <span className="editorial-monogram" aria-hidden="true">V</span>
                        <span className="editorial-wordmark">Viet<span>RESTAURANT</span></span>
                    </Navbar.Brand>

                    <Button type="button" className="client-quick-book d-lg-none ms-auto me-2" onClick={() => setBookingOpen(true)}>{t("Đặt bàn")}</Button>
                    <Navbar.Toggle aria-controls="basic-navbar-nav" className="toggler-client">
                        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="3" y1="12" x2="21" y2="12"></line><line x1="3" y1="6" x2="21" y2="6"></line><line x1="3" y1="18" x2="21" y2="18"></line></svg>
                    </Navbar.Toggle>

                    <Navbar.Collapse id="basic-navbar-nav">
                        <Nav className="ms-auto align-items-center nav-client-items">
                            <LanguageSwitch />
                            <Nav.Link onClick={() => setNavOpen(false)} href="#menu" className="nav-link-client">{t("Thực đơn")}</Nav.Link>
                            {offers.length > 0 && <Nav.Link onClick={() => setNavOpen(false)} href="#offers" className="nav-link-client">{t("Ưu đãi")}</Nav.Link>}
                            <Button type="button" className="client-quick-book d-none d-lg-inline-flex" onClick={() => setBookingOpen(true)}>{t("Đặt bàn")}</Button>
                            <Nav.Link onClick={() => setNavOpen(false)} href="#footer-section" className="nav-link-client">{t("Liên hệ")}</Nav.Link>

                            <Nav.Link as={Link} to="/cart" className="cart-btn-client">
                                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="9" cy="21" r="1"></circle><circle cx="20" cy="21" r="1"></circle><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"></path></svg>
                                <span>{t("Giỏ hàng")}</span>
                                {totalItems > 0 && <span className="cart-badge-pulse">{totalItems}</span>}
                            </Nav.Link>

                            <div className="auth-separator-client"></div>

                            {user ? (
                                <div className="user-menu-client">
                                    <Link to="/profile" className="user-name-pill" aria-label={t("Hồ sơ của tôi")}>
                                        <div className="avatar-circle">
                                            {user.username.charAt(0).toUpperCase()}
                                        </div>
                                        <span>{t("Hồ sơ")}</span>
                                    </Link>

                                    {['ADMIN', 'CASHIER', 'CHEF', 'STAFF'].includes(user.role) && (
                                        <button
                                            className="btn-icon-action"
                                            onClick={() => navigate(
                                                user.role === 'CHEF' ? '/kitchen' : (user.role === 'ADMIN' ? '/dashboard' : '/admin/orders')
                                            )}
                                            title={t("Quản lý")}
                                        >
                                            <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect></svg>
                                        </button>
                                    )}

                                    <button className="btn-icon-action logout" onClick={handleLogout} title={t("Đăng xuất")}>
                                        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>
                                    </button>
                                </div>
                            ) : (
                                <Link to="/profile" className="btn-client-login text-decoration-none">{t("Hồ sơ · Đăng nhập")}</Link>
                            )}
                        </Nav>
                    </Navbar.Collapse>
                </Container>
            </Navbar>

            {/* 2. HERO BANNER */}
            <section className="hero-banner editorial-hero" aria-labelledby="hero-heading">
                <Container className="editorial-hero-grid">
                    <div className="hero-overlay">
                        <span className="editorial-kicker">{t("Hương vị Việt")}</span>
                        <h1 className="hero-title" id="hero-heading">{t("Bữa ngon,")}<br /><em>{t("đậm vị Việt.")}</em></h1>
                        <p className="hero-desc">{t("Chọn món Việt yêu thích, hẹn một bữa ngon cùng gia đình và bạn bè.")}</p>
                        <div className="hero-actions">
                            <Button type="button" onClick={() => setBookingOpen(true)} variant="hero-primary">{t("Đặt bàn ngay")} <span aria-hidden="true">↗</span></Button>
                            <Button href="#menu" variant="hero-secondary">{t("Xem thực đơn")} <span aria-hidden="true">↓</span></Button>
                        </div>
                        <div className="editorial-hero-meta"><span>{t("Dùng bữa tại nhà hàng")}</span><span className="editorial-meta-dot" aria-hidden="true" /><span>{t("Đặt món mang về")}</span></div>
                    </div>
                    <figure className="editorial-hero-figure">
                        <div className="editorial-hero-image">
                            <img className="hero-photo" alt={dishName('Bò Lúc Lắc Khoai Tây', locale)} fetchPriority="high"
                                width={960} height={720} src={`${import.meta.env.VITE_API_URL || ''}/uploads/menu-demo/bo-luc-lac-khoai-tay.jpg`} onError={handleImageError} />
                        </div>
                        <figcaption><span>{dishName('Bò Lúc Lắc Khoai Tây', locale)}</span></figcaption>
                    </figure>
                </Container>
            </section>

            <HomeHighlights
                menus={menus}
                offers={offers}
                loading={loading}
                cartQuantities={cartQuantities}
                onAdd={addDish}
                onIncrement={addToCart}
                onDecrease={decreaseQuantity}
            />

            {/* 3. MENU SECTION */}
            <section className="menu-section" id="menu">
                <Container>
                    <div className="editorial-menu-heading">
                        <h2 className="section-title">{t("Thực đơn hôm nay")}</h2>
                        <p>{t("Chọn món theo khẩu vị của bạn.")}</p>
                    </div>

                    <div className="menu-toolbar">
                        <div className="search-box">
                            <input
                                type="search" name="menu-search" autoComplete="off" aria-label={t("Tìm món trong thực đơn")}
                                placeholder={t("Tìm theo tên món")}
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                            />
                        </div>

                        <div className="filter-group" role="group" aria-label={t("Danh mục thực đơn")}>
                            {[['ALL', t('Tất cả')], ['DoAn', t('Đồ ăn')], ['DoUong', t('Đồ uống')]].map(([value, label]) =>
                                <button key={value} type="button" aria-pressed={filterCategory === value}
                                    className={`filter-btn ${filterCategory === value ? 'active' : ''}`}
                                    onClick={() => setFilterCategory(value)}>{label}</button>)}
                        </div>
                        <Link className="menu-cart-link" to="/cart">
                            {totalItems ? t('Giỏ hàng') + ' · ' + totalItems : t('Giỏ hàng')}
                        </Link>
                    </div>

                    {loading ? (
                        <div role="status" aria-label={t("Đang tải thực đơn")}>
                            <span className="visually-hidden">{t("Đang tải thực đơn…")}</span>
                            <div className="menu-grid" aria-hidden="true">
                                {Array.from({ length: 8 }, (_, idx) => (
                                    <div key={idx} className="menu-card menu-card-skeleton">
                                        <div className="card-img-top skeleton-block" />
                                        <div className="card-content">
                                            <div className="skeleton-line skeleton-title" />
                                            <div className="skeleton-line skeleton-rating" />
                                            <div className="d-flex justify-content-between align-items-center mt-2">
                                                <div className="skeleton-line skeleton-price" />
                                                <div className="skeleton-circle" />
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    ) : menuError ? (
                        <div className="alert alert-warning text-center" role="alert">
                            {t("Không tải được thực đơn.")}
                            <Button variant="link" onClick={() => {
                                setMenuError(false);
                                setLoading(true);
                                setAttempt(value => value + 1);
                            }}>{t("Thử lại")}</Button>
                        </div>
                    ) : (
                        <div className="menu-grid">
                            {filteredMenus.length > 0 ? filteredMenus.map((item, index) => {
                                const qty = cartQuantities.get(item.id) || 0;
                                return (
                                <div key={item.id} className={`menu-card${qty > 0 ? ' menu-card-in-cart' : ''}`}>
                                    <div className="card-img-top">
                                        <img loading={index < 4 ? "eager" : "lazy"} decoding="async" src={item.imageUrl || FALLBACK_FOOD_IMAGE} alt={dishName(item.name, locale)} onError={handleImageError} />
                                        <span className={`category-tag ${item.category === 'DoAn' ? 'tag-food' : 'tag-drink'}`}>
                                            {item.category === 'DoAn' ? t('Đồ ăn') : t('Đồ uống')}
                                        </span>

                                        {/* Nút Xem 3D AR */}
                                        {item.model3dUrl && (
                                            <button
                                                className="btn-3d-view"
                                                onClick={() => openAR(item.model3dUrl)}
                                                aria-label={t("Xem mô hình 3D") + " · " + dishName(item.name, locale)} title={t("Xem mô hình 3D")}
                                            >
                                                <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>
                                            </button>
                                        )}
                                    </div>
                                    <div className="card-content">
                                        <h3 className="card-title">{dishName(item.name, locale)}</h3>
                                        {item.ratingCount > 0 && <div className="card-rating">
                                            <Star size={14} fill="var(--color-brass)" aria-hidden="true" />
                                            <span>{item.ratingAverage.toFixed(1)} ({item.ratingCount} {t("đánh giá)")}</span>
                                        </div>}
                                        <div className="d-flex justify-content-between align-items-center gap-2 flex-wrap">
                                            <span className="price-tag">{formatVnd(item.price)}</span>
                                            {qty > 0 ? (
                                                <div className="stepper14 home-menu-stepper" aria-label={t('Số lượng ') + dishName(item.name, locale) + t(' trong giỏ')}>
                                                    <button
                                                        type="button"
                                                        aria-label={t('Giảm số lượng ') + dishName(item.name, locale)}
                                                        onClick={() => decreaseQuantity(item.id)}
                                                    >
                                                        <Minus size={16} strokeWidth={2.5} aria-hidden="true" />
                                                    </button>
                                                    <output>{qty}</output>
                                                    <button
                                                        type="button"
                                                        aria-label={t('Tăng số lượng ') + dishName(item.name, locale)}
                                                        onClick={() => addToCart(item)}
                                                    >
                                                        <Plus size={16} strokeWidth={2.5} aria-hidden="true" />
                                                    </button>
                                                </div>
                                            ) : (
                                                <button
                                                    type="button"
                                                    className="btn-add-cart"
                                                    aria-label={t('Thêm ') + dishName(item.name, locale) + t(' vào giỏ')}
                                                    onClick={() => addDish(item)}
                                                >
                                                    <Plus size={20} strokeWidth={2.5} aria-hidden="true" />
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                </div>
                                );
                            }) : (
                                <div className="text-center w-100 text-muted">
                                    <p role="status">{menus.length ? t('Không có món phù hợp với bộ lọc.') : t('Hiện chưa có món đang bán.')}</p>
                                    {menus.length > 0 && <Button variant="outline-secondary" onClick={() => {
                                        setSearchTerm('');
                                        setFilterCategory('ALL');
                                    }}>{t("Xóa bộ lọc")}</Button>}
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
                            <h2>{t("Đặt bàn trực tuyến")}</h2>
                            <p>{t("Gửi yêu cầu và chờ nhà hàng xác nhận giữ chỗ.")}</p>
                            <ul className="contact-list list-unstyled mb-0">
                                <li><span className="contact-icon" aria-hidden="true"><MapPin size={20} /></span><span>{t("Hutech Khu Công Nghệ Cao")}</span></li>
                                <li><span className="contact-icon" aria-hidden="true"><Phone size={20} /></span><span>0967877911</span></li>
                            </ul>
                        </div>

                        <div className="booking-form-area">
                            <HomeBookingForm booking={booking} onChange={setBooking} onSubmit={handleBookingSubmit} sending={bookingSending} />
                        </div>
                    </div>
                </Container>
            </section>

            <footer className="client-footer" id="footer-section">
                <Container>
                    <Row className="gy-4">
                        {/* Cột 1: Thông tin */}
                        <Col lg={5} md={6} className="text-start">
                            <h2 className="footer-brand mb-3">{t("Ghé Viet Restaurant")}</h2>
                            <address className="footer-contact mb-0">
                                <p className="footer-contact-row"><MapPin size={17} className="footer-contact-icon" aria-hidden="true" /><span>{t("Hutech Khu Công Nghệ Cao, TP.HCM")}</span></p>
                                <p className="footer-contact-row"><Phone size={17} className="footer-contact-icon" aria-hidden="true" /><a href="tel:0967877911">0967.877.911</a></p>
                                <p className="footer-contact-row"><Mail size={17} className="footer-contact-icon" aria-hidden="true" /><a href="mailto:thinhdev6604@gmail.com">thinhdev6604@gmail.com</a></p>
                            </address>
                            <div className="footer-visit-actions">
                                <a href="https://www.google.com/maps/search/?api=1&query=HUTECH+Hi-Tech+Park+Campus" target="_blank" rel="noreferrer">
                                    <MapPin size={18} aria-hidden="true" /> {t("Chỉ đường")}
                                </a>
                                <button type="button" onClick={() => setShowVRModal(true)}>
                                    <Compass size={18} aria-hidden="true" /> {t("Tham quan 360°")}
                                </button>
                            </div>
                            <div className="d-flex gap-3 mt-3">
                                <a href="https://m.me/thinhkakakaka" target="_blank" rel="noreferrer" className="footer-social-link" aria-label={t("Nhắn tin qua Messenger")}>
                                    <MessageCircle size={19} aria-hidden="true" />
                                </a>
                                <a href="tel:0967877911" className="footer-social-link" aria-label={t("Gọi điện đặt bàn")}>
                                    <Phone size={19} aria-hidden="true" />
                                </a>
                                <a href="mailto:thinhdev6604@gmail.com" className="footer-social-link" aria-label={t("Gửi email liên hệ")}>
                                    <Mail size={19} aria-hidden="true" />
                                </a>
                            </div>
                        </Col>

                        {/* Cột 2: Google Map */}
                        <Col lg={7} md={6}>
                            <div className="map-container shadow rounded overflow-hidden" style={{ height: '250px' }}>
                                <iframe
                                    title={t("Bản đồ vị trí Viet Restaurant")}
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
                    <p className="footer-copyright mb-0">© {new Date().getFullYear()} {t("Đồ án Tốt nghiệp CNTT - Viet Restaurant.")}</p>
                </Container>
            </footer>

            <Modal show={bookingOpen} onHide={() => !bookingSending && setBookingOpen(false)} centered scrollable>
                <Modal.Header closeButton={!bookingSending}><Modal.Title>{t("Đặt bàn trực tuyến")}</Modal.Title></Modal.Header>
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
                    <Modal.Title className="d-inline-flex align-items-center gap-2"><Move size={20} aria-hidden="true" /><span>{t("Tham quan Nhà hàng")}</span></Modal.Title>
                </Modal.Header>
                <Modal.Body className="p-0 bg-black">
                    {showVRModal && <VirtualTour />}
                </Modal.Body>
            </Modal>

            {/* MODAL HIỂN THỊ AR/3D */}
            <Modal show={showARModal} onHide={() => setShowARModal(false)} centered size="lg">
                <Modal.Header closeButton className="border-0">
                    <Modal.Title className="fw-bold">{t("Trải nghiệm món ăn 3D")}</Modal.Title>
                </Modal.Header>
                <Modal.Body className="p-0 bg-light rounded-bottom overflow-hidden" style={{ height: '500px', position: 'relative' }}>
                    <model-viewer
                        src={selectedModel}
                        alt={t("Mô hình món ăn 3D")}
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
                        <Button slot="ar-button" variant="dark" className="position-absolute bottom-0 start-50 translate-middle-x mb-4 rounded-pill px-4 shadow d-inline-flex align-items-center gap-2">
                            <Smartphone size={18} aria-hidden="true" /><span>{t("Xem bằng AR")}</span>
                        </Button>
                    </model-viewer>
                </Modal.Body>
            </Modal>
        </div>
    );
};

export default HomePage;