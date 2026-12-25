import { useLocale, switchLocale } from '../locale';

export default function LanguageSwitch() {
    const vi = useLocale() === 'vi';
    const title = vi ? 'Switch to English' : 'Chuyển sang tiếng Việt';
    return <button type="button" onClick={switchLocale} aria-label={title} title={title}
        className="btn btn-light rounded-pill fw-semibold mx-1" style={{ minWidth: 46, minHeight: 44 }}>
        {vi ? 'EN' : 'VI'}
    </button>;
}
