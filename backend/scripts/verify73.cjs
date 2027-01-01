// Run from backend with TEST_DATABASE_URL pointing to a disposable local schema.
const {spawnSync} = require('node:child_process');
const path = require('node:path');
const url = new URL(process.env.TEST_DATABASE_URL || 'file:///missing');
if (url.protocol !== 'mysql:' || url.hostname !== '127.0.0.1' ||
    url.pathname !== '/restaurant_ci' || url.search || url.hash) {
    throw Error('Set TEST_DATABASE_URL to a disposable local MySQL restaurant_ci schema');
}
require.resolve('playwright-core');
const backend = path.resolve(__dirname,'..');
const frontend = path.resolve(backend,'../frontend');
function run(cwd, ...args) {
    const result = spawnSync(process.execPath,args,{
        cwd, stdio:'inherit', env:{...process.env,DATABASE_URL:url.href}
    });
    if(result.error) throw result.error;
    if(result.status !== 0) process.exit(result.status || 1);
}
run(backend,'node_modules/prisma/build/index.js','migrate','deploy');
for(const [dir,script] of [[frontend,'test'],[frontend,'lint'],[frontend,'build'],[backend,'test'],[backend,process.argv.includes('--sync')?'test:ui75':'test:ui67']]){
    run(dir,process.env.npm_execpath,'run',script);
}
