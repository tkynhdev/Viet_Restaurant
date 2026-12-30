// Use complete Vietnam calendar days only. Include days without receipts as zeros.
module.exports = function localForecast(stats, today) {
    const days = Array.from({ length: 14 }, (_, index) => {
        const key = new Date(Date.parse(today + 'T00:00:00Z') - (index + 1) * 86400000).toISOString().slice(0, 10);
        return stats[key] || { revenue: 0, count: 0, items: {} };
    });
    const week = days.slice(0, 7);
    const sum = (rows, key) => rows.reduce((n, row) => n + row[key], 0);
    if (week.filter(row => row.revenue > 0).length < 3) {
        return { message: 'Gemini chưa khả dụng. Cần ít nhất 3 ngày có doanh thu trong 7 ngày đã qua để tính trung bình.' };
    }
    const revenue = sum(week, 'revenue');
    const previous = sum(days.slice(7), 'revenue');
    const delta = revenue - previous;
    const totals = new Map();
    for (const row of week) {
        for (const [name, qty] of Object.entries(row.items)) totals.set(name, (totals.get(name) || 0) + qty);
    }
    const best = [...totals].sort((a, b) => b[1] - a[1])[0];
    return {
        source: 'moving_average',
        trend_analysis: 'Thống kê 7 ngày đã qua so với 7 ngày trước đó: ' +
            (delta ? (delta > 0 ? 'tăng ' : 'giảm ') + Math.abs(delta).toLocaleString('vi-VN') + ' ₫.' : 'không đổi.'),
        forecast: {
            revenue_tomorrow: Math.round(revenue / 7),
            order_count_tomorrow: Math.round(sum(week, 'count') / 7),
            reasoning: 'Trung bình 7 ngày trọn vẹn gần nhất, tính cả ngày không có doanh thu. Chỉ tính đơn đã thu đủ cho số đơn.'
        },
        inventory_advice: {
            action: 'Kiểm tra nguyên liệu trước ca',
            details: best ? best[0] + ' bán nhiều nhất trong các đơn thu đủ tuần qua (' + best[1] + ' phần).' : 'Chưa có đơn thu đủ để xếp hạng món.'
        },
        alert: 'Gemini chưa khả dụng. Ước tính thống kê chưa xét ngày lễ hoặc sự kiện.'
    };
};
