import { t } from '../locale';
import React from 'react';

import { methodName } from '../utils/paymentMethod';

export const Invoice = React.forwardRef(({ order }, ref) => {
    if (!order) return <div ref={ref}>{t("Đang tải hóa đơn…")}</div>;
    const receipts = order.payments?.filter(row => row.status === 'TABLE_RECEIPT') || [];
    const received = receipts.reduce((sum, row) => sum + Number(row.amount), 0);
    const cancelled = order.orderStatus === 'FAILED';
    const paid = order.paymentStatus === 'PAID';

    return (
        <div ref={ref} className="restaurant-invoice" style={{ padding: '40px', fontFamily: 'Arial, sans-serif', color: '#000', backgroundColor: '#fff', width: '100%', maxWidth: '800px', margin: '0 auto' }}>
            <div style={{ textAlign: 'center', marginBottom: '20px', borderBottom: '2px solid #000', paddingBottom: '10px' }}>
                <h2 style={{ margin: 0, textTransform: 'uppercase' }}>VIET RESTAURANT</h2>
                <p style={{ margin: '5px 0', fontSize: '14px' }}>{t("Khu Công Nghệ Cao, TP.HCM")}</p>
                <p style={{ margin: 0, fontSize: '14px' }}>Hotline: 0967877911</p>
            </div>

            <div style={{ marginBottom: '20px', fontSize: '14px' }}>
                <p style={{ margin: '5px 0' }}><strong>{t("Mã hóa đơn:")}</strong> #{order.id}</p>
                <p style={{ margin: '5px 0' }}><strong>{t("Ngày:")}</strong> {new Date(order.createdAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}</p>
                <p style={{ margin: '5px 0' }}><strong>{t("Khách hàng:")}</strong> {order.user?.username || order.reservation?.name || t('Khách lẻ')}</p>
                <p style={{ margin: '5px 0' }}><strong>{t("Bàn:")}</strong> {order.table ? order.table.name : t('Mang về')}</p>
            </div>

            <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '20px', fontSize: '14px' }}>
                <thead>
                    <tr style={{ borderBottom: '1px solid #000' }}>
                        <th style={{ textAlign: 'left', padding: '8px 0' }}>{t("Tên món")}</th>
                        <th style={{ textAlign: 'center', padding: '8px 0' }}>SL</th>
                        <th style={{ textAlign: 'right', padding: '8px 0' }}>{t("Đơn giá")}</th>
                        <th style={{ textAlign: 'right', padding: '8px 0' }}>{t("Thành tiền")}</th>
                    </tr>
                </thead>
                <tbody>
                    {order.items?.map((item, index) => (
                        <tr key={index} style={{ borderBottom: '1px dashed #ccc' }}>
                            <td style={{ padding: '8px 0' }}>{item.menu ? item.menu.name : t('Món đã xóa')}</td>
                            <td style={{ textAlign: 'center', padding: '8px 0' }}>{item.quantity}</td>
                            <td style={{ textAlign: 'right', padding: '8px 0' }}>{item.price.toLocaleString('vi-VN')}</td>
                            <td style={{ textAlign: 'right', padding: '8px 0' }}>{(item.price * item.quantity).toLocaleString('vi-VN')}</td>
                        </tr>
                    ))}
                </tbody>
            </table>

            <div style={{ textAlign: 'right', marginTop: '20px' }}>
                {order.discount > 0 && <>
                    <p>{t("Tạm tính")} {order.subtotal.toLocaleString('vi-VN')} {t("VNĐ")}</p>
                    <p>{t("Giảm giá (")}{order.voucherCode}) −{order.discount.toLocaleString('vi-VN')} {t("VNĐ")}</p>
                </>}
                <p>{cancelled ? t('Đơn đã hủy') : paid ? t('Đã thu đủ') : t('Chưa thu đủ')}
                    {(!receipts.length || paid) && ' · ' + methodName(order.paymentMethod)}</p>
                {receipts.map(row =>
                    <p key={row.id}>{methodName(row.bankCode)} · {row.amount.toLocaleString('vi-VN')} ₫</p>)}
                {received > 0 && !paid && !cancelled && <>
                    <p>{t("Đã thu")} {received.toLocaleString('vi-VN')} ₫</p>
                    <p><strong>{t("Còn phải thu")} {Math.max(0, order.totalPrice - received).toLocaleString('vi-VN')} ₫</strong></p>
                </>}
                <h3 style={{ margin: 0 }}>{t("TỔNG CỘNG:")} {order.totalPrice.toLocaleString('vi-VN')} {t("VNĐ")}</h3>
                <p style={{ fontStyle: 'italic', fontSize: '12px', marginTop: '5px' }}>{t("(Đã bao gồm VAT)")}</p>
            </div>

            <div style={{ textAlign: 'center', marginTop: '40px', fontSize: '12px', borderTop: '1px solid #000', paddingTop: '10px' }}>
                <p>{t("Cảm ơn quý khách đã sử dụng dịch vụ!")}</p>
                <p>Wifi: ThinhDepTrai / Pass: 88888888</p>
            </div>
        </div>
    );
});

Invoice.displayName = 'Invoice';