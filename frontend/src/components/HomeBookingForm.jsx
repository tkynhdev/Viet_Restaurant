import { validBookingPhone } from '../../culinary/cart-state.js';
import { t } from '../locale';
import { useId } from 'react';
import { Button, Col, Form, Row } from 'react-bootstrap';

export default function HomeBookingForm({ booking, onChange, onSubmit, sending }) {
    const id = useId();
    const field = key => event => onChange({ ...booking, [key]: event.target.value });

    return <Form onSubmit={onSubmit}>
        <Row>
            <Col md={6} className="mb-3">
                <Form.Group controlId={id + '-name'}>
                    <Form.Label>{t("Họ và tên")}</Form.Label>
                    <Form.Control className="form-input-custom" value={booking.name} onChange={field('name')} autoComplete="name" maxLength={191} required />
                </Form.Group>
            </Col>
            <Col md={6} className="mb-3">
                <Form.Group controlId={id + '-phone'}>
                    <Form.Label>{t("Số điện thoại")}</Form.Label>
                    <Form.Control type="tel" className="form-input-custom" value={booking.phone} onChange={field('phone')} onInput={e=>e.target.setCustomValidity(validBookingPhone(e.target.value)?'':t('Nhập số Việt Nam hợp lệ bắt đầu bằng 0 hoặc +84.'))} autoComplete="tel" maxLength={30} required />
                </Form.Group>
            </Col>
            <Col md={6} className="mb-3">
                <Form.Group controlId={id + '-date'}>
                    <Form.Label>{t("Ngày giờ đến (giờ Việt Nam)")}</Form.Label>
                    <Form.Control type="datetime-local" className="form-input-custom" value={booking.date} onChange={field('date')} required />
                </Form.Group>
            </Col>
            <Col md={6} className="mb-3">
                <Form.Group controlId={id + '-people'}>
                    <Form.Label>{t("Số lượng khách")}</Form.Label>
                    <Form.Control type="number" min={1} max={1000} className="form-input-custom" value={booking.people} onChange={field('people')} required />
                </Form.Group>
            </Col>
        </Row>
        <Form.Group controlId={id + '-note'} className="mb-4">
            <Form.Label>{t("Ghi chú thêm")}</Form.Label>
            <Form.Control as="textarea" rows={2} className="form-input-custom" value={booking.note} onChange={field('note')} maxLength={191} />
        </Form.Group>
        <Button type="submit" className="btn-submit-booking" disabled={sending}>{sending ? t('Đang gửi…') : t('Xác nhận đặt bàn')}</Button>
    </Form>;
}
