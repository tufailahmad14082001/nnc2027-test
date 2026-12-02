// Run from the project folder:  node --no-warnings tests/local-test.mjs   (Node 22+)
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const root = process.cwd().split(String.fromCharCode(92)).join('/') + '/';
const db = new DatabaseSync(':memory:'); db.exec(fs.readFileSync(root + 'schema.sql', 'utf8'));
const mk = (sql, args = []) => ({
  bind: (...a) => mk(sql, a),
  run: async () => { const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
  first: async () => db.prepare(sql).get(...args) ?? null,
  all: async () => ({ results: db.prepare(sql).all(...args) }),
});
const DB = { prepare: sql => mk(sql), batch: async st => { db.exec('BEGIN'); try { for (const s of st) await s.run(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } } };
const env = { DB, ADMIN_KEY: 'adminsecretadminsecret', GATE_KEY: 'gatesecretgatesecret', EARLY_BIRD_END: '2027-01-15T23:59:59+05:00' };
const I = p => import(pathToFileURL(root + p).href);
const reg = await I('functions/api/register.js'), imp = await I('functions/api/admin/import.js'), dec = await I('functions/api/admin/decide.js'),
  scan = await I('functions/api/scan.js'), exp = await I('functions/api/admin/export.js'), lst = await I('functions/api/admin/list.js'), sta = await I('functions/api/status.js');
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : (fail++, console.log('FAIL:', m)); };
const rq = (body, h = {}, method = 'POST') => new Request('http://x/', { method, headers: { 'content-type': 'application/json', 'cf-connecting-ip': h.ip || '1.1.1.1', ...h }, body: method === 'GET' ? undefined : JSON.stringify(body) });
let n = 0;
const base = o => ({ name: 'Ayesha Bibi', father: 'Ali', gender: 'Female', cnic: '', mobile: '0300' + String(1000000 + (++n)), email: 'a@b.pk', province: 'KP', city: 'Peshawar', institution: 'KMU', designation: '', pnc: '', category: 'Student', method: 'Easypaisa', txn_id: 'T' + (59096780000 + n), consent: true, ...o });
const R = async (o, ip) => { const r = await reg.onRequestPost({ request: rq(base(o), { ip: ip || '9.9.9.' + n }), env }); return [r.status, await r.json()]; };
const A = { 'x-admin-key': env.ADMIN_KEY };
const IMP = async csv => (await imp.onRequestPost({ request: rq({ csv }, A), env })).json();
const row = code => db.prepare('SELECT * FROM registrations WHERE code=?').get(code);

// register basics
let [s, a] = await R({ txn_id: 'ABC12345678', mobile: '03001111111' }); ok(s === 200 && a.fee === 300, 'register student early'); const A1 = a.code;
[s] = await R({ txn_id: 'abc-123 45678', mobile: '03002222222' }); ok(s === 409, 'dup txn (normalised)');
[s, a] = await R({ txn_id: 'ZZZ99999999', mobile: '+92 300 1111111' }); ok(s === 409, 'dup mobile via +92: ' + s);
[s] = await R({ txn_id: 'ZZZ99999998', mobile: '00923001111112' }); ok(s === 200, '0092 mobile accepted: ' + s);
[s] = await R({ consent: 'false' }); ok(s === 400, 'consent string rejected');
[s] = await R({ email: 'a@b.c' }); ok(s === 400, 'weak email rejected');
const big = await reg.onRequestPost({ request: new Request('http://x/', { method: 'POST', body: JSON.stringify({ x: 'a'.repeat(25000) }) }), env }); ok(big.status === 413, 'oversize body without content-length');

// import: cross-payment bug (2 lines, no blank line): ID of A + fee of B must NOT approve
[s, a] = await R({ txn_id: 'XFER00000001', mobile: '03011000001', category: 'Student' }); const X = a.code;           // fee 300
let r = await IMP('XFER00000001 Someone Else Rs 500\nOTHER0000009 Bob Rs 300');
ok(r.approved.length === 0, 'cross-line mix must not approve: ' + JSON.stringify(r.approved));
// substring inside longer number must not match
r = await IMP('Txn 9XFER000000019 Rs 300 from Z');
ok(r.approved.length === 0, 'substring ID must not match');
// exact line match
r = await IMP('Txn XFER00000001 Rs 300 from Ayesha Bibi\nOther line');
ok(r.approved.length === 1 && r.approved[0].nameSeen === true, 'exact match + name seen: ' + JSON.stringify(r));
ok(row(X).status === 'approved' && row(X).qr_token.length === 24, 'approved with token');
// same line cannot approve a second person
[s, a] = await R({ txn_id: 'XFER00000001', mobile: '03011000002' }); ok(s === 409, 'txn reuse blocked while approved');
// sender-not-seen flag
[s, a] = await R({ txn_id: 'NAMECHK00001', mobile: '03011000003', name: 'Fatima Noor' });
r = await IMP('NAMECHK00001 Rs 300 from Zainab Gul'); ok(r.approved.length === 1 && r.approved[0].nameSeen === false, 'name-not-seen flagged');
// block mode with blank lines
[s, a] = await R({ txn_id: 'BLOCK0000001', mobile: '03011000004', category: 'Staff Nurse' }); // 500
r = await IMP('Transaction ID\nBLOCK0000001\nAmount Rs 500\n\nTransaction ID\nBLOCK0000002\nAmount Rs 300');
ok(r.approved.length === 1, 'block mode matches ID+fee in same block');
// block mode must not combine blocks
[s, a] = await R({ txn_id: 'BLOCK0000003', mobile: '03011000005', category: 'Staff Nurse' });
r = await IMP('ID BLOCK0000003\n\nAmount Rs 500'); ok(r.approved.length === 0, 'ID and fee in different blocks not combined');
// short ID never auto-matches
[s, a] = await R({ txn_id: 'SHORT12', mobile: '03011000006' }); r = await IMP('SHORT12 Rs 300'); ok(r.approved.length === 0, 'short id not auto matched');

// early-bird grace
const late = { ...env, EARLY_BIRD_END: new Date(Date.now() - 3600e3).toISOString() };
const rl = await reg.onRequestPost({ request: rq(base({ txn_id: 'GRACE0000001', mobile: '03011000007' }), { ip: '5.5.5.5' }), env: late });
const ra = await rl.json(); ok(ra.fee === 500 && ra.period === 'Regular', 'regular fee after deadline');
r = await (await imp.onRequestPost({ request: rq({ csv: 'GRACE0000001 Rs 300 paid before deadline' }, A), env: late })).json();
ok(r.approved.length === 1, 'early fee accepted within grace window');
const rb = await reg.onRequestPost({ request: rq(base({ mobile: '03011000008' }), { ip: '5.5.5.6' }), env: { ...env, EARLY_BIRD_END: '' } });
ok(rb.status === 503, 'bad EARLY_BIRD_END fails loudly');

// scale: 300 pending approved in one import (batched)
let csv = []; for (let i = 0; i < 300; i++) { const t = 'BULK' + String(10000000 + i); await R({ txn_id: t, mobile: '0322' + String(1000000 + i) }, '8.8.' + (i % 200) + '.1'); csv.push(`${t} Rs 300 from person ${i}`); }
const t0 = Date.now(); r = await IMP(csv.join('\n')); ok(r.approved.length === 300, 'bulk 300 approved: ' + r.approved.length); console.log('bulk import ms', Date.now() - t0);

// decide
let q = await dec.onRequestPost({ request: rq({ action: 'approve', id: 'nope' }, A), env }); ok(q.status === 404, 'approve unknown -> 404');
q = await dec.onRequestPost({ request: rq({ action: 'approve', id: 5 }, A), env }); ok(q.status === 400, 'bad id');
[s, a] = await R({ txn_id: 'MANUAL000001', mobile: '03033000001' }); const M = row(a.code);
q = await dec.onRequestPost({ request: rq({ action: 'approve', id: M.id }, A), env }); ok(q.status === 200 && row(a.code).status === 'approved', 'manual approve');
// scan
const tok = row(a.code).qr_token; const G = { 'x-admin-key': env.GATE_KEY };
const S = async (t, h = G) => (await scan.onRequestPost({ request: rq({ token: t }, h), env })).json();
ok((await S(tok)).result === 'ok', 'scan first ok'); ok((await S(tok)).result === 'used', 'scan second used');
// rejected-after-approval unused token => invalid
[s, a] = await R({ txn_id: 'MANUAL000002', mobile: '03033000002' }); const M2 = row(a.code);
await dec.onRequestPost({ request: rq({ action: 'approve', id: M2.id }, A), env });
const tok2 = row(a.code).qr_token;
await dec.onRequestPost({ request: rq({ action: 'reject', id: M2.id, note: 'x' }, A), env });
ok((await S(tok2)).result === 'invalid', 'rejected token invalid at gate');
// reject of used pass refused
q = await dec.onRequestPost({ request: rq({ action: 'reject', id: M.id }, A), env }); ok(q.status === 409, 'cannot reject used pass');
// re-approve a rejected row whose mobile/txn was re-registered -> 409 not 500
await R({ txn_id: 'MANUAL000002', mobile: base({}).mobile }, '7.7.7.7');
[s, a] = await R({ txn_id: 'MANUAL000003', mobile: '03033000003' }); const M3 = row(a.code);
await dec.onRequestPost({ request: rq({ action: 'reject', id: M3.id }, A), env });
await R({ txn_id: 'MANUAL000003', mobile: '03033000003' }, '7.7.7.8');
q = await dec.onRequestPost({ request: rq({ action: 'approve', id: M3.id }, A), env }); ok(q.status === 409, 're-approve conflict gives 409: ' + q.status);

// wrong-key brute force limiting
let last = 0; for (let i = 0; i < 25; i++) last = (await scan.onRequestPost({ request: rq({ token: 'x' }, { 'x-admin-key': 'bad' + i, ip: '6.6.6.6' }), env })).status;
ok(last === 429, 'wrong gate keys rate limited: ' + last);
last = 0; for (let i = 0; i < 25; i++) last = (await lst.onRequestGet({ request: rq(null, { 'x-admin-key': 'bad' + i, ip: '6.6.6.7' }, 'GET'), env })).status;
ok(last === 429, 'wrong admin keys rate limited on list');
ok((await lst.onRequestGet({ request: rq(null, A, 'GET'), env })).status === 200, 'admin list ok');
// gate key must not open admin
ok((await lst.onRequestGet({ request: rq(null, G, 'GET'), env })).status === 401, 'gate key cannot use admin');

// rate window resets
const lim = (await I('lib/util.js')).limited; for (let i = 0; i < 3; i++) await lim(env, 'k1', 2, 60);
db.prepare("UPDATE rate SET reset_at=1 WHERE k='k1'").run(); ok(!(await lim(env, 'k1', 2, 60)), 'expired window restarts');

// csv injection
await R({ name: '=HYPERLINK("http://evil","x")', txn_id: 'CSV000000001', mobile: '03044000001' }, '4.4.4.4');
const csvOut = await (await exp.onRequestGet({ request: rq(null, A, 'GET'), env })).text(); ok(csvOut.includes(`"'=HYPERLINK`), 'csv formula neutralised');
// status
const st = await sta.onRequestPost({ request: rq({ code: A1, mobile: '03001111111' }), env }); ok(st.status === 200, 'status ok');
console.log(`passed ${pass}, failed ${fail}`);
