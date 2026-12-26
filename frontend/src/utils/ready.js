import { toast } from 'react-toastify';
import { t } from '../locale';
export function showReady({id,table}) {
    toast.success(t('Đơn #') + id + (table ? ' · '+table : '') + ' · ' + t('Sẵn sàng phục vụ'), {toastId:'ready-'+id});
}
