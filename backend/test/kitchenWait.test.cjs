const test = require('node:test');
const assert = require('node:assert/strict');
const { estimate } = require('../src/utils/kitchenWait');
const now = Date.UTC(2026,11,27,12);
const minute = 60000;
const waiting = id => ({id,orderStatus:'CONFIRMED'});
const cooking = (id,elapsed) => ({id,orderStatus:'COOKING',cookingStartedAt:new Date(now-elapsed*minute)});

test('new kitchen uses three parallel places, then queues new orders', () => {
    const wait=estimate([1,2,3,4].map(waiting),[],now);
    assert.equal(wait.fallback,true);
    assert.deepEqual([...wait.remaining.values()],[12,12,12,24]);
    assert.equal(wait.next,24);
});

test('uses the median of valid observations and credits elapsed cooking time', () => {
    const history=[0,5,7,8,9,70,150].map(n=>({
        cookingStartedAt:new Date(now-n*minute), cookingFinishedAt:new Date(now)
    }));
    const wait=estimate([waiting(3),cooking(1,3),cooking(2,2)],history,now,2);
    assert.equal(wait.fallback,false);
    assert.equal(wait.remaining.get(1),5);
    assert.equal(wait.remaining.get(3),13);
    assert.equal(wait.next,14);
});

test('overdue orders remain in the kitchen until staff mark them ready', () => {
    const wait=estimate([cooking(1,30)],[],now,1);
    assert.equal(wait.remaining.get(1),0);
    assert.ok(wait.next>12);
});

test('early seating resets the queue clock, never before the order itself',()=>{
    const {sortQueue}=require('../src/utils/kitchenWait');
    const reservation={date:new Date(now+20*minute)};
    const tableVisit={openedAt:new Date(now-5*minute)};
    const queue=sortQueue([{id:1,reservation,tableVisit,createdAt:new Date(now-86400000)},
        {id:2,reservation,tableVisit,createdAt:new Date(now-minute)},
        {id:3,createdAt:new Date(now-6*minute)}]);
    assert.deepEqual(queue.map(o=>o.id),[3,1,2]);
    assert.deepEqual(queue.map(o=>(now-o.queuedAt)/minute),[6,5,1]);
});

require('node:test').test('Forecast excludes today, includes zero days and rejects sparse receipts', () => {
    const calculate = require('../src/utils/localForecast');
    const check = require('node:assert/strict');
    const row = { revenue: 70000, count: 2, items: { Pho: 2 } };
    const stats = { '2026-12-31': row, '2026-12-30': row, '2026-12-29': row };
    check.ok(calculate(stats, '2026-12-31').message);
    const result = calculate(stats, '2027-01-01');
    check.equal(result.forecast.revenue_tomorrow, 30000);
    check.equal(result.forecast.order_count_tomorrow, 1);
    check.match(result.inventory_advice.details, /6 phần/);
});
