import {proposal} from '../utils/chatCart';
import DishSuggestions from './DishSuggestions';
import { t, useLocale } from '../locale';
import { useState, useRef, useEffect } from 'react';
import { Button, Form, InputGroup } from 'react-bootstrap';
import axios from 'axios';
import { v4 as uuidv4 } from 'uuid';
import { useCart } from '../context/CartContext';
import { toast } from 'react-toastify';
import './ChatWidget.css';

const ChatWidget = ({embedded=false}) => {
    const locale=useLocale();
    const [suggestions,suggest]=useState(null);
    const [isOpen, setIsOpen] = useState(embedded);
    const [messages, setMessages] = useState([
        { sender: 'bot', text: t('Bạn muốn tìm món hay đặt bàn? Mình có thể gợi ý món theo số người và ngân sách.') }
    ]);
    const chatField = useRef(null);
    const [input, setInput] = useState('');
    const [isTyping, setIsTyping] = useState(false);
    const [sessionId, setSessionId] = useState('');
    const [booking, setBooking] = useState(null);
    const [confirming, setConfirming] = useState(false);
    const [bookingError, setBookingError] = useState('');
    const confirmingRef = useRef(false);

    const [pending,setPending]=useState(null);
    const [checking,setChecking]=useState(false);
    const { cart, addToCart, refreshCatalog } = useCart();
    const cartRef=useRef(cart);
    useEffect(()=>{cartRef.current=cart;},[cart]);
    const messagesEndRef = useRef(null);

    const BOT_AVATAR = "/restaurant.svg";
    const FALLBACK_BOT_AVATAR =
        "data:image/svg+xml;charset=UTF-8," +
        encodeURIComponent(
            `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">` +
                `<circle cx="32" cy="32" r="32" fill="#e11d48"/>` +
                `<rect x="18" y="22" width="28" height="22" rx="7" fill="#ffffff"/>` +
                `<circle cx="26" cy="33" r="3" fill="#e11d48"/>` +
                `<circle cx="38" cy="33" r="3" fill="#e11d48"/>` +
                `<path d="M32 14v8" stroke="#ffffff" stroke-width="3" stroke-linecap="round"/>` +
            `</svg>`
        );

    const handleBotAvatarError = (e) => {
        e.currentTarget.onerror = null;
        e.currentTarget.src = FALLBACK_BOT_AVATAR;
    };

    // Lấy Session ID
    useEffect(() => {
        let id = localStorage.getItem('chatSessionId');
        if (!id) {
            id = uuidv4();
            localStorage.setItem('chatSessionId', id);
        }
        setSessionId(id);
    }, []);

    const catalog=async()=> (await axios.get(import.meta.env.VITE_API_URL+'/api/menu',{timeout:10000})).data;
    const invalid=locale==='vi'?'Vui lòng kiểm tra lại món, giá và số lượng.':'Please check dishes, prices and quantities.';
    const confirmItems=async()=>{
        if(checking||!pending)return;
        setChecking(true);
        try{
            const menu=await catalog();
            const fresh=proposal(pending,menu,cartRef.current);
            if(JSON.stringify(fresh)!==JSON.stringify(pending))return toast.error(invalid);
            refreshCatalog(menu);
            for(const item of fresh){
                const product=menu.find(row=>row.id===item.id);
                for(let n=0;n<item.quantity;n++)addToCart(product);
            }
            toast.success(locale==='vi'?'Đã thêm vào giỏ':'Added to cart');
        }catch{toast.error(invalid);}
        finally{setPending(null);setChecking(false);}
    };

    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    };

    useEffect(() => {
        scrollToBottom();
    }, [messages, isOpen, booking, bookingError]);

    const handleSend = async (e) => {
        e.preventDefault();
        if (!input.trim() || !sessionId || isTyping || confirmingRef.current) return;
        // A new message may correct the proposal. Only show the latest proposal.
        if(checking)return;
        setPending(null);
        setBooking(null);
        setBookingError('');

        const userMsg = input;
        setMessages(prev => [...prev, { sender: 'user', text: userMsg }]);
        setInput('');
        setIsTyping(true);

        try {
            const res = await axios.post(`${import.meta.env.VITE_API_URL}/api/ai/chat`, {
                message: userMsg,
                sessionId,
                branchId: embedded ? new URLSearchParams(window.location.search).get('cn') || undefined : undefined
            });

            let replyText = res.data.reply;
            if (res.data.booking) setBooking({ ...res.data.booking, requestId: uuidv4() });

            if(replyText.includes('ADD_TO_CART')){
                try{
                    const action=JSON.parse(replyText);
                    const rows=action.action==='ADD_TO_CART' && proposal(action.items,await catalog(),cartRef.current);
                    if(rows)setPending(rows);
                    replyText=rows?(locale==='vi'?'Thêm các món sau vào giỏ?':'Add these items to your cart?'):invalid;
                }catch{replyText=invalid;}
            }
            setMessages(prev => [...prev, { sender: 'bot', text: replyText }]);

        } catch (err) {
            const data = err.response?.data;
            const reply = data?.reply || data?.message;
            setMessages(prev => [...prev, {
                sender: 'bot',
                text: typeof reply === 'string' ? reply : t('Không kết nối được với trợ lý AI. Bạn có thể thử lại hoặc dùng biểu mẫu đặt bàn.'),
                showBookingLink: data?.code === 'CHAT_UNAVAILABLE' || !err.response
            }]);
        } finally {
            setIsTyping(false);
        }
    };

    const confirmBooking = async () => {
        if (!booking || confirmingRef.current) return;
        confirmingRef.current = true;
        setConfirming(true);
        setBookingError('');
        try {
            const token = localStorage.getItem('token');
            const { data } = await axios.post(import.meta.env.VITE_API_URL + '/api/reservations', booking, {
                headers: token ? { Authorization: 'Bearer ' + token } : {},
                timeout: 15000
            });
            const { id, status } = data.data;
            const label = { PENDING: t('chờ nhà hàng duyệt'), CONFIRMED: t('đã được duyệt'), REJECTED: t('đã bị từ chối'), COMPLETED: t('đã hoàn tất') };
            setMessages(prev => [...prev, { sender: 'bot', text: t('Yêu cầu đặt bàn #') + id + ' · ' + (label[status] || t('đã tiếp nhận')) + '.' }]);
            setBooking(null);
        } catch (err) {
            setBookingError(t(err.response?.data?.message) || t('Chưa nhận được phản hồi. Bạn có thể xác nhận lại yêu cầu này.'));
        } finally {
            confirmingRef.current = false;
            setConfirming(false);
        }
    };

    return (
        <div className={embedded ? "chat-widget-wrapper culinary-chat" : "chat-widget-wrapper"}>

            {/* --- KHỐI LIÊN HỆ BỔ SUNG (GIỮ NGUYÊN) --- */}
            <div className={`contact-stack ${isOpen ? 'shifted' : ''}`}>
                <a href="https://m.me/thinhkakakaka" target="_blank" rel="noreferrer" className="contact-btn btn-messenger" title="Chat Messenger">
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" aria-hidden="true">
                        <defs>
                            <linearGradient id="messengerGrad" x1="50%" y1="0%" x2="50%" y2="100%">
                                <stop offset="0%" stopColor="#00B2FF" />
                                <stop offset="100%" stopColor="#006AFF" />
                            </linearGradient>
                        </defs>
                        <path fill="url(#messengerGrad)" d="M24 4C12.95 4 4 12.28 4 22.5c0 5.82 2.9 11.01 7.45 14.41V44l6.85-3.76c1.82.5 3.74.76 5.7.76 11.05 0 20-8.28 20-18.5S35.05 4 24 4z" />
                        <path fill="#FFFFFF" d="M26 27.4l-5.1-5.44-9.95 5.44 10.95-11.62 5.22 5.44 9.83-5.44L26 27.4z" />
                    </svg>
                </a>
                <a href="https://zalo.me/0967877911" target="_blank" rel="noreferrer" className="contact-btn btn-zalo" title="Chat Zalo">
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" aria-hidden="true">
                        <rect width="48" height="48" rx="24" fill="#0068FF" />
                        <path fill="#FFFFFF" d="M10.5 14.5h27c1.9 0 3.5 1.6 3.5 3.5v11.5c0 1.9-1.6 3.5-3.5 3.5H19.8l-5.6 3.8c-.7.5-1.7 0-1.7-.9V33h-2c-1.9 0-3.5-1.6-3.5-3.5V18c0-1.9 1.6-3.5 3.5-3.5z" />
                        <text x="24" y="27.2" textAnchor="middle" fill="#0068FF" fontFamily="Arial, Helvetica, sans-serif" fontSize="12" fontWeight="800">Zalo</text>
                    </svg>
                </a>
                <a href="tel:0967877911" className="contact-btn btn-phone" title={t("Gọi ngay")}>
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" width="24" height="24"><path d="M20.01 15.38c-1.23 0-2.42-.2-3.53-.56a.977.977 0 0 0-1.01.24l-1.57 1.97c-2.83-1.49-5.15-3.8-6.62-6.62l1.97-1.57c.23-.24.31-.56.25-.87-.36-1.11-.56-2.3-.56-3.53 0-.54-.45-.99-.99-.99H4.19C3.65 3.46 3 3.93 3 5.46c0 9.71 7.89 17.6 17.6 17.6 1.52 0 1.99-.65 1.99-1.19v-3.81c0-.54-.45-.99-.99-.99z" /></svg>
                </a>
            </div>

            {/* --- CHATBOT WINDOW (GIỮ NGUYÊN) --- */}
            <div className={`chat-window ${isOpen ? 'open' : ''}`}>
                <div className="chat-header">
                    <div className="chat-header-info">
                        <div className="bot-avatar-header">
                            <img src={BOT_AVATAR} alt="Bot" onError={handleBotAvatarError} />
                        </div>
                        <div className="header-text">
                            <strong>{t("Trợ lý Viet Restaurant").replace("Viet Restaurant", embedded ? "Culinary" : "Viet Restaurant")}</strong>
                            <span>{t("AI · Gợi ý món và đặt bàn")}</span>
                        </div>
                    </div>
                    <button aria-label={t("Đóng trợ lý")} className="btn-close-chat" onClick={() => embedded ? window.parent.postMessage("culinary-close",window.location.origin) : setIsOpen(false)}>
                        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                    </button>
                </div>

                {suggestions ? <DishSuggestions initial={suggestions} back={()=>suggest(null)}/> : <>
                <div className="chat-body">
                    {messages.map((msg, index) => (
                        <div key={index} className={`msg-row ${msg.sender}`}>
                            {msg.sender === 'bot' && <img src={BOT_AVATAR} className="bot-avatar-msg" alt="Bot" onError={handleBotAvatarError} />}
                            <div className={`msg-bubble ${msg.sender}`}>
                                {msg.text}
                                {msg.showBookingLink && <div className="mt-2"><a target={embedded ? "_top" : "_self"} href={import.meta.env.CULINARY_LOCAL ? "/dat-ban.html" : "/#booking"} onClick={() => setIsOpen(false)}>{t("Mở biểu mẫu đặt bàn")}</a></div>}
                            </div>
                        </div>
                    ))}

                    {pending&&<div className="quick-prompts">
                        {pending.map(row=><div key={row.id}>{row.quantity} × {row.name} · {(row.quantity*row.price).toLocaleString('vi-VN')} ₫</div>)}
                        <Button type="button" disabled={checking} onClick={confirmItems}>{locale==='vi'?'Thêm vào giỏ':'Add to cart'}</Button>
                        <Button type="button" disabled={checking} onClick={()=>setPending(null)}>{t('Hủy')}</Button>
                    </div>}
                    {messages.length === 1 && !isTyping && <div className="quick-prompts">
                        {[t('Gợi ý món cho 4 người'), t('Món dưới 100.000 đồng'), t('Đặt bàn tối nay')].map((text,index) =>
                            <button type="button" key={text} onClick={() => {
                                if(index===0)return suggest({people:4});
                                if(index===1)return suggest({budget:99999});
                                setInput(text); chatField.current?.focus(); }}>{text}</button>)}
                    </div>}
                    {booking && <div className="msg-row bot">
                        <div className="msg-bubble bot">
                            <strong>{t("Thông tin đặt bàn")}</strong>
                            <div>{booking.name} · {booking.phone}</div>
                            <div>{booking.people} {t("khách")}</div>
                            <div>{new Date(booking.date).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })} {t("(giờ Việt Nam)")}</div>
                            {bookingError && <p className="text-danger my-2" role="alert">{bookingError}</p>}
                            <div className="d-flex flex-wrap gap-2 mt-2">
                                <Button size="sm" onClick={confirmBooking} disabled={confirming}>{confirming ? t('Đang gửi…') : t('Xác nhận đặt bàn')}</Button>
                                <Button size="sm" variant="outline-secondary" disabled={confirming} onClick={() => {
                                    setBooking(null);
                                    setBookingError('');
                                    setMessages(prev => [...prev, { sender: 'bot', text: t('Bạn có thể gửi thông tin đã sửa trong tin nhắn tiếp theo nhé.') }]);
                                }}>{t("Sửa thông tin")}</Button>
                            </div>
                        </div>
                    </div>}
                    {isTyping && (
                        <div className="msg-row bot">
                            <img src={BOT_AVATAR} className="bot-avatar-msg" alt="Bot" onError={handleBotAvatarError} />
                            <div className="msg-bubble bot typing">
                                <span className="dot"></span><span className="dot"></span><span className="dot"></span>
                            </div>
                        </div>
                    )}
                    <div ref={messagesEndRef} />
                </div>

                <div className="chat-footer">
                    <button type="button" className="dish-back" disabled={isTyping||confirming} onClick={()=>suggest({})}>
                        {locale==='vi'?'Gợi ý theo sở thích':'Dish suggestions'}
                    </button>
                    <Form onSubmit={handleSend} className="w-100">
                        <InputGroup className="chat-input-group">
                            <Form.Control ref={chatField} aria-label={t("Tin nhắn")} className="chat-input" placeholder={t("Hỏi món ăn, đặt bàn...")} value={input} onChange={e => setInput(e.target.value)} />
                            <Button aria-label={t("Gửi tin nhắn")} className="btn-send-chat" type="submit" disabled={isTyping || confirming || !sessionId}>
                                <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon></svg>
                            </Button>
                        </InputGroup>
                    </Form>
                </div>
                </>}
            </div>

            {/* NÚT MỞ CHATBOT (GIỮ NGUYÊN) */}
            <button
                aria-label={t("Mở trợ lý đặt bàn")} aria-expanded={isOpen} className={`chat-toggle-btn ${isOpen ? 'hide' : ''}`}
                onClick={() => setIsOpen(true)}
            >
                <svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" viewBox="0 0 24 24" fill="white" stroke="currentColor" strokeWidth="0" strokeLinecap="round" strokeLinejoin="round"><path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z" /></svg>

            </button>
        </div>
    );
};

export default ChatWidget;