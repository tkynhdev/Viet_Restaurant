import { dishName } from '../dishes';
import { t, useLocale } from '../locale';
import { useState } from 'react';
import { Container } from 'react-bootstrap';
import { Minus, Plus } from 'lucide-react';
import { FALLBACK_FOOD_IMAGE, handleImageError } from '../utils/imageFallback';

const money = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });
const dateFormat = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'medium' });

export default function HomeHighlights({ menus, offers, loading = false, cartQuantities, onAdd, onIncrement, onDecrease }) {
    const locale = useLocale();
    const [copiedCode, setCopiedCode] = useState('');
    const featured = menus.filter(item => item.category === 'DoAn' && item.imageUrl).slice(0, 4);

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
        {loading && featured.length === 0 && <section className="client-highlights client-featured" aria-label={t("Đang tải món nổi bật")}>
            <Container>
                <div className="client-section-heading">
                    <h2>{t("Món nổi bật")}</h2>
                </div>
                <div className="client-feature-grid" aria-hidden="true">
                    {Array.from({ length: 4 }, (_, idx) => (
                        <article key={idx} className={`client-feature-card client-feature-skeleton${idx === 0 ? ' feature-lead' : ''}`}>
                            <div className="skeleton-block client-feature-skeleton-img" />
                            <div className="client-feature-info">
                                <div className="skeleton-line skeleton-title" />
                                <div className="d-flex justify-content-between align-items-center mt-2">
                                    <div className="skeleton-line skeleton-price" />
                                    <div className="skeleton-pill" />
                                </div>
                            </div>
                        </article>
                    ))}
                </div>
            </Container>
        </section>}
        {featured.length > 0 && <section className="client-highlights client-featured" aria-labelledby="featured-title">
            <Container>
                <div className="client-section-heading">
                    <h2 id="featured-title">{t("Món nổi bật")}</h2>
                    <a href="#menu">{t("Xem toàn bộ thực đơn")} <span aria-hidden="true">→</span></a>
                </div>
                <div className="client-feature-grid">
                    {featured.map((item, index) => {
                        const qty = cartQuantities?.get(item.id) || 0;
                        return <article key={item.id} className={`client-feature-card${index === 0 ? ' feature-lead' : ''}${qty > 0 ? ' in-cart' : ''}`}>
                            <img src={item.imageUrl || FALLBACK_FOOD_IMAGE} alt={dishName(item.name, locale)} onError={handleImageError} loading="lazy" />
                            <div className="client-feature-info">
                                <h3>{dishName(item.name, locale)}</h3>
                                <div className="client-feature-actions">
                                    <strong>{money.format(item.price)}</strong>
                                    {qty > 0 && onIncrement && onDecrease ? (
                                        <div className="stepper14 client-feature-stepper" aria-label={t('Số lượng ') + dishName(item.name, locale) + t(' trong giỏ')}>
                                            <button type="button" aria-label={t('Giảm số lượng ') + dishName(item.name, locale)} onClick={() => onDecrease(item.id)}>
                                                <Minus size={15} strokeWidth={2.5} aria-hidden="true" />
                                            </button>
                                            <output>{qty}</output>
                                            <button type="button" aria-label={t('Tăng số lượng ') + dishName(item.name, locale)} onClick={() => onIncrement(item)}>
                                                <Plus size={15} strokeWidth={2.5} aria-hidden="true" />
                                            </button>
                                        </div>
                                    ) : (
                                        <button type="button" onClick={() => onAdd(item)} aria-label={t('Thêm ') + dishName(item.name, locale) + t(' vào giỏ')}>{t("+ Thêm")}</button>
                                    )}
                                </div>
                            </div>
                        </article>;
                    })}
                </div>
            </Container>
        </section>}
        {offers.length > 0 && <section className="client-highlights client-offers" id="offers" aria-labelledby="offers-title">
            <Container>
                <div className="client-section-heading">
                    <h2 id="offers-title">{t("Ưu đãi đặt món")}</h2>
                </div>
                <div className="client-offer-grid">
                    {offers.map(offer => <article key={offer.code} className="client-offer-card">
                        <h3>{t("Giảm")} {offer.discountType === 'PERCENT' ? offer.discountValue + '%' : money.format(offer.discountValue)}</h3>
                        <p>{offer.minOrderValue ? t('Đơn từ ') + money.format(offer.minOrderValue) : t('Áp dụng cho mọi giá trị đơn')}</p>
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
