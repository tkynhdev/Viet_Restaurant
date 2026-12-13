const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

async function main() {
    console.log('--- SEED DATABASE VIET RESTAURANT ---');

    // 1. XÓA DỮ LIỆU CŨ (theo đúng thứ tự khóa ngoại)
    console.log('1. Xóa dữ liệu cũ...');

    try {
        await prisma.payment.deleteMany();
        await prisma.orderItem.deleteMany();
        await prisma.order.deleteMany();
        await prisma.reservation.deleteMany();
        await prisma.timekeeping.deleteMany();
        await prisma.chatSession.deleteMany();
        await prisma.review.deleteMany();
        await prisma.voucher.deleteMany();
        await prisma.menu.deleteMany();
        await prisma.tableVisit.deleteMany();
        await prisma.table.deleteMany();
        await prisma.user.deleteMany();
        console.log('   - Xóa dữ liệu cũ thành công');
    } catch (e) {
        console.log('   - Lỗi xóa (có thể bỏ qua):', e.message);
    }

    // 2. TẠO TÀI KHOẢN MẪU
    console.log('2. Tạo tài khoản mẫu...');

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash('123456', salt);

    await prisma.user.create({
        data: {
            username: 'admin',
            email: 'admin@gmail.com',
            password: hashedPassword,
            role: 'ADMIN'
        }
    });
    console.log('   - Admin: admin / 123456');

    await prisma.user.createMany({
        data: [
            { username: 'staff', email: 'staff@gmail.com', password: hashedPassword, role: 'STAFF' },
            { username: 'bep1', email: 'bep@gmail.com', password: hashedPassword, role: 'CHEF' },
            { username: 'thungan1', email: 'thungan@gmail.com', password: hashedPassword, role: 'CASHIER' },
            { username: 'khachhang', email: 'khach@gmail.com', password: hashedPassword, role: 'CUSTOMER' }
        ]
    });
    console.log('   - Đã tạo thêm 4 tài khoản test (staff, bep1, thungan1, khachhang / 123456)');

    // 3. TẠO BÀN ĂN
    console.log('3. Tạo bàn ăn...');

    await prisma.table.createMany({
        data: [
            { name: 'Bàn 01', capacity: 2, status: 'EMPTY' },
            { name: 'Bàn 02', capacity: 2, status: 'EMPTY' },
            { name: 'Bàn 03', capacity: 4, status: 'EMPTY' },
            { name: 'Bàn 04', capacity: 4, status: 'EMPTY' },
            { name: 'Bàn 05', capacity: 6, status: 'EMPTY' },
            { name: 'Bàn 06', capacity: 6, status: 'EMPTY' },
            { name: 'Bàn VIP 01', capacity: 8, status: 'EMPTY' },
            { name: 'Bàn VIP 02', capacity: 10, status: 'EMPTY' }
        ]
    });
    console.log('   - Đã tạo 8 bàn ăn (2, 4, 6, 8, 10 chỗ)');

    // 4. TẠO MENU MÓN ĂN (Dùng category 'DoAn' và 'DoUong' đồng bộ với Frontend & AI)
    console.log('4. Tạo menu món ăn...');

    const foodItems = [
        {
            name: 'Gỏi Ngó Sen Tôm Thịt',
            category: 'DoAn',
            price: 85000,
            image: '/uploads/seed/goi-ngo-sen.jpg',
            isAvailable: true,
            model3dUrl: null
        },
        {
            name: 'Chả Giò Hải Sản',
            category: 'DoAn',
            price: 45000,
            image: '/uploads/seed/cha-gio.jpg',
            isAvailable: true,
            model3dUrl: null
        },
        {
            name: 'Salad Rau Củ Tươi',
            category: 'DoAn',
            price: 55000,
            image: '/uploads/seed/salad.jpg',
            isAvailable: true,
            model3dUrl: null
        },
        {
            name: 'Phở Bò Đặc Biệt',
            category: 'DoAn',
            price: 75000,
            image: '/uploads/seed/pho-bo.jpg',
            isAvailable: true,
            model3dUrl: null
        },
        {
            name: 'Bún Bò Huế',
            category: 'DoAn',
            price: 65000,
            image: '/uploads/seed/bun-bo-hue.jpg',
            isAvailable: true,
            model3dUrl: '/models/bun_bo_hue_soup.glb'
        },
        {
            name: 'Cơm Rang Dưa Bò',
            category: 'DoAn',
            price: 55000,
            image: '/uploads/seed/com-rang.jpg',
            isAvailable: true,
            model3dUrl: null
        },
        {
            name: 'Bún Chả Hà Nội',
            category: 'DoAn',
            price: 60000,
            image: '/uploads/seed/bun-cha.jpg',
            isAvailable: true,
            model3dUrl: null
        },
        {
            name: 'Gà Nướng Mật Ong',
            category: 'DoAn',
            price: 165000,
            image: '/uploads/seed/ga-nuong.jpg',
            isAvailable: true,
            model3dUrl: '/models/a_roast_chickenpoultry_meshy.glb'
        },
        {
            name: 'Sashimi Cá Ngừ',
            category: 'DoAn',
            price: 145000,
            image: '/uploads/seed/sashimi-ca-ngu.jpg',
            isAvailable: true,
            model3dUrl: '/models/sashimi_of_bonito.glb'
        },
        {
            name: 'Phở Chay Nấm Hương',
            category: 'DoAn',
            price: 45000,
            image: '/uploads/seed/pho-chay.jpg',
            isAvailable: true,
            model3dUrl: null
        }
    ];

    const drinkItems = [
        {
            name: 'Trà Đá Chanh Mát Lạnh',
            category: 'DoUong',
            price: 10000,
            image: '/uploads/seed/tra-da.jpg',
            isAvailable: true,
            model3dUrl: null
        },
        {
            name: 'Bia Sài Gòn',
            category: 'DoUong',
            price: 20000,
            image: '/uploads/seed/bia-sai-gon.png',
            isAvailable: true,
            model3dUrl: '/models/beer_can.glb'
        },
        {
            name: 'Pepsi Lon',
            category: 'DoUong',
            price: 15000,
            image: '/uploads/seed/pepsi.jpg',
            isAvailable: true,
            model3dUrl: '/models/pepsi_can.glb'
        },
        {
            name: 'Cà Phê Sữa Đá',
            category: 'DoUong',
            price: 25000,
            image: '/uploads/seed/ca-phe-sua-da.jpg',
            isAvailable: true,
            model3dUrl: null
        },
        {
            name: 'Nước Ép Cam Tươi',
            category: 'DoUong',
            price: 30000,
            image: '/uploads/seed/nuoc-ep-cam.jpg',
            isAvailable: true,
            model3dUrl: null
        }
    ];

    const allMenuItems = [...foodItems, ...drinkItems];

    await prisma.menu.createMany({
        data: allMenuItems
    });

    console.log(`   - Đã tạo ${allMenuItems.length} món (${foodItems.length} đồ ăn, ${drinkItems.length} đồ uống)`);
    console.log('\n--- SEED HOÀN TẤT ---');
}

main()
    .catch((e) => {
        console.error('Seed error:', e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
