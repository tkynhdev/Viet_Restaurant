const recordActivity = require('../utils/recordActivity');
const { soldOut } = require('../utils/inventory');
const fs = require('fs');
const path = require('path');
const Joi = require('joi');
const { cloudinary, isCloudinaryConfigured } = require('../../config/cloudinary');

const prisma = require('../db');
const uploadsDir = path.join(__dirname, '../../uploads');

// Validate dữ liệu đầu vào (Cập nhật thêm model3dUrl)
const menuSchema = Joi.object({
    name: Joi.string().required().messages({ 'string.empty': 'Tên món không được để trống' }),
    price: Joi.number().integer().min(0).max(2147483647).required().messages({ 'number.min': 'Giá phải lớn hơn 0' }),
    category: Joi.string().required(),
    isAvailable: Joi.alternatives().try(Joi.boolean(), Joi.string()).optional(),
    model3dUrl: Joi.string().allow('', null).optional()
});

const resolveImageUrl = (req, imagePath) => {
    if (!imagePath) return null;
    if (imagePath.startsWith('http://') || imagePath.startsWith('https://')) {
        return imagePath;
    }
    const origin = process.env.PUBLIC_API_URL?.replace(/\/$/,'') || ((process.env.NODE_ENV==='production'?'https':req.protocol)+'://'+req.get('host'));
    return origin + (imagePath.startsWith('/')?'':'/')+imagePath;
};

const extractUploadedPath = (file) => {
    if (!file) return null;
    if (isCloudinaryConfigured) {
        return file.path; // Cloudinary full URL
    }
    return `/uploads/${file.filename}`;
};

const cleanupImage = async (imagePath) => {
    if (!imagePath) return;
    if (isCloudinaryConfigured && imagePath.includes('res.cloudinary.com')) {
        try {
            const publicId = imagePath.split('/').pop().split('.')[0];
            await cloudinary.uploader.destroy(`viet-restaurant/${publicId}`);
        } catch (err) {
            console.log('Failed to delete old image from Cloudinary:', err.message);
        }
    } else if (imagePath.startsWith('/uploads/')) {
        const localFile = path.join(uploadsDir, path.basename(imagePath));
        fs.unlink(localFile, () => {});
    }
};

// 1. Lấy danh sách món
exports.getAllMenus = async (req, res) => {
    try {
        const menus = await prisma.menu.findMany({
            orderBy: { id: 'desc' }
        });

        const ratings = await prisma.review.groupBy({ by: ['menuId'], _avg: { rating: true }, _count: { rating: true } });
        const byMenu = new Map(ratings.map(row => [row.menuId, row]));
        const unavailable = await soldOut(prisma);
        const menusWithImage = menus.map(item => ({
            ...item,
            enabled: item.isAvailable,
            outOfStock: unavailable.has(item.id),
            isAvailable: item.isAvailable && !unavailable.has(item.id),
            imageUrl: resolveImageUrl(req, item.image),
            ratingAverage: byMenu.get(item.id)?._avg.rating ?? null,
            ratingCount: byMenu.get(item.id)?._count.rating ?? 0
        }));

        res.json(menusWithImage);
    } catch (err) {
        res.status(500).json({ message: 'Lỗi server' });
    }
};

// 2. Thêm món mới (Có model3dUrl)
exports.createMenu = async (req, res) => {
    try {
        const { error } = menuSchema.validate(req.body);
        if (error) {
            if (req.file) {
                await cleanupImage(extractUploadedPath(req.file));
            }
            return res.status(400).json({ message: error.details[0].message });
        }

        const { name, price, category, isAvailable, model3dUrl } = req.body;
        const imagePath = extractUploadedPath(req.file);

        const newMenu = await prisma.$transaction(async tx=>{
            const created=await tx.menu.create({
                data: {
                    name,
                    price: parseFloat(price),
                    category,
                    isAvailable: isAvailable === undefined ? true : (isAvailable === 'true' || isAvailable === true),
                    image: imagePath,
                    model3dUrl: model3dUrl || null
                }
            });
            await recordActivity(tx,req.user,'MENU_CREATE',created.id,{name:created.name,price:created.price});
            return created;
        });

        res.status(201).json({
            message: 'Thêm món thành công',
            data: { ...newMenu, imageUrl: resolveImageUrl(req, newMenu.image) }
        });

    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Lỗi khi tạo món' });
    }
};

