const test=require('node:test');
const assert=require('node:assert/strict');
const {portions,recipe,stock}=require('../prisma/culinary-recipes.cjs');
test('Culinary portions reference priced stock in whole units',()=>{
    assert.equal(Object.keys(portions).length,18);
    for(const key of Object.keys(portions)) {
        const lines=recipe(key);
        assert.ok(lines.some(r=>r.variant==='base'));
        for(const {name,amount,variant} of lines) {
            assert.ok(stock.get(name)?.unitCost>0,name);
            assert.ok(Number.isSafeInteger(amount)&&amount>0);
            if(variant!=='base') assert.equal(key,'peach');
        }
    }
    assert.equal(recipe('pinot')[0].amount,150);
    assert.equal(recipe('chardonnay')[0].amount,150);
    assert.equal(recipe('peach').filter(r=>r.variant==='large').length,5);
});
