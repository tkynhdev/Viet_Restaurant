// Test child only: terminate after the SQL insert but before transaction commit.
const assert=require('node:assert/strict');
const url=new URL(process.env.DATABASE_URL);
assert.equal(process.env.NODE_ENV,'test');
assert.match(url.pathname,/^\/(restaurant_ci|phase4_test_[a-f0-9]{32})$/);
assert.equal(process.env.DATABASE_URL,process.env.TEST_DATABASE_URL);
const db=require('../../src/db');
db.$use(async (params,next)=>{
    const result=await next(params);
    if(params.runInTransaction && params.model==='Payment' && params.action==='create' &&
       params.args.data.status==='TABLE_RECEIPT') process.exit(58);
    return result;
});
