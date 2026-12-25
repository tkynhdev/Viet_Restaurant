import { t } from '../locale';
import { useState } from 'react';
import { transferDetails } from '../utils/bankTransfer';

export default function BankTransfer({ order }) {
    const [failed, setFailed] = useState(false);
    const details = transferDetails(order);
    if (!details) return null;
    const { bank, memo, url } = details;
    return <section className="border rounded p-3 bg-white text-dark" style={{ maxWidth: 460 }}>
        {failed ? <div role="alert" className="alert alert-warning">
            {t("Không tải được mã VietQR. Bạn có thể nhập thông tin bên dưới.")}
            <button type="button" className="btn btn-sm btn-outline-dark ms-2" onClick={() => setFailed(false)}>{t("Tải lại mã")}</button>
        </div> : <img className="img-fluid d-block mx-auto mb-2" alt={t('VietQR của đơn #') + order.id}
            width={260} src={url} onError={() => setFailed(true)} />}
        <p className="mb-1">{bank.BANK_ID} · <strong>{bank.ACCOUNT_NO}</strong></p>
        <p className="mb-1">{t("Người nhận")} <strong>{bank.ACCOUNT_NAME}</strong></p>
        <p className="mb-1">{t("Số tiền")} <strong>{order.totalPrice.toLocaleString('vi-VN')} ₫</strong></p>
        <p>{t("Nội dung")} <strong>{memo}</strong></p>
        <p className="small mb-0">{t("Nhà hàng xác nhận thủ công. Nếu đã chuyển tiền, vui lòng chờ xác nhận và không chuyển thêm.")}</p>
    </section>;
}
