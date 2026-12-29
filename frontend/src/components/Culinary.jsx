import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ConciergeBell, Minus, Pause, Play, Plus } from 'lucide-react';
import { dishName } from '../dishes';
import { t, useLocale } from '../locale';
import { formatVnd } from '../utils/tableOrder';
import { handleImageError } from '../utils/imageFallback';
import './Culinary.css';

export default function Culinary({ menus, loading, cartQuantities, onAdd, onIncrement, onDecrease, onBook }) {
    const locale = useLocale();
    const en = locale === 'en';
    const film = useRef(null);
    const [playing, setPlaying] = useState(false);
    const [index, select] = useState(0);
    const dishes = menus.filter(item => item.category === 'DoAn' && item.imageUrl);
    const count = dishes.length;
    const at = offset => dishes[(index + offset + count) % count];
    const current = at(0);
    const qty = cartQuantities.get(current?.id) || 0;
    const move = delta => select(i => (i + delta + count) % count);

    useEffect(() => {
        const video = film.current;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) video.pause();
    }, []);

    return <section className="culinary" aria-labelledby="culinary-title">
        <div className="culinary-stage">
            <video ref={film} muted loop playsInline preload="none" aria-hidden="true"
                data-src="/culinary/chef-hero.mp4" onPause={()=>setPlaying(false)} onPlay={()=>setPlaying(true)} />
            <button className="film-toggle" type="button"
                aria-label={playing ? (en?'Pause video':'Tạm dừng video') : (en?'Play video':'Phát video')}
                onClick={()=>playing ? film.current.pause() : (film.current.src ||= film.current.dataset.src, film.current.play().catch(()=>{}))}>
                {playing ? <Pause size={16}/> : <Play size={16}/>}
            </button>
            <div className="culinary-sign"><ConciergeBell size={36} strokeWidth={1.25}/></div>
            <h1 id="culinary-title">Viet Restaurant</h1>
            <div className="culinary-tag">{en?'A taste of Vietnam':'Hương vị Việt Nam'}</div>
            <div className="culinary-links">
                <button type="button" onClick={onBook}>{t('Đặt bàn ngay')} <span aria-hidden="true">↗</span></button>
                <a href="#menu">{t('Xem thực đơn')} <span aria-hidden="true">↓</span></a>
            </div>
        </div>
        {current ? <div className="culinary-show" role="group" aria-label={t('Món nổi bật')}>
            <div className="culinary-rack">
                {[-2,-1,0,1,2].map(offset => {
                    if (Math.abs(offset)>Math.floor(count/2) || (offset>0 && offset*2===count)) return null;
                    const item=at(offset);
                    const photo=<img src={item.imageUrl} alt="" onError={handleImageError} />;
                    return offset ? <button type="button" key={item.id} data-slot={offset} className="culinary-plate"
                        aria-label={dishName(item.name,locale)} onClick={()=>move(offset)}>{photo}</button>
                        : <div key={item.id} data-slot="0" className="culinary-plate">{photo}</div>;
                })}
            </div>
            <div className="culinary-selection">
                <button type="button" disabled={count<2} onClick={()=>move(-1)} aria-label={en?'Previous dish':'Món trước'}><ArrowLeft/></button>
                <div aria-live="polite" aria-atomic="true">
                    <small>{t('Món nổi bật')} · {String(index%count+1).padStart(2,'0')} / {count}</small>
                    <h2>{dishName(current.name,locale)}</h2>
                    <strong>{formatVnd(current.price)}</strong>
                </div>
                <button type="button" disabled={count<2} onClick={()=>move(1)} aria-label={en?'Next dish':'Món tiếp theo'}><ArrowRight/></button>
            </div>
            <div className="culinary-buy">
                {qty ? <><button type="button" aria-label={en?'Decrease':'Giảm số lượng'} onClick={()=>onDecrease(current.id)}><Minus size={18}/></button>
                    <strong>{qty}</strong>
                    <button type="button" aria-label={en?'Increase':'Tăng số lượng'} onClick={()=>onIncrement(current)}><Plus size={18}/></button></>
                    : <button type="button" onClick={()=>onAdd(current)}><Plus size={17}/>{en?'Add to cart':'Thêm vào giỏ'}</button>}
            </div>
        </div> : loading && <p role="status">{t('Đang tải món nổi bật')}</p>}
    </section>;
}
