import { useEffect, useRef, useState } from 'react';
import { Table } from 'react-bootstrap';
import { t } from '../locale';

export default function ScrollableTable({ label, ...props }) {
    const container = useRef(null);
    const [wide, setWide] = useState(false);
    useEffect(() => {
        const box = container.current;
        const measure = () => setWide(box.scrollWidth > box.clientWidth + 1);
        const observer = new ResizeObserver(measure);
        observer.observe(box);
        observer.observe(box.querySelector('table'));
        return () => observer.disconnect();
    }, []);
    return <>
        {wide && <small className="d-block mb-1 text-end text-body-secondary">
            <span aria-hidden="true">↔ </span>{t("Cuộn ngang để xem thêm")}
        </small>}
        <div ref={container} className="table-responsive" role="region" aria-label={label} tabIndex={wide ? 0 : undefined}>
            <Table {...props} />
        </div>
    </>;
}
