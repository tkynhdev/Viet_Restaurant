const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const { GoogleGenerativeAI } = require("@google/generative-ai");
const { subDays, format } = require('date-fns');

// Khởi tạo Gemini (Giống hệt aiController của bạn)
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

exports.getForecast = async (req, res) => {
    // 1. CHUẨN BỊ DỮ LIỆU TỪ DB (30 ngày qua)
    const today = new Date();
    const thirtyDaysAgo = subDays(today, 30);


    // Dữ liệu dùng để Fallback nếu AI lỗi
    const dailyStats = {};

    try {
        const orders = await prisma.order.findMany({
            where: {
                createdAt: { gte: thirtyDaysAgo },
                paymentStatus: 'PAID' // Chỉ lấy đơn đã trả tiền
            },
            include: { items: { include: { menu: true } } }
        });

        // Tổng hợp dữ liệu thành chuỗi text
        orders.forEach(order => {
            const dateStr = format(order.createdAt, 'yyyy-MM-dd');
            if (!dailyStats[dateStr]) dailyStats[dateStr] = { revenue: 0, count: 0, items: {} };

            dailyStats[dateStr].revenue += order.totalPrice;
            dailyStats[dateStr].count += 1;


            order.items.forEach(item => {
                const n = item.menu ? item.menu.name : 'Món xóa';
                dailyStats[dateStr].items[n] = (dailyStats[dateStr].items[n] || 0) + item.quantity;
            });
        });

        let dataString = "";
        Object.keys(dailyStats).sort().forEach(date => {
            const d = dailyStats[date];
            const top = Object.entries(d.items).sort(([, a], [, b]) => b - a).slice(0, 2).map(([n, q]) => `${n}(${q})`).join(',');
            dataString += `[${date}]: ${d.revenue}đ. Top: ${top}\n`;
        });

        if (!dataString) return res.json({ message: 'Chưa đủ dữ liệu bán hàng để dự báo.' });

        // 2. CẤU HÌNH AI (Theo phong cách aiController của bạn)
        const systemInstruction = `
            Bạn là Chuyên gia Phân tích Kinh doanh F&B.
            Nhiệm vụ: Dựa vào dữ liệu lịch sử, hãy dự báo doanh thu cho NGÀY MAI (${format(today, 'yyyy-MM-dd')}).
            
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
