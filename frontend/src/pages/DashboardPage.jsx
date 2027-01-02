import FileButtons from '../components/FileButtons';
import { t, useLocale } from '../locale';
import { createElement, useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
// 1. THÊM IMPORT CẦN THIẾT CHO AI VÀ UI
import { Container, Row, Col, Form, Spinner, Button, Card, Alert } from 'react-bootstrap';
import axios from 'axios';
import { toast } from 'react-toastify';
import { createAuthenticatedSocket } from '../utils/authenticatedSocket';
import MyNavbar from '../components/MyNavbar';
import { methodName } from '../utils/paymentMethod';
import { handleImageError, FALLBACK_FOOD_IMAGE } from '../utils/imageFallback';
import { Bar, Doughnut } from 'react-chartjs-2';
import { ArrowRight, CalendarDays, CheckCircle2, Package, ShieldAlert, TrendingUp, UtensilsCrossed, Wallet } from 'lucide-react';
import './DashboardPage.css';
import {
    Chart as ChartJS,
    CategoryScale,
    LinearScale,
    BarElement,
    ArcElement,
    Title,
    Tooltip,
    Legend,
} from 'chart.js';

ChartJS.register(CategoryScale, LinearScale, BarElement, ArcElement, Title, Tooltip, Legend);

const timeZone = 'Asia/Ho_Chi_Minh';
const dayInVietnam = new Intl.DateTimeFormat('sv-SE', { timeZone });
const getTodayString = () => dayInVietnam.format(new Date());
const periodOptions = [['today', 'Hôm nay'], ['week', '7 ngày'], ['month', '30 ngày'], ['calendar', 'Tháng này']];
const orderStatuses = { PENDING: 'Chờ xử lý', CONFIRMED: 'Đã xác nhận', COOKING: 'Đang nấu', COMPLETED: 'Hoàn tất', FAILED: 'Đã hủy' };
const paymentColors = ['#b84312', '#14352a', '#c9933b', '#2b6e5b', '#6e508c', '#586862'];

function rangeFor(period) {
    const today = getTodayString();
    if (period === 'calendar') return { from: today.slice(0, 7) + '-01', to: today };
    const days = { today: 0, week: 6, month: 29 }[period];
    const date = new Date(today + 'T00:00:00+07:00');
    return { from: dayInVietnam.format(new Date(date.getTime() - days * 86400000)), to: today };
}

const amount = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });

