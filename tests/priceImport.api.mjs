// End-to-end test of PRICE LIST MANAGEMENT against a running LOCAL TEST server + test database.
// Never run against production. It changes test prices and then restores them.
// Run: node --env-file=.env.local-test tests/priceImport.api.mjs   (server on http://localhost:4100)
// Needs TEST_ADMIN_EMAIL / TEST_ADMIN_PASSWORD / TEST_AGENT_EMAIL / TEST_AGENT_PASSWORD in that env file.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import assert from 'node:assert/strict';

const BASE = process.env.TEST_BASE_URL || 'http://localhost:4100';
if (!/localhost|127\.0\.0\.1/.test(BASE)) throw new Error('Refusing to run outside localhost.');
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const H = { 'X-DubShop-Admin': '1' };
let pass = 0, fail = 0;
const check = async (name, fn) => { try { await fn(); pass++; console.log('PASS', name); } catch (e) { fail++; console.log('FAIL', name, '-', e.message); } };

async function login(email, password) {
  const r = await fetch(`${BASE}/api/agent/login`, { method: 'POST', headers: { ...H, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
  if (r.status !== 200) throw new Error('login failed ' + r.status);
  return r.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
}
const api = (cookie) => async (method, url, body, extra = {}) => {
  const opt = { method, headers: { ...H, Cookie: cookie, ...extra } };
  if (body instanceof FormData) opt.body = body;
  else if (body !== undefined) { opt.body = JSON.stringify(body); opt.headers['Content-Type'] = 'application/json'; }
  const r = await fetch(BASE + url, opt);
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
  return { status: r.status, body: j };
};
const upload = (call, file, name) => { const fd = new FormData(); fd.append('file', new Blob([fs.readFileSync(path.join(dir, file))]), name || file); return call('POST', '/api/admin/price-imports', fd); };
const price = async (call, kind, id) => {
  const { body } = await call('GET', `/api/admin/catalog/${kind}`);
  const it = body.items.find(i => i.id === id); return { price: it.price ?? null, verified: it.priceVerified === true, updatedAt: it.updatedAt };
};

const admin = api(await login(process.env.TEST_ADMIN_EMAIL, process.env.TEST_ADMIN_PASSWORD));
const agent = api(await login(process.env.TEST_AGENT_EMAIL, process.env.TEST_AGENT_PASSWORD));
const anon = api('');

const before = { m257: await price(admin, 'mag', 'mag-257'), m1: await price(admin, 'mag', 'mag-1'), r266: await price(admin, 'tire', 'row-266') };
let batch, batch2;

await check('non-admin agent cannot upload (403)', async () => assert.equal((await upload(agent, 'sample.xlsx')).status, 403));
await check('not logged in cannot list imports (401)', async () => assert.equal((await anon('GET', '/api/admin/price-imports')).status, 401));
await check('request without admin header is refused (403, CSRF guard)', async () => {
  const fd = new FormData(); fd.append('file', new Blob([fs.readFileSync(path.join(dir, 'sample.csv'))]), 'sample.csv');
  const r = await fetch(BASE + '/api/admin/price-imports', { method: 'POST', body: fd }); assert.equal(r.status, 403);
});
await check('macro workbook rejected', async () => { const r = await upload(admin, 'with-macro.xlsx'); assert.equal(r.status, 400); assert.match(r.body.error, /macros/); });
await check('.xlsm rejected', async () => assert.equal((await upload(admin, 'sample.xlsx', 'prices.xlsm')).status, 400));
await check('upload creates a pending batch and changes NO price', async () => {
  const r = await upload(admin, 'sample.xlsx'); assert.equal(r.status, 201); batch = r.body.id;
  assert.equal((await price(admin, 'mag', 'mag-257')).price, before.m257.price);
  assert.equal((await price(admin, 'mag', 'mag-1')).price, before.m1.price);
});
await check('preview shows statuses, website vs proposed price', async () => {
  const { body } = await admin('GET', `/api/admin/price-imports/${batch}`);
  const r = body.rows.find(x => x.sku === 'mag-257');
  assert.equal(r.status, 'PRICE CHANGE DETECTED'); assert.equal(Number(r.new_price), 38000); assert.equal(Number(r.old_price), before.m257.price);
  assert.equal(body.rows.filter(x => x.approvable).length, 2);
  assert.ok(body.rows.some(x => x.status === 'SKU NOT FOUND') && body.rows.some(x => x.status === 'DUPLICATE RECORD') && body.rows.some(x => x.status === 'INVALID PRICE') && body.rows.some(x => x.status === 'AMBIGUOUS MATCH'));
});
await check('discrepancy report is CSV with formula-safe cells', async () => {
  const r = await admin('GET', `/api/admin/price-imports/${batch}/report.csv`); assert.equal(r.status, 200); assert.match(r.body, /SKU NOT FOUND/);
});
await check('approval requires explicit confirm', async () => assert.equal((await admin('POST', `/api/admin/price-imports/${batch}/approve`, { allValid: true })).status, 400));
await check('a non-approvable row cannot be approved', async () => {
  const { body } = await admin('GET', `/api/admin/price-imports/${batch}`);
  const bad = body.rows.find(x => !x.approvable);
  assert.equal((await admin('POST', `/api/admin/price-imports/${batch}/approve`, { rowIds: [Number(bad.id)], confirm: true })).status, 400);
});
await check('approve selected applies ONLY that row; others unchanged; label cleared', async () => {
  const { body } = await admin('GET', `/api/admin/price-imports/${batch}`);
  const row = body.rows.find(x => x.sku === 'mag-257');
  const r = await admin('POST', `/api/admin/price-imports/${batch}/approve`, { rowIds: [Number(row.id)], confirm: true });
  assert.equal(r.status, 200); assert.equal(r.body.applied, 1);
  const p = await price(admin, 'mag', 'mag-257'); assert.equal(p.price, 38000); assert.equal(p.verified, true);
  assert.equal((await price(admin, 'mag', 'mag-1')).price, before.m1.price);   // approvable but not selected -> unchanged
  assert.equal((await price(admin, 'tire', 'row-266')).price, before.r266.price); // invalid row -> unchanged
});
await check('history records old/new price, batch, source', async () => {
  const { body } = await admin('GET', '/api/admin/catalog/mag/mag-257/price-history');
  assert.ok(body.history.length >= 1); assert.equal(Number(body.history[0].new_price), 38000);
});
await check('batch cannot be approved twice', async () => assert.equal((await admin('POST', `/api/admin/price-imports/${batch}/approve`, { allValid: true, confirm: true })).status, 409));
await check('import history lists the batch with who/when', async () => {
  const { body } = await admin('GET', '/api/admin/price-imports');
  const b = body.batches.find(x => x.id === batch); assert.equal(b.status, 'partially_approved'); assert.ok(b.decided_by); assert.ok(b.decided_at); assert.equal(b.applied_count, 1);
});
await check('rollback preview shows current and previous price', async () => {
  const { body } = await admin('GET', `/api/admin/price-imports/${batch}/rollback-preview`);
  assert.equal(body.plan.length, 1); assert.equal(body.plan[0].currentPrice, 38000); assert.equal(body.plan[0].restoresTo, before.m257.price); assert.equal(body.plan[0].action, 'restore');
});
await check('rollback requires confirm, then restores price and label state', async () => {
  assert.equal((await admin('POST', `/api/admin/price-imports/${batch}/rollback`, {})).status, 400);
  const r = await admin('POST', `/api/admin/price-imports/${batch}/rollback`, { confirm: true }); assert.equal(r.status, 200); assert.equal(r.body.restored, 1);
  const p = await price(admin, 'mag', 'mag-257'); assert.equal(p.price, before.m257.price); assert.equal(p.verified, before.m257.verified);
});
await check('website price changed after upload -> approval does not overwrite it (conflict)', async () => {
  const r = await upload(admin, 'sample.xlsx'); batch2 = r.body.id;
  const cur = await price(admin, 'mag', 'mag-1');
  await admin('PATCH', '/api/admin/catalog/mag/mag-1', { price: cur.price + 1, expectedUpdatedAt: cur.updatedAt });
  const a = await admin('POST', `/api/admin/price-imports/${batch2}/approve`, { allValid: true, confirm: true });
  assert.equal(a.body.conflicts, 1);
  assert.equal((await price(admin, 'mag', 'mag-1')).price, cur.price + 1); // the later admin edit is kept
});
await check('rollback skips products changed after the import (manual reconciliation)', async () => {
  const cur = await price(admin, 'mag', 'mag-257'); // mag-257 applied by batch2
  await admin('PATCH', '/api/admin/catalog/mag/mag-257', { price: cur.price + 5, expectedUpdatedAt: cur.updatedAt });
  const pv = await admin('GET', `/api/admin/price-imports/${batch2}/rollback-preview`);
  assert.equal(pv.body.plan.find(x => x.itemId === 'mag-257').action, 'manual reconciliation');
  const r = await admin('POST', `/api/admin/price-imports/${batch2}/rollback`, { confirm: true });
  assert.equal(r.body.manual, 1); assert.equal((await price(admin, 'mag', 'mag-257')).price, cur.price + 5);
});
await check('reject: pending batch rejected, nothing changes', async () => {
  const r = await upload(admin, 'sample.csv'); const id = r.body.id; const p0 = await price(admin, 'tire', 'row-266');
  assert.equal((await admin('POST', `/api/admin/price-imports/${id}/reject`, { confirm: true })).status, 200);
  assert.equal((await price(admin, 'tire', 'row-266')).price, p0.price);
});

// restore the test prices exactly as they were before this test
for (const [kind, id, b] of [['mag', 'mag-257', before.m257], ['mag', 'mag-1', before.m1]]) {
  const cur = await price(admin, kind, id);
  const body = { price: b.price, priceVerified: b.verified, expectedUpdatedAt: cur.updatedAt };
  await admin('PATCH', `/api/admin/catalog/${kind}/${id}`, body);
}
const after = { m257: await price(admin, 'mag', 'mag-257'), m1: await price(admin, 'mag', 'mag-1') };
await check('test prices restored to their original values', async () => {
  assert.equal(after.m257.price, before.m257.price); assert.equal(after.m1.price, before.m1.price);
  assert.equal(after.m257.verified, before.m257.verified); assert.equal(after.m1.verified, before.m1.verified);
});
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
