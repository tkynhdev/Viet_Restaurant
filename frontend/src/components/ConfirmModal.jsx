import { t } from '../locale';
import { Button, Modal } from 'react-bootstrap';

/**
 * Hộp thoại xác nhận thao tác quản trị thay thế window.confirm.
 */
export default function ConfirmModal({
    show,
    title = t('Xác nhận thao tác'),
    message,
    confirmLabel = t('Xác nhận'),
    cancelLabel = t('Hủy'),
    variant = 'primary',
    busy = false,
    onConfirm,
    onCancel
}) {
    return (
        <Modal show={show} onHide={() => !busy && onCancel?.()} centered>
            <Modal.Header closeButton={!busy}>
                <Modal.Title>{title}</Modal.Title>
            </Modal.Header>
            <Modal.Body>{message}</Modal.Body>
            <Modal.Footer>
                <Button
                    type="button"
                    variant="outline-secondary"
                    style={{ minHeight: 44 }}
                    disabled={busy}
                    onClick={onCancel}
                >
                    {cancelLabel}
                </Button>
                <Button
                    type="button"
                    variant={variant}
                    style={{ minHeight: 44 }}
                    disabled={busy}
                    onClick={onConfirm}
                >
                    {busy ? t('Đang xử lý…') : confirmLabel}
                </Button>
            </Modal.Footer>
        </Modal>
    );
}