// 3. Sửa món (Có model3dUrl)
exports.updateAvailability = async (req, res) => {
    const id = Number(req.params.id);
    const { isAvailable } = req.body;
    if (!Number.isInteger(id) || id < 1 || id > 2147483647 || typeof isAvailable !== 'boolean') {
        return res.status(400).json({ message: 'Mã món hoặc trạng thái bán không hợp lệ.' });
    }
    try {
        const menu = await prisma.$transaction(async tx=>{
            const result=await tx.menu.update({where:{id},data:{isAvailable},select:{id:true,isAvailable:true}});
            await recordActivity(tx,req.user,'MENU_AVAILABLE',id,{available:isAvailable});
            return result;
        });
        res.json(menu);
    } catch (err) {
        if (err.code === 'P2025') return res.status(404).json({ message: 'Không tìm thấy món ăn.' });
        console.error(err);
        res.status(500).json({ message: 'Không thể cập nhật trạng thái món ăn.' });
    }
};

exports.updateMenu = async (req, res) => {
    try {
        const { id } = req.params;
        const { error } = menuSchema.validate(req.body);
        if (error) {
            if (req.file) {
                await cleanupImage(extractUploadedPath(req.file));
            }
            return res.status(400).json({ message: error.details[0].message });
        }

        const { name, price, category, isAvailable, model3dUrl } = req.body;
        const existingMenu = await prisma.menu.findUnique({ where: { id: parseInt(id) } });
        if (!existingMenu) return res.status(404).json({ message: 'Món không tồn tại' });

        let imagePath = existingMenu.image;
        if (req.file) {
            imagePath = extractUploadedPath(req.file);

        }

        const updatedMenu = await prisma.$transaction(async tx=>{
            const [prior]=await tx.$queryRaw`SELECT price FROM Menu WHERE id=${existingMenu.id} FOR UPDATE`;
            const result = await tx.menu.update({
                where: { id: parseInt(id) },
                data: {
                    name,
                    price: parseFloat(price),
                    category,
                    isAvailable: isAvailable === 'true' || isAvailable === true,
                    image: imagePath,
                    model3dUrl: model3dUrl || null
                }
            });
            await recordActivity(tx,req.user,prior.price===result.price?'MENU_EDIT':'MENU_PRICE',result.id,
                {name:result.name,oldPrice:prior.price,price:result.price});
            return result;
        });

        if (req.file && existingMenu.image!==imagePath) await cleanupImage(existingMenu.image);
        res.json({
            message: 'Cập nhật thành công',
            data: { ...updatedMenu, imageUrl: resolveImageUrl(req, updatedMenu.image) }
        });

    } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Lỗi server' });
    }
};

// 4. Xóa món
exports.deleteMenu = async (req, res) => {
    try {
        const { id } = req.params;
        const menu = await prisma.menu.findUnique({ where: { id: parseInt(id) } });

        if (!menu) return res.status(404).json({ message: 'Món không tồn tại' });

        await prisma.$transaction(async tx=>{
            const deleted=await tx.menu.delete({where:{id:menu.id}});
            await recordActivity(tx,req.user,'MENU_DELETE',deleted.id,{name:deleted.name,price:deleted.price});
        });
        await cleanupImage(menu.image);

        res.json({ message: 'Xóa món thành công' });
    } catch (err) {
        res.status(500).json({ message: 'Không thể xóa món này (có thể do đã có đơn hàng liên quan)' });
    }
};
