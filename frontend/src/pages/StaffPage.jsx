import ManagementHeader from '../components/ManagementHeader';
import { useCallback, useEffect, useState } from 'react';
import { Container, Form, Button, Modal, Table } from 'react-bootstrap';
import axios from 'axios';
import { toast } from 'react-toastify';
import MyNavbar from '../components/MyNavbar';

const roles = { CASHIER: 'Thu ngân', CHEF: 'Đầu bếp', STAFF: 'Nhân viên', ADMIN: 'Quản lý' };
const auth = () => ({ headers: { Authorization: 'Bearer ' + localStorage.getItem('token') } });
const endpoint = import.meta.env.VITE_API_URL + '/api/auth/staff';

const emptyAccount = { username: '', password: '', role: 'CASHIER' };

const StaffPage = () => {
    const [showCreate, setShowCreate] = useState(false);
    const [confirmation, setConfirmation] = useState(null);
    const [query, setQuery] = useState('');
    const [roleFilter, setRoleFilter] = useState('');
    const [loadState, setLoadState] = useState('loading');
    const [staff, setStaff] = useState([]);
    const [busy, setBusy] = useState(false);
    const ownId = JSON.parse(localStorage.getItem('user') || '{}')?.id;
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
            toast.success('Đã cập nhật tài khoản.');
        } catch (err) {
            toast.error(err.response?.data?.message || 'Không cập nhật được tài khoản.');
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
            toast.success('Đã tạo tài khoản ' + info.username + '.');
            setInfo(emptyAccount);
            setShowCreate(false);
            await load();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Không tạo được tài khoản.');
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
                <ManagementHeader title="Nhân sự" stats={loadState === 'ready' && [['hoạt động',staff.filter(u => u.isActive).length],['đã khóa',staff.filter(u => !u.isActive).length]]}>
                    <Button onClick={() => setShowCreate(true)}>Tạo tài khoản</Button>
                </ManagementHeader>
                <div className="management-filters">
                    <Form.Control type="search" className="w-auto flex-grow-1" placeholder="Tìm tài khoản" aria-label="Tìm tài khoản"
                        value={query} onChange={e => setQuery(e.target.value)} />
                    <Form.Select className="w-auto" aria-label="Lọc vai trò" value={roleFilter} onChange={e => setRoleFilter(e.target.value)}>
                        <option value="">Tất cả vai trò</option>
                        {Object.entries(roles).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </Form.Select>
                </div>
                {loadState === 'loading' && <p role="status">Đang tải danh sách nhân sự…</p>}
                {loadState === 'error' && <p role="alert">Không tải được nhân sự. <Button variant="link" onClick={load}>Thử lại</Button></p>}
                {loadState === 'ready' && !visibleStaff.length && <p role="status">Không có tài khoản phù hợp.</p>}
                <Table responsive className="align-middle staff-list">
                    <thead><tr><th>Tài khoản</th><th>Vai trò</th><th>Trạng thái</th><th>Thao tác</th></tr></thead>
                    <tbody>{visibleStaff.map(person => <tr key={person.id}>
                        <td><strong className="staff-identity"><span aria-hidden="true">{person.username.slice(0,1).toUpperCase()}</span>{person.username}</strong></td>
                        <td><Form.Select aria-label={'Vai trò ' + person.username} value={person.role} disabled={busy || person.id === ownId} onChange={e => setConfirmation({ person, fields: { role: e.target.value },
                            message: 'Đổi vai trò của ' + person.username + ' thành ' + roles[e.target.value] + '?' })}>
                            {Object.entries(roles).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                        </Form.Select></td>
                        <td><span className={person.isActive ? 'tag14 enabled' : 'tag14'}>{person.isActive ? 'Hoạt động' : 'Đã khóa'}</span></td>
                        <td><Button size="sm" variant="outline-secondary" disabled={busy || person.id === ownId} onClick={() => setConfirmation({ person, fields: { isActive: !person.isActive },
                            message: (person.isActive ? 'Khóa tài khoản ' : 'Mở khóa tài khoản ') + person.username + '?' })}>{person.isActive ? 'Khóa tài khoản' : 'Mở khóa'}</Button></td>
                    </tr>)}</tbody>
                </Table>
                <Modal show={showCreate} onHide={closeCreate}>
                    <Form onSubmit={handleSubmit}>
                        <Modal.Header closeButton={!busy}><Modal.Title>Tạo tài khoản</Modal.Title></Modal.Header>
                        <Modal.Body>
                            <Form.Group controlId="staff-username" className="mb-3">
                                <Form.Label>Tên đăng nhập</Form.Label>
                                <Form.Control value={info.username} onChange={e => setInfo({ ...info, username: e.target.value })} required />
                            </Form.Group>
                            <Form.Group controlId="staff-password" className="mb-3">
                                <Form.Label>Mật khẩu</Form.Label>
                                <Form.Control type="password" autoComplete="new-password" value={info.password}
                                    onChange={e => setInfo({ ...info, password: e.target.value })} required />
                            </Form.Group>
                            <Form.Group controlId="staff-role">
                                <Form.Label>Vai trò</Form.Label>
                                <Form.Select value={info.role} onChange={e => setInfo({ ...info, role: e.target.value })}>
                                    {Object.entries(roles).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                                </Form.Select>
                            </Form.Group>
                        </Modal.Body>
                        <Modal.Footer>
                            <Button variant="outline-secondary" disabled={busy} onClick={closeCreate}>Hủy</Button>
                            <Button type="submit" disabled={busy}>{busy ? 'Đang tạo…' : 'Tạo tài khoản'}</Button>
                        </Modal.Footer>
                    </Form>
                </Modal>
                <Modal show={Boolean(confirmation)} onHide={() => !busy && setConfirmation(null)}>
                    <Modal.Header closeButton={!busy}><Modal.Title>Xác nhận thay đổi</Modal.Title></Modal.Header>
                    <Modal.Body>{confirmation?.message}</Modal.Body>
                    <Modal.Footer>
                        <Button variant="outline-secondary" disabled={busy} onClick={() => setConfirmation(null)}>Hủy</Button>
                        <Button disabled={busy} onClick={() => update(confirmation.person, confirmation.fields)}>
                            {busy ? 'Đang lưu…' : 'Xác nhận'}
                        </Button>
                    </Modal.Footer>
                </Modal>
            </Container>
        </>
    );
};

export default StaffPage;