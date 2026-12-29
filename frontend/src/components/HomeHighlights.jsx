import { t } from '../locale';
import { useState } from 'react';
import { Container } from 'react-bootstrap';

const money = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });
const dateFormat = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'medium' });

export default function HomeHighlights({ offers }) {
    const [copiedCode, setCopiedCode] = useState('');

    async function copy(code) {
        try {
            await navigator.clipboard.writeText(code);
            setCopiedCode(code);
        } catch {
            setCopiedCode('');
            const field = document.getElementById('offer-code-' + code);
            field?.focus();
            field?.select();
        }
    }

    return <>
        {offers.length > 0 && <section className="client-highlights client-offers" id="offers" aria-labelledby="offers-title">
            <Container>
                <div className="client-section-heading">
                    <h2 id="offers-title">{t("Ưu đãi đặt món")}</h2>
                </div>
                <div className="client-offer-grid">
                    {offers.map(offer => <article key={offer.code} className="client-offer-card">
                        <h3>{t("Giảm")} {offer.discountType === 'PERCENT' ? offer.discountValue + '%' : money.format(offer.discountValue)}</h3>
                        <p>{offer.minOrderValue ? t('Đơn từ ') + money.format(offer.minOrderValue) : t('Áp dụng cho mọi giá trị đơn')}</p>
                        {offer.deal?.hours&&<p>Happy Hour · {offer.deal.hours.start} – {offer.deal.hours.end} (VN)</p>}
                        {offer.combo&&<p>Combo · {offer.combo.map(i=>i.quantity+' × '+i.name).join(' + ')}</p>}
                        <p className="client-offer-date">{t("Hạn dùng đến")} {dateFormat.format(new Date(offer.expiryDate))}</p>
                        <div className="client-offer-code">
                            <input id={'offer-code-' + offer.code} aria-label={t('Mã ') + offer.code} value={offer.code} readOnly />
                            <button type="button" onClick={() => copy(offer.code)}>{copiedCode === offer.code ? t('Đã sao chép') : t('Sao chép')}</button>
                        </div>
                    </article>)}
                </div>
            </Container>
        </section>}
    </>;
}
