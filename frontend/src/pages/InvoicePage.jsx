import { t, useLocale } from '../locale';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import axios from 'axios';
import { Spinner } from 'react-bootstrap';
import { Invoice } from '../components/Invoice'; // Tận dụng lại component Invoice cũ

const InvoicePage = () => {
    useLocale();
    const { id } = useParams();
    return <PrintableInvoice key={id} id={id} />;
};

const PrintableInvoice = ({ id }) => {
    const [order, setOrder] = useState(null);

    const [error, setError] = useState('');
    useEffect(() => {
        const controller = new AbortController();
        let timer;
        axios.get(import.meta.env.VITE_API_URL + '/api/orders/' + id, {
            timeout: 12000, signal: controller.signal, headers: { Authorization: 'Bearer ' + localStorage.getItem('token') }
        }).then(({ data }) => {
            setOrder(data);
            timer = setTimeout(() => window.print(), 500);
        }).catch(err => {
            if (!controller.signal.aborted) setError(t(err.response?.data?.message) || t('Không tải được hóa đơn.'));
        });
        return () => { controller.abort(); clearTimeout(timer); };
    }, [id]);

    if (error) return <div role="alert" className="text-center mt-5">{error} <button onClick={() => location.reload()}>{t("Thử lại")}</button></div>;
    if (!order) return <div className="text-center mt-5"><Spinner animation="border" /> {t("Đang tạo hóa đơn...")}</div>;

    return (
        <div style={{ display: 'flex', justifyContent: 'center', marginTop: '20px' }}>
            <Invoice order={order} />
        </div>
    );
};

export default InvoicePage;