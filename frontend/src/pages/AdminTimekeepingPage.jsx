import { useEffect, useState } from 'react';
import { Button, Container, Form, Table } from 'react-bootstrap';
import axios from 'axios';
import MyNavbar from '../components/MyNavbar';
import { createAuthenticatedSocket } from '../utils/authenticatedSocket';

const timeZone = 'Asia/Ho_Chi_Minh';
const formatTime = value => value ? new Date(value).toLocaleString('vi-VN', { timeZone }) : '—';

export default function AdminTimekeepingPage() {
    const [period, setPeriod] = useState(() => new Intl.DateTimeFormat('sv-SE', {
        timeZone, year: 'numeric', month: '2-digit'
    }).format(new Date()));
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [employee, setEmployee] = useState('');
    const [missingOnly, setMissingOnly] = useState(false);
    const [reload, setReload] = useState(0);

    useEffect(() => {
        if (!period) return;
        const [year, month] = period.split('-');
        const controller = new AbortController();
        let requestVersion = 0;
        const load = async () => {
            const request = ++requestVersion;
            try {
                const response = await axios.get(import.meta.env.VITE_API_URL + '/api/timekeeping/summary', {
                    params: { month, year }, signal: controller.signal,
                    headers: { Authorization: 'Bearer ' + localStorage.getItem('token') }
                });
                if (request !== requestVersion) return;
                setError('');
                setData(response.data);
            } catch (err) {
                if (!axios.isCancel(err) && request === requestVersion) setError(err.response?.data?.message || 'Không tải được bảng công.');
            }
        };
        void load();
        const socket = createAuthenticatedSocket();
        socket.on('connect', load);
        socket.on('new_checkin', load);
        socket.connect();
        return () => { controller.abort(); socket.disconnect(); };
    }, [period, reload]);

    const summary = data?.summary.filter(row => !employee || String(row.userId) === employee) ?? [];
    const logs = data?.logs.filter(log => (!employee || String(log.userId) === employee) &&
        (!missingOnly || !log.checkOutTime)) ?? [];

    return <>
        <MyNavbar />
        <Container className="py-4">
            <h1 className="h3">Chấm công nhân viên</h1>
            <div className="d-flex flex-wrap align-items-end gap-3 mb-3">
            <Form.Group controlId="attendance-month">
                <Form.Label>Tháng báo cáo</Form.Label>
                <Form.Control type="month" className="w-auto" value={period} onChange={event => {
                    setData(null); setError(''); setEmployee(''); setPeriod(event.target.value);
                }} />
            </Form.Group>
            <Form.Group controlId="attendance-employee">
                <Form.Label>Nhân viên</Form.Label>
                <Form.Select value={employee} disabled={!data} onChange={event => setEmployee(event.target.value)}>
                    <option value="">Tất cả nhân viên</option>
                    {data?.summary.map(row => <option key={row.userId} value={row.userId}>{row.username}</option>)}
                </Form.Select>
            </Form.Group>
            </div>
            {error && <p role="alert" className="alert alert-danger">{error} <Button variant="link"
                onClick={() => setReload(value => value + 1)}>Thử lại</Button></p>}
            {!data && !error && <p>{period ? 'Đang tải bảng công…' : 'Hãy chọn tháng báo cáo.'}</p>}
            {data && <>
                <h3>Tổng hợp ngày công</h3>
                <Table responsive>
                    <thead><tr><th>Nhân viên</th><th>Ngày có mặt</th><th>Đúng giờ</th><th>Đi trễ</th><th>Thiếu giờ ra</th></tr></thead>
                    <tbody>{summary.map(row => <tr key={row.userId}>
                        <td>{row.username}</td><td>{row.daysPresent}</td><td>{row.onTime}</td><td>{row.late}</td><td>{row.missingCheckOut}</td>
                    </tr>)}</tbody>
                </Table>
                <div className="d-flex flex-wrap gap-2 justify-content-between align-items-center">
                    <h3>Lịch sử vào–ra</h3>
                    <Form.Check type="switch" id="attendance-missing" label="Chỉ xem lượt thiếu giờ ra"
                        checked={missingOnly} onChange={event => setMissingOnly(event.target.checked)} />
                </div>
                {!logs.length && <p role="status">Không có lượt chấm công phù hợp.</p>}
                <Table responsive>
                    <thead><tr><th>Nhân viên</th><th>Giờ vào</th><th>Giờ ra</th><th>Vị trí</th><th>Trạng thái</th></tr></thead>
                    <tbody>{logs.map(log => <tr key={log.id}>
                        <td>{log.user?.username}</td><td>{formatTime(log.checkIn)}</td><td>{log.checkOutTime ? formatTime(log.checkOutTime) : 'Chưa có giờ ra'}</td>
                        <td>{log.location || '—'}</td><td>{log.status === 'LATE' ? 'Đi trễ' : 'Đúng giờ'}</td>
                    </tr>)}</tbody>
                </Table>
            </>}
        </Container>
    </>;
}
