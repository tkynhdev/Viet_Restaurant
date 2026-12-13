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

function paidOrders(createdAt) {
    return { paymentStatus: 'PAID', orderStatus: { not: 'FAILED' }, createdAt };
}

async function revenue(createdAt) {
    const aggregate = await prisma.order.aggregate({
        where: paidOrders(createdAt), _sum: { totalPrice: true }, _count: { _all: true }
    });
    return { totalRevenue: aggregate._sum.totalPrice ?? 0, totalOrders: aggregate._count._all };
}

exports.getRevenueReport = async (req, res) => {
    const range = reportDates(req.query);
    if (!range) return res.status(400).json({ message: 'Khoảng ngày không hợp lệ.' });
    try {
        res.json({ ...await revenue(range.createdAt), startDate: range.from, endDate: range.to });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Không tải được báo cáo doanh thu.' });
    }
};

exports.getOverview = async (_req, res) => {
    const { createdAt } = reportDates({});
    try {
        const [orders, reservations, tables, today] = await Promise.all([
            prisma.order.count({ where: { OR: [
                { orderStatus: { in: ['PENDING', 'CONFIRMED', 'COOKING'] } },
                { orderStatus: 'COMPLETED', paymentStatus: { not: 'PAID' } },
                { payments: { some: { status: 'REFUND_REQUIRED' } } }
            ] } }),
            prisma.reservation.count({ where: { date: createdAt } }),
            prisma.table.count({ where: { status: 'OCCUPIED' } }),
            revenue(createdAt)
        ]);
        res.json({ orders, reservations, tables, revenue: today.totalRevenue, date: vietnamDate.format(createdAt.gte) });
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Không tải được tổng quan.' });
    }
};

exports.getTopSellingDishes = async (req, res) => {
    const range = reportDates(req.query);
    if (!range) return res.status(400).json({ message: 'Khoảng ngày không hợp lệ.' });
    try {
        const topDishes = await prisma.orderItem.groupBy({
            by: ['menuId'], where: { order: paidOrders(range.createdAt) }, _sum: { quantity: true },
            orderBy: [{ _sum: { quantity: 'desc' } }, { menuId: 'asc' }], take: 5
        });
        const menus = await prisma.menu.findMany({
            where: { id: { in: topDishes.map(item => item.menuId) } }, select: { id: true, name: true }
        });
        const names = new Map(menus.map(menu => [menu.id, menu.name]));
        res.json(topDishes.map(item => ({
            name: names.get(item.menuId) ?? 'Món không tồn tại',
            totalSold: item._sum.quantity ?? 0
        })));
    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Không tải được báo cáo món bán chạy.' });
    }
};