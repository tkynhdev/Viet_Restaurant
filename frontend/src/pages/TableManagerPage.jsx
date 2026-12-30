import PayosPanel from '../components/PayosPanel';
import QrQueue from '../components/QrQueue';
import { useEffectEvent } from 'react';
import TableMembers from '../components/TableMembers';
import { seatLabel } from '../utils/seatLabel';
import PayerTotals from '../components/PayerTotals';
import ShiftWarning from '../components/ShiftWarning';
import { getCurrentUser } from '../utils/savedState';
import { t, useLocale } from '../locale';
/* global __QR_LAN_HOST__ */
import { useState, useEffect, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Container, Button, Modal, Form } from 'react-bootstrap';
import axios from 'axios';
import { toast } from 'react-toastify';
import { showReady } from '../utils/ready';
import Waitlist from '../components/Waitlist';
import MyNavbar from '../components/MyNavbar';
import ConfirmModal from '../components/ConfirmModal';
import { createAuthenticatedSocket } from '../utils/authenticatedSocket';
import PosModal from '../components/PosModal';
import { methodName } from '../utils/paymentMethod';
import { useClock, minutesSince } from '../utils/useClock';
import QRCode from 'qrcode';
import { Clock, Users, UtensilsCrossed } from 'lucide-react';
import { formatVnd, printTableDocument } from '../utils/tableOrder';
import './TableManagerPage.css';