function RevenueDetails({ report }) {
    const { trend, hours, methods, previousRevenue, totalRevenue, totalOrders } = report;
    if (!trend) return null;
    const delta = totalRevenue - previousRevenue;
    const date = new Intl.DateTimeFormat('vi-VN', hours < 24
        ? { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }
        : { timeZone, day: '2-digit', month: '2-digit' });
    const methodRows = Object.entries(methods).sort((a,b) => b[1] - a[1]);
    const labels = trend.map(point => date.format(new Date(point.start)));
    return <div className="report-pair">
        <section>
            <h3>{t("Diễn biến doanh thu")}</h3>
            <p>{hours < 24 ? t('Mỗi 2 giờ') : hours === 24 ? t('Theo ngày') : t('Mỗi ') + hours / 24 + t(' ngày')} {t("· Kỳ trước")} {amount.format(previousRevenue)}</p>
            <strong className={delta < 0 ? 'text-danger' : 'text-success'}>
                {delta === 0 ? t('Không đổi') : (delta > 0 ? t('Tăng ') : t('Giảm ')) + amount.format(Math.abs(delta))} {t("so với kỳ liền trước")}
            </strong>
            {totalRevenue > 0 ? <div className="trend-chart">
                <Bar aria-label={t("Doanh thu theo thời gian")} data={{ labels, datasets: [{
                    label: t('Doanh thu'), data: trend.map(point => point.revenue),
                    backgroundColor: '#b84312', hoverBackgroundColor: '#96350c', maxBarThickness: 28, borderRadius: 5
                }] }} options={{
                    maintainAspectRatio: false,
                    plugins: {
                        legend: { display: false },
                        tooltip: {
                            backgroundColor: '#14352a',
                            titleColor: '#faf6ef',
                            bodyColor: '#faf6ef',
                            padding: 10,
                            cornerRadius: 8,
                            callbacks: {
                                label: context => `${context.dataset.label}: ${amount.format(context.parsed.y ?? 0)}`
                            }
                        }
                    },
                    scales: { x: { grid: { display: false }, ticks: { maxTicksLimit: 6, color: '#4a5d55' } },
                        y: { beginAtZero: true, grid: { color: '#e9efec' }, ticks: { maxTicksLimit: 4, color: '#4a5d55', callback: n => Intl.NumberFormat('vi-VN', { notation: 'compact' }).format(n) } } }
                }} />
            </div> : <p className="mt-4">{t("Chưa phát sinh doanh thu trong kỳ.")}</p>}
        </section>
        <section>
            <h3>{t("Phương thức thanh toán")}</h3>
            <p>{t("Tỷ lệ theo số đơn đã thu đủ")}</p>
            {!totalOrders && <p>{t("Chưa có đơn đã thu đủ.")}</p>}
            {totalOrders > 0 && <div className="payment-donut15" aria-hidden="true">
                <Doughnut data={{ labels: methodRows.map(([code]) => t(methodName(code))), datasets: [{
                    data: methodRows.map(([, count]) => count), backgroundColor: paymentColors, borderWidth: 2, borderColor: '#ffffff'
                }] }} options={{
                    animation: false,
                    maintainAspectRatio: false,
                    cutout: '68%',
                    plugins: {
                        legend: { display: false },
                        tooltip: {
                            backgroundColor: '#14352a',
                            titleColor: '#faf6ef',
                            bodyColor: '#faf6ef',
                            padding: 10,
                            cornerRadius: 8,
                            callbacks: {
                                label: context => `${context.label}: ${context.parsed} ${t('đơn')}`
                            }
                        }
                    }
                }} />
            </div>}
            <ul className="methods15">
                {methodRows.map(([code, count], index) => <li key={code}>
                    <span><i aria-hidden="true" style={{ background:paymentColors[index % paymentColors.length] }} />{t(methodName(code))}</span>
                    <strong>{count} {t("đơn ·")} {Math.round(100 * count / totalOrders)}%</strong>
                </li>)}
            </ul>
        </section>
    </div>;
}

