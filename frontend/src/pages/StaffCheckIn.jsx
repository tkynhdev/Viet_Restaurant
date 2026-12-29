import { getCurrentUser } from '../utils/savedState';
import { t, useLocale } from '../locale';
import { useState, useEffect, useRef, useCallback } from 'react';
import { Container, Card, Button, Spinner, Badge, Alert } from 'react-bootstrap';
import Webcam from 'react-webcam';

import axios from 'axios';
import { toast } from 'react-toastify';
import { ArrowLeft, Camera, CheckCircle2, LogOut, MapPin, RefreshCw, ScanFace, XCircle } from 'lucide-react';
import MyNavbar from '../components/MyNavbar';
import { Link, useNavigate } from 'react-router-dom';

// Import file CSS tùy chỉnh
import './StaffCheckIn.css';

// --- CẤU HÌNH TỌA ĐỘ QUÁN ---
const SHOP_LOCATION = {
    lat: 10.855022,
    lng: 106.785327
};
const MAX_DISTANCE_METERS = 7000; // 7km


let loadingModels;
function loadFaceModels() {
    loadingModels ??= import('./checkInModels').then(async ({ nets, detectSingleFace, TinyFaceDetectorOptions }) => {
        await Promise.all([nets.tinyFaceDetector, nets.faceLandmark68Net, nets.faceRecognitionNet, nets.faceExpressionNet]
            .map(net => net.loadFromUri('/models')));
        return { detectSingleFace, TinyFaceDetectorOptions };
    }).catch(error => {
        loadingModels = undefined;
        throw error;
    });
    return loadingModels;
}

