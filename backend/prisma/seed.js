const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

async function seed(prisma) {
    console.log('--- SEED DATABASE VIET RESTAURANT ---');

    if (process.env.NODE_ENV === 'production') {
        if (await prisma.user.count() || await prisma.table.count() || await prisma.menu.count()) {
            throw new Error('Demo database already contains data');
        }
    } else {
        await prisma.waitEntry.deleteMany();
        await prisma.staffActivity.deleteMany();
        await prisma.prepBatch.deleteMany();
        await prisma.stockMove.deleteMany();
        await prisma.dishCost.deleteMany();
        await prisma.recipeLine.deleteMany();
        await prisma.supplyLot.deleteMany();
        await prisma.supplier.deleteMany();
        await prisma.ingredient.deleteMany();
        await prisma.tableGuestApproval.deleteMany();
        await prisma.tableServiceRequest.deleteMany();
        await prisma.payment.deleteMany();
        await prisma.cashShift.deleteMany();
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
        await prisma.workShift.deleteMany();
        await prisma.user.deleteMany();
    }

    // 2. TẠO TÀI KHOẢN MẪU
    console.log('2. Tạo tài khoản mẫu...');

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(process.env.DEMO_PASSWORD || '123456', salt);

    await prisma.user.create({
        data: {
            username: 'admin',
            email: 'admin@gmail.com',
            password: hashedPassword,
            role: 'ADMIN'
        }
    });

    await prisma.user.createMany({
        data: [
            { username: 'staff', email: 'staff@gmail.com', password: hashedPassword, role: 'STAFF' },
            { username: 'bep1', email: 'bep@gmail.com', password: hashedPassword, role: 'CHEF' },
            { username: 'thungan1', email: 'thungan@gmail.com', password: hashedPassword, role: 'CASHIER' },
            { username: 'khachhang', email: 'khach@gmail.com', password: hashedPassword, role: 'CUSTOMER' }
        ]
    });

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

    const pho = await prisma.menu.findFirst({where:{name:'Phở Bò Đặc Biệt'}});
    if (pho) {
        for (const [name,unit,stock,minimum,unitCost,amount,variant] of [
            ['Thịt bò','g',5000,800,210,120,'base'], ['Bánh phở','g',7000,1200,18,180,'base'],
            ['Bánh phở','g',7000,1200,18,60,'large'], ['Trứng gà','cái',8,10,3000,1,'egg']
        ]) {
            const ingredient = await prisma.ingredient.upsert({ where:{name}, update:{},
                create:{name,unit,stock,minimum,unitCost,moves:{create:{kind:'IN',delta:stock,unitCost}}} });
            await prisma.recipeLine.create({data:{menuId:pho.id,ingredientId:ingredient.id,amount,variant}});
        }
    }
    console.log(`   - Đã tạo ${allMenuItems.length} món (${foodItems.length} đồ ăn, ${drinkItems.length} đồ uống)`);
    console.log('\n--- SEED HOÀN TẤT ---');
}

async function main() {
    const database = new URL(process.env.DATABASE_URL).pathname.slice(1);
    if (process.env.NODE_ENV === 'production') {
        if (database !== 'restaurant_demo' || process.env.DEMO_INIT !== database ||
            !process.env.DEMO_PASSWORD || Buffer.byteLength(process.env.DEMO_PASSWORD) < 16 ||
            Buffer.byteLength(process.env.DEMO_PASSWORD) > 72) {
            throw new Error('Expected restaurant_demo, DEMO_INIT and a 16-72 byte DEMO_PASSWORD');
        }
    } else if (!database || process.env.CONFIRM_DEMO_RESET !== database) {
        throw new Error('Chỉ đặt CONFIRM_DEMO_RESET bằng tên database demo khi đồng ý xóa và tạo lại dữ liệu.');
    }
    await prisma.$transaction(seed, { timeout: 60000 });
}

main()
    .catch((e) => {
        console.error('Seed error:', e.code || e.name);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });
