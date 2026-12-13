import { useState } from 'react';
import { Container } from 'react-bootstrap';
import { FALLBACK_FOOD_IMAGE, handleImageError } from '../utils/imageFallback';

const money = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });
const dateFormat = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'medium' });

export default function HomeHighlights({ menus, offers, onAdd }) {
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
        {featured.length > 0 && <section className="client-highlights client-featured" aria-labelledby="featured-title">
            <Container>
                <div className="client-section-heading">
                    <h2 id="featured-title">Món nổi bật</h2>
                    <a href="#menu">Xem toàn bộ thực đơn <span aria-hidden="true">→</span></a>
                </div>
                <div className="client-feature-grid">
                    {featured.map(item => <article key={item.id} className="client-feature-card">
                        <img src={item.imageUrl || FALLBACK_FOOD_IMAGE} alt={item.name} onError={handleImageError} loading="lazy" />
                        <div className="client-feature-info">
                            <h3>{item.name}</h3>
                            <div className="client-feature-actions">
                                <strong>{money.format(item.price)}</strong>
                                <button type="button" onClick={() => onAdd(item)} aria-label={'Thêm ' + item.name + ' vào giỏ'}>+ Thêm</button>
                            </div>
                        </div>
                    </article>)}
                </div>
            </Container>
        </section>}
        {offers.length > 0 && <section className="client-highlights client-offers" id="offers" aria-labelledby="offers-title">
            <Container>
                <div className="client-section-heading">
                    <h2 id="offers-title">Ưu đãi đặt món</h2>
                </div>
                <div className="client-offer-grid">
                    {offers.map(offer => <article key={offer.code} className="client-offer-card">
                        <h3>Giảm {offer.discountType === 'PERCENT' ? offer.discountValue + '%' : money.format(offer.discountValue)}</h3>
                        <p>{offer.minOrderValue ? 'Đơn từ ' + money.format(offer.minOrderValue) : 'Áp dụng cho mọi giá trị đơn'}</p>
                        <p className="client-offer-date">Hạn dùng đến {dateFormat.format(new Date(offer.expiryDate))}</p>
                        <div className="client-offer-code">
                            <input id={'offer-code-' + offer.code} aria-label={'Mã ' + offer.code} value={offer.code} readOnly />
                            <button type="button" onClick={() => copy(offer.code)}>{copiedCode === offer.code ? 'Đã sao chép' : 'Sao chép'}</button>
                        </div>
                    </article>)}
                </div>
            </Container>
        </section>}
    </>;
}
