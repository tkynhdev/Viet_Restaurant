const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const { GoogleGenerativeAI } = require("@google/generative-ai");
const { receiptEvents } = require('../utils/receipts');
const businessDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });

// Khởi tạo Gemini (Giống hệt aiController của bạn)
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

exports.getForecast = async (req, res) => {
    // 1. CHUẨN BỊ DỮ LIỆU TỪ DB (30 ngày qua)
    const midnight = new Date(businessDate.format(new Date()) + 'T00:00:00+07:00');
    const day = 86400000;
    const tomorrow = new Date(midnight.getTime() + day);
    const range = { gte: new Date(midnight.getTime() - 29 * day), lt: tomorrow };
    const dailyStats = {};

    try {
        const receipts = await prisma.$queryRaw`SELECT * FROM (${receiptEvents(range)}) receipts`;
        const dates = new Map();
        for (const receipt of receipts) {
            const date = businessDate.format(receipt.receivedAt);
            dailyStats[date] ??= { revenue: 0, count: 0, items: Object.create(null) };
            dailyStats[date].revenue += Number(receipt.amount);
            if (Number(receipt.settled)) {
                dailyStats[date].count++;
                dates.set(receipt.orderId, date);
            }
        }
        const items = await prisma.orderItem.findMany({
            where: { orderId: { in: [...dates.keys()] } },
            select: { orderId: true, quantity: true, menu: { select: { name: true } } }
        });
        for (const item of items) {
            const totals = dailyStats[dates.get(item.orderId)].items;
            totals[item.menu.name] = (totals[item.menu.name] || 0) + item.quantity;
        }

        let dataString = "";
        Object.keys(dailyStats).sort().forEach(date => {
            const d = dailyStats[date];
            const top = Object.entries(d.items).sort(([, a], [, b]) => b - a).slice(0, 2).map(([n, q]) => `${n}(${q})`).join(',');
            dataString += `[${date}]: ${d.revenue}đ. ${d.count} đơn thu đủ. Top: ${top}\n`;
        });

        if (!dataString) return res.json({ message: 'Chưa đủ dữ liệu bán hàng để dự báo.' });

        // 2. CẤU HÌNH AI (Theo phong cách aiController của bạn)
        const systemInstruction = `
            Bạn là Chuyên gia Phân tích Kinh doanh F&B.
            Nhiệm vụ: Dựa vào dữ liệu lịch sử, hãy dự báo doanh thu cho NGÀY MAI (${businessDate.format(tomorrow)}).
            
            YÊU CẦU OUTPUT:
            Chỉ trả về JSON thuần túy (không markdown), theo đúng mẫu sau:
            {
              "trend_analysis": "Nhận xét xu hướng ngắn gọn",
              "forecast": { "revenue_tomorrow": số_nguyên, "order_count_tomorrow": số_nguyên, "reasoning": "Lý do" },
              "inventory_advice": { "action": "Nhập gì", "details": "Chi tiết" },
              "alert": "Cảnh báo hoặc null"
            }
        `;

        // Khởi tạo Model (Dùng gemini-flash-latest như bạn yêu cầu)
        const model = genAI.getGenerativeModel({
            model: "gemini-flash-latest",
            systemInstruction: {
                role: "system",
                parts: [{ text: systemInstruction }]
            },
            generationConfig: {
                temperature: 0.2, // Thấp để phân tích số liệu chính xác
            }
        });

        // 3. GỌI GEMINI
        const prompt = `Dữ liệu 30 ngày qua:\n${dataString}\n\nHãy phân tích và trả về JSON.`;

        const result = await model.generateContent(prompt);
        const response = await result.response;
        let replyText = response.text();

        // 4. XỬ LÝ LỖI JSON MARKDOWN (Giống aiController)
        if (replyText.includes('```json')) {
            replyText = replyText.replace(/```json/g, '').replace(/```/g, '').trim();
        } else if (replyText.includes('```')) {
            replyText = replyText.replace(/```/g, '').trim();
        }

        const jsonResult = JSON.parse(replyText);

        // Trả về kết quả AI
        return res.json(jsonResult);

    } catch (err) {
        console.error('Forecast:', err.message);
        res.json({ message: 'Tạm thời chưa lấy được dự báo. Vui lòng thử lại sau.' });
    }
};
