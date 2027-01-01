import { Button, Container } from 'react-bootstrap';
import { t } from '../locale';
import { minutesSince } from '../utils/useClock';
import { formatVnd } from '../utils/tableOrder';

export default function QrQueue({ approvalQueue, deciding, decideApproval, now }) {
    return approvalQueue.length > 0 && <Container className="mt-3">
                <section className="alert alert-info" aria-labelledby="qr-approval-queue">
                    <h2 id="qr-approval-queue" className="h5">{t(approvalQueue.some(row=>row.joinOnly)?'Yêu cầu QR chờ duyệt':'Đơn QR đầu tiên chờ duyệt')}</h2>
                    <p>{t("Đối chiếu với khách đang ngồi tại bàn trước khi chuyển xuống bếp.")}</p>
                    {approvalQueue.map(request => <div className={minutesSince(now,request.createdAt)>=5?"border-top py-3 alert alert-warning":"border-top py-3"} key={request.id}>
                        <strong>{request.visit.table.name} {request.nickname} · {request.joinOnly ? t('Yêu cầu tham gia bàn') + ' #' + request.id : formatVnd(request.totalPrice)}</strong> {t("· Đã chờ")} {minutesSince(now, request.createdAt)} {t("phút")}
                        {request.openingGuests && <p className="my-2">#{request.id} · {request.openingGuests} {t('khách')} · {t(request.opening?'Chờ mở bàn':'Bàn đã mở, chờ duyệt riêng')}</p>}
                        {request.joinOnly && <p className="my-2">{t('Đối chiếu mã yêu cầu tại bàn trước khi duyệt quyền xem hóa đơn và gọi món.')}</p>}
                        <ul className="my-2">{request.items.map(item => <li key={item.id}>{item.quantity} × {item.name}{item.note && <small className={item.note.startsWith('DỊ ỨNG:') ? 'd-block text-break alert alert-danger fw-bold p-2 my-1' : 'd-block text-break fw-bold'}>{item.note.replace(/^DỊ ỨNG:/, t('DỊ ỨNG') + ':')}</small>}</li>)}</ul>
                        <div className="d-flex flex-wrap gap-2">
                            <Button disabled={deciding !== null} onClick={() => decideApproval(request, true)}>
                                {t(request.opening?'Duyệt mở bàn và gửi bếp':request.joinOnly?'Duyệt tham gia':'Duyệt và gửi bếp')}
                            </Button>
                            <Button variant="outline-danger" disabled={deciding !== null} onClick={() => decideApproval(request, false)}>
                                {t("Từ chối")}
                            </Button>
                        </div>
                    </div>)}
                </section>
            </Container>;
}
