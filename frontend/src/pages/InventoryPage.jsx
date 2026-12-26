import { useEffect, useState } from 'react';
import axios from 'axios';
import { Alert, Button, Container, Form, Modal, Table } from 'react-bootstrap';
import { Plus, Trash2, RefreshCw } from 'lucide-react';
import MyNavbar from '../components/MyNavbar';
import ManagementHeader from '../components/ManagementHeader';
import { useLocale, t } from '../locale';

const base = import.meta.env.VITE_API_URL + '/api/inventory';
const headers = () => ({ Authorization:'Bearer ' + localStorage.getItem('token') });
const number = n => Number(n).toLocaleString('vi-VN',{ maximumFractionDigits:4 });
const money = n => number(Math.round(n)) + ' ₫';
const empty = { ingredients:[], menus:[], moves:[], totals:[], waste:[] };

export default function InventoryPage() {
    const locale = useLocale();
    const tr = (vi,en) => locale === 'vi' ? vi : en;
    const [data,setData] = useState(empty);
    const [tab,setTab] = useState(0);
    const [revision,reload] = useState(0);
    const [movesPage,setMovesPage]=useState(1);
    const [loading,setLoading] = useState(true);
    const [saving,setSaving] = useState(false);
    const [error,setError] = useState('');
    const [query,setQuery] = useState('');
    const [low,setLow] = useState(false);
    const [dialog,open] = useState(null);
    const [lines,setLines] = useState([]);
    const { ingredients, menus, totals, moves, waste } = data;
    const byId = new Map(ingredients.map(i => [i.id,i]));
    const lowCount = ingredients.filter(i => i.stock <= i.minimum).length;
    const tabs = [tr('Nguyên liệu','Ingredients'),tr('Công thức','Recipes'),tr('Lãi gộp','Gross profit'),tr('Lịch sử kho','Stock history')];
    const kinds = { PREP:tr("Xuất sơ chế","Prep input"), IN:tr('Nhập kho','Receive'), OUT:tr('Xuất khác','Other withdrawal'), WASTE:tr('Hao hụt','Waste'), SALE:tr('Đơn hàng','Order'), RETURN:tr('Hoàn kho','Return') };
    const variants = { base:tr('Cơ bản','Base'), large:tr('Thêm khi chọn cỡ lớn','Extra for large'), egg:t('Trứng'), pearls:t('Trân châu') };
    const unit = i => i.unit === 'cái' ? tr('cái','pcs') : i.unit;
    const matches = name => name.toLowerCase().includes(query.trim().toLowerCase());
    const refresh = () => reload(n => n+1);
    useEffect(() => {
        const abort = new AbortController();
        axios.get(base,{headers:headers(), signal:abort.signal,params:{movesPage}}).then(res => setData(res.data))
            .catch(err => { if (!abort.signal.aborted) setError(err.response?.data?.message || 'Không tải được kho.'); })
            .finally(() => { if (!abort.signal.aborted) setLoading(false); });
        return () => abort.abort();
    },[revision,movesPage]);
    const cost = recipe => recipe.reduce((sum,line) => sum + line.amount * (byId.get(line.ingredientId)?.unitCost || 0),0);
    const batchTitle = tr('Sơ chế theo mẻ','Prepare batch');
    const [output,setOutput] = useState(0);
    const [actual,setActual] = useState('');
    const [expected,setExpected] = useState('');
    const [batchId,setBatchId] = useState('');
    const product = byId.get(output);
    const beginBatch = () => {
        setBatchId(crypto.randomUUID());
        setOutput(0); setActual(''); setExpected('');
        setLines([{ingredientId:0,amount:''}]);
        setError(''); open({mode:'batch'});
    };
    function availability(recipe) {
        if (!recipe.some(l=>l.variant==='base')) return '—';
        const amounts = new Map();
        for (const {ingredientId,amount} of recipe) {
            if (!amount || !byId.has(ingredientId)) return '—';
            amounts.set(ingredientId,(amounts.get(ingredientId)||0)+Number(amount));
        }
        const limits = [...amounts].map(([id,qty])=>{
            const {stock,name}=byId.get(id);
            return {name,count:Math.floor(stock/qty)};
        });
        const count = Math.min(...limits.map(i=>i.count));
        return <span className={count?'':'text-danger'}>{number(count)} {tr('phần','servings')}
            <small className="d-block">{tr('Giới hạn bởi','Limited by')} {limits.filter(i=>i.count===count).map(i=>i.name).join(', ')}</small>
        </span>;
    }
    function preview(dish) {
        const groups = [['base',0],...(dish.options.large?[['large',dish.options.large]]:[]),
            ...dish.options.toppings.map(t=>[t.code,t.price])];
        return <div className="table-responsive"><table className="table table-sm align-middle">
            <thead><tr>{[tr('Khẩu phần','Serving'),tr('Giá vốn','Cost'),tr('Lãi gộp','Gross profit'),tr('Theo tồn kho','Stock capacity')].map(h=><th key={h}>{h}</th>)}</tr></thead>
            <tbody>{groups.map(([code,extra])=>{
                const recipe=lines.filter(l=>l.variant==='base'||l.variant===code);
                const ready=recipe.some(l=>l.variant===code)&&recipe.some(l=>l.variant==='base')&&recipe.every(l=>l.amount>0);
                const price=Number(dish.price)+Number(extra);
                const profit=price-cost(recipe);
                return <tr key={code}><td>{code==='large'?tr('Cỡ lớn','Large'):code==='base'?variants.base:variants.base+' + '+variants[code]}</td>
                    {ready?<><td>{money(cost(recipe))}</td><td className={profit<0?'text-danger':''}>{money(profit)} {price>0&&'('+number(Math.round(profit/price*1000)/10)+'%)'}</td>
                    <td>{availability(recipe)}</td></>:<td colSpan={3}>{tr('Thiếu định lượng','Missing quantities')}</td>}</tr>;
            })}</tbody>
        </table></div>;
    }
    const editRecipe = menu => {
        setLines(menu.recipe.map(({ingredientId,variant,amount}) => ({ingredientId,variant,amount})));
        open({ mode:'recipe', item:menu });
    };
    async function save(event) {
        event.preventDefault();
        if (saving) return;
        const form = Object.fromEntries(new FormData(event.currentTarget));
        const { mode,item } = dialog;
        let method = 'POST', url = '/ingredients', body;
        if (mode === 'batch') {
            url='/batches';
            body={id:batchId,inputs:lines,outputId:output,expected:Number(expected),actual:Number(actual)};
        } else if (mode === 'recipe') {
            method = 'PUT';
            url = '/recipes/'+item.id;
            body = lines;
        } else if (mode === 'move') {
            url = '/moves';
            body = { ...form, ingredientId:item.id, amount:Number(form.amount), requestId:dialog.requestId };
        } else {
            body = { ...form, minimum:Number(form.minimum), unitCost:Number(form.unitCost) };
            if (item) { method = 'PUT'; url += '/'+item.id; }
            else body.stock = Number(form.stock);
        }
        setSaving(true);
        setError('');
        try {
            await axios({method,url:base+url,data:body,headers:headers()});
            open(null);
            setLoading(true);
            refresh();
        } catch (err) {
            setError(err.response?.data?.message || 'Không lưu được. Hãy tải lại để kiểm tra.');
        } finally { setSaving(false); }
    }
    const add = tr('Thêm nguyên liệu','Add ingredient');
    const move = tr('Nhập / xuất','Adjust stock');
    const titles = [tr('Nguyên liệu','Ingredient'),tr('Tồn kho','In stock'),tr('Tối thiểu','Minimum'),tr('Giá / đơn vị','Unit cost'),kinds.WASTE,t('Thao tác')];
    const columns = [titles,[t('Tên món'),tr('Định lượng cơ bản','Base recipe'),tr('Giá vốn','Cost'),t('Giá (VNĐ)'),t('Thao tác')],
        [t('Tên món'),tr('Số phần','Servings'),t('Doanh thu'),tr('Giá vốn','Cost'),tabs[2],tr('Biên lãi','Margin')],
        [tr('Thời gian','Time'),titles[0],tr('Loại','Type'),t('Số lượng'),t('Ghi chú')]];
    const rows = [
        ingredients.filter(i => matches(i.name) && (!low || i.stock <= i.minimum)),
        menus.filter(i => matches(i.name)),totals,moves
    ][tab];
    const totalRevenue = totals.reduce((s,r)=>s+r._sum.revenue,0);
    const totalCost = totals.reduce((s,r)=>s+Number(r._sum.cost),0);
    const updateLine = (idx,patch) => setLines(lines.map((l,k)=>k===idx ? {...l,...patch} : l));
    const item = dialog?.item;
    const close = () => {if(!saving){open(null);setError('');}};
    return <>
        <MyNavbar />
        <Container className="management mobile-actions pb-5">
            <ManagementHeader title={t('Kho nguyên liệu')} stats={loading || data === empty ? undefined : [[tabs[0],ingredients.length],[tr('Sắp hết','Low stock'),lowCount],[tr('Giá trị tồn','Stock value'),money(ingredients.reduce((s,i)=>s+i.stock*i.unitCost,0))]]}>
                <Button variant="outline-secondary" onClick={()=>{setLoading(true);setError('');refresh();}} disabled={loading}><RefreshCw size={16}/> {t('Làm mới')}</Button>
                <Button variant="outline-primary" disabled={loading||ingredients.length<2} onClick={beginBatch}>{batchTitle}</Button>
                <Button onClick={()=>open({mode:'ingredient'})} disabled={loading}><Plus size={18}/> {add}</Button>
            </ManagementHeader>
            <div className="d-flex flex-wrap gap-2 mb-3">
                {tabs.map((label,index)=><Button key={index} variant={tab===index?'primary':'outline-secondary'} aria-pressed={tab===index}
                    onClick={()=>{setTab(index);setQuery('');}}>{label}</Button>)}
            </div>
            {error && !dialog && <Alert variant="danger">{t(error)}</Alert>}
            {tab<2 && <div className="d-flex flex-wrap gap-3 align-items-center mb-3">
                <Form.Control type="search" style={{maxWidth:340}} value={query} aria-label={tabs[tab]} placeholder={tr('Tìm theo tên','Search by name')} onChange={e=>setQuery(e.target.value)}/>
                {!tab && <Form.Check id="low" checked={low} onChange={e=>setLow(e.target.checked)} label={tr('Chỉ hiện tồn thấp','Low stock only')}/>}
            </div>}
            {tab===3 && data.batches?.length>0 && <details className="mb-3">
                <summary>{batchTitle} · {tr('30 mẻ gần nhất','Last 30 batches')}</summary>
                {data.batches.map(b=><details className="border rounded p-2 mt-2" key={b.id}>
                    <summary>{byId.get(b.outputId)?.name} · {b.actual}/{b.expected} {byId.get(b.outputId)?.unit} · {money(b.totalCost)} · {new Date(b.createdAt).toLocaleString()}</summary>
                    <small>{b.id} · {tr('Người ghi','Actor')} #{b.actorId} · {tr('Chênh lệch','Variance')} {number(100*(b.actual-b.expected)/b.expected)}%</small>
                    {b.inputs.map(i=><div key={i.ingredientId}>{byId.get(i.ingredientId)?.name} · {i.amount} {byId.get(i.ingredientId)?.unit}</div>)}
                </details>)}
            </details>}
            {tab===0 && <p className="text-secondary">{tr('Hao hụt tính trên tổng lượng nhập, gồm tồn đầu kỳ.','Waste as a share of all receipts including opening stock.')}</p>}
            {tab===1 && <p>{tr('Món chưa có công thức vẫn bán được và chưa tính giá vốn.','Dishes without recipes remain available and are excluded from costing.')}</p>}
            {tab===2 && <div className="border rounded-3 p-3 bg-white mb-3">
                <strong className="fs-4">{tabs[2]} · {money(totalRevenue-totalCost)}</strong>
                <div>{tr('Các món có công thức lúc bán trong đơn đã thu đủ, sau giảm giá. Không gồm đơn hủy, chờ hoàn hoặc chi phí vận hành.','All fully paid items with recipes at sale, after discounts. Excludes cancellations, pending refunds and operating expenses.')}</div>
            </div>}
            {tab===3 && <small>{loading || data === empty ? '—' : (data.movesTotal??moves.length)} {tr("biến động kho","stock movements")}</small>}
            <Table responsive hover className="align-middle bg-white">
                <thead><tr>{columns[tab].map(h=><th key={h}>{h}</th>)}</tr></thead>
                <tbody>
                {loading || !rows.length ? <tr><td colSpan={columns[tab].length} className="text-center py-5">{loading?<span role="status">{tr('Đang tải kho…','Loading inventory…')}</span>:data === empty?'—':tr('Chưa có dữ liệu','No data')}</td></tr> :
                    rows.map(row=>{
                        if(tab===0) {
                            const qty = kind => Math.abs(waste.find(x=>x.ingredientId===row.id && x.kind===kind)?._sum.delta || 0);
                            return <tr key={row.id}><td><strong>{row.name}</strong></td>
                                <td><span className={row.stock<=row.minimum?'badge text-bg-warning':'fw-semibold'}>{number(row.stock)} {unit(row)} {row.stock<=row.minimum && tr('· Tồn thấp','· Low')}</span></td>
                                <td>{number(row.minimum)}</td><td>{number(row.unitCost)} ₫</td>
                                <td>{number(qty('WASTE'))} {unit(row)} · {qty('IN')?number(Math.round(qty('WASTE')*1000/qty('IN'))/10)+'%':'—'}</td>
                                <td><Button size="sm" onClick={()=>open({mode:'move',item:row,requestId:crypto.randomUUID()})}>{move}</Button> <Button size="sm" variant="outline-secondary" onClick={()=>open({mode:'ingredient',item:row})}>{t('Sửa')}</Button></td></tr>;
                        }
                        if(tab===1) {
                            const basic = row.recipe.filter(l=>l.variant==='base');
                            return <tr key={row.id}><td><strong>{row.name}</strong><div>{availability(basic)}</div></td><td><details><summary>{basic.length} {tr('nguyên liệu','ingredients')}</summary>{basic.map(l=>{
                                const i=byId.get(l.ingredientId);
                                return <div key={i.id} className={i.stock<l.amount?'text-danger fw-bold':''}>{i.name} · {l.amount} {unit(i)}</div>;
                            })}{!basic.length && '—'}</details></td><td>{basic.length?money(cost(basic)):'—'}</td><td>{money(row.price)}</td>
                            <td><Button size="sm" variant="outline-primary" onClick={()=>editRecipe(row)}>{tabs[1]}</Button></td></tr>;
                        }
                        if(tab===2) {
                            const {quantity,revenue,cost:spent}=row._sum;
                            return <tr key={row.menuId}><td>{menus.find(m=>m.id===row.menuId)?.name || '#'+row.menuId}</td><td>{quantity}</td>
                                <td>{money(revenue)}</td><td>{money(spent)}</td><td className={revenue<spent?'text-danger':'fw-bold'}>{money(revenue-spent)}</td>
                                <td>{revenue?number(Math.round(1000*(revenue-spent)/revenue)/10)+'%':'—'}</td></tr>;
                        }
                        const i=byId.get(row.ingredientId);
                        return <tr key={row.id}><td>{new Date(row.createdAt).toLocaleString(locale==='vi'?'vi-VN':'en-GB',{timeZone:'Asia/Ho_Chi_Minh'})}</td>
                            <td>{i.name}</td><td>{kinds[row.kind]}</td><td>{row.delta} {unit(i)}</td><td>{row.orderId?'#'+row.orderId:row.note}</td></tr>;
                    })}
                </tbody>
            </Table>
            {tab===3&&<div className="d-flex gap-2 align-items-center justify-content-end">
                <Button variant="outline-secondary" size="sm" aria-label={tr("Trang trước","Previous page")} disabled={loading||movesPage<=1} onClick={()=>{setLoading(true);setMovesPage(p=>p-1);}}>‹</Button>
                <span>{movesPage}/{Math.max(1,Math.ceil((data.movesTotal??0)/60))}</span>
                <Button variant="outline-secondary" size="sm" aria-label={tr("Trang sau","Next page")} disabled={loading||movesPage*60>=(data.movesTotal??0)} onClick={()=>{setLoading(true);setMovesPage(p=>p+1);}}>›</Button>
            </div>}
        </Container>
        <Modal show={!!dialog} onHide={close} size={dialog?.mode==='ingredient'||dialog?.mode==='move'?undefined:'lg'} centered>
            <Form onSubmit={save}>
                <Modal.Header closeButton={!saving}><Modal.Title>{dialog?.mode==='batch'?batchTitle:item?.name || add}</Modal.Title></Modal.Header>
                <Modal.Body className="d-grid gap-3">
                    {error && <Alert variant="danger">{t(error)}</Alert>}
                    {dialog?.mode==='batch' && <>
                        <p className="mb-0">{tr('Chọn một mã kho riêng cho thành phẩm. Khi bán, công thức chỉ dùng thành phẩm này.','Use a separate stock item for the output. Use only that item in the dish recipe.')}</p>
                        <label>{tr('Thành phẩm nhập kho','Output')}
                            <Form.Select required value={output||''} onChange={e=>setOutput(Number(e.target.value))}>
                                <option value="">{tr('Chọn thành phẩm','Select output')}</option>
                                {ingredients.map(i=><option key={i.id} disabled={lines.some(l=>l.ingredientId===i.id)} value={i.id}>{i.name} ({unit(i)})</option>)}
                            </Form.Select>
                        </label>
                        <strong>{tr('Nguyên liệu xuất kho','Inputs')}</strong>
                        {lines.map((line,k)=>{
                            const source=byId.get(line.ingredientId);
                            return <div key={k} className="d-flex flex-wrap gap-2 align-items-center">
                                <Form.Select required style={{flex:'2 1 210px'}} aria-label={titles[0]} value={line.ingredientId||''} onChange={e=>updateLine(k,{ingredientId:Number(e.target.value)})}>
                                    <option value="">{tr('Chọn nguyên liệu','Choose ingredient')}</option>
                                    {ingredients.map(i=><option key={i.id} disabled={i.id===output||lines.some((l,j)=>j!==k&&l.ingredientId===i.id)} value={i.id}>{i.name} · {number(i.stock)} {unit(i)}</option>)}
                                </Form.Select>
                                <Form.Control required aria-label={t('Số lượng')} style={{width:115}} type="number" min="1" max={source?.stock} value={line.amount||''} onChange={e=>updateLine(k,{amount:Number(e.target.value)})}/>
                                {source&&unit(source)}
                                <Button variant="outline-danger" aria-label={t('Xóa')} disabled={lines.length===1} onClick={()=>setLines(lines.filter((_,j)=>j!==k))}><Trash2 size={16}/></Button>
                            </div>;
                        })}
                        <Button variant="outline-secondary" disabled={lines.length>=Math.min(50,ingredients.length-1)} onClick={()=>setLines([...lines,{ingredientId:0,amount:''}])}>+ {add}</Button>
                        <div className="d-flex gap-2">
                            <label>{tr('Dự kiến','Expected')} {product&&unit(product)}<Form.Control type="number" required min="1" max="1000000000" value={expected} onChange={e=>setExpected(e.target.value)}/></label>
                            <label>{tr('Thực thu','Actual yield')} {product&&unit(product)}<Form.Control type="number" required min="1" max="1000000000" value={actual} onChange={e=>setActual(e.target.value)}/></label>
                        </div>
                        <div className="p-3 border rounded bg-light">{tr('Tổng giá vốn','Input cost')} · <strong>{money(cost(lines))}</strong>
                            {actual>0&&expected>0&&product&&<>
                                <div>{tr('Giá vốn mẻ','Batch cost')} · {number(cost(lines)/actual)} ₫/{unit(product)}</div>
                                <div>{tr('Giá bình quân sau nhập','New average')} · {number((product.stock*product.unitCost+cost(lines))/(product.stock+Number(actual)))} ₫/{unit(product)}</div>
                                <div>{Number(actual)>Number(expected)?tr('Vượt dự kiến','Extra yield'):tr('Hao hụt so với dự kiến','Loss vs expected')} · {number(Math.abs(expected-actual))} {unit(product)} ({number(Math.abs(expected-actual)*100/expected)}%)</div>
                            </>}
                        </div>
                        <small>{tr('Lưu sẽ trừ nguyên liệu và nhập lượng thực thu. Không ghi hao hụt lần nữa.','Saving consumes inputs and adds actual output. Do not record the loss twice.')}</small>
                    </>}
                    {dialog?.mode==='ingredient' && <>
                        <label>{titles[0]}<Form.Control required maxLength={100} name="name" defaultValue={item?.name}/></label>
                        {!item && <label>{tr('Đơn vị','Unit')}<Form.Select name="unit">{['g','ml','cái'].map(u=><option key={u} value={u}>{unit({unit:u})}</option>)}</Form.Select></label>}
                        {!item && <label>{tr('Tồn đầu kỳ','Opening stock')}<Form.Control name="stock" required type="number" min="0" defaultValue={0}/></label>}
                        <label>{titles[2]}<Form.Control name="minimum" required type="number" min="0" defaultValue={item?.minimum ?? 0}/></label>
                        <label>{titles[3]} (VND){item && ' / '+unit(item)}<Form.Control name="unitCost" type="number" min="0" max="10000000" step="0.0001" required defaultValue={item?.unitCost}/></label>
                    </>}
                    {dialog?.mode==='move' && <>
                        <label>{move}<Form.Select name="kind">{['IN','OUT','WASTE'].map(k=><option key={k} value={k}>{kinds[k]}</option>)}</Form.Select></label>
                        <label>{t('Số lượng')} ({unit(item)})<Form.Control required name="amount" type="number" min="1"/></label>
                        <label>{t('Ghi chú')}<Form.Control name="note" maxLength={160}/></label>
                    </>}
                    {dialog?.mode==='recipe' && <>
                        {preview(item)}
                        <small>{tr('Nhập lượng cho một phần. Với cỡ lớn và topping, chỉ nhập lượng thêm.','Use quantities per serving. For large portions and toppings enter only the additional amount.')}</small>
                        {lines.map((line,k)=><div key={k} className="d-flex flex-wrap gap-2 border-bottom pb-2">
                            <Form.Select style={{flex:'2 1 175px'}} aria-label={titles[0]} value={line.ingredientId} onChange={e=>updateLine(k,{ingredientId:Number(e.target.value)})}>
                                {ingredients.map(i=><option value={i.id} key={i.id}>{i.name} ({unit(i)})</option>)}
                            </Form.Select>
                            <Form.Select aria-label={columns[3][2]} style={{flex:'1 1 165px'}} value={line.variant} onChange={e=>updateLine(k,{variant:e.target.value})}>
                                {['base',...(item.options.large?['large']:[]),...item.options.toppings.map(x=>x.code)].map(v=><option value={v} key={v}>{variants[v]}</option>)}
                            </Form.Select>
                            <Form.Control style={{width:105}} type="number" min="1" max="1000000" required aria-label={t('Số lượng')} value={line.amount || ''} onChange={e=>updateLine(k,{amount:Number(e.target.value)})}/>
                            <span className="align-self-center text-end" style={{minWidth:90}}>{money(cost([line]))}</span><Button variant="outline-danger" aria-label={t('Xóa')} onClick={()=>setLines(lines.filter((_,i)=>i!==k))}><Trash2 size={17}/></Button>
                        </div>)}
                        {ingredients.length ? <Button variant="outline-secondary" onClick={()=>setLines([...lines,{ingredientId:ingredients[0].id,amount:1,variant:'base'}])}>+ {add}</Button> : <p>{tr('Hãy thêm nguyên liệu trước.','Add ingredients first.')}</p>}
                        {!lines.length && !!item.recipe.length && <Form.Check required id="clear-recipe" label={tr('Xóa công thức và dừng trừ kho cho món này','Remove recipe and stop tracking this dish')}/>}
                    </>}
                </Modal.Body>
                <Modal.Footer><Button variant="light" disabled={saving} onClick={close}>{t('Hủy')}</Button>
                    <Button type="submit" disabled={saving}>{saving?t('Đang lưu…'):dialog?.mode==='batch'?tr('Xuất nguyên liệu và nhập thành phẩm','Consume inputs and receive output'):t('Lưu')}</Button></Modal.Footer>
            </Form>
        </Modal>
    </>;
}
