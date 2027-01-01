import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';

const web = 'https://http--restaurant-web--5x48cdw5xdz5.code.run';
const api = 'https://http--restaurant-api--5x48cdw5xdz5.code.run';
const sha = process.argv[2];
assert.match(sha, /^[0-9a-f]{40}$/);

async function read(url) {
  const res = await fetch(url, { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw Error(url + ' HTTP ' + res.status);
  return res.text();
}

async function check() {
  const versions = await Promise.all([api, web].map(async base => {
    const value = (await read(base + '/version.txt?check=' + Date.now())).trim();
    return /^[0-9a-f]{40}$/.test(value) ? value : 'unknown';
  }));
  console.log('API / Web', ...versions);
  if (!versions.every(v => v === sha)) throw Error('Waiting for ' + sha);
  const [ready, menu, home, qr] = await Promise.all([
    read(api + '/readyz'), read(api + '/api/menu'), read(web + '/'),
    read(web + '/table-order/1/' + '0'.repeat(64))
  ]);
  assert.equal(JSON.parse(ready).ready, true);
  const items = JSON.parse(menu);
  assert.ok(Array.isArray(items) && items.some(item => item.id && item.name));
  assert.match(home, /<html/i);
  assert.match(qr, /id=["']root["']/);
  const script = qr.match(/src="(\/assets\/[^"]+\.js)"/);
  assert.ok(script, 'QR entry bundle missing');
  const bundle = await read(web + script[1]);
  assert.ok(bundle.length > 100 && !/^\s*</.test(bundle), 'Invalid QR bundle');
  console.log('Ready, menu items:', items.length, 'Home and QR shell OK');
}

const deadline = Date.now() + 10 * 60_000;
let consecutive = 0;
while (consecutive < 2) {
  try {
    await check();
    consecutive++;
  } catch (error) {
    consecutive = 0;
    console.log(error.message.slice(0,150));
  }
  if (consecutive === 2) break;
  if (Date.now() > deadline || process.argv.includes('--once')) {
    if (consecutive === 1 && process.argv.includes('--once')) break;
    throw Error('Deployment not verified');
  }
  await wait(15000);
}
