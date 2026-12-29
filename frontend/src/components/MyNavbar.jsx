import { getCurrentUser } from '../utils/savedState';
import { showReady } from '../utils/ready';
import AdminNotifications from './AdminNotifications';
import LanguageSwitch from '../components/LanguageSwitch';
import { t, useLocale } from '../locale';
import { Offcanvas, Dropdown } from 'react-bootstrap';
import { useNavigate, Link, useLocation } from 'react-router-dom';
import './MyNavbar.css';

import { useEffect, useState } from 'react';
import axios from 'axios';
import {
    HeartPulse,
    DatabaseBackup,
    Wallet,
    ChartColumn,
    Award,
    History,
    Boxes,
    CalendarCheck,
    ChefHat,
    ChevronsLeft,
    ChevronsRight,
    ClipboardList,
    Clock,
    Grid2x2,
    LayoutDashboard,
    Menu,
    ScanFace,
    TicketPercent,
    Users,
    UtensilsCrossed
} from 'lucide-react';
import { createAuthenticatedSocket } from '../utils/authenticatedSocket';

function ServiceBadge({ pendingCount }) {
    const [count, setCount] = useState(0);
    useEffect(() => {
        if (pendingCount !== undefined) return;
        const socket = createAuthenticatedSocket();
        let sequence = 0;
        const refresh = async () => {
            const request = ++sequence;
            try {
                const { data } = await axios.get(import.meta.env.VITE_API_URL + '/api/tables/service-requests', {
                    headers: { Authorization: 'Bearer ' + localStorage.getItem('token') }, timeout: 10000
                });
                if (sequence === request) setCount(data.length);
            } catch {
                if (sequence === request) setCount(null);
            }
        };
        socket.on('order_ready', showReady);
        socket.on('connect', refresh);
        socket.on('table_service_requests_updated', refresh);
        socket.connect();
        return () => { sequence++; socket.disconnect(); };
    }, [pendingCount]);
    const value = pendingCount ?? count;
    return value > 0 ? <span className="badge bg-danger rounded-pill" aria-label={value + t(' yêu cầu tại bàn')}>{value}</span> : null;
}

const roles = { ADMIN: 'Quản trị viên', CASHIER: 'Thu ngân', STAFF: 'Nhân viên' };
const groups = [
    { items: [['/dashboard', 'Tổng quan', <LayoutDashboard key="dash" size={18} strokeWidth={2} />, ['ADMIN']]] },
    { title: 'Vận hành', items: [
        ['/admin/orders', 'Đơn hàng', <ClipboardList key="orders" size={18} strokeWidth={2} />, ['ADMIN', 'CASHIER', 'STAFF']],
        ['/admin/orders?tab=reservations', 'Lịch đặt bàn', <CalendarCheck key="res" size={18} strokeWidth={2} />, ['ADMIN', 'CASHIER', 'STAFF']],
        ['/shifts', 'Ca thu ngân', <Wallet key="shift" size={18} strokeWidth={2} />, ['ADMIN','CASHIER']],
        ['/tables', 'Bàn và thu ngân', <Grid2x2 key="tables" size={18} strokeWidth={2} />, ['ADMIN', 'CASHIER']],
        ['/kitchen', 'Màn hình bếp', <ChefHat key="kitchen" size={18} strokeWidth={2} />, ['ADMIN']]
    ] },
    { title: 'Kinh doanh', items: [
        ['/admin/members', 'Khách hàng thân thiết', <Award key="members" size={18} />, ['ADMIN']],
        ['/admin/dish-report', 'Hiệu quả món ăn', <ChartColumn key="dishReport" size={18} />, ['ADMIN']],
        ['/admin/inventory', 'Kho nguyên liệu', <Boxes key="stock" size={18} strokeWidth={2} />, ['ADMIN']],
        ['/menu', 'Thực đơn', <UtensilsCrossed key="menu" size={18} strokeWidth={2} />, ['ADMIN']],
        ...(['localhost','127.0.0.1','[::1]'].includes(location.hostname) ? [
            ['/admin/backups', 'Sao lưu & phục hồi', <DatabaseBackup key="backups" size={18} />, ['ADMIN']]
        ] : []),
        ['/admin/health', 'Sức khỏe hệ thống', <HeartPulse key="health" size={18} />, ['ADMIN']],
        ['/admin/vouchers', 'Ưu đãi', <TicketPercent key="vouchers" size={18} strokeWidth={2} />, ['ADMIN']]
    ] },
    { title: 'Nhân sự', items: [
        ['/admin/activity',  'Nhật ký nhân viên', <History key="activity" size={18} />, ['ADMIN']],
        ['/admin/staff', 'Tài khoản nhân viên', <Users key="staff" size={18} strokeWidth={2} />, ['ADMIN']],
        ['/admin/timekeeping', 'Bảng chấm công', <Clock key="time" size={18} strokeWidth={2} />, ['ADMIN']],
        ['/checkin', 'Chấm công', <ScanFace key="checkin" size={18} strokeWidth={2} />, ['ADMIN', 'CASHIER', 'STAFF']]
    ] }
];

function NavigationLinks({ groups, current, onNavigate }) {
    return <nav aria-label={t("Quản trị nhà hàng")}>
        {groups.map(({ title, items }) => <section key={title ?? 'overview'}>
            {title && <p className="admin-section-label">{t(title)}</p>}
            {items.map(([to, label, icon]) => <Link key={to} to={to} title={t(label)} aria-label={t(label)}
                aria-current={current === to ? 'page' : undefined}
                className="admin-side-link" onClick={onNavigate}>
                <span aria-hidden="true" className="admin-link-icon">{icon}</span>
                <span className="admin-link-text">{t(label)}</span>
            </Link>)}
        </section>)}
    </nav>;
}

export default function MyNavbar({ pendingCount }) {
    useLocale();
    const navigate = useNavigate();
    const { pathname, search } = useLocation();
    const [compact, setCompact] = useState(() => localStorage.getItem('restaurant-admin-sidebar') === 'compact');
    const [drawer, setDrawer] = useState(false);
    const user = (getCurrentUser() ?? {});
    if (!roles[user.role]) return null;

    const current = pathname === '/admin/orders' && new URLSearchParams(search).get('tab') === 'reservations'
        ? '/admin/orders?tab=reservations' : pathname;
    const allowed = groups.map(group => ({ ...group, items: group.items.filter(item => item[3].includes(user.role)) }))
        .filter(group => group.items.length);
    const firstPage = allowed[0].items[0][0];
    const title = allowed.flatMap(group => group.items).find(item => item[0] === current)?.[1] || t('Quản trị');
    const brand = <Link className="admin-brand15" to={firstPage} aria-label="Viet Restaurant" onClick={() => setDrawer(false)}>
        <span className="editorial-monogram admin-monogram" aria-hidden="true">V</span><span className="admin-wordmark">Viet<span>RESTAURANT</span></span>
    </Link>;
    const logout = () => {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        navigate('/login');
    };
    const toggle = () => {
        localStorage.setItem('restaurant-admin-sidebar', compact ? 'full' : 'compact');
        setCompact(!compact);
    };
    return <>
        <aside className={'admin-sidebar15' + (compact ? ' compact' : '')}>
            {brand}
            <NavigationLinks groups={allowed} current={current} />
            <button className="admin-side-link admin-collapse15" type="button" onClick={toggle}
                aria-label={compact ? t('Mở rộng thanh điều hướng') : t('Thu gọn thanh điều hướng')}
                aria-expanded={!compact}>
                <span className="admin-link-icon" aria-hidden="true">
                    {compact ? <ChevronsRight size={18} /> : <ChevronsLeft size={18} />}
                </span>
                <span className="admin-link-text">{t("Thu gọn")}</span>
            </button>
        </aside>
        <header className="admin-top15">
            <button type="button" className="admin-menu15" aria-expanded={drawer} onClick={() => setDrawer(true)}
                aria-label={t("Mở menu quản trị")}><Menu size={20} aria-hidden="true" /></button>
            <span className="admin-location15">{t(title)}</span>
            {['ADMIN', 'CASHIER'].includes(user.role) && <Link className="admin-requests15" to="/tables" aria-label={t("Yêu cầu phục vụ tại bàn")}>
                <span aria-hidden="true">{t("Yêu cầu tại bàn")}</span><ServiceBadge pendingCount={pendingCount} />
            </Link>}
            {user.role==='ADMIN' && <AdminNotifications key={user.id} userId={user.id??user.username} />}
            <LanguageSwitch />
                <Dropdown align="end">
                <Dropdown.Toggle variant="light" className="admin-account15" aria-label={t("Tài khoản")}>
                    <span className="admin-avatar15" aria-hidden="true">{user.username?.[0]?.toUpperCase() || 'U'}</span>
                    <span>{user.username || t(roles[user.role])} <small>{t(roles[user.role])}</small></span>
                </Dropdown.Toggle>
                <Dropdown.Menu><Dropdown.Item as="button" onClick={logout}>{t("Đăng xuất")}</Dropdown.Item></Dropdown.Menu>
            </Dropdown>
        </header>
        <Offcanvas show={drawer} onHide={() => setDrawer(false)} className="admin-drawer15">
            <Offcanvas.Header closeButton closeLabel={t("Đóng menu")}>
                <Offcanvas.Title>{brand}</Offcanvas.Title>
            </Offcanvas.Header>
            <Offcanvas.Body><NavigationLinks groups={allowed} current={current}
                onNavigate={() => setDrawer(false)} /></Offcanvas.Body>
        </Offcanvas>
    </>;
}
