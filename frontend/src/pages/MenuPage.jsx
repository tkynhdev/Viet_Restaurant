import { t, useLocale } from '../locale';
import ManagementHeader from '../components/ManagementHeader';
import { useState, useEffect, useCallback } from 'react';
import { Container, Button, Modal, Form, Row, Col } from 'react-bootstrap';
import axios from 'axios';
import { toast } from 'react-toastify';
import { Box, Smartphone } from 'lucide-react';
import MyNavbar from '../components/MyNavbar';
import ConfirmModal from '../components/ConfirmModal';
import './MenuPage.css';
import { handleImageError } from '../utils/imageFallback';


const searchText = value => value.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/đ/g, 'd');

const MenuPage = () => {
    useLocale();
    const categoryLabels = { DoAn: t('Đồ ăn'), DoUong: t('Đồ uống') };
    const [query, setQuery] = useState('');
    const [categoryFilter, setCategoryFilter] = useState('');
    const [availability, setAvailability] = useState('all');
    const [changing, setChanging] = useState(null);
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [deleting, setDeleting] = useState(false);
    const [loadState, setLoadState] = useState('loading');
    const [menus, setMenus] = useState([]);
    const [showModal, setShowModal] = useState(false);
    const [editingItem, setEditingItem] = useState(null);

    // State form dữ liệu
    const [name, setName] = useState('');
    const [price, setPrice] = useState('');
    const [category, setCategory] = useState('DoAn');
    const [imageFile, setImageFile] = useState(null);
    const [isAvailable, setIsAvailable] = useState(true);
    // --- State mới cho AR ---
    const [model3dUrl, setModel3dUrl] = useState(''); // Lưu link file .glb
    const [showARModal, setShowARModal] = useState(false); // Modal xem AR
    const [selectedModel, setSelectedModel] = useState(''); // Model đang xem

    const token = localStorage.getItem('token');
    const config = { headers: { Authorization: `Bearer ${token}` } };

    const fetchMenus = useCallback(async () => {
        try {
            const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/menu`);
            setMenus(res.data.map(row => ({ ...row, isAvailable:row.enabled ?? row.isAvailable })));
            setLoadState('ready');
        } catch (err) {
            setLoadState('error');
            toast.error(t(err.response?.data?.message) || t('Lỗi kết nối server!'));
        }
    }, []);

    useEffect(() => {
        let active = true;
        queueMicrotask(() => { if (active) void fetchMenus(); });
        return () => { active = false; };
    }, [fetchMenus]);

    const handleSubmit = async (e) => {
        e.preventDefault();

        const formData = new FormData();
        formData.append('name', name);
        formData.append('price', price);
        formData.append('category', category);
        formData.append('isAvailable', isAvailable);
        // Gửi link 3D lên server
        formData.append('model3dUrl', model3dUrl);

        if (imageFile) {
            formData.append('image', imageFile);
        }

        try {
            if (editingItem) {
                await axios.put(`${import.meta.env.VITE_API_URL}/api/menu/${editingItem.id}`, formData, config);
                toast.success(t('Đã cập nhật món ăn!'));
            } else {
                await axios.post(`${import.meta.env.VITE_API_URL}/api/menu`, formData, config);
                toast.success(t('Thêm món mới thành công!'));
            }
            handleClose();
            fetchMenus();
        } catch (err) {
            toast.error(t(err.response?.data?.message) || t('Có lỗi xảy ra!'));
        }
    };

    const toggleAvailability = async item => {
        setChanging(item.id);
        try {
            const { data } = await axios.patch(import.meta.env.VITE_API_URL + '/api/menu/' + item.id + '/availability', {
                isAvailable: !item.isAvailable
            }, config);
            setMenus(current => current.map(menu => menu.id === data.id ? { ...menu, isAvailable: data.isAvailable } : menu));
            toast.success(data.isAvailable ? t('Đã bán lại món.') : t('Đã tạm ngừng bán món.'));
        } catch (err) {
            toast.error(t(err.response?.data?.message) || t('Không thể cập nhật trạng thái món.'));
        } finally {
            setChanging(null);
        }
    };

    const confirmDelete = async () => {
        if (!deleteTarget || deleting) return;
        setDeleting(true);
        try {
            await axios.delete(`${import.meta.env.VITE_API_URL}/api/menu/${deleteTarget.id}`, config);
            toast.success(t('Đã xóa món ăn!'));
            setDeleteTarget(null);
            fetchMenus();
        } catch (err) {
            toast.error(t(err.response?.data?.message) || t('Không thể xóa món này!'));
        } finally {
            setDeleting(false);
        }
    };

    const openAR = (modelUrl) => {
        void import('@google/model-viewer');
        setSelectedModel(modelUrl);
        setShowARModal(true);
    };

    const handleShow = (item = null) => {
        if (item) {
            setEditingItem(item);
            setName(item.name);
            setPrice(item.price);
            setCategory(item.category);
            setIsAvailable(item.isAvailable);
            // Load link 3D cũ lên form
            setModel3dUrl(item.model3dUrl || '');
            setImageFile(null);
        } else {
            setEditingItem(null);
            setName('');
            setPrice('');
            setCategory('DoAn');
            setIsAvailable(true);
            setModel3dUrl('');
            setImageFile(null);
        }
        setShowModal(true);
    };

    const handleClose = () => setShowModal(false);
    const categories = [...new Set(menus.map(item => item.category))];
    const filteredMenus = menus.filter(item => searchText(item.name).includes(searchText(query.trim())) &&
        (!categoryFilter || item.category === categoryFilter) &&
        (availability === 'all' || item.isAvailable === (availability === 'available')));

    return (
        <>
            <MyNavbar />
            <Container className="management catalog">
                <ManagementHeader title={t("Thực đơn")} stats={loadState === 'ready' && [[t('đang bán'),menus.filter(m => m.isAvailable).length], [t('tạm ngừng'),menus.filter(m => !m.isAvailable).length]]}>
                    <Button className="btn-add-new" onClick={() => handleShow(null)}>
                        {t("+ Thêm món mới")}
                    </Button>
                </ManagementHeader>
                <div className="management-filters">
                    <Form.Control type="search" className="w-auto flex-grow-1" placeholder={t("Tìm tên món")} aria-label={t("Tìm tên món")}
                        value={query} onChange={e => setQuery(e.target.value)} />
                    <Form.Select className="w-auto" aria-label={t("Lọc danh mục món")} value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}>
                        <option value="">{t("Tất cả danh mục")}</option>
                        {categories.map(value => <option key={value} value={value}>{categoryLabels[value] || value}</option>)}
                    </Form.Select>
                    <Form.Select className="w-auto" aria-label={t("Lọc trạng thái bán")} value={availability} onChange={e => setAvailability(e.target.value)}>
                        <option value="all">{t("Mọi trạng thái")}</option><option value="available">{t("Đang bán")}</option><option value="paused">{t("Đã tạm ngừng")}</option>
                    </Form.Select>
                </div>
                {loadState === 'loading' && <p role="status">{t("Đang tải thực đơn…")}</p>}
                {loadState === 'error' && <p role="alert">{t("Không tải được thực đơn.")} <Button variant="link" onClick={fetchMenus}>{t("Thử lại")}</Button></p>}
                {loadState === 'ready' && filteredMenus.length === 0 && <p role="status">{t("Không có món phù hợp.")}</p>}
                <div className="catalog-grid">
                    {filteredMenus.map((item) => (
                        <div className="food-card" key={item.id}>
                            <div className="card-image-wrapper">
                                {item.imageUrl ? (
                                    <img src={item.imageUrl} alt={item.name} className="food-image" loading="lazy" onError={handleImageError} />
                                ) : (
                                    <div className="no-image-placeholder">{t("Chưa có ảnh")}</div>
                                )}
                                <div className="card-badges">
                                    {item.category === 'DoAn'
                                        ? <span className="badge-custom badge-food">{t("Đồ ăn")}</span>
                                        : <span className="badge-custom badge-drink">{t("Đồ uống")}</span>}

                                    {item.outOfStock && <span className="badge-custom badge-out">{t('Thiếu nguyên liệu')}</span>}
                                    {!item.isAvailable &&
                                        <span className="badge-custom badge-out">{t("Đã tạm ngừng")}</span>
                                    }

                                    {/* --- Badge AR (Mới) --- */}
                                    {item.model3dUrl && (
                                        <button
                                            type="button"
                                            className="badge-custom bg-info text-white border-0 d-inline-flex align-items-center gap-1"
                                            style={{ cursor: 'pointer' }}
                                            onClick={(e) => {
                                                e.stopPropagation(); // Tránh click nhầm vào ảnh
                                                openAR(item.model3dUrl);
                                            }}
                                        >
                                            <Box size={13} aria-hidden="true" /><span>Xem 3D</span>
                                        </button>
                                    )}
                                </div>
                            </div>

                            <div className="card-body-custom">
                                <div className="card-info">
                                    <h3 className="food-title">{item.name}</h3>
                                    <p className="food-price">{item.price.toLocaleString('vi-VN')} ₫</p>
                                </div>

                                <div className="card-actions flex-wrap">
                                    <Button size="sm" variant="outline-secondary" disabled={changing !== null}
                                        aria-label={(item.isAvailable ? t('Tạm ngừng bán ') : t('Bán lại ')) + item.name}
                                        onClick={() => toggleAvailability(item)}>
                                        {changing === item.id ? t('Đang lưu…') : item.isAvailable ? t('Tạm ngừng bán') : t('Bán lại')}
                                    </Button>
                                    <Button className="btn-action-edit" onClick={() => handleShow(item)}>
                                        {t("Sửa")}
                                    </Button>
                                    <Button className="btn-action-delete" onClick={() => setDeleteTarget(item)}>
                                        {t("Xóa")}
                                    </Button>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>

                {/* Modal Thêm/Sửa */}
                <Modal show={showModal} onHide={handleClose} backdrop="static" centered className="modal-custom">
                    <Modal.Header closeButton>
                        <Modal.Title>{editingItem ? t('Sửa món ăn') : t('Thêm món mới')}</Modal.Title>
                    </Modal.Header>
                    <Modal.Body>
                        <Form onSubmit={handleSubmit}>
                            <Form.Group className="mb-3">
                                <Form.Label>{t("Tên món ăn")}</Form.Label>
                                <Form.Control type="text" value={name} onChange={e => setName(e.target.value)} required />
                            </Form.Group>

                            <Row>
                                <Col>
                                    <Form.Group className="mb-3">
                                        <Form.Label>{t("Giá (VNĐ)")}</Form.Label>
                                        <Form.Control type="number" value={price} onChange={e => setPrice(e.target.value)} required />
                                    </Form.Group>
                                </Col>
                                <Col>
                                    <Form.Group className="mb-3">
                                        <Form.Label>{t("Danh mục")}</Form.Label>
                                        <Form.Select value={category} onChange={e => setCategory(e.target.value)}>
                                            <option value="DoAn">{t("Đồ ăn")}</option>
                                            <option value="DoUong">{t("Đồ uống")}</option>
                                        </Form.Select>
                                    </Form.Group>
                                </Col>
                            </Row>

                            {/* --- Ô NHẬP LINK 3D (MỚI) --- */}
                            <Form.Group className="mb-3">
                                <Form.Label>File Model 3D (.glb)</Form.Label>
                                <Form.Control
                                    type="text"
                                    placeholder="/models/ten_file.glb"
                                    value={model3dUrl}
                                    onChange={e => setModel3dUrl(e.target.value)}
                                />
                                <Form.Text className="text-muted">
                                    {t("Copy file .glb vào thư mục")} <code>frontend/public/models</code> {t("rồi nhập đường dẫn vào đây.")}
                                </Form.Text>
                            </Form.Group>

                            <Form.Group className="mb-3">
                                <Form.Label>{t("Ảnh minh họa")}</Form.Label>
                                <Form.Control type="file" accept="image/*" onChange={e => setImageFile(e.target.files[0])} />
                            </Form.Group>

                            <Form.Group className="mb-3">
                                <Form.Check
                                    type="switch"
                                    label={t("Đang bán")}
                                    checked={isAvailable}
                                    onChange={e => setIsAvailable(e.target.checked)}
                                    className="custom-switch"
                                />
                            </Form.Group>

                            <div className="d-grid gap-2">
                                <Button className="btn-submit-modal" type="submit" size="lg">
                                    {editingItem ? t('Cập nhật') : t('Lưu mới')}
                                </Button>
                            </div>
                        </Form>
                    </Modal.Body>
                </Modal>

                {/* --- MODAL HIỂN THỊ AR (MỚI) --- */}
                <Modal show={showARModal} onHide={() => setShowARModal(false)} centered size="lg">
                    <Modal.Header closeButton>
                        <Modal.Title>{t("Xem trước AR/3D")}</Modal.Title>
                    </Modal.Header>
                    <Modal.Body className="p-0 bg-light" style={{ height: '500px' }}>
                        {/* Thẻ model-viewer của Google */}
                        {showARModal && selectedModel && <model-viewer
                            src={selectedModel}
                            alt="A 3D model"
                            ar
                            ar-modes="webxr scene-viewer quick-look"
                            camera-controls
                            auto-rotate
                            shadow-intensity="1"
                            style={{ width: '100%', height: '100%' }}
                        >
                            <div className="progress-bar hide" slot="progress-bar">
                                <div className="update-bar"></div>
                            </div>
                            <Button slot="ar-button" variant="primary" className="position-absolute bottom-0 start-50 translate-middle-x mb-4 d-inline-flex align-items-center gap-2">
                                <Smartphone size={18} aria-hidden="true" />
                                <span>{t("Xem trong không gian thực")}</span>
                            </Button>
                        </model-viewer>}
                    </Modal.Body>
                </Modal>

                <ConfirmModal
                    show={Boolean(deleteTarget)}
                    title={t("Xác nhận xóa món")}
                    message={deleteTarget ? t('Xóa món') + ' ' + deleteTarget.name + '?' : ''}
                    confirmLabel={t("Xóa món")}
                    variant="danger"
                    busy={deleting}
                    onCancel={() => setDeleteTarget(null)}
                    onConfirm={confirmDelete}
                />

            </Container>
        </>
    );
};

export default MenuPage;