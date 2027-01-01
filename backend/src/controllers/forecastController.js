const prisma = require('../db');
const { GoogleGenerativeAI } = require("@google/generative-ai");
const { forecastEvents } = require('../utils/receipts');
const businessDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });

const Joi = require('joi');
const apiKey = process.env.GEMINI_FORECAST_API_KEY?.trim() ||
    process.env.GEMINI_CHAT_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim();
const genAI = apiKey && apiKey !== 'zzz' ? new GoogleGenerativeAI(apiKey) : null;
const amount = Joi.number().integer().min(0).required();
const text = Joi.string().trim().max(1500).required();
const forecastSchema = Joi.object({
    trend_analysis: text,
    forecast: Joi.object({ revenue_tomorrow: amount, order_count_tomorrow: amount, reasoning: text }).required(),
    inventory_advice: Joi.object({ action: text, details: text }).required(),
    alert: Joi.string().allow(null, '').max(1500)
}).required();

exports.getForecast = async (req, res) => {
    const includeDemo = req.query.includeDemo === 'true';
    const reply = result => res.json({ ...result, includeDemo });
    let fallback;
    // 1. CHUẨN BỊ DỮ LIỆU TỪ DB (30 ngày qua)
    const midnight = new Date(businessDate.format(new Date()) + 'T00:00:00+07:00');
    const day = 86400000;
    const tomorrow = new Date(midnight.getTime() + day);
    const range = { gte: new Date(midnight.getTime() - 29 * day), lt: tomorrow };
    const dailyStats = {};

    try {
        const receipts = await prisma.$queryRaw(forecastEvents(range, includeDemo));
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

        if (!dataString) return reply({ message: 'Chưa đủ dữ liệu bán hàng để dự báo.' });

        fallback = require('../utils/localForecast')(dailyStats, businessDate.format(midnight));
        if (!genAI) return reply(fallback);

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

        const model = genAI.getGenerativeModel({
            model: "gemini-3.1-flash-lite",
            systemInstruction: {
                role: "system",
                parts: [{ text: systemInstruction }]
            },
            generationConfig: {
                responseMimeType: "application/json",
                temperature: 0.2, // Thấp để phân tích số liệu chính xác
            }
        });

        // 3. GỌI GEMINI
        const prompt = `Dữ liệu 30 ngày qua:\n${dataString}\n\nHãy phân tích và trả về JSON.`;

        const result = await model.generateContent(prompt, { timeout: 25000 });
        const { value, error } = forecastSchema.validate(JSON.parse(result.response.text()), { convert: false });
        if (error) return reply(fallback);
        return reply({ ...value, source: 'gemini' });
    } catch (err) {
        console.warn('Forecast unavailable:', err.name, err.status ?? '');
        if (fallback) return reply(fallback);
        if (err.status === 429) return reply({ message: 'Đã đạt giới hạn Gemini. Vui lòng thử lại sau.' });
        reply({ message: 'Tạm thời chưa lấy được dự báo. Vui lòng thử lại sau.' });
    }
};