const StaffCheckIn = () => {
    const locale=useLocale();
    const faceApiRef = useRef(null);
    const webcamRef = useRef(null);
    const navigate = useNavigate();
    const currentUser = (getCurrentUser() ?? {});
    const isChef = currentUser?.role === 'CHEF';

    const handleLogout = () => {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        navigate('/login');
    };

    // --- STATE HỆ THỐNG ---
    const [cameraReady, setCameraReady] = useState(false);
    const [cameraError, setCameraError] = useState('');
    const [loadFailed, setLoadFailed] = useState(false);
    const [modelsLoaded, setModelsLoaded] = useState(false);
    const [userFaceData, setUserFaceData] = useState(false);
    const [replaceFace,setReplaceFace]=useState(false);
    const [enrollPassword,setEnrollPassword]=useState(''); // Dữ liệu mặt gốc từ DB
    const [processing, setProcessing] = useState(false);

    // --- STATE KIỂM TRA ---
    const [gpsValid, setGpsValid] = useState(null);
    const [locationName, setLocationName] = useState(t('Đang định vị...'));

    // 2. HÀM KIỂM TRA GPS
    const checkGPS = useCallback(() => {
        setGpsValid(null);
        if (!navigator.geolocation) {
            setGpsValid(false);
            setLocationName(t('Trình duyệt không hỗ trợ GPS'));
            return;
        }
        navigator.geolocation.getCurrentPosition(
            (position) => {
                const { latitude, longitude } = position.coords;
                const distance = getDistanceFromLatLonInKm(latitude, longitude, SHOP_LOCATION.lat, SHOP_LOCATION.lng) * 1000;



                if (distance <= MAX_DISTANCE_METERS) {
                    setGpsValid(true);
                    setLocationName(`Hợp lệ (${distance.toFixed(0)}m)`);
                } else {
                    setGpsValid(false);
                    setLocationName(`Quá xa quán (${distance.toFixed(0)}m)`);
                }
            },
            (err) => {
                console.error(err);
                setGpsValid(false);
                setLocationName(t("Không thể lấy vị trí (Bật GPS lên)"));
            },
            { timeout: 12000, enableHighAccuracy: true }
        );
    }, []);

    function getDistanceFromLatLonInKm(lat1, lon1, lat2, lon2) {
        var R = 6371;
        var dLat = (lat2 - lat1) * (Math.PI / 180);
        var dLon = (lon2 - lon1) * (Math.PI / 180);
        var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
        var c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        return R * c;
    }

    // 1. KHỞI TẠO: Load Model & Lấy thông tin User
    useEffect(() => {
        let active = true;
        const loadResources = async () => {
            try {
                const token = localStorage.getItem('token');
                if (!token) return navigate('/login');

                const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/auth/me`, {
                    headers: { Authorization: `Bearer ${token}` }
                });

                if (!active) return;
                const api = await loadFaceModels();
                if (!active) return;
                faceApiRef.current = api;
                setUserFaceData(Boolean(res.data.hasFaceData));

                setModelsLoaded(true);
                checkGPS();

            } catch (err) {
                console.error(err);
                setLoadFailed(true);
            }
        };
        loadResources();
        return () => { active = false; };
    }, [checkGPS, navigate]);

    // 3. HÀM PHÁT HIỆN KHUÔN MẶT
    const detectFace = async () => {
        const faceapi = faceApiRef.current;
        if (faceapi && webcamRef.current?.video?.readyState === 4) {
            const video = webcamRef.current.video;
            const detection = await faceapi.detectSingleFace(video, new faceapi.TinyFaceDetectorOptions())
                .withFaceLandmarks()
                .withFaceDescriptor()
                .withFaceExpressions();
            return detection;
        }
        return null;
    };

    // 4. XỬ LÝ: ĐĂNG KÝ KHUÔN MẶT
    const handleRegister = async () => {
        setProcessing(true);
        const detection = await detectFace().catch(()=>null);

        if (!detection) {
            toast.warning(t('Không tìm thấy khuôn mặt! Vui lòng giữ yên đầu.'));
            setProcessing(false);
            return;
        }

        try {
            const faceArray = Array.from(detection.descriptor);
            const token = localStorage.getItem('token');

            await axios.post(`${import.meta.env.VITE_API_URL}/api/auth/register-face`, { faceData: faceArray, ...(replaceFace ? {password:enrollPassword} : {}) }, {
                headers: { Authorization: `Bearer ${token}` }
            });

            toast.success(t('Đăng ký khuôn mặt thành công!'));
            setUserFaceData(true); setReplaceFace(false); setEnrollPassword('');
        } catch (err) {
            toast.error(t(err.response?.data?.message) || t("Lỗi khi lưu dữ liệu"));
        } finally {
            setProcessing(false);
        }
    };

    const [attendance, setAttendance] = useState(null);
    useEffect(() => {
        const signal = new AbortController();
        axios.get(import.meta.env.VITE_API_URL + '/api/timekeeping/today', {
            headers: { Authorization: 'Bearer ' + localStorage.getItem('token') }, signal: signal.signal
        }).then(({ data }) => setAttendance(data)).catch(err => {
            if (!axios.isCancel(err)) toast.error(t(err.response?.data?.message) || t('Không tải được ngày công.'));
        });
        return () => signal.abort();
    }, []);

    // 5. XỬ LÝ: CHẤM CÔNG
    const handleCheckIn = async () => {
        if (!gpsValid) return toast.error(t('Bạn đang ở quá xa vị trí quán!'));
        if (!userFaceData) return toast.warning(t('Vui lòng đăng ký khuôn mặt trước!'));
        setProcessing(true);

        const detection = await detectFace().catch(()=>null);

        if (!detection) {
            toast.warning(t('Không thấy mặt! Vui lòng nhìn thẳng camera.'));
            setProcessing(false);
            return;
        }

        if (detection.expressions.happy < 0.5) {
            toast.warning(t('Hãy mỉm cười nhẹ để xác thực người thật!'));
            setProcessing(false);
            return;
        }

        {
            try {
                const token = localStorage.getItem('token');
                const action = attendance.record ? 'OUT' : 'IN';
                const { data } = await axios.post(`${import.meta.env.VITE_API_URL}/api/timekeeping`, {
                    faceData: Array.from(detection.descriptor),
                    coordinates: await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(
                        ({coords})=>resolve({latitude:coords.latitude,longitude:coords.longitude,accuracy:coords.accuracy}),reject,
                        {timeout:12000,enableHighAccuracy:true,maximumAge:0})),
                    action,
                    workDate: attendance.workDate
                }, {
                    headers: { Authorization: `Bearer ${token}` }
                });

                setAttendance(data);
                toast.success(action === 'IN' ? t('Đã chấm vào.') : t('Đã chấm ra.'));
            } catch (err) {
                toast.error(t(err.response?.data?.message) || t('Không lưu được chấm công.'));
                if (err.response?.status === 409) {
                    const token = localStorage.getItem('token');
                    await axios.get(import.meta.env.VITE_API_URL + '/api/timekeeping/today', {
                        headers: { Authorization: 'Bearer ' + token }
                    }).then(({ data }) => setAttendance(data)).catch(() => setAttendance(null));
                }
            }
        }
        setProcessing(false);
    };

    return (
        <>
            <MyNavbar />
            {isChef && (
                <header className="checkin-chef-bar">
                    <Link to="/kitchen" className="checkin-chef-back">
                        <ArrowLeft size={18} aria-hidden="true" />
                        <span>{t("Quay lại Màn hình bếp")}</span>
                    </Link>
                    <Button variant="outline-secondary" size="sm" onClick={handleLogout} className="d-inline-flex align-items-center gap-2" style={{ minHeight: 44 }}>
                        <LogOut size={16} aria-hidden="true" />
                        <span>{t("Đăng xuất")}</span>
                    </Button>
                </header>
            )}
            {/* Class checkin-container cho nền */}
            <div className="checkin-container d-flex justify-content-center align-items-center py-5 px-3">
                {/* Class checkin-card cho khung */}
                <Card className="checkin-card shadow-lg border-0">

                    {/* Header */}
                    <Card.Header className="checkin-header text-center py-3">
                        <h1 className="mb-0 fw-bold"><ScanFace size={22} aria-hidden="true" /><span>{t("Chấm công khuôn mặt")}</span></h1>
                    </Card.Header>

                    <Card.Body className="text-center p-4">
                        {attendance?.shift && <p className="fw-semibold">{locale==='vi'?'Ca hôm nay':'Today’s shift'} · {attendance.shift.start} – {attendance.shift.end}</p>}

                        {/* 1. TRẠNG THÁI GPS */}
                        <div className="mb-4">
                            <h6 className="text-muted text-uppercase small fw-bold mb-2">{t("1. Vị trí làm việc")}</h6>
                            {gpsValid === null && <Badge bg="warning" text="dark" className="gps-status"><MapPin size={15} aria-hidden="true" /> {t("Đang định vị...")}</Badge>}
                            {gpsValid === true && <Badge bg="success" className="gps-status"><CheckCircle2 size={15} aria-hidden="true" /> GPS {locationName.replace(/^(Hợp lệ|Quá xa quán)/, label => t(label))}</Badge>}
                            {gpsValid === false && <Badge bg="danger" className="gps-status"><XCircle size={15} aria-hidden="true" /> {locationName.replace(/^(Hợp lệ|Quá xa quán)/, label => t(label))}</Badge>}
                            {gpsValid === false && <Button variant="link" onClick={checkGPS}>{t("Định vị lại")}</Button>}
                        </div>

                        {/* 2. CAMERA - Sử dụng class .camera-wrapper và .face-guide-overlay */}
                        {loadFailed || cameraError ? (
                            <div role="alert" className="alert alert-warning">
                                {cameraError || t('Không tải được dữ liệu chấm công. Kiểm tra kết nối rồi thử lại.')}
                                <Button variant="link" onClick={() => window.location.reload()}>{t("Thử lại")}</Button>
                            </div>
                        ) : modelsLoaded ? (
                            <div className="camera-wrapper mx-auto mb-4">
                                <Webcam
                                    audio={false}
                                    onUserMedia={() => setCameraReady(true)}
                                    onUserMediaError={() => {
                                        setCameraReady(false);
                                        setCameraError(window.isSecureContext
                                            ? t('Không mở được camera. Kiểm tra quyền truy cập và thiết bị.')
                                            : t('Mở trang qua HTTPS hoặc localhost để dùng camera.'));
                                    }}
                                    ref={webcamRef}
                                    screenshotFormat="image/jpeg"
                                    width="100%"
                                    videoConstraints={{ facingMode: "user" }}
                                />
                                {/* Khung ngắm khuôn mặt */}
                                <div className="face-guide-overlay"></div>
                            </div>
                        ) : (
                            <div className="py-5"><Spinner animation="border" variant="primary" /> <p>{t("Đang tải trí tuệ nhân tạo...")}</p></div>
                        )}

                        {/* 3. ĐIỀU KHIỂN */}
                        <div>
                            {(!userFaceData || replaceFace) ? (
                                // --- CHẾ ĐỘ ĐĂNG KÝ ---
                                <div className="alert alert-info border-0 shadow-sm">
                                    <strong>{t("Chưa có dữ liệu khuôn mặt.")}</strong><br />
                                    {t("Vui lòng nhìn thẳng camera và đăng ký lần đầu.")}
                                    <div className="mt-3">
                                        {replaceFace && <div className="mb-3">
                                            <label htmlFor="enroll-password">{t('Mật khẩu hiện tại')}</label>
                                            <input id="enroll-password" type="password" autoComplete="current-password" className="form-control" value={enrollPassword} onChange={e=>setEnrollPassword(e.target.value)}/>
                                            <Button variant="link" onClick={()=>{setReplaceFace(false);setEnrollPassword('');}}>{t('Hủy')}</Button>
                                        </div>}
                                        <Button
                                            variant="primary"
                                            size="lg"
                                            onClick={handleRegister}
                                            disabled={!cameraReady || processing || (replaceFace && !enrollPassword)}
                                            className="btn-checkin-action w-100 fw-bold"
                                        >
                                            {processing ? <Spinner size="sm" /> : <><Camera size={19} aria-hidden="true" /><span>{t("Chụp ảnh & Lưu dữ liệu")}</span></>}
                                        </Button>
                                    </div>
                                </div>
                            ) : (
                                // --- CHẾ ĐỘ CHẤM CÔNG ---
                                <div>
                                    <h6 className="text-muted text-uppercase small fw-bold mb-2">{t("2. Xác thực sinh trắc học")}</h6>
                                    <small className="d-block text-muted mb-2">{t("Máy chủ đối chiếu khuôn mặt và vị trí do thiết bị gửi; chưa phải xác minh chống giả mạo.")}</small>
                                    <Button
                                        variant={gpsValid ? "success" : "secondary"}
                                        size="lg"
                                        onClick={handleCheckIn}
                                        disabled={!cameraReady || !gpsValid || processing || !attendance || Boolean(attendance.record?.checkOutTime)}
                                        className="btn-checkin-action w-100 fw-bold shadow-sm"
                                    >
                                        {processing ? <Spinner size="sm" /> : !attendance ? t('Đang tải ngày công…') : attendance.record?.checkOutTime ? t('Đã hoàn tất ngày công') : attendance.record ? t('Chấm ra') : t('Chấm vào')}
                                    </Button>

                                    <div className="mt-3">
                                        <Button variant="link" className="text-muted small text-decoration-none d-inline-flex align-items-center gap-2" style={{ minHeight: 44 }} onClick={() => { if (window.confirm(t('Bạn muốn xóa dữ liệu cũ để đăng ký lại?'))) { setReplaceFace(true); } }}>
                                            <RefreshCw size={15} aria-hidden="true" /><span>{t("Đăng ký lại khuôn mặt")}</span>
                                        </Button>
                                    </div>
                                </div>
                            )}
                        </div>
                    </Card.Body>
                </Card>
            </div>
        </>
    );
};

export default StaffCheckIn;