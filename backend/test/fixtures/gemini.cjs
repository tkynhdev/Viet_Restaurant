const { GoogleGenerativeAI } = require('@google/generative-ai');

GoogleGenerativeAI.prototype.getGenerativeModel = function () {
    return {
        async generateContent(prompt) {
            return { response: { text: () => JSON.stringify({
                trend_analysis: prompt,
                forecast: { revenue_tomorrow: 0, order_count_tomorrow: 0, reasoning: 'test' },
                inventory_advice: { action: 'test', details: 'test' }, alert: null
            }) } };
        },
        startChat() {
            return {
                async sendMessage(message) {
                    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
                    const booking = { name: 'Khách CI', phone: '0900000000', people: 3, date: tomorrow + 'T18:00:00+07:00' };
                    if (message === 'Thiếu số điện thoại') delete booking.phone;
                    const data = JSON.stringify({ action: 'BOOK_TABLE', booking });
                    return { response: { text: () => data } };
                }
            };
        }
    };
};
