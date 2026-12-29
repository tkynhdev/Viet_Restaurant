import test from 'node:test';
import assert from 'node:assert/strict';
import {proposal} from '../src/utils/chatCart.js';
const menu=[{id:1,name:'Phở',price:50000,isAvailable:true},{id:2,isAvailable:false}];
test('chat uses real catalog prices, exact IDs and validates the entire cart',()=>{
    const item={id:1,quantity:2,price:1};
    assert.equal(proposal([item],menu,[])[0].price,50000);
    for(const bad of [null,[],[item,item],[{id:2,quantity:1}],[{name:'Phở',quantity:1}],
        ...[0,-1,1.5,'5',100,1e20].map(quantity=>[{id:1,quantity}])])
        assert.equal(proposal(bad,menu,[]),null);
    assert.equal(proposal([item],menu,[{id:1,quantity:98}]),null);
});
