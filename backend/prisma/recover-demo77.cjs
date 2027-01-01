// Operator-only one-time recovery on the Northflank demo. No HTTP reset route.
const { PrismaClient } = require('@prisma/client');

async function recover(db, hash) {
    if (!/^\$2[ab]\$12\$[./A-Za-z0-9]{53}$/.test(hash)) throw Error('Invalid bcrypt input');
    return db.$transaction(async tx => {
        const [account] = await tx.$queryRaw`SELECT id, username, role, firebaseUid FROM User WHERE id=5 FOR UPDATE`;
        if (account?.username !== 'khachhang' || account.role !== 'CUSTOMER' || account.firebaseUid)
            throw Error('Demo identity mismatch');
        const marker = {action:'DEMO_RECOVERY_77',entityId:account.id};
        if (await tx.staffActivity.findFirst({where:marker})) return false;
        const admin = await tx.user.findFirstOrThrow({where:{username:'admin',role:'ADMIN',isActive:true}});
        await tx.user.update({where:{id:account.id},data:{password:hash,sessionVersion:{increment:1}}});
        await tx.staffActivity.create({data:{...marker,actorId:admin.id,username:admin.username,
            role:admin.role,details:{source:'Northflank operator, release 77'}}});
        return true;
    });
}

if (require.main === module && process.env.DEMO77_BCRYPT) {
    const db = new PrismaClient();
    recover(db,process.env.DEMO77_BCRYPT)
        .then(changed => console.log(changed ? 'Demo recovery completed' : 'Already recovered'))
        .catch(() => console.error('Demo recovery skipped, verify account and configuration'))
        .finally(() => db.$disconnect());
}
module.exports = recover;
