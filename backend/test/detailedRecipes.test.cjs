const test = require('node:test');
const assert = require('node:assert/strict');
const {recipe,extras} = require('../prisma/detailed-recipes.cjs');
const {materials,menus} = require('../prisma/demo-catalog.json');
const {choicesFor} = require('../src/utils/qrChoices');
test('demo portions cover all QR options and reference valid stock units',()=>{
    const stock=new Map([...materials,...extras].map(i=>[i.name,i]));
    assert.equal(stock.size,83);
    assert.equal(menus.length,25);
    for(const menu of menus) {
        const lines=recipe(menu);
        const opts=choicesFor(menu);
        const variants=['base',...(opts.large?['large']:[]),...opts.toppings.map(t=>t.code)];
        assert.deepEqual(new Set(lines.map(r=>r[1])),new Set(variants));
        assert.equal(new Set(lines.map(([n,v])=>n+':'+v)).size,lines.length);
        for(const [name,,amount] of lines){
            assert.ok(Number.isInteger(amount)&&amount>0);
            assert.ok(stock.get(name)?.stock>=amount,name);
        }
    }
});
