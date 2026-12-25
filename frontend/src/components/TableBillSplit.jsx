import { t } from '../locale';
import { useId, useState } from 'react';
import { formatVnd } from '../utils/tableOrder';
import { splitByItems, splitEvenly } from '../utils/splitBill';

export default function TableBillSplit({ bill, lines }) {
    const [mode, setMode] = useState('even');
    const [people, setPeople] = useState(2);
    const [allocations, setAllocations] = useState({});
    const peopleId = useId();
    const modeId = useId();
    const peopleList = Array.from({ length: people }, (_, index) => index);
    const itemSplit = splitByItems(lines, allocations, people);
    const totals = mode === 'even' ? splitEvenly(bill.due, people) : itemSplit.totals;

    function setQuantity(line, person, quantity) {
        setAllocations(previous => {
            const counts = peopleList.map(index => previous[line.id]?.[index] ?? 0);
            const available = line.quantity - counts.reduce((sum, count, index) => sum + (index === person ? 0 : count), 0);
            counts[person] = Math.min(available, Math.max(0, Math.trunc(quantity) || 0));
            return { ...previous, [line.id]: counts };
        });
    }

    return <details className="mt-3 border rounded p-3">
        <summary className="fw-semibold">{t("Chia hóa đơn")}</summary>
        <p className="small text-muted mt-2">Chia {formatVnd(bill.due)} {t("còn phải trả. Thu ngân xác nhận thanh toán tại quầy.")}</p>
        <div className="row g-2 mb-3">
            <div className="col-6">
                <label className="form-label" htmlFor={modeId}>{t("Cách chia")}</label>
                <select id={modeId} className="form-select" value={mode} onChange={event => setMode(event.target.value)}>
                    <option value="even">{t("Chia đều")}</option>
                    <option value="items">{t("Chia theo món")}</option>
                </select>
            </div>
            <div className="col-6">
                <label className="form-label" htmlFor={peopleId}>{t("Số người")}</label>
                <select id={peopleId} className="form-select" value={people} onChange={event => {
                    setPeople(Number(event.target.value));
                    setAllocations({});
                }}>
                    {Array.from({ length: 19 }, (_, index) => index + 2).map(count => <option key={count}>{count}</option>)}
                </select>
            </div>
        </div>
        {mode === 'items' && <>
            <p className="small">{t("Nhập số phần mỗi người dùng. Giá món đã tính giảm giá của đơn, nếu có.")}</p>
            {lines.map(line => {
                const counts = peopleList.map(person => allocations[line.id]?.[person] ?? 0);
                const remaining = line.quantity - counts.reduce((sum, count) => sum + count, 0);
                return <fieldset key={line.id} className="border-top py-2">
                    <legend className="fs-6 mb-1">{line.quantity} × {line.name} {t("· Đơn #")}{line.orderId}</legend>
                    <p className="small mb-2">{formatVnd(line.amount)} {t("· Chưa chia")} {remaining} {t("phần")}</p>
                    <div className="d-flex flex-wrap gap-2">
                        {peopleList.map(person => <label className="small" key={person}>
                            {t("Người")} {person + 1}
                            <input className="form-control form-control-sm" type="number" inputMode="numeric" style={{ width: 76 }}
                                min={0} max={remaining + counts[person]} value={counts[person]}
                                onChange={event => setQuantity(line, person, event.target.valueAsNumber)} />
                        </label>)}
                    </div>
                </fieldset>;
            })}
            {itemSplit.unassignedQuantity > 0 && <p className="text-muted small mt-2">
                {t("Chưa chia")} {itemSplit.unassignedQuantity} {t("phần ·")} {formatVnd(itemSplit.unassignedAmount)}
            </p>}
        </>}
        <ul className="list-unstyled mb-0 border-top pt-2">
            {totals.map((amount, person) => <li key={person} className="d-flex justify-content-between">
                <span>{t("Người")} {person + 1}</span><strong>{formatVnd(amount)}</strong>
            </li>)}
        </ul>
    </details>;
}
