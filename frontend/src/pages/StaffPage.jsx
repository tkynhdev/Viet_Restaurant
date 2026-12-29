import { getCurrentUser } from '../utils/savedState';
import { t, useLocale } from '../locale';
import ManagementHeader from '../components/ManagementHeader';
import { useCallback, useEffect, useState } from 'react';
import { Container, Form, Button, Modal, Table } from 'react-bootstrap';
import axios from 'axios';
import { toast } from 'react-toastify';
import MyNavbar from '../components/MyNavbar';


const auth = () => ({ headers: { Authorization: 'Bearer ' + localStorage.getItem('token') } });
const endpoint = import.meta.env.VITE_API_URL + '/api/auth/staff';

const emptyAccount = { username: '', password: '', role: 'CASHIER' };

const StaffPage = () => {
    useLocale();
    const roles = { CASHIER: t('Thu ngân'), CHEF: t('Đầu bếp'), STAFF: t('Nhân viên'), ADMIN: t('Quản trị viên') };
    const [showCreate, setShowCreate] = useState(false);
    const [confirmation, setConfirmation] = useState(null);
    const [query, setQuery] = useState('');
    const [roleFilter, setRoleFilter] = useState('');
    const [loadState, setLoadState] = useState('loading');
    const [staff, setStaff] = useState([]);
    const [busy, setBusy] = useState(false);
    const ownId = (getCurrentUser() ?? {})?.id;
    const load = useCallback(async () => {
        try {
            setStaff((await axios.get(endpoint, auth())).data);
            setLoadState('ready');
        } catch {
            setLoadState('error');
        }
    }, []);
    useEffect(() => { void load(); }, [load]);

    const update = async (person, fields) => {
        setBusy(true);
        try {
            const { data } = await axios.put(endpoint + '/' + person.id, fields, auth());
            setStaff(list => list.map(row => row.id === data.id ? data : row));
            setConfirmation(null);
            toast.success(t('Đã cập nhật tài khoản.'));
        } catch (err) {
            toast.error(t(err.response?.data?.message) || t('Không cập nhật được tài khoản.'));
        } finally { setBusy(false); }
    };
    const [info, setInfo] = useState(emptyAccount);

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (busy) return;
        setBusy(true);
        try {
            const token = localStorage.getItem('token');
            await axios.post(`${import.meta.env.VITE_API_URL}/api/auth/create-staff`, info, {
                headers: { Authorization: `Bearer ${token}` }
            });
            toast.success(t('Đã tạo tài khoản ') + info.username + '.');
            setInfo(emptyAccount);
            setShowCreate(false);
            await load();
        } catch (err) {
            toast.error(t(err.response?.data?.message) || t('Không tạo được tài khoản.'));
        } finally {
            setBusy(false);
        }
    };

    const visibleStaff = staff.filter(person => (!roleFilter || person.role === roleFilter) &&
        person.username.toLowerCase().includes(query.trim().toLowerCase()));
    const closeCreate = () => {
        if (busy) return;
        setShowCreate(false);
        setInfo(emptyAccount);
    };

    return (
        <>
            <MyNavbar />
            <Container className="management team">
                <ManagementHeader title={t("Nhân sự")} stats={loadState === 'ready' && [[t('hoạt động'),staff.filter(u => u.isActive).length],[t('đã khóa'),staff.filter(u => !u.isActive).length]]}>
                    <Button onClick={() => setShowCreate(true)}>{t("Tạo tài khoản")}</Button>
                </ManagementHeader>
                <div className="management-filters">
                    <Form.Control type="search" className="w-auto flex-grow-1" placeholder={t("Tìm tài khoản")} aria-label={t("Tìm tài khoản")}
                        value={query} onChange={e => setQuery(e.target.value)} />
                    <Form.Select className="w-auto" aria-label={t("Lọc vai trò")} value={roleFilter} onChange={e => setRoleFilter(e.target.value)}>
                        <option value="">{t("Tất cả vai trò")}</option>
                        {Object.entries(roles).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </Form.Select>
                </div>
                {loadState === 'loading' && <p role="status">{t("Đang tải danh sách nhân sự…")}</p>}
                {loadState === 'error' && <p role="alert">{t("Không tải được nhân sự.")} <Button variant="link" onClick={load}>{t("Thử lại")}</Button></p>}
                {loadState === 'ready' && !visibleStaff.length && <p role="status">{t("Không có tài khoản phù hợp.")}</p>}
                <Table responsive className="align-middle staff-list">
                    <thead><tr><th>{t("Tài khoản")}</th><th>{t("Vai trò")}</th><th>{t("Trạng thái")}</th><th>{t("Thao tác")}</th></tr></thead>
                    <tbody>{visibleStaff.map(person => <tr key={person.id}>
                        <td><strong className="staff-identity"><span aria-hidden="true">{person.username.slice(0,1).toUpperCase()}</span>{person.username}</strong></td>
                        <td><Form.Select aria-label={t('Vai trò ') + person.username} value={person.role} disabled={busy || person.id === ownId} onChange={e => setConfirmation({ person, fields: { role: e.target.value },
                            message: t('Đổi vai trò của ') + person.username + t(' thành ') + roles[e.target.value] + '?' })}>
                            {Object.entries(roles).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                        </Form.Select></td>
                        <td><span className={person.isActive ? 'tag14 enabled' : 'tag14'}>{person.isActive ? t('Hoạt động') : t('Đã khóa')}</span></td>
                        <td><Button size="sm" variant="outline-secondary" disabled={busy || person.id === ownId} onClick={() => setConfirmation({ person, fields: { isActive: !person.isActive },
                            message: (person.isActive ? t('Khóa tài khoản ') : t('Mở khóa tài khoản ')) + person.username + '?' })}>{person.isActive ? t('Khóa tài khoản') : t('Mở khóa')}</Button></td>
                    </tr>)}</tbody>
                </Table>
                <Modal show={showCreate} onHide={closeCreate}>
                    <Form onSubmit={handleSubmit}>
                        <Modal.Header closeButton={!busy}><Modal.Title>{t("Tạo tài khoản")}</Modal.Title></Modal.Header>
                        <Modal.Body>
                            <Form.Group controlId="staff-username" className="mb-3">
                                <Form.Label>{t("Tên đăng nhập")}</Form.Label>
                                <Form.Control value={info.username} onChange={e => setInfo({ ...info, username: e.target.value })} required />
                            </Form.Group>
                            <Form.Group controlId="staff-password" className="mb-3">
                                <Form.Label>{t("Mật khẩu")}</Form.Label>
                                <Form.Control type="password" minLength={8} maxLength={72} autoComplete="new-password" value={info.password}
                                    onChange={e => setInfo({ ...info, password: e.target.value })} required />
                            </Form.Group>
                            <Form.Group controlId="staff-role">
                                <Form.Label>{t("Vai trò")}</Form.Label>
                                <Form.Select value={info.role} onChange={e => setInfo({ ...info, role: e.target.value })}>
                                    {Object.entries(roles).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                                </Form.Select>
                            </Form.Group>
                        </Modal.Body>
                        <Modal.Footer>
                            <Button variant="outline-secondary" disabled={busy} onClick={closeCreate}>{t("Hủy")}</Button>
                            <Button type="submit" disabled={busy}>{busy ? t('Đang tạo…') : t('Tạo tài khoản')}</Button>
                        </Modal.Footer>
                    </Form>
                </Modal>
                <Modal show={Boolean(confirmation)} onHide={() => !busy && setConfirmation(null)}>
                    <Modal.Header closeButton={!busy}><Modal.Title>{t("Xác nhận thay đổi")}</Modal.Title></Modal.Header>
                    <Modal.Body>{confirmation?.message}</Modal.Body>
                    <Modal.Footer>
                        <Button variant="outline-secondary" disabled={busy} onClick={() => setConfirmation(null)}>{t("Hủy")}</Button>
                        <Button disabled={busy} onClick={() => update(confirmation.person, confirmation.fields)}>
                            {busy ? t('Đang lưu…') : t('Xác nhận')}
                        </Button>
                    </Modal.Footer>
                </Modal>
            </Container>
        </>
    );
};

export default StaffPage;