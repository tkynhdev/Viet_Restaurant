const Joi = require('joi');
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const input = Joi.object({
    rating: Joi.number().integer().min(1).max(5).required(),
    comment: Joi.string().trim().max(500).allow('').default('')
});
const fields = { menuId: true, rating: true, comment: true };

exports.mine = async (req, res) => {
    try {
        res.json(await prisma.review.findMany({ where: { userId: req.user.id }, select: fields }));
    } catch {
        res.status(500).json({ message: 'Không tải được đánh giá.' });
    }
};

exports.save = async (req, res) => {
    const menuId = Number(req.params.menuId);
    const { value, error } = input.validate(req.body);
    if (!Number.isInteger(menuId) || menuId < 1 || menuId > 2147483647 || error) {
        return res.status(400).json({ message: 'Điểm hoặc nội dung đánh giá không hợp lệ.' });
    }
    const userId = req.user.id;
    try {
        const eligible = await prisma.orderItem.findFirst({
            where: { menuId, order: { userId, orderStatus: 'COMPLETED' } }, select: { id: true }
        });
        if (!eligible) return res.status(403).json({ message: 'Bạn cần hoàn tất đơn có món này trước khi đánh giá.' });

        const where = { userId_menuId: { userId, menuId } };
        const review = await prisma.review.upsert({
            where, create: { userId, menuId, ...value }, update: value, select: fields
        }).catch(err => {
            if (err.code !== 'P2002') throw err;
            return prisma.review.update({ where, data: value, select: fields });
        });
        res.json(review);
    } catch {
        res.status(500).json({ message: 'Không lưu được đánh giá.' });
    }
};
