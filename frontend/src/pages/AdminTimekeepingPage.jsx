import PayrollPanel from './PayrollPanel';
import { t, useLocale } from '../locale';
import { useEffect, useState } from 'react';
import { Button, Container, Form, Table } from 'react-bootstrap';
import axios from 'axios';
import MyNavbar from '../components/MyNavbar';
import ManagementHeader from '../components/ManagementHeader';
import { createAuthenticatedSocket } from '../utils/authenticatedSocket';
import './AdminTimekeepingPage.css';

const timeZone = 'Asia/Ho_Chi_Minh';
const formatTime = value => value ? new Date(value).toLocaleString('vi-VN', { timeZone }) : '—';

export default function AdminTimekeepingPage() {
    const locale=useLocale();
    const [payroll,setPayroll]=useState(false);
    const [revision,setRevision]=useState(0);
    const [period, setPeriod] = useState(() => new Intl.DateTimeFormat('sv-SE', {
        timeZone, year: 'numeric', month: '2-digit'
    }).format(new Date()));
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [employee, setEmployee] = useState('');
    const [missingOnly, setMissingOnly] = useState(false);
    const [reload, setReload] = useState(0);
    const [page,setPage]=useState(1);

    useEffect(() => {
        if (!period) return;
        const [year, month] = period.split('-');
        const controller = new AbortController();
        let requestVersion = 0;
        const load = async () => {
            const request = ++requestVersion;
            try {
                const response = await axios.get(import.meta.env.VITE_API_URL + '/api/timekeeping/summary', {
                    params: { month, year,page,userId:employee||undefined,missing:String(missingOnly) }, signal: controller.signal,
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
        const sync=()=>{ setRevision(v=>v+1); void load(); };
        socket.on('connect', sync);
        socket.on('new_checkin', sync);
        socket.connect();
        return () => { controller.abort(); socket.disconnect(); };
    }, [period, reload,page,employee,missingOnly]);

    const summary = data?.summary.filter(row => !employee || String(row.userId) === employee) ?? [];
    const logs=data?.logs??[];
    const stats=data&&[[t('lượt chấm công'),data.stats.total],[t('đi trễ'),data.stats.late],[t('thiếu giờ ra'),data.stats.missing]];
    const maxPage=Math.max(1,Math.ceil((data?.total??0)/(data?.pageSize??50)));

    return <>
        <MyNavbar />
        <Container className="management timekeeping">
            <ManagementHeader title={t("Chấm công nhân viên")} stats={stats}>
                <Button variant="outline-primary" aria-pressed={payroll} onClick={()=>setPayroll(v=>!v)}>
                    {payroll?(locale==='vi'?'Xem chấm công':'Attendance'):(locale==='vi'?'Phân ca & bảng lương':'Shifts & payroll')}
                </Button>
                <Button type="button" onClick={() => setReload(value => value + 1)}>{t("Làm mới")}</Button>
            </ManagementHeader>
            <div className="management-filters timekeeping-filters">
                <Form.Group controlId="attendance-month" className="timekeeping-filter-field">
                    <Form.Label>{t("Tháng báo cáo")}</Form.Label>
                    <Form.Control type="month" value={period} onChange={event => {
                        setData(null); setError(''); setEmployee(''); setPage(1); setPeriod(event.target.value);
                    }} />
                </Form.Group>
                <Form.Group hidden={payroll} controlId="attendance-employee" className="timekeeping-filter-field">
                    <Form.Label>{t("Nhân viên")}</Form.Label>
                    <Form.Select value={employee} disabled={!data} onChange={event => {setEmployee(event.target.value);setPage(1);}}>
                        <option value="">{t("Tất cả nhân viên")}</option>
                        {data?.summary.map(row => <option key={row.userId} value={row.userId}>{row.username}</option>)}
                    </Form.Select>
                </Form.Group>
                <div hidden={payroll} className="timekeeping-missing-toggle">
                    <Form.Check type="switch" id="attendance-missing" label={t("Chỉ xem lượt thiếu giờ ra")}
                        checked={missingOnly} onChange={event => {setMissingOnly(event.target.checked);setPage(1);}} />
                </div>
            </div>
            {payroll ? (/^20\d\d-\d\d$/.test(period)
                ? <PayrollPanel revision={revision} key={period+':'+reload} month={period} refresh={()=>setReload(v=>v+1)}/>
                : <p>{t('Hãy chọn tháng báo cáo.')}</p>) : <>
            {error && <p role="alert" className="alert alert-danger">{t(error)} <Button variant="link"
                onClick={() => setReload(value => value + 1)}>{t("Thử lại")}</Button></p>}
            {!data && !error && <p role="status">{period ? t('Đang tải bảng công…') : t('Hãy chọn tháng báo cáo.')}</p>}
            {data && <>
                <section className="timekeeping-section" aria-labelledby="timekeeping-summary-heading">
                    <h2 id="timekeeping-summary-heading" className="timekeeping-section-title">{t("Tổng hợp ngày công")}</h2>
                    {!summary.length ? (
                        <div className="offer-empty" role="status">
                            <p className="mb-0">{t("Chưa có dữ liệu tổng hợp công trong kỳ này.")}</p>
                        </div>
                    ) : (
                        <Table responsive className="align-middle timekeeping-table timekeeping-summary-table">
                            <thead>
                                <tr>
                                    <th>{t("Nhân viên")}</th>
                                    <th>{t("Ngày có mặt")}</th>
                                    <th>{t("Đúng giờ")}</th>
                                    <th>{t("Đi trễ")}</th>
                                    <th>{t("Thiếu giờ ra")}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {summary.map(row => (
                                    <tr key={row.userId}>
                                        <td>
                                            <strong className="staff-identity">
                                                <span aria-hidden="true">{(row.username || 'N').slice(0, 1).toUpperCase()}</span>
                                                {row.username}
                                            </strong>
                                        </td>
                                        <td><strong>{row.daysPresent}</strong></td>
                                        <td><span className="tag14 enabled">{row.onTime}</span></td>
                                        <td><span className={`tag14 ${row.late > 0 ? 'tag-warn' : ''}`}>{row.late}</span></td>
                                        <td><span className={`tag14 ${row.missingCheckOut > 0 ? 'tag-danger' : ''}`}>{row.missingCheckOut}</span></td>
                                    </tr>
                                ))}
                            </tbody>
                        </Table>
                    )}
                </section>

                <section className="timekeeping-section" aria-labelledby="timekeeping-logs-heading">
                    <div className="d-flex flex-wrap gap-2 justify-content-between align-items-center mb-2">
                        <h2 id="timekeeping-logs-heading" className="timekeeping-section-title mb-0">{t("Lịch sử vào–ra")}</h2>
                        <span className="text-secondary small">{data.total} {t("lượt")}</span>
                    </div>
                    {!logs.length ? (
                        <div className="offer-empty" role="status">
                            <p className="mb-0">{t("Không có lượt chấm công phù hợp.")}</p>
                        </div>
                    ) : (
                        <Table responsive className="align-middle timekeeping-table timekeeping-log-table">
                            <thead>
                                <tr>
                                    <th>{t("Nhân viên")}</th>
                                    <th>{t("Giờ vào")}</th>
                                    <th>{t("Giờ ra")}</th>
                                    <th>{t("Vị trí")}</th>
                                    <th>{t("Trạng thái")}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {logs.map(log => (
                                    <tr key={log.id}>
                                        <td>
                                            <strong className="staff-identity">
                                                <span aria-hidden="true">{(log.user?.username || 'N').slice(0, 1).toUpperCase()}</span>
                                                {log.user?.username || '—'}
                                            </strong>
                                        </td>
                                        <td>{formatTime(log.checkIn)}</td>
                                        <td>{log.checkOutTime ? formatTime(log.checkOutTime) : <span className="tag14 tag-warn">{t("Chưa có giờ ra")}</span>}</td>
                                        <td className="timekeeping-location">{log.location || '—'}</td>
                                        <td>
                                            {log.status === 'LATE'
                                                ? <span className="tag14 tag-danger">{t("Đi trễ")}</span>
                                                : <span className="tag14 enabled">{t("Đúng giờ")}</span>}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </Table>
                    )}
                    <div className="d-flex gap-2 align-items-center justify-content-end mt-2">
                        <Button size="sm" variant="outline-secondary" disabled={page<=1} onClick={()=>setPage(p=>p-1)}>‹</Button>
                        <span>{page}/{maxPage}</span>
                        <Button size="sm" variant="outline-secondary" disabled={page>=maxPage} onClick={()=>setPage(p=>p+1)}>›</Button>
                    </div>
                </section>
            </>}
            </>}
        </Container>
    </>;
}
