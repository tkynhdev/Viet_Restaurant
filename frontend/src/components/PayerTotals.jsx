import { t } from '../locale';
import { formatVnd } from '../utils/tableOrder';

export default function PayerTotals({ totals }) {
    if (!totals || !Object.keys(totals).length) return null;
    return <div className="border-top py-2 small" aria-live="polite">
        <strong>{t('Đã thu tại bàn')}</strong>
        {Object.entries(totals).map(([seat, amount]) => <div key={seat} className="d-flex justify-content-between">
            <span>{seat === '0' ? t('Trả chung') : t('Người') + ' ' + seat}</span>
            <span>{formatVnd(amount)}</span>
        </div>)}
    </div>;
}
