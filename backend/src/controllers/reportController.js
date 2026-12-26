const files=require('../utils/reportFiles');
const { receiptEvents } = require('../utils/receipts');
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const vietnamDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });

function dateInVietnam(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const date = new Date(value + 'T00:00:00+07:00');
    return Number.isFinite(date.getTime()) && vietnamDate.format(date) === value ? date : null;
}

function reportDates(query) {
    const today = vietnamDate.format(new Date());
    const from = query.from ?? today;
    const to = query.to ?? today;
    const start = dateInVietnam(from);
    const end = dateInVietnam(to);
    if (!start || !end || start > end) return null;
    return { from, to, createdAt: { gte: start, lt: new Date(end.getTime() + 86400000) } };
}

function revenue(range) {
    return prisma.$queryRaw`
        SELECT SUM(amount) AS totalRevenue FROM (${receiptEvents(range)}) receipts`;
}

exports.getRevenueReport = async (req, res) => {
    const range = reportDates(req.query);
    if (!range) return res.status(400).json({ message: 'Khoảng ngày không hợp lệ.' });
    try {
        const { gte, lt } = range.createdAt;
        const days = (lt - gte) / 86400000;
        const hours = days === 1 ? 2 : 24 * Math.ceil(days / 31);
        const previousStart = new Date(gte.getTime() - (lt - gte));
        // Prisma stores timestamps in UTC. Anchor each bucket at midnight in Vietnam.
        const [rows, previous] = await prisma.$transaction([
            prisma.$queryRaw`
                SELECT FLOOR(TIMESTAMPDIFF(HOUR, ${gte}, receivedAt) / ${hours}) AS bucket,
                       paymentMethod, SUM(settled) AS orders, SUM(amount) AS revenue,
                       SUM(estimated) AS estimatedOrders,SUM(settled*demo) AS demoOrders
                FROM (${receiptEvents(range.createdAt)}) receipts
                GROUP BY bucket, paymentMethod`,
            revenue({ gte: previousStart, lt: gte })
        ]);
        const trend = Array.from({ length: Math.ceil(days * 24 / hours) }, (_, index) => ({
            start: new Date(gte.getTime() + index * hours * 3600000), revenue: 0
        }));
        const methods = new Map();
        for (const row of rows) {
            trend[Number(row.bucket)].revenue += Number(row.revenue);
            if (!Number(row.orders)) continue;
            methods.set(row.paymentMethod, (methods.get(row.paymentMethod) || 0) + Number(row.orders));
        }
        const report={
            demoOrders:rows.reduce((sum,row)=>sum+Number(row.demoOrders),0),
            startDate: range.from, endDate: range.to, trend, hours,
            totalRevenue: trend.reduce((sum, point) => sum + point.revenue, 0),
            totalOrders: [...methods.values()].reduce((sum, count) => sum + count, 0),
            previousRevenue: Number(previous[0].totalRevenue ?? 0),
            estimatedOrders: rows.reduce((sum, row) => sum + Number(row.estimatedOrders), 0),
            methods: Object.fromEntries(methods)
        };
        if(req.query.format!==undefined)return await files.send(res,req.query.format,files.revenue(report),'sales-'+range.from+'-'+range.to);
        res.json(report);
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Không tải được báo cáo doanh thu.' });
    }
};

exports.getOverview = async (_req, res) => {
    const { createdAt } = reportDates({});
    try {
        const [orders, reservations, tables, today, freeTables, recentOrders] = await Promise.all([
            prisma.order.count({ where: { OR: [
                { orderStatus: { in: ['PENDING', 'CONFIRMED', 'COOKING'] } },
                { orderStatus: 'COMPLETED', paymentStatus: { not: 'PAID' } },
                { payments: { some: { status: 'REFUND_REQUIRED' } } }
            ] } }),
            prisma.reservation.count({ where: { date: createdAt } }),
            prisma.table.count({ where: { status: 'OCCUPIED' } }),
            revenue(createdAt),
            prisma.table.count({ where: { status: 'EMPTY' } }),
            prisma.order.findMany({
                take: 5, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
                select: { id: true, orderStatus: true, paymentStatus: true, totalPrice: true, createdAt: true }
            })
        ]);
        res.json({ orders, reservations, tables, freeTables, recentOrders, revenue: Number(today[0].totalRevenue ?? 0), date: vietnamDate.format(createdAt.gte) });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Không tải được tổng quan.' });
    }
};

exports.getTopSellingDishes = async (req, res) => {
    const range = reportDates(req.query);
    if (!range) return res.status(400).json({ message: 'Khoảng ngày không hợp lệ.' });
    try {
        const topDishes = await prisma.$queryRaw`
            SELECT i.menuId, SUM(i.quantity) AS sold
            FROM (${receiptEvents(range.createdAt)}) receipts
            JOIN OrderItem i ON i.orderId = receipts.orderId
            WHERE receipts.settled = 1
            GROUP BY i.menuId ORDER BY sold DESC, i.menuId ASC LIMIT 5`;
        const menus = await prisma.menu.findMany({
            where: { id: { in: topDishes.map(item => item.menuId) } }, select: { id: true, name: true, image: true }
        });
        const byId = new Map(menus.map(menu => [menu.id, menu]));
        res.json(topDishes.map(item => ({
            id: item.menuId,
            name: byId.get(item.menuId)?.name ?? 'Món không tồn tại',
            image: byId.get(item.menuId)?.image ?? null,
            totalSold: Number(item.sold)
        })));
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Không tải được báo cáo món bán chạy.' });
    }
};