const DashboardPage = () => {
    const locale = useLocale();
    const [includeDemo, setIncludeDemo] = useState(false);
    // --- STATE CŨ (GIỮ NGUYÊN) ---
    const [report, setReport] = useState({ totalRevenue: 0, totalOrders: 0 });
    const [topDishes, setTopDishes] = useState([]);
    const [loading, setLoading] = useState(true);
    const [reportError, setReportError] = useState('');
    const [overview, setOverview] = useState(null);
    const [overviewError, setOverviewError] = useState('');
    const [reload, setReload] = useState(0);
    const [dateRange, setDateRange] = useState({
        from: getTodayString(),
        to: getTodayString()
    });

    // --- 2. STATE MỚI CHO AI DỰ BÁO ---
    const [aiForecast, setAiForecast] = useState(null);
    const [loadingAI, setLoadingAI] = useState(false);

    const token = localStorage.getItem('token');
    const config = { headers: { Authorization: `Bearer ${token}` } };

    useEffect(() => {
        const controller = new AbortController();
        axios.get(import.meta.env.VITE_API_URL + '/api/reports/overview', {
            headers: { Authorization: 'Bearer ' + token }, timeout: 12000, signal: controller.signal
        }).then(({ data }) => {
            setOverviewError('');
            setOverview(data);
        }).catch(err => {
            if (controller.signal.aborted) return;
            setOverview(null);
            setOverviewError(err.response?.data?.message || 'Không tải được tình hình trong ca.');
        });
        return () => controller.abort();
    }, [token, reload]);

    useEffect(() => {
        const { from, to } = dateRange;
        if (!from || !to || from > to) return;
        const controller = new AbortController();
        const options = { headers: { Authorization: 'Bearer ' + token }, timeout: 12000, signal: controller.signal, params: { from, to } };
        const base = import.meta.env.VITE_API_URL + '/api/reports/';
        queueMicrotask(async () => {
            if (controller.signal.aborted) return;
            setLoading(true);
            setReportError('');
            try {
                const [revenue, dishes] = await Promise.all([axios.get(base + 'revenue', options), axios.get(base + 'top-dishes', options)]);
                if (controller.signal.aborted) return;
                setReport(revenue.data);
                setTopDishes(dishes.data);
            } catch (err) {
                if (!controller.signal.aborted) setReportError(err.response?.data?.message || 'Không tải được báo cáo.');
            } finally {
                if (!controller.signal.aborted) setLoading(false);
            }
        });
        return () => controller.abort();
    }, [dateRange, token, reload]);

    useEffect(() => {
        const socket = createAuthenticatedSocket();
        let timer;
        const refresh = () => {
            clearTimeout(timer);
            timer = setTimeout(() => setReload(value => value + 1), 500);
        };
        socket.on('new_order', refresh);
        socket.on('order_updated', refresh);
        socket.io.on('reconnect', refresh);
        socket.on('table_status_updated', refresh);
        socket.on('force_refetch_orders', refresh);
        socket.on('reservation_status_updated', refresh);
        socket.connect();
        return () => { clearTimeout(timer); socket.io.off('reconnect', refresh); socket.disconnect(); };
    }, []);

    // --- 3. HÀM GỌI AI DỰ BÁO (MỚI) ---
    const handleGetForecast = async () => {
        setLoadingAI(true);
        try {
            const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/reports/forecast`, { ...config, params: { includeDemo } });
            setAiForecast(res.data);
            if (res.data.source === 'gemini') toast.success(t("AI đã phân tích xong!"));
        } catch (err) {
            console.error(err);
            toast.error(t("Lỗi khi gọi AI dự báo: ") + (err.response?.data?.message || err.message));
        } finally {
            setLoadingAI(false);
        }
    };

    return (
        <>
            <MyNavbar />
            <Container className="dashboard-container">
                <div className="dashboard-header editorial-dashboard-header">
                    <div><span className="dashboard-kicker">VIET RESTAURANT</span><h1 className="page-title">{t("Tổng quan nhà hàng")}</h1></div>
                    <div className="dashboard-header-actions"><span className="current-date"><CalendarDays size={17} aria-hidden="true" /> {new Date().toLocaleDateString('vi-VN', { timeZone })}</span><Button variant="outline-secondary" onClick={() => setReload(value => value + 1)}>{t("Làm mới số liệu")}</Button></div>
                </div>

                {overviewError && <Alert variant="danger">{t(overviewError)} <Button variant="link" onClick={() => setReload(value => value + 1)}>{t("Thử lại")}</Button></Alert>}
                <section className="editorial-shift-overview" aria-labelledby="shift-overview-heading"><h2 id="shift-overview-heading">{t("Tình hình trong ca")}</h2><Row xs={2} lg={4} className="g-0 dashboard-kpis">
                    {[
                        { label: t('Đơn cần xử lý'), value: overview?.orders, href: '/admin/orders', Icon: Package },
                        { label: t('Đặt bàn hôm nay'), value: overview?.reservations, href: '/admin/orders?tab=reservations&filter=today', Icon: CalendarDays },
                        { label: t('Bàn đang phục vụ'), value: overview?.tables, detail: overview?.freeTables !== undefined ? overview.freeTables + t(' bàn trống') : undefined, href: '/tables?status=OCCUPIED', Icon: UtensilsCrossed },
                        { label: t('Doanh thu hôm nay'), value: overview && amount.format(overview.revenue), href: '#sales-report', Icon: Wallet }
                    ].map(({ label, value, href, detail, Icon }) => {
                        const overviewLoading = !overview && !overviewError;
                        return (
                        <Col key={label}>
                            <Card className="h-100 shadow-sm">
                                <Card.Body>
                                    <div className="dashboard-kpi-label">{createElement(Icon, { size: 20, 'aria-hidden': true })}<span className="text-body-secondary">{label}</span></div>
                                    {overviewLoading ? (
                                        <div className="mt-1" role="status">
                                            <span className="dash-skeleton dash-skeleton-kpi" aria-hidden="true" />
                                            <span className="visually-hidden">{t("Đang tải")} {label}</span>
                                        </div>
                                    ) : href.startsWith('#') ?
                                        <a href={href} className="fs-4 fw-bold stretched-link" onClick={() => setDateRange({ from: getTodayString(), to: getTodayString() })} aria-label={label}>{value ?? '—'}</a> :
                                        <Link to={href} className="fs-4 fw-bold stretched-link" aria-label={label}>{value ?? '—'}</Link>}
                                    {detail && <small className="d-block text-secondary">{detail}</small>}
                                </Card.Body>
                            </Card>
                        </Col>
                        );
                    })}
                </Row></section>

                {/* BỘ LỌC NGÀY (GIỮ NGUYÊN) */}
                <div className="filter-panel" id="sales-report">
                    <h2 className="h5 filter-title">{t("Báo cáo bán hàng")}</h2>
                    <div className="range-presets15" aria-label={t("Khoảng ngày nhanh")}>
                        {periodOptions.map(([key, label]) => {
                            const range = rangeFor(key);
                            return <Button key={key} variant="light" size="sm"
                                aria-pressed={dateRange.from === range.from && dateRange.to === range.to}
                                onClick={() => setDateRange(range)}>{t(label)}</Button>;
                        })}
                    </div>
                    <div className="filter-inputs">
                        <Form.Group className="date-input-group" controlId="report-from">
                            <Form.Label>{t("Từ ngày")}</Form.Label>
                            <Form.Control
                                type="date"
                                className="custom-date-control"
                                value={dateRange.from}
                                onChange={e => setDateRange({ ...dateRange, from: e.target.value })}
                            />
                        </Form.Group>
                        <div className="date-arrow" aria-hidden="true"><ArrowRight size={18} /></div>
                        <Form.Group className="date-input-group" controlId="report-to">
                            <Form.Label>{t("Đến ngày")}</Form.Label>
                            <Form.Control
                                type="date"
                                className="custom-date-control"
                                value={dateRange.to}
                                onChange={e => setDateRange({ ...dateRange, to: e.target.value })}
                            />
                        </Form.Group>
                    </div>
                </div>

                {!dateRange.from || !dateRange.to || dateRange.from > dateRange.to ? (
                    <Alert variant="warning">{t("Chọn ngày bắt đầu và ngày kết thúc theo đúng thứ tự.")}</Alert>
                ) : reportError ? (
                    <Alert variant="danger">{t(reportError)} <Button variant="link" onClick={() => setReload(value => value + 1)}>{t("Thử lại")}</Button></Alert>
                ) : loading ? (
                    <div role="status" aria-label={t("Đang tổng hợp số liệu báo cáo")}>
                        <span className="visually-hidden">{t("Đang tổng hợp số liệu…")}</span>
                        <div className="stats-grid" aria-hidden="true">
                            <div className="stat-card stat-skeleton">
                                <div className="dash-skeleton dash-skeleton-sm" />
                                <div className="dash-skeleton dash-skeleton-lg" />
                                <div className="dash-skeleton dash-skeleton-md" />
                            </div>
                            <div className="stat-card stat-skeleton">
                                <div className="dash-skeleton dash-skeleton-sm" />
                                <div className="dash-skeleton dash-skeleton-lg" />
                                <div className="dash-skeleton dash-skeleton-md" />
                            </div>
                        </div>
                        <div className="report-pair" aria-hidden="true">
                            <section>
                                <div className="dash-skeleton dash-skeleton-heading" />
                                <div className="dash-skeleton dash-skeleton-sub" />
                                <div className="dash-skeleton dash-skeleton-chart" />
                            </section>
                            <section>
                                <div className="dash-skeleton dash-skeleton-heading" />
                                <div className="dash-skeleton dash-skeleton-circle" />
                                <div className="dash-skeleton dash-skeleton-row" />
                                <div className="dash-skeleton dash-skeleton-row" />
                            </section>
                        </div>
                    </div>
                ) : (
                    <>
                        {/* CÁC THẺ SỐ LIỆU (GIỮ NGUYÊN) */}
                        <div className="stats-grid">
                            <div className="stat-card revenue-card">
                                <div className="stat-content">
                                    <h4 className="stat-title">{t("Tổng doanh thu")}</h4>
                                    <h2 className="stat-value">{report.totalRevenue.toLocaleString('vi-VN')} <span className="currency">đ</span></h2>
                                    <p className="stat-desc">{report.previousRevenue > 0 ?
                                        new Intl.NumberFormat('vi-VN', { style: 'percent', signDisplay: 'exceptZero', maximumFractionDigits: 1 }).format((report.totalRevenue - report.previousRevenue) / report.previousRevenue) + t(' so với kỳ trước')
                                        : t('Kỳ trước ') + amount.format(report.previousRevenue ?? 0)}</p>
                                    <p className="stat-desc">{t("Theo từng lần thu, kể cả thu một phần (giờ Việt Nam)")}
                                        {report.estimatedOrders > 0 && <span className="d-block">{report.estimatedOrders} {t("đơn cũ dùng ngày tạo vì thiếu giờ thu.")}</span>}</p>
                                </div>
                            </div>

                            <div className="stat-card orders-card">
                                <div className="stat-content">
                                    <h4 className="stat-title">{t("Đơn đã thu đủ")}</h4>
                                    <h2 className="stat-value">{report.totalOrders} <span className="unit">{t("đơn")}</span></h2>
                                    <p className="stat-desc">{t("Mỗi đơn tính một lần vào ngày thu đủ")}</p>
                                </div>
                            </div>
                        </div>

                        <FileButtons endpoint="reports/revenue" params={{from:report.startDate,to:report.endDate}} demo={report.demoOrders} />
                        <RevenueDetails report={report} />
                        <div className="report-pair">
                            <section>
                                <div className="dashboard-list-title"><h3>{t("Đơn mới nhất")}</h3><Link to="/admin/orders?view=all">{t("Xem đơn hàng")}</Link></div>
                                {!overview?.recentOrders?.length ? <p>{overviewError ? t('Chưa tải được đơn hàng.') : overview ? t('Chưa có đơn hàng.') : t('Đang tải đơn hàng…')}</p> :
                                    <ul className="dashboard-list15">{overview.recentOrders.map(order =>
                                        <li key={order.id}><Link to={'/admin/orders?order=' + order.id}>{t("Đơn #")}{order.id}</Link>
                                            <span>{t(orderStatuses[order.orderStatus]) || order.orderStatus} · {order.paymentStatus === 'PAID' ? t('Đã thu') : order.paymentStatus === 'FAILED' ? t('Thu thất bại') : t('Chưa thu đủ')}</span>
                                            <strong>{amount.format(order.totalPrice)}</strong>
                                        </li>)}</ul>}
                            </section>
                            <section>
                                <h3>{t("Món bán chạy trong kỳ")}</h3>
                                {!topDishes.length ? <p>{t("Chưa có món bán trong khoảng ngày đã chọn.")}</p> :
                                    <ol className="dashboard-list15 dishes15">{topDishes.map((dish, index) =>
                                        <li key={dish.id}>
                                            <span className="dish-rank15">{index + 1}</span>
                                            <img src={dish.image ? new URL(dish.image, new URL(import.meta.env.VITE_API_URL || '/', location.origin)).href : FALLBACK_FOOD_IMAGE}
                                                alt="" width="44" height="44" onError={handleImageError} loading="lazy" />
                                            <span>{dish.name}</span><strong>{dish.totalSold} {t("phần")}</strong>
                                        </li>)}</ol>}
                            </section>
                        </div>
                    </>
                )}

                        {/* Dự báo dùng dữ liệu bán hàng dài hạn. */}
                        {/* Sử dụng style inline hoặc bootstrap classes để không ảnh hưởng css cũ */}
                        <Card className="ai-card mt-5">
                            <Card.Header className="ai-header d-flex justify-content-between align-items-center">
                                <div className="d-flex align-items-center gap-2 text-white">

                                    <h5 className="mb-0 text-white">{t("Dự báo kinh doanh")}</h5>
                                </div>
                                <Button
                                    className="btn-ai-analyze"
                                    variant="light"
                                    onClick={handleGetForecast}
                                    disabled={loadingAI}
                                >
                                    {loadingAI ? <><Spinner as="span" animation="border" size="sm" className="me-2" />{t("AI đang suy nghĩ...")}</> : t('Phân tích dữ liệu')}
                                </Button>
                            </Card.Header>

                            <Card.Body className="bg-light p-4">
                                <label className="d-flex align-items-center gap-2 mb-2">
                                    <input type="checkbox" checked={includeDemo} disabled={loadingAI}
                                        onChange={event => { setIncludeDemo(event.target.checked); setAiForecast(null); }} />
                                    {locale === 'vi' ? 'Tính cả đơn mẫu' : 'Include demo orders'}
                                </label>
                                {aiForecast && <p className="small text-secondary">
                                    {aiForecast.includeDemo ? (locale === 'vi' ? 'Có tính đơn mẫu' : 'Demo orders included')
                                        : (locale === 'vi' ? 'Đã loại đơn mẫu' : 'Demo orders excluded')}
                                    {aiForecast.source === 'gemini' && ' · Gemini'}
                                </p>}
                                {!aiForecast ? (
                                    <p className="text-secondary m-0">{t("Dự báo doanh thu ngày mai dựa trên dữ liệu bán hàng 30 ngày gần nhất.")}</p>
                                ) : aiForecast.message ? <Alert variant="info">{aiForecast.message}</Alert> : (
                                    <Row className="g-4">
                                        {/* CỘT 1: XU HƯỚNG */}
                                        <Col md={4}>
                                            <Card className="ai-sub-card h-100">
                                                <Card.Body>
                                                    <div className="ai-card-title text-trend">
                                                        <TrendingUp size={20} aria-hidden="true" /> {t("Xu hướng và dự báo")}
                                                    </div>
                                                    <Alert variant="primary" className="small mb-3 border-0" style={{ background: '#edf3f0', color: '#14352a' }}>
                                                        {aiForecast.source === 'moving_average' && <strong className="d-block">Dự báo thống kê · Trung bình 7 ngày</strong>}
                                                        {aiForecast.trend_analysis}
                                                    </Alert>

                                                    <div className="forecast-box">
                                                        <small className="text-muted fw-bold" style={{ fontSize: '0.75rem' }}>{t("Doanh thu dự kiến ngày mai")}</small>
                                                        <div className="forecast-money">
                                                            {aiForecast.forecast?.revenue_tomorrow?.toLocaleString('vi-VN')} đ
                                                        </div>
                                                        <div className="badge bg-secondary pill px-3 py-2">{aiForecast.forecast?.order_count_tomorrow} {t("đơn dự kiến")}</div>
                                                    </div>
                                                    <p className="ai-desc-text mt-3">
                                                        "{aiForecast.forecast?.reasoning}"
                                                    </p>
                                                </Card.Body>
                                            </Card>
                                        </Col>

                                        {/* CỘT 2: NHẬP KHO */}
                                        <Col md={4}>
                                            <Card className="ai-sub-card h-100">
                                                <Card.Body>
                                                    <div className="ai-card-title text-inventory">
                                                        <Package size={20} aria-hidden="true" /> {t("Tư vấn nhập kho")}
                                                    </div>

                                                    <div className="ai-advice-box">
                                                        <strong className="d-block mb-2 text-dark">{t("Hành động:")}</strong>
                                                        <span style={{ fontSize: '1.1rem', fontWeight: '500' }}>{aiForecast.inventory_advice?.action}</span>
                                                    </div>

                                                    <p className="text-secondary small mt-3">
                                                        <strong>{t("Chi tiết:")}</strong> {aiForecast.inventory_advice?.details}
                                                    </p>
                                                </Card.Body>
                                            </Card>
                                        </Col>

                                        {/* CỘT 3: CẢNH BÁO */}
                                        <Col md={4}>
                                            <Card className="ai-sub-card h-100">
                                                <Card.Body>
                                                    <div className="ai-card-title text-alert">
                                                        <ShieldAlert size={20} aria-hidden="true" /> {t("Lưu ý quan trọng")}
                                                    </div>

                                                    {aiForecast.alert ? (
                                                        <div className="ai-alert-box">
                                                            {aiForecast.alert}
                                                        </div>
                                                    ) : (
                                                        <div className="ai-success-box">
                                                            <div className="mb-2 d-flex justify-content-center" aria-hidden="true">
                                                                <CheckCircle2 size={36} />
                                                            </div>
                                                            <h6 className="fw-bold">{t("Tuyệt vời!")}</h6>
                                                            <p className="mb-0 small">{t("Mọi chỉ số kinh doanh đều đang ổn định. Không có rủi ro bất thường.")}</p>
                                                        </div>
                                                    )}
                                                </Card.Body>
                                            </Card>
                                        </Col>
                                    </Row>
                                )}
                            </Card.Body>
                        </Card>
            </Container>
        </>
    );
};

export default DashboardPage;
