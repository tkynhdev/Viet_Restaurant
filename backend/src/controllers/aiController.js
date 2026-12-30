const prisma = require('../db');
const { GoogleGenerativeAI } = require("@google/generative-ai");
const Joi = require('joi');
const { serviceHours, branchIdSchema } = require('../utils/orderValidation');
const { parseChatBooking, vietnamNow } = require('../utils/chatBooking');

// Khởi tạo Gemini
const apiKey = (process.env.GEMINI_CHAT_API_KEY?.trim() || process.env.GEMINI_API_KEY)?.trim();
const genAI = apiKey && !/^(zzz|your_gemini_key_here)$/i.test(apiKey) ? new GoogleGenerativeAI(apiKey) : null;
const unavailableReply = {
    code: 'CHAT_UNAVAILABLE',
    reply: 'Trợ lý AI hiện không khả dụng. Bạn vẫn có thể dùng biểu mẫu để đặt bàn.'
};

// Schema validation cho chat
const chatSchema = Joi.object({
    message: Joi.string().min(1).max(500).required().messages({
        'string.empty': 'Tin nhắn không được rỗng',
        'string.max': 'Tin nhắn quá dài'
    }),
    branchId: branchIdSchema,
    sessionId: Joi.string().uuid().required()
});

async function localChat(req, res) {
    const q = req.body.message.toLowerCase().normalize('NFC');
    const { hoursReply } = serviceHours(req.body.branchId);
    let reply = 'Tôi có thể tra giờ mở cửa, gợi ý món và hướng dẫn đặt bàn. Bạn muốn xem phần nào?';
    if (/dị ứng|allerg/.test(q)) reply = 'Vui lòng báo trực tiếp cho nhân viên về dị ứng trước khi gọi món.';
    else if (/đặt bàn|book|reserve/.test(q)) reply = hoursReply + ' Chọn Đặt bàn trên trang chủ, nhập ngày giờ, số khách và thông tin liên hệ. Chưa có yêu cầu nào được gửi từ tin nhắn này.';
    else if (/giờ|mở cửa|đóng cửa/.test(q)) reply = hoursReply;
    else if (/món|menu|ăn|uống|gợi ý|giá|recommend/.test(q)) {
        try {
            const unavailable = await require('../utils/inventory').soldOut(prisma);
            const dishes = await prisma.menu.findMany({
                where: { isAvailable: true, id: { notIn: [...unavailable] }, category: /uống/.test(q) ? 'DoUong' : 'DoAn' },
                orderBy: [{ price: 'asc' }, { id: 'asc' }], take: 3, select: { name: true, price: true }
            });
            reply = dishes.length ? 'Một số lựa chọn giá thấp đang bán: ' + dishes.map(m => m.name + ' (' + m.price.toLocaleString('vi-VN') + ' ₫)').join(', ') + '.' : 'Chưa tìm thấy món phù hợp đang bán.';
        } catch { return res.status(503).json(unavailableReply); }
    }
    return res.json({ source: 'local', reply: 'Tra cứu nhanh (Gemini tạm ngưng) · ' + reply });
}

