const { Prisma } = require('@prisma/client');
const { OrderError } = require('./orderValidation');

async function prepare(tx, data, actorId) {
    const {id,inputs,outputId,actual,expected} = data;
    const ids = [...inputs.map(i=>i.ingredientId),outputId];
    if (new Set(ids).size !== ids.length) throw new OrderError(400,'Đầu ra phải khác nguyên liệu đầu vào.');
    const stock = new Map();
    for (const key of ids.sort((a,b)=>a-b)) {
        const [row] = await tx.$queryRaw`SELECT stock,unitCost,name FROM Ingredient WHERE id=${key} FOR UPDATE`;
        if (!row) throw new OrderError(404,'Không tìm thấy nguyên liệu.');
        stock.set(key,row);
    }
    if (await tx.prepBatch.findUnique({where:{id}})) throw new OrderError(409,'Mẻ đã ghi nhận. Hãy tải lại kho.');
    const output = stock.get(outputId);
    if (output.stock+actual>1000000000) throw new OrderError(409,'Vượt giới hạn tồn kho.');
    const note = 'Mẻ '+id+' · '+actual+'/'+expected;
    let totalCost = new Prisma.Decimal(0);
    const moves = [];
    for (const {ingredientId,amount} of inputs) {
        const row = stock.get(ingredientId);
        if (row.stock<amount) throw new OrderError(409,'Không đủ tồn kho: '+row.name);
        totalCost = totalCost.plus(row.unitCost.times(amount));
        moves.push({ingredientId,delta:-amount,unitCost:row.unitCost,actorId,kind:'PREP',note});
    }
    const batchCost = totalCost.div(actual);
    const average = output.unitCost.times(output.stock).plus(totalCost).div(output.stock+actual);
    if (batchCost.gt(10000000)||average.gt(10000000)) throw new OrderError(400,'Giá vốn vượt giới hạn.');
    const batch = await tx.prepBatch.create({data:{id,actorId,outputId,actual,expected,totalCost,inputs}});
    for (const {ingredientId,amount} of inputs) {
        await tx.ingredient.update({where:{id:ingredientId},data:{stock:{decrement:amount}}});
    }
    await tx.ingredient.update({where:{id:outputId},data:{stock:{increment:actual},unitCost:average.toFixed(4)}});
    moves.push({ingredientId:outputId,delta:actual,unitCost:batchCost.toFixed(4),actorId,kind:'IN',note});
    await tx.stockMove.createMany({data:moves});
    return batch;
}
module.exports = prepare;