// Kết nối đến server
const TableManagerPage = () => {
    const locale = useLocale();
    const [zone,setZone]=useState('');
    const [pos, setPos] = useState(null);
    const [manageTables, setManageTables] = useState(false);
    const [params, setParams] = useSearchParams();
    const tableFilter = ['OCCUPIED', 'EMPTY'].includes(params.get('status')) ? params.get('status') : 'all';
    const tableSequence = useRef(0);
    const [tableState, setTableState] = useState('loading');
    const now = useClock();
    const [tables, setTables] = useState([]);
    const [showAddModal, setShowAddModal] = useState(false);
    const [newTable, setNewTable] = useState({ name: '', capacity: 4 });

    const audio = useRef(null);
    const [soundOn, setSoundOn] = useState(false);
    async function toggleSound() {
        if (audio.current) {
            audio.current.close();
            audio.current = null;
            setSoundOn(false);
            return;
        }
        try {
            const context = new AudioContext();
            await context.resume();
            audio.current = context;
            setSoundOn(true);
        } catch {
            toast.warning(t('Trình duyệt chưa cho phép phát âm thanh.'));
        }
    }
    useEffect(() => () => audio.current?.close(), []);

    const [approvalQueue, setApprovalQueue] = useState([]);
    const [deciding, setDeciding] = useState(null);
    const decisionBusy = useRef(false);
    const [serviceRequests, setServiceRequests] = useState([]);
    const [requestError, setRequestError] = useState(false);
    const [resolving, setResolving] = useState(null);
    const requestSequence = useRef(0);

    const token = localStorage.getItem('token');
    const isAdmin = (getCurrentUser() ?? {}).role === 'ADMIN';
    const config = { headers: { Authorization: `Bearer ${token}` } };

    const loadServiceRequests = useCallback(async () => {
        const sequence = ++requestSequence.current;
        try {
            const options = { headers: { Authorization: 'Bearer ' + token }, timeout: 12000 };
            const [{ data }, { data: approvals }] = await Promise.all([
                axios.get(import.meta.env.VITE_API_URL + '/api/tables/service-requests', options),
                axios.get(import.meta.env.VITE_API_URL + '/api/tables/qr-approvals', options)
            ]);
            if (sequence !== requestSequence.current) return;
            setServiceRequests(data);
            setApprovalQueue(approvals);
            setRequestError(false);
        } catch {
            if (sequence === requestSequence.current) setRequestError(true);
        }
    }, [token]);

    async function decideApproval(request, approve) {
        if (decisionBusy.current) return;
        decisionBusy.current = true;
        setDeciding(request.id);
        try {
            await axios.patch(import.meta.env.VITE_API_URL + '/api/tables/' + request.visit.table.id +
                '/visit/qr-approvals/' + request.id, { approve }, config);
            toast.success(request.joinOnly ? t(approve ? 'Đã duyệt tham gia bàn.' : 'Đã từ chối tham gia bàn.') : approve ? t('Đã chuyển đơn xuống bếp.') : t('Đã từ chối đơn.'));
            if (visit?.table.id === request.visit.table.id) await loadVisit(visit.table);
        } catch (error) {
            toast.error(t(error.response?.data?.message) || t('Không thể cập nhật đơn QR.'));
        } finally {
            await loadServiceRequests();
            setDeciding(null);
            decisionBusy.current = false;
        }
    }

    const resolveServiceRequest = async request => {
        setResolving(request.id);
        try {
            await axios.patch(import.meta.env.VITE_API_URL + '/api/tables/' + request.visit.table.id +
                '/visit/requests/' + request.id, {}, config);
        } catch (error) {
            toast.error(t(error.response?.data?.message) || t('Không thể xác nhận yêu cầu.'));
        } finally {
            await loadServiceRequests();
            setResolving(null);
        }
    };

    const fetchTables = useCallback(async () => {
        const request = ++tableSequence.current;
        try {
            const res = await axios.get(import.meta.env.VITE_API_URL + '/api/tables/floor', { timeout: 12000, headers: { Authorization: 'Bearer ' + token } });
            if (request !== tableSequence.current) return;
            setTables(res.data);
            setTableState('ready');
        } catch {
            if (request === tableSequence.current) setTableState('error');
        }
    }, [token]);

    useEffect(() => {
        let refreshTimer;
        const scheduleRefresh = () => {
            clearTimeout(refreshTimer);
            refreshTimer = setTimeout(fetchTables, 180);
        };

        const handleTableDelete = ({ id }) => {
            setTables(prevTables => prevTables.filter(table => table.id !== id));
        };

        const socket = createAuthenticatedSocket();
        socket.on('order_ready', showReady);
        socket.on('qr_order_received', () => {
            const context = audio.current;
            if (!context || context.state !== 'running') return;
            const tone = context.createOscillator();
            const volume = context.createGain();
            tone.frequency.value = 740;
            volume.gain.setValueAtTime(0.12, context.currentTime);
            volume.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.45);
            tone.connect(volume).connect(context.destination);
            tone.start();
            tone.stop(context.currentTime + 0.5);
        });
        socket.on('connect', fetchTables);
        socket.on('connect', loadServiceRequests);
        socket.on('table_service_requests_updated', loadServiceRequests);
        socket.on('table_service_requests_updated', scheduleRefresh);
        window.addEventListener('online',scheduleRefresh);
        const fallback = setInterval(() => { if (!socket.connected) void loadServiceRequests(); }, 30000);
        queueMicrotask(() => { void fetchTables(); void loadServiceRequests(); });
        for (const event of ['waitlist_updated', 'table_status_updated', 'new_order', 'force_refetch_orders', 'order_updated', 'order_status_updated']) {
            socket.on(event, scheduleRefresh);
        }
        const poll = setInterval(() => { if (!document.hidden) void fetchTables(); }, 60000);
        socket.on('table_deleted', handleTableDelete);

        // Dọn dẹp
        socket.connect();
        return () => {
            clearInterval(fallback);
            window.removeEventListener('online',scheduleRefresh);
            requestSequence.current += 1;
            socket.disconnect();
            clearTimeout(refreshTimer);
            clearInterval(poll);
            for (const event of ['waitlist_updated', 'table_status_updated', 'new_order', 'force_refetch_orders', 'order_updated', 'order_status_updated']) {
                socket.off(event, scheduleRefresh);
            }
            socket.off('table_deleted', handleTableDelete);
        };
    }, [loadServiceRequests, fetchTables]);

    const handleAddTable = async () => {
        if (!newTable.name) return toast.warning(t('Nhập tên bàn!'));
        try {
            await axios.post(`${import.meta.env.VITE_API_URL}/api/tables`, newTable, config);
            toast.success(t('Thêm bàn thành công'));
            setShowAddModal(false);
            setNewTable({ name: '', capacity: 4 });
            fetchTables();
        } catch (err) {
            toast.error(t(err.response?.data?.message) || t('Lỗi thêm bàn'));
        }
    };

    const [qr, setQr] = useState(null);
    const [guests,setGuests]=useState(1);
    const [visit, setVisit] = useState(null);
    const [settling, setSettling] = useState(false);
    const [openingTable, setOpeningTable] = useState(false);
    const [confirmDialog, setConfirmDialog] = useState(null);
    const [confirmBusy, setConfirmBusy] = useState(false);

    // Refresh only the open visit. A confirmation keeps its original snapshot for server-side checks.
    const liveVisitId = visit && !visit.closed && !settling && !confirmDialog && !openingTable
        ? visit.visitId : null;
    const liveTableId = visit?.table.id;
    useEffect(() => {
        if (!liveVisitId) return;
        const controller = new AbortController();
        const { signal } = controller;
        axios.get(import.meta.env.VITE_API_URL + '/api/tables/' + liveTableId + '/visit', {
            headers: { Authorization: 'Bearer ' + token }, signal, timeout: 8000
        }).then(({ data }) => {
            if (signal.aborted) return;
            if (data.visitId !== liveVisitId) {
                setVisit(current => current?.visitId === liveVisitId && !current.closed ? null : current);
                toast.warning(t('Lượt phục vụ đã thay đổi.'));
                return;
            }
            setVisit(current => current?.visitId === liveVisitId && !current.closed
                ? { ...current, payos:data.payos, guestCount:data.guestCount, ledger:data.ledger, payerTotals:data.payerTotals, orders: data.orders } : current);
        }).catch(() => {
            if (!signal.aborted) toast.warning(t('Không cập nhật được hóa đơn. Hãy kiểm tra lại trước khi thu tiền.'));
        });
        return () => controller.abort();
    }, [tables, liveTableId, liveVisitId, token]);

    const showQr = async table => {
        try {
            const { data } = await axios.get(import.meta.env.VITE_API_URL + '/api/tables/' + table.id + '/qr-code', config);
            const url = new URL('/table-order/' + table.id + '/' + data.code,
                import.meta.env.VITE_QR_PUBLIC_ORIGIN || location.origin);
            if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && __QR_LAN_HOST__) {
                url.hostname = __QR_LAN_HOST__;
            }
            const image = await QRCode.toDataURL(url.href, { width: 320, margin: 4 });
            setQr({
                name: table.name, url: url.href, image,
                localOnly: ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
            });
        } catch (error) {
            toast.error(t(error.response?.data?.message) || t('Không thể tạo QR.'));
        }
    };

    const [beneficiary,setBeneficiary]=useState(0);
    const selectSeat=(seat)=>{
        setBeneficiary(seat);
        const row=visit.ledger?.rows[seat-1];
        if(row && visit.ledger.available) setInstallment(String(row.target-row.paid));
        else if(!seat) setInstallment('');
    };
    const manageMember=body=>setConfirmDialog({
        title:locale==='vi'?'Xác nhận thay đổi':'Confirm change',
        message:body.revoke ? (locale==='vi'?'Thu hồi quyền gọi món và xem hóa đơn?':'Revoke ordering and bill access?') :
            '#'+body.paymentId+' · '+body.previous+' → '+body.seat+' · '+body.reason,
        confirmLabel:locale==='vi'?'Xác nhận':'Confirm',
        onConfirm:async()=>{
            try{
                await axios.post(import.meta.env.VITE_API_URL+'/api/tables/'+visit.table.id+'/visit/members',{...body,visitId:visit.visitId},config);
                await loadVisit(visit.table);
            }catch(e){toast.error(e.response?.data?.message||t('Thử lại'));}
        }
    });
    const [payer, setPayer] = useState(0);
    const [installment, setInstallment] = useState('');
    const [destination, setDestination] = useState('');
    const executeMoveVisit = async (target, targetVisitId, expectedGuests) => {
        setSettling(true);
        try {
            const base = import.meta.env.VITE_API_URL + '/api/tables/';
            await axios.post(base + visit.table.id + '/visit/transfer', {
                targetId: target.id, visitId: visit.visitId, targetVisitId, expectedGuests
            }, config);
            setVisit(null);
            await fetchTables();
            await loadVisit(target);
        } catch (error) {
            toast.error(t(error.response?.data?.message) || t('Không thể đổi bàn. Kiểm tra lại danh sách bàn.'));
        } finally {
            setSettling(false);
        }
    };

    const moveVisit = async () => {
        const target = tables.find(table => table.id === Number(destination));
        if (!target || settling || confirmBusy) return;
        setSettling(true);
        try {
            const base = import.meta.env.VITE_API_URL + '/api/tables/';
            const { data } = await axios.get(base + target.id + '/visit', config);
            const count=visit.guestCount+data.guestCount;
            if(count>target.capacity)return toast.warning(locale==='vi'?'Không đủ chỗ cho '+count+' khách.':'Not enough seats for '+count+' guests.');
            const action = data.visitId ? t('Gộp toàn bộ đơn vào ') : t('Chuyển toàn bộ đơn sang ');
            setConfirmDialog({
                title: data.visitId ? t('Xác nhận gộp bàn') : t('Xác nhận chuyển bàn'),
                message: action + target.name + ' (' + count + '/' + target.capacity + ')' + t('? Khách cần quét lại QR tại bàn đích.'),
                confirmLabel: data.visitId ? t('Gộp bàn') : t('Chuyển bàn'),
                variant: 'primary',
                onConfirm: () => executeMoveVisit(target, data.visitId, count)
            });
        } catch (error) {
            toast.error(t(error.response?.data?.message) || t('Không thể đổi bàn. Kiểm tra lại danh sách bàn.'));
        } finally {
            setSettling(false);
        }
    };

    const loadVisit = async (table, expectedVisit) => {
        const { data } = await axios.get(import.meta.env.VITE_API_URL + '/api/tables/' + table.id + '/visit', config);
        if (expectedVisit && String(data.visitId) !== expectedVisit) {
            toast.warning(locale === 'vi' ? 'Lượt phục vụ đã thay đổi. Kiểm tra lại bàn.' : 'Visit changed. Check the table.');
            return;
        }
        setPaymentMethod('CASH');
        setInstallment(''); setPayer(0); setBeneficiary(0);
        setDestination('');
        const history = await axios.get(import.meta.env.VITE_API_URL + '/api/tables/' + table.id + '/history', config);
        setGuests(1);
        setVisit({ ...data, table, history: history.data });
    };

    const openLinkedVisit = useEffectEvent((id, expected) => {
        const table = tables.find(row => String(row.id) === id);
        if (table) loadVisit(table, expected).catch(() => toast.error(t('Không tải được dữ liệu.')));
        else toast.warning(t('Không tìm thấy bàn.'));
    });
    const openedLink = useRef(null);
    useEffect(() => {
        const id = params.get('table'), expected = params.get('visit');
        if (!id || !expected) { openedLink.current = null; return; }
        if (tableState !== 'ready' || openedLink.current === id + ':' + expected) return;
        openedLink.current = id + ':' + expected;
        setParams({}, { replace: true });
        openLinkedVisit(id, expected);
    }, [params, setParams, tableState]);

    const [paymentMethod, setPaymentMethod] = useState('CASH');
    const executeSettle = async (amountToCollect,collectionId) => {
        setSettling(true);
        try {
            const { data } = await axios.post(import.meta.env.VITE_API_URL + '/api/tables/' + visit.table.id + '/visit/checkout', {
                visitId: visit.visitId, expectedDue: due, amount: amountToCollect, collectionId, payer, beneficiary, version:visit.ledger?.version, paymentMethod, orderIds: visit.orders.map(order => order.id)
            }, { ...config, timeout: 12000 });
            setVisit({ ...visit, ledger:data.ledger, payerTotals:data.payerTotals, orders: data.orders, closed: data.closed });
            setInstallment(''); setPayer(0); setBeneficiary(0);
            toast.success(data.closed ? t('Đã trả bàn.') : t('Đã ghi nhận khoản thu.'));
            fetchTables();
        } catch (error) {
            const status = error.response?.status;
            if (!status || status >= 500 || status === 409 || status === 408) {
                // A lost response may follow a committed receipt. Only read back this exact visit.
                const base = import.meta.env.VITE_API_URL + '/api/tables/' + visit.table.id;
                const options = { ...config, timeout: 8000 };
                setInstallment(''); setPayer(0); setBeneficiary(0);
                try {
                    const { data: current } = await axios.get(base + '/visit', options);
                    const snapshot = current.visitId === visit.visitId ? current :
                        (await axios.get(base + '/history/' + visit.visitId, options)).data;
                    setVisit({ ...visit, ...snapshot });
                    toast.warning(locale === 'vi'
                        ? 'Đã tải lại hóa đơn. Kiểm tra số đã thu trước khi nhận thêm tiền.'
                        : 'Bill reloaded. Check payments before collecting again.');
                } catch {
                    setVisit(null);
                    toast.error(locale === 'vi'
                        ? 'Chưa xác minh được khoản thu. Mở lại hóa đơn khi có mạng trước khi thu tiếp.'
                        : 'Payment unverified. Reopen the bill when online before collecting again.');
                }
                void fetchTables();
            } else {
                toast.error(t(error.response?.data?.message) || t('Không thể thanh toán lượt.'));
            }
        } finally {
            setSettling(false);
        }
    };

    const settle = () => {
        if (settling || confirmBusy) return;
        if (installment && (!Number.isSafeInteger(Number(installment)) || Number(installment) <= 0 || Number(installment) > due)) {
            return toast.warning(t('Kiểm tra số tiền thu.'));
        }
        const collectionId=crypto.randomUUID?.();
        const amountToCollect = Number(installment) || due;
        setConfirmDialog({
            title: due ? t('Xác nhận thanh toán') : t('Trả bàn'),
            message: !due ? (locale==='vi' ? 'Không còn tiền phải thu. Trả bàn và kết thúc lượt phục vụ?' : 'Nothing due. Close this visit?') : t('Xác nhận đã nhận ') + formatVnd(amountToCollect) + ' · ' + (payer ? t('Người') + ' ' + payer : t('Trả chung')) + (payer!==beneficiary?' → '+beneficiary:'') + '?',
            confirmLabel: due ? t('Xác nhận thu tiền') : t('Trả bàn'),
            variant: 'primary',
            onConfirm: () => executeSettle(amountToCollect,collectionId)
        });
    };

    const printVisit = () => {
        const content = document.createElement('div');
        content.textContent = visit.orders.filter(order => order.orderStatus !== 'FAILED').flatMap(order => [
            t('Đơn #') + order.id + ' · ' + t(methodName(order.paymentMethod)), ...order.items.map(item => item.quantity + ' × ' + item.menu.name + ' — ' + formatVnd(item.quantity * item.price)),
            ...order.payments.map(row => (row.payerSeat?t('Người')+' '+row.payerSeat+' → '+row.beneficiary+' · ':'')+t('Đã thu ') + t(methodName(row.bankCode)) + ' · ' + formatVnd(row.amount)),
            ...(order.discount > 0 ? [t('Giảm giá (') + order.voucherCode + '): −' + formatVnd(order.discount)] : []), ''
        ]).concat(t('Tổng hóa đơn: ') + formatVnd(visitTotal),
            t('Đã thu: ') + formatVnd(visitTotal - due), t('Còn phải thu: ') + formatVnd(due)).join('\n');
        printTableDocument(t('Viet Restaurant · Hóa đơn · ') + visit.table.name, content);
    };

    const visitTotal = (visit?.orders ?? []).filter(order => order.orderStatus !== 'FAILED').reduce((sum, order) => sum + order.totalPrice, 0);
    const due = (visit?.orders ?? []).filter(order => order.orderStatus !== 'FAILED' && order.paymentStatus !== 'PAID').reduce((sum, order) =>
        sum + order.totalPrice - order.payments.reduce((paid, row) => paid + row.amount, 0), 0);

    const pendingAt = tableId => approvalQueue.some(row => !row.joinOnly && row.visit.table.id === tableId);
    const waitingHere = pendingAt(visit?.table.id);
    const waitingThere = pendingAt(Number(destination));
    const unfinished = visit?.orders.filter(order => !['COMPLETED', 'FAILED'].includes(order.orderStatus)) ?? [];
    const partialPayment = Number(installment) > 0 && Number(installment) < due;

    async function changeGuests(delta){
        setOpeningTable(true);
        try{
            const {data}=await axios.patch(import.meta.env.VITE_API_URL+'/api/tables/'+visit.table.id+'/visit/guests',{
                visitId:visit.visitId,expectedGuests:visit.guestCount,guestCount:visit.guestCount+delta
            },config);
            setVisit(v=>v?.visitId===data.visitId?{...v,guestCount:data.guestCount}:v);
        }catch(err){
            toast.error(err.response?.data?.message||t('Không thể tải thông tin bàn.'));
            if(err.response?.status===409)setVisit(null);
        }finally{setOpeningTable(false);}
    }
    const openTable = async () => {
        if (openingTable || !visit) return;
        setOpeningTable(true);
        try {
            await axios.put(import.meta.env.VITE_API_URL + '/api/tables/' + visit.table.id, { status: 'OCCUPIED', guestCount:Number(guests) }, config);
            await loadVisit(visit.table);
            await fetchTables();
        } catch (error) {
            toast.error(t(error.response?.data?.message) || t('Không thể mở bàn.'));
        } finally {
            setOpeningTable(false);
        }
    };

    const refreshPayos = async () => {
        const { data } = await axios.get(import.meta.env.VITE_API_URL + '/api/tables/' + visit.table.id + '/visit', config);
        setVisit(current => current?.visitId === visit.visitId && !current.closed ?
            (data.visitId === visit.visitId ? { ...current, ...data } : null) : current);
        void fetchTables();
    };
    const hasPayos = Boolean(visit?.payos?.bill);
    const showTableDetails = table => loadVisit(table).catch(error => {
        toast.error(t(error.response?.data?.message) || t('Không thể tải thông tin bàn.'));
    });

    const activeZone=tables.some(r=>r.zone===zone)?zone:'';
    const tablesToShow = tables.filter(table => (!activeZone||table.zone===activeZone)&&(tableFilter === 'all' || table.status === tableFilter))
        .sort((a,b)=>a.zone.localeCompare(b.zone,'vi',{numeric:true})||a.position-b.position||a.name.localeCompare(b.name,'vi',{numeric:true}));

    const executeDeleteTable = async (id) => {
        try {
            await axios.delete(`${import.meta.env.VITE_API_URL}/api/tables/${id}`, config);
            toast.success(t('Đã xóa'));
            setTables(previous => previous.filter(table => table.id !== id));
        } catch (err) {
            toast.error(t(err.response?.data?.message) || t('Không thể xóa bàn này'));
        }
    };

    const deleteTable = (table) => {
        if (confirmBusy) return;
        setConfirmDialog({
            title: t('Xác nhận xóa bàn'),
            message: t('Xóa') + ' ' + table.name + '? ' + t('Thao tác này không thể hoàn tác.'),
            confirmLabel: t('Xóa bàn'),
            variant: 'danger',
            onConfirm: () => executeDeleteTable(table.id)
        });
    };

    return (
        <>
            <MyNavbar pendingCount={serviceRequests.length + approvalQueue.length} />
            <QrQueue approvalQueue={approvalQueue} deciding={deciding} decideApproval={decideApproval} now={now} />
            {(serviceRequests.length > 0 || requestError) && <Container className="mt-3">
                <section className="alert alert-warning" aria-labelledby="service-queue">
                    <h2 id="service-queue" className="h5">{t("Yêu cầu tại bàn")}</h2>
                    {requestError && <div role="alert">{t("Không tải được danh sách yêu cầu.")}
                        <Button variant="link" onClick={loadServiceRequests}>{t("Thử lại")}</Button>
                    </div>}
                    <ul className="list-unstyled mb-0" aria-live="polite">
                        {serviceRequests.map(request => {
                            const waitMinutes = request.requestedAt ? minutesSince(now, request.requestedAt) : 0;
                            const isUrgent = waitMinutes >= 5;
                            return <li key={request.id}
                                className="d-flex flex-wrap align-items-center justify-content-between gap-2 border-top py-2">
                                <div className="d-flex flex-wrap align-items-center gap-2">
                                    <span>
                                        <strong>{request.visit.table.name}</strong>
                                        {' · '}{request.kind === 'PAYMENT' ? t('Yêu cầu thanh toán') : t('Gọi nhân viên')}
                                    </span>
                                    <span className={`service-wait-badge${isUrgent ? ' urgent' : ''}`}>
                                        <Clock size={13} aria-hidden="true" />
                                        <span>{waitMinutes < 1 ? t('Vừa gửi (< 1 phút)') : t('Chờ') + ' ' + waitMinutes + ' ' + t('phút')}</span>
                                    </span>
                                </div>
                                <Button size="sm" variant="outline-dark" className="service-resolve-btn" disabled={resolving !== null}
                                    onClick={() => resolveServiceRequest(request)}>
                                    {resolving === request.id ? t('Đang xác nhận…') : t('Đã xử lý')}
                                </Button>
                            </li>;
                        })}
                    </ul>
                </section>
            </Container>}
            {pos && <PosModal tables={tables} initialVisitId={pos.visitId} initialTableId={pos.tableId} close={created => {
                setPos(null);
                if (created) {
                    fetchTables();
                    if (visit) showTableDetails(visit.table);
                }
            }} />}
            <Modal show={Boolean(qr)} onHide={() => setQr(null)}>
                <Modal.Header closeButton><Modal.Title>{t("QR gọi món ·")} {qr?.name}</Modal.Title></Modal.Header>
                <Modal.Body className="text-center">{qr && <>
                    {qr.localOnly && <p className="alert alert-warning">{t("Mã hiện dùng localhost. Mở trang này bằng địa chỉ LAN hoặc cấu hình VITE_QR_PUBLIC_ORIGIN để quét bằng điện thoại.")}</p>}
                    <img src={qr.image} alt={"QR " + qr.name} className="img-fluid" />
                    <div><a href={qr.url} target="_blank" rel="noreferrer">{t("Mở thực đơn tại bàn")}</a></div>
                </>}</Modal.Body>
                <Modal.Footer><Button onClick={() => {
                    const image = document.createElement("img");
                    image.width = 320;
                    image.onload = () => printTableDocument(qr.name, image);
                    image.src = qr.image;
                }}>{t("In mã QR")}</Button></Modal.Footer>
            </Modal>
            <Modal show={Boolean(visit) && !qr && !pos && !confirmDialog} onHide={settling || openingTable ? undefined : () => setVisit(null)} scrollable>
                <Modal.Header closeButton={!settling && !openingTable}><Modal.Title>{visit?.table.name}</Modal.Title></Modal.Header>
                <Modal.Body>
                    {Boolean(visit?.history?.length) && <Form.Select disabled={settling} aria-label={t("Mở lại hóa đơn")} value={visit.closed ? visit.visitId : ''} onChange={async event => {
                        try {
                            if (!event.target.value) return await loadVisit(visit.table);
                            const { data } = await axios.get(import.meta.env.VITE_API_URL + '/api/tables/' + visit.table.id + '/history/' + event.target.value, config);
                            setVisit({ ...visit, ...data });
                        } catch { toast.error(t('Không tải được hóa đơn.')); }
                    }}>
                        <option value="">{t("Lượt hiện tại")}</option>
                        {visit.history.map(row => <option key={row.id} value={row.id}>{t("Hóa đơn ·")} {new Date(row.closedAt).toLocaleString('vi-VN')}</option>)}
                    </Form.Select>}
                    {visit&&!visit.visitId&&<Form.Group controlId="open-guests" className="mb-2">
                        <Form.Label>{locale==='vi'?'Số khách':'Guests'} (1–{visit.table.capacity})</Form.Label>
                        <Form.Control type="number" min={1} max={visit.table.capacity} value={guests} onChange={e=>setGuests(e.target.value)}/>
                    </Form.Group>}
                    {visit?.visitId&&!visit.closed&&<><ShiftWarning/><p>{locale==='vi'?'Khách':'Guests'} · {visit.guestCount}/{visit.table.capacity}
                        {[-1,1].map(d=><Button key={d} className="ms-2" variant="outline-secondary"
                            aria-label={d<0?(locale==='vi'?'Bớt khách':'Remove guest'):(locale==='vi'?'Thêm khách':'Add guest')}
                            disabled={openingTable||settling||visit.guestCount+d<1||visit.guestCount+d>visit.table.capacity}
                            onClick={()=>changeGuests(d)}>{d<0?'−':'+'}</Button>)}</p></>}
                    {!visit?.visitId && <p>{t("Bàn đang trống. Mở bàn để nhận đơn gọi món bằng QR.")}</p>}
                    {visit?.visitId && <>
                        {!visit.closed && <div className="d-flex gap-2 my-3">
                            <Form.Select aria-label={t("Bàn đích")} value={destination} disabled={settling} onChange={e => setDestination(e.target.value)}>
                                <option value="">{t("Chọn bàn đích")}</option>
                                {tables.filter(table => table.id !== visit.table.id).map(table =>
                                    <option key={table.id} value={table.id}>{table.name} · {table.status === 'EMPTY' ? t('Trống') : t('Đang dùng')}</option>)}
                            </Form.Select>
                            <Button className="text-nowrap" variant="outline-secondary" disabled={settling || !destination || waitingHere || waitingThere} onClick={moveVisit}>{t("Đổi / gộp bàn")}</Button>
                        </div>}
                        {!visit.closed && (waitingHere || waitingThere) && <p className="alert alert-warning" role="alert">
                            {waitingHere ? t('Bàn này') : t('Bàn đích')} {t("có đơn QR chờ duyệt. Đóng cửa sổ và xử lý đơn trước khi")} {waitingHere ? t('trả, đổi hoặc gộp bàn') : t('gộp bàn')}.
                        </p>}
                        {!visit.closed && unfinished.length > 0 && <div className="alert alert-warning">
                            {t("Đơn")} {unfinished.map(order => '#' + order.id).join(', ')} {t("chưa hoàn tất. Kiểm tra với bếp trước khi trả bàn.")}
                            <Button variant="link" size="sm" onClick={() => showTableDetails(visit.table)}>{t("Cập nhật đơn")}</Button>
                        </div>}
                        <h3 className="h6">{visit.closed ? t('Hóa đơn đã chốt') : t('Đơn trong lượt phục vụ')}</h3>
                        {visit.orders.length === 0 && <p className="text-muted">{t("Bàn chưa gọi món.")}</p>}
                    </>}
                    <TableMembers ledger={visit?.ledger} orders={visit?.orders} table={visit?.table.name} admin={isAdmin} manage={visit?.closed?null:manageMember}/>
                    <PayerTotals totals={visit?.payerTotals} />
                    {visit?.orders.map(order => <div key={order.id} className="border-bottom py-2">
                        <strong>{t("Đơn #")}{order.id} · {formatVnd(order.totalPrice)}</strong>
                        {order.orderStatus === "FAILED" && t(" · Đã hủy")}
                        {order.paymentStatus === "PAID" && t(" · Đã thanh toán")}
                        {order.payments.map((row, index) => <div key={index} className="small text-success">
                            {row.payerSeat>0 && <span>{t("Người")} {row.payerSeat} → {row.beneficiary} · </span>}{t("Đã thu")} {formatVnd(row.amount)} · {row.orderInfo?.startsWith('payOS ') ? row.orderInfo : t(methodName(row.bankCode))} · {new Date(row.createdAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}
                        </div>)}
                        {order.discount > 0 && <div>{t("Giảm giá")} {order.voucherCode} · {formatVnd(order.discount)}</div>}
                        <ul className="mb-0">{order.items.map(item => <li key={item.id}>{item.quantity} × {item.menu.name}{item.note && <small className={item.note.startsWith('DỊ ỨNG:') ? 'd-block text-break alert alert-danger fw-bold p-2 my-1' : 'd-block text-break fw-bold'}>{item.note.replace(/^DỊ ỨNG:/, t('DỊ ỨNG') + ':')}</small>}</li>)}</ul>
                    </div>)}
                    {visit?.visitId && <div className="mt-3 border-top pt-3">
                        <div>{t("Tổng hóa đơn")} <strong>{formatVnd(visitTotal)}</strong></div>
                        <div>{t("Đã thanh toán")} <strong>{formatVnd(visitTotal - due)}</strong></div>
                        {!visit.closed && due > 0 && !hasPayos && <Form.Group className="my-2" controlId="settlementMethod">
                            <Form.Label>{t("Phương thức thực nhận")}</Form.Label>
                            <Form.Select value={paymentMethod} disabled={settling} onChange={event => setPaymentMethod(event.target.value)}>
                                <option value="CASH">{t("Tiền mặt")}</option><option value="BANK">{t("Chuyển khoản")}</option><option value="MOMO">MoMo</option>
                            </Form.Select>
                            <Form.Label htmlFor="payerNumber">{t('Người thanh toán')}</Form.Label>
                            <Form.Select id="payerNumber" disabled={settling} value={payer} onChange={e => {setPayer(Number(e.target.value));selectSeat(Number(e.target.value));}}>
                                <option value="0">{t('Trả chung')}</option>
                                {visit.ledger?.rows.map(r=><option key={r.seat} value={r.seat}>{seatLabel(r,locale==='vi')}</option>)}
                            </Form.Select>
                            {payer>0 && <><Form.Label htmlFor="beneficiary">{locale==='vi'?'Thanh toán cho':'Paying for'}</Form.Label>
                            <Form.Select id="beneficiary" value={beneficiary} onChange={e=>selectSeat(Number(e.target.value))}>
                                {visit.ledger?.rows.map(r=><option key={r.seat} value={r.seat}>{seatLabel(r,locale==='vi')}</option>)}
                            </Form.Select></>}
                            <Form.Label htmlFor="amountReceived" className="mt-2">{t("Số tiền nhận lần này (VND)")}</Form.Label>
                            <Form.Control id="amountReceived" type="number" min={1} max={due} disabled={settling}
                                placeholder={t("Để trống để thu hết")} value={installment} onChange={e => setInstallment(e.target.value)} />
                        </Form.Group>}
                        {!visit.closed && (hasPayos || (visit.payos?.enabled && due > 0 && !payer && !installment)) &&
                            <PayosPanel key={visit.payos.bill?.code || visit.visitId} visit={visit} due={due} vi={locale==='vi'}
                                blocked={settling || waitingHere || unfinished.length>0} token={token} refresh={refreshPayos} />}
                        <div>{t("Còn phải thu")} <strong>{formatVnd(due)}</strong></div>
                    </div>}
                </Modal.Body>
                <Modal.Footer>
                    {visit && !visit.closed && <Button variant="outline-secondary" disabled={settling || openingTable}
                        onClick={() => showQr(visit.table)}>{t("Xem mã QR")}</Button>}
                    {visit && !visit.visitId && <Button disabled={openingTable||!Number.isInteger(+guests)||+guests<1||+guests>visit.table.capacity} onClick={openTable}>
                        {openingTable ? t('Đang mở bàn…') : t('Mở bàn')}
                    </Button>}
                    {visit?.visitId && !visit.closed && <>
                        <Button variant="outline-primary" disabled={settling} onClick={() => setPos({ tableId: visit.table.id,visitId:visit.visitId })}>{t("Thêm món")}</Button>
                        <Button disabled={hasPayos || settling || (!partialPayment && (waitingHere || unfinished.length > 0))} onClick={settle}>
                            {settling ? t('Đang xử lý…') : installment && Number(installment) < due ? t('Ghi nhận thu một phần') : due ? 'Thu ' + formatVnd(due) + t(' và trả bàn') : t('Trả bàn')}
                        </Button>
                    </>}
                    {visit?.closed && <Button onClick={printVisit}>{t("In hóa đơn")}</Button>}
                </Modal.Footer>
            </Modal>
            <Container className="page-container floor-page">
                <div className="page-header flex-wrap gap-3">
                    <div><h1 className="page-title">{t("Bàn và thu ngân")}</h1>
                        {tableState === 'ready' && <p className="mt-2 mb-0 text-secondary">
                            {tables.filter(t => t.status === 'EMPTY').length} {t("bàn trống ·")} {tables.filter(t => t.status === 'OCCUPIED').length} {t("đang phục vụ")}
                        </p>}</div>
                    <div className="d-flex flex-wrap gap-2">
                        <Button variant="outline-secondary" aria-pressed={soundOn} onClick={toggleSound}>
                            {soundOn ? t('Tắt âm báo QR') : t('Bật âm báo QR')}
                        </Button>
                        <Button onClick={() => setPos({})}>{t("Tạo đơn mang về")}</Button>
                        {isAdmin && <Button variant="outline-secondary" onClick={() => setManageTables(previous => !previous)}>
                            {manageTables ? t('Xong quản lý bàn') : t('Quản lý bàn')}
                        </Button>}
                    </div>
                </div>
                <div className="d-flex flex-wrap gap-2 align-items-center mb-3">
                    <div className="w-100"><Waitlist tables={tables} admin={isAdmin} now={now} refresh={fetchTables} zone={activeZone} setZone={setZone}/></div>
                    <Form.Select className="w-auto" aria-label={t("Lọc trạng thái bàn")} value={tableFilter} onChange={e => setParams(e.target.value === 'all' ? {} : { status: e.target.value }, { replace: true })}>
                        <option value="all">{t("Tất cả bàn")}</option><option value="EMPTY">{t("Bàn trống")}</option><option value="OCCUPIED">{t("Bàn đang phục vụ")}</option>
                    </Form.Select>
                    {isAdmin && manageTables && <Button variant="outline-primary" onClick={() => setShowAddModal(true)}>{t("Thêm bàn mới")}</Button>}
                </div>
                {tableState === 'loading' && <p role="status">{t("Đang tải sơ đồ bàn…")}</p>}
                {tableState === 'error' && <div className="alert alert-danger" role="alert">
                    {t("Không cập nhật được sơ đồ bàn.")}
                    <Button variant="link" onClick={() => { setTableState('loading'); fetchTables(); }}>{t("Thử lại")}</Button>
                </div>}
                {tableState === 'ready' && tablesToShow.length === 0 && <p role="status">{t("Không có bàn phù hợp.")}</p>}
                <div className="table-map-grid">
                    {tableState === 'ready' && tablesToShow.map(table => (
                        <div key={table.id} className={table.status === 'EMPTY' ? 'table-card' : 'table-card in-service'}>
                            {/* Header hiển thị trạng thái màu sắc */}
                            <div className={`table-card-header ${table.status === 'EMPTY' ? 'status-empty' : 'status-occupied'}`}>
                                <div className="status-icon" aria-hidden="true">
                                    <UtensilsCrossed size={24} />
                                </div>
                                <span className="status-label">
                                    {table.status === 'EMPTY' ? t('TRỐNG') : t('ĐANG DÙNG')}
                                </span>
                            </div>

                            <div className="table-card-body">
                                <small className="text-secondary text-break">{table.zone}</small>
                                <h5 className="table-name">{table.name}</h5>
                                <div className="table-meta">
                                    <span className="capacity-badge">
                                        <Users size={14} aria-hidden="true" /> {table.capacity} {t("ghế")}
                                    </span>
                                </div>
                            </div>

                            {table.openedAt && <div className="floor-balance">
                                <span>{t("Đã mở")} {minutesSince(now, table.openedAt)} {t("phút")}</span>
                                {t("Còn thu")} <strong>{formatVnd(table.due)}</strong>
                            </div>}
                            <div className="table-card-footer">
                                <Button variant={table.status === 'EMPTY' ? 'outline-primary' : 'primary'}
                                    onClick={() => showTableDetails(table)}>
                                    {table.status === 'EMPTY' ? t('Xem bàn') : t('Xem lượt phục vụ')}
                                </Button>
                                {isAdmin && manageTables && table.status === 'EMPTY' &&
                                    <Button variant="outline-danger" onClick={() => deleteTable(table)}>{t("Xóa bàn")}</Button>}
                            </div>
                        </div>
                    ))}
                </div>

                {/* Modal Thêm Bàn */}
                <Modal show={showAddModal} onHide={() => setShowAddModal(false)} centered className="modal-custom">
                    <Modal.Header closeButton>
                        <Modal.Title>{t("Thêm bàn mới")}</Modal.Title>
                    </Modal.Header>
                    <Modal.Body>
                        <Form>
                            <Form.Group className="mb-3">
                                <Form.Label>{t("Tên bàn")}</Form.Label>
                                <Form.Control
                                    type="text"
                                    placeholder={t("Ví dụ: Bàn 1, VIP 2...")}
                                    onChange={e => setNewTable({ ...newTable, name: e.target.value })}
                                />
                            </Form.Group>
                            <Form.Group className="mb-3">
                                <Form.Label>{t("Số ghế tối đa")}</Form.Label>
                                <Form.Control
                                    type="number"
                                    value={newTable.capacity}
                                    onChange={e => setNewTable({ ...newTable, capacity: e.target.value })}
                                />
                            </Form.Group>
                        </Form>
                    </Modal.Body>
                    <Modal.Footer>
                        <Button className="btn-save-modal" onClick={handleAddTable}>{t("Lưu bàn mới")}</Button>
                    </Modal.Footer>
                </Modal>
                <ConfirmModal
                    show={Boolean(confirmDialog)}
                    title={confirmDialog?.title}
                    message={confirmDialog?.message}
                    confirmLabel={confirmDialog?.confirmLabel}
                    variant={confirmDialog?.variant}
                    busy={confirmBusy}
                    onCancel={() => setConfirmDialog(null)}
                    onConfirm={async () => {
                        if (!confirmDialog || confirmBusy) return;
                        setConfirmBusy(true);
                        try {
                            await confirmDialog.onConfirm();
                            setConfirmDialog(null);
                        } finally {
                            setConfirmBusy(false);
                        }
                    }}
                />
            </Container>
        </>
    );
};

export default TableManagerPage;