exports.chat = async (req, res) => {
    try {
        const { error } = chatSchema.validate(req.body);
        if (error) {
            return res.status(400).json({ message: error.details[0].message });
        }

        const { hours, hoursReply } = serviceHours(req.body.branchId);
        const question = req.body.message.trim().normalize('NFC').toLowerCase();
        if (/^(?:nhà hàng |quán )?(?:mở cửa từ mấy giờ đến mấy giờ|mở cửa mấy giờ|mấy giờ mở cửa|giờ (?:mở cửa|đóng cửa|hoạt động|phục vụ)|đóng cửa mấy giờ|mấy giờ đóng cửa)(?: của (?:quán|nhà hàng))?[?.! ]*$/.test(question)) {
            return res.json({ reply: hoursReply });
        }
        if (/^(?:opening hours|what (?:are your hours|time do you (?:open|close)))[?.! ]*$/.test(question)) {
            return res.json({ reply: 'Opening hours: ' + hours.replace(' và ', ' and ') + ' (Vietnam time).' });
        }
        if (!genAI) return localChat(req, res);

        const { message, sessionId } = req.body;

        if (!sessionId) {
            return res.status(400).json({ reply: "Lỗi: Thiếu sessionId." });
        }

        // --- 1. LẤY HOẶC TẠO PHIÊN CHAT ---
        let session = await prisma.chatSession.findUnique({
            where: { id: sessionId },
        });

        let history = [];
        if (session) {
            history = session.history;
        }

        // --- 2. LẤY KIẾN THỨC NỀN (Được phân loại rõ ràng hơn) ---
        const unavailable = await require('../utils/inventory').soldOut(prisma);
        const allMenus = await prisma.menu.findMany({ where: { isAvailable: true, id:{notIn:[...unavailable]} } });

        // Tách đồ ăn và đồ uống để AI dễ tư vấn upselling
        const foods = allMenus.filter(m => m.category === 'DoAn').map(m => `- ID ${m.id} ${m.name} (${m.price.toLocaleString()}đ)`).join('\n');
        const drinks = allMenus.filter(m => m.category === 'DoUong').map(m => `- ID ${m.id} ${m.name} (${m.price.toLocaleString()}đ)`).join('\n');

        const systemInstruction = `
            BẠN LÀ: "Bếp Trưởng AI" của nhà hàng VIET RESTAURANT.
            TÍNH CÁCH: Thân thiện, nhiệt tình, hay dùng emoji 🍜🍹.

            NHIỆM VỤ:
            1. Trả lời thắc mắc về thực đơn, giá cả, địa chỉ.
            2. **BÁN THÊM (UPSELLING):** Nếu khách gọi đồ ăn, hãy khéo léo gợi ý thêm đồ uống. Nếu gọi đồ uống, gợi ý thêm món ăn nhẹ.
            3. Nếu khách hỏi món không có: Xin lỗi và gợi ý món tương tự đang có trong menu.

            THÔNG TIN NHÀ HÀNG:
            - Địa chỉ: Hutech Khu Công Nghệ Cao, Quận 9, TP.HCM.
            - Giờ mở cửa: ${hours} (giờ Việt Nam). Không nhận đặt bàn trong giờ nghỉ giữa hai ca hoặc vào giờ đóng cửa.

            THỰC ĐƠN HÔM NAY:
            --- ĐỒ ĂN ---
            ${foods}
            --- ĐỒ UỐNG ---
            ${drinks}

            QUY TẮC XỬ LÝ ĐƠN HÀNG (JSON):
            - Nếu khách thể hiện ý định muốn gọi món (ví dụ: "Cho tôi 1 phở", "Lấy 2 trà đá"), hãy trả lời bằng định dạng JSON thuần túy như sau:
            {"action": "ADD_TO_CART", "items": [{"id": 123, "quantity": 1}]}
            
            Dùng ID số thực trong menu, tối đa 12 món khác nhau, mỗi món từ 1 đến 99 phần nguyên. Khách phải xác nhận trước khi thêm.
            QUY TẮC ĐẶT BÀN:
            - Giờ Việt Nam hiện tại là ${vietnamNow()} (UTC+07:00).
            - Chỉ đề xuất đặt bàn khi khách thể hiện ý định đặt và đã cung cấp tên, số điện thoại, số khách, ngày và giờ.
            - Nếu thiếu hoặc mơ hồ, hỏi lại. Tuyệt đối không tự đoán tên, số điện thoại hoặc giờ.
            - Khi đủ dữ liệu, trả về đúng một đối tượng JSON thuần:
            {"action":"BOOK_TABLE","booking":{"name":"...","phone":"...","people":2,"date":"YYYY-MM-DDTHH:mm:ss+07:00"}}
            - Phải để khách xác nhận trên giao diện. Không tuyên bố yêu cầu đã được gửi, đã được duyệt hoặc bàn còn trống.
            - Khi không có hành động đặt bàn hay gọi món, trả lời bằng văn bản bình thường.
        `;

        // --- 3. KHỞI TẠO GEMINI ---
        const model = genAI.getGenerativeModel({
            model: "gemini-3.1-flash-lite",
            systemInstruction: {
                role: "system",
                parts: [{ text: systemInstruction }]
            },
            generationConfig: {
                temperature: 0.3, // Thấp để bám sát thực tế
                maxOutputTokens: 500,
            }
        });


        const chat = model.startChat({ history: history.slice(-10) });

        // --- 4. GỬI TIN NHẮN ---
        const result = await chat.sendMessage(message);
        const response = await result.response;
        let replyText = response.text();

        // --- XỬ LÝ LỖI JSON MARKDOWN (Quan trọng) ---
        // Gemini hay trả về ```json ... ```, ta cần xóa nó đi để Frontend parse được
        if (replyText.includes('```json')) {
            replyText = replyText.replace(/```json/g, '').replace(/```/g, '').trim();
        } else if (replyText.includes('```')) {
            replyText = replyText.replace(/```/g, '').trim();
        }

        // --- 5. CẬP NHẬT LỊCH SỬ ---
        const newHistory = [
            ...history,
            { role: "user", parts: [{ text: message }] },
            { role: "model", parts: [{ text: replyText }] }
        ];

        // Giới hạn lịch sử để tránh lỗi quá tải token (giữ 20 tin gần nhất)
        if (newHistory.length > 20) newHistory.splice(0, newHistory.length - 20);

        await prisma.chatSession.upsert({
            where: { id: sessionId },
            update: { history: newHistory },
            create: { id: sessionId, history: newHistory }
        });

        res.json(parseChatBooking(replyText, req.body.branchId) ?? { reply: replyText });

    } catch (err) {
        console.warn('Chat unavailable:', err.name, err.status ?? '');
        return localChat(req, res);
    }
};
