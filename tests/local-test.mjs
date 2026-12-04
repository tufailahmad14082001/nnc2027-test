// Run from the project folder:  node --no-warnings tests/local-test.mjs   (Node 22+)
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
const root = process.cwd().split(String.fromCharCode(92)).join('/') + '/';
const db = new DatabaseSync(':memory:'); db.exec(fs.readFileSync(root + 'schema.sql', 'utf8'));
const mk = (sql, args = []) => ({
  bind: (...a) => mk(sql, a),
  run: async () => { const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
  first: async () => db.prepare(sql).get(...args) ?? null,
  all: async () => ({ results: db.prepare(sql).all(...args) }),
});
const DB = { prepare: sql => mk(sql), batch: async st => { const out = []; db.exec('BEGIN'); try { for (const s of st) out.push(await s.run()); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } return out; } };
const env = { DB, ADMIN_KEY: 'adminsecretadminsecret', GATE_KEY: 'gatesecretgatesecret', EARLY_BIRD_END: '2027-01-15T23:59:59+05:00' };
const I = p => import(pathToFileURL(root + p).href);
const reg = await I('functions/api/register.js'), imp = await I('functions/api/admin/import.js'), dec = await I('functions/api/admin/decide.js'), con = await I('functions/api/admin/confirm.js'),
  scan = await I('functions/api/scan.js'), exp = await I('functions/api/admin/export.js'), lst = await I('functions/api/admin/list.js'), sta = await I('functions/api/status.js'),
  util = await I('lib/util.js'),
  cfg = await I('functions/api/config.js'), mw = await I('functions/api/_middleware.js'),
  lgn = await I('functions/api/admin/login.js'), sts = await I('functions/api/admin/stats.js'),
  act = await I('functions/api/admin/activity.js');
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : (fail++, console.log('FAIL:', m)); };
const rq = (body, h = {}, method = 'POST') => new Request('http://x/', { method, headers: { 'content-type': 'application/json', 'cf-connecting-ip': h.ip || '1.1.1.1', ...h }, body: method === 'GET' ? undefined : JSON.stringify(body) });
let n = 0;
const base = o => ({ name: 'Ayesha Bibi', father: 'Ali', gender: 'Female', cnic: '35202-1234567-1', mobile: '0300' + String(1000000 + (++n)), email: 'a@b.pk', province: 'Khyber Pakhtunkhwa', city: 'Peshawar', institution: 'KMU', designation: '', pnc: '', category: 'Student', method: 'Easypaisa', txn_id: 'T' + (59096780000 + n), consent: true, ...o });
const R = async (o, ip) => { const r = await reg.onRequestPost({ request: rq(base(o), { ip: ip || '9.9.9.' + n }), env }); return [r.status, await r.json()]; };
const A = { 'x-admin-key': env.ADMIN_KEY };
const IMP = async csv => (await imp.onRequestPost({ request: rq({ csv }, A), env })).json();
const CONF = async (ids, reason) => { const r = await con.onRequestPost({ request: rq({ ids, reason }, A), env }); return [r.status, await r.json()]; };
const decCount = id => db.prepare('SELECT COUNT(*) c FROM decisions WHERE reg_id=?').get(id).c;
const row = code => db.prepare('SELECT * FROM registrations WHERE code=?').get(code);

// register basics
let [s, a] = await R({ txn_id: 'ABC12345678', mobile: '03001111111' }); ok(s === 200 && a.fee === 300, 'register student early'); const A1 = a.code;
[s] = await R({ txn_id: 'abc-123 45678', mobile: '03002222222' }); ok(s === 409, 'dup txn (normalised)');
[s, a] = await R({ txn_id: 'ZZZ99999999', mobile: '+92 300 1111111' }); ok(s === 409, 'dup mobile via +92: ' + s);
[s] = await R({ txn_id: 'ZZZ99999998', mobile: '00923001111112' }); ok(s === 200, '0092 mobile accepted: ' + s);
[s] = await R({ consent: 'false' }); ok(s === 400, 'consent string rejected');
[s] = await R({ email: 'a@b.c' }); ok(s === 400, 'weak email rejected');
const big = await reg.onRequestPost({ request: new Request('http://x/', { method: 'POST', body: JSON.stringify({ x: 'a'.repeat(25000) }) }), env }); ok(big.status === 413, 'oversize body without content-length');
// readJson caps on the other endpoints: oversized bodies get 413 without parsing
const huge = JSON.stringify({ x: 'a'.repeat(3 * 1024 * 1024) });
let big2 = await sta.onRequestPost({ request: new Request('http://x/', { method: 'POST', body: huge }), env }); ok(big2.status === 413, 'status oversize 413: ' + big2.status);
big2 = await scan.onRequestPost({ request: new Request('http://x/', { method: 'POST', headers: { 'x-admin-key': env.GATE_KEY }, body: huge }), env }); ok(big2.status === 413, 'scan oversize 413: ' + big2.status);
big2 = await imp.onRequestPost({ request: new Request('http://x/', { method: 'POST', headers: A, body: huge }), env }); ok(big2.status === 413, 'import oversize 413: ' + big2.status);

// privacy + dropdowns: gender optional (Male/Female only), province allowlisted (4 provinces),
// father's name never stored, CNIC REQUIRED (13 digits, stored normalised)
[s, a] = await R({ gender: '', father: '', cnic: '35202-1234567-1', txn_id: 'PRIV00000001', mobile: '03011000020' }); ok(s === 200, 'register without gender/father ok: ' + s);
ok(row(a.code).gender === '' && (row(a.code).father === null || row(a.code).father === '') && row(a.code).cnic === '3520212345671', 'father ignored, CNIC stored normalised to 13 digits');
[s, a] = await R({ gender: 'Other', txn_id: 'PRIV00000004', mobile: '03011000023' }); ok(s === 200 && row(a.code).gender === '', 'gender Other stored as empty');
[s, a] = await R({ gender: 'Custom', txn_id: 'PRIV00000005', mobile: '03011000024' }); ok(s === 200 && row(a.code).gender === '', 'gender Custom stored as empty');
[s, a] = await R({ gender: 'Prefer not to say', txn_id: 'PRIV00000006', mobile: '03011000025' }); ok(s === 200 && row(a.code).gender === '', 'gender Prefer not to say stored as empty');
[s] = await R({ province: 'KP', txn_id: 'PRIV00000007', mobile: '03011000026' }); ok(s === 400, 'province KP rejected (not one of the 4): ' + s);
[s] = await R({ province: 'Punjab', txn_id: 'PRIV00000008', mobile: '03011000027' }); ok(s === 200, 'province Punjab accepted: ' + s);
[s] = await R({ cnic: '35202-123456-1', txn_id: 'PRIV00000009', mobile: '03011000028' }); ok(s === 400, 'CNIC with 12 digits rejected: ' + s);
[s] = await R({ cnic: '', txn_id: 'PRIV00000011', mobile: '03011000035' }); ok(s === 400, 'register without CNIC rejected: ' + s);
[s, a] = await R({ cnic: '35202-1234567-1', txn_id: 'PRIV00000012', mobile: '03011000036' }); ok(s === 200, 'register with valid CNIC ok: ' + s);
[s] = await R({ cnic: '35202-1234567-A', txn_id: 'PRIV00000010', mobile: '03011000029' }); ok(s === 400, 'CNIC with a letter rejected: ' + s);
[s] = await R({ method: 'Cash', txn_id: 'PRIV00000002', mobile: '03011000021' }); ok(s === 400, 'unknown payment method rejected: ' + s);
[s] = await R({ method: 'Bank transfer', txn_id: 'PRIV00000003', mobile: '03011000022' }); ok(s === 200, 'Bank transfer accepted: ' + s);

// import is PREVIEW ONLY: it returns candidates and must never approve or issue a token
// cross-payment bug (2 lines, no blank line): ID of A + fee of B must NOT match
[s, a] = await R({ txn_id: 'XFER00000001', mobile: '03011000001', category: 'Student' }); const X = a.code;           // fee 300
let r = await IMP('XFER00000001 Someone Else Rs 500\nOTHER0000009 Bob Rs 300');
ok(r.ok === true && r.candidates.length === 0, 'cross-line mix must not match: ' + JSON.stringify(r.candidates));
// substring inside longer number must not match
r = await IMP('Txn 9XFER000000019 Rs 300 from Z');
ok(r.candidates.length === 0, 'substring ID must not match');
// exact line match -> high-confidence candidate, still pending, no token
r = await IMP('Txn XFER00000001 Rs 300 from Ayesha Bibi\nOther line');
ok(r.candidates.length === 1 && r.candidates[0].nameSeen === true && r.candidates[0].phoneSeen === false && r.candidates[0].confidence === 'high' && r.candidates[0].warnings.length === 0 && r.candidates[0].amount === 300 && r.candidates[0].txn === 'XFER00000001', 'exact match + name seen: ' + JSON.stringify(r));
ok(row(X).status === 'pending' && !row(X).qr_token, 'preview leaves pending, no token');
// same line cannot approve a second person
[s, a] = await R({ txn_id: 'XFER00000001', mobile: '03011000002' }); ok(s === 409, 'txn reuse blocked while pending');
// sender-not-seen flag
[s, a] = await R({ txn_id: 'NAMECHK00001', mobile: '03011000003', name: 'Fatima Noor' });
r = await IMP('NAMECHK00001 Rs 300 from Zainab Gul'); ok(r.candidates.length === 1 && r.candidates[0].nameSeen === false && r.candidates[0].phoneSeen === false && r.candidates[0].warnings.includes('CHECK SENDER') && r.candidates[0].confidence === 'medium', 'name-not-seen flagged CHECK SENDER, medium confidence');
ok(row(a.code).status === 'pending' && !row(a.code).qr_token, 'sender-mismatch preview leaves pending');
// block mode with blank lines
[s, a] = await R({ txn_id: 'BLOCK0000001', mobile: '03011000004', category: 'Staff Nurse' }); // 500
r = await IMP('Transaction ID\nBLOCK0000001\nAmount Rs 500\n\nTransaction ID\nBLOCK0000002\nAmount Rs 300');
ok(r.candidates.length === 1, 'block mode matches ID+fee in same block');
// block mode must not combine blocks
[s, a] = await R({ txn_id: 'BLOCK0000003', mobile: '03011000005', category: 'Staff Nurse' });
r = await IMP('ID BLOCK0000003\n\nAmount Rs 500'); ok(r.candidates.length === 0, 'ID and fee in different blocks not combined');
// short ID never auto-matches
[s, a] = await R({ txn_id: 'SHORT12', mobile: '03011000006' }); r = await IMP('SHORT12 Rs 300'); ok(r.candidates.length === 0, 'short id not matched');

// early-bird grace
const late = { ...env, EARLY_BIRD_END: new Date(Date.now() - 3600e3).toISOString() };
const rl = await reg.onRequestPost({ request: rq(base({ txn_id: 'GRACE0000001', mobile: '03011000007' }), { ip: '5.5.5.5' }), env: late });
const ra = await rl.json(); ok(ra.fee === 500 && ra.period === 'Regular', 'regular fee after deadline');
r = await (await imp.onRequestPost({ request: rq({ csv: 'GRACE0000001 Rs 300 paid before deadline' }, A), env: late })).json();
ok(r.candidates.length === 0, 'early fee NOT accepted after deadline (grace removed): ' + JSON.stringify(r.candidates));
const rb = await reg.onRequestPost({ request: rq(base({ mobile: '03011000008' }), { ip: '5.5.5.6' }), env: { ...env, EARLY_BIRD_END: '' } });
ok(rb.status === 503, 'bad EARLY_BIRD_END fails loudly');

// config endpoint: public, server-side fees for the current period
let cg = await cfg.onRequestGet({ env }); let cb = await cg.json();
ok(cg.status === 200 && cb.ok === true && cb.period === 'early' && cb.earlyBirdEnd === '2027-01-15T23:59:59+05:00' && cb.paymentAccount === 'TO BE ANNOUNCED' && cb.fees.Student === 300 && cb.fees.Intern === 500 && cb.fees['Staff Nurse'] === 500 && cb.fees['Registered Nurse'] === 500, 'config early fees: ' + JSON.stringify(cb));
cg = await cfg.onRequestGet({ env: late }); cb = await cg.json();
ok(cb.period === 'regular' && cb.fees.Student === 500 && cb.fees.Intern === 700 && cb.fees['Staff Nurse'] === 700, 'config regular fees after deadline: ' + JSON.stringify(cb));

// scale: 300 pending matched in one import (preview only, batched read)
let csv = []; for (let i = 0; i < 300; i++) { const t = 'BULK' + String(10000000 + i); await R({ txn_id: t, mobile: '0322' + String(1000000 + i) }, '8.8.' + (i % 200) + '.1'); csv.push(`${t} Rs 300 from person ${i}`); }
const t0 = Date.now(); r = await IMP(csv.join('\n')); ok(r.candidates.length === 300, 'bulk 300 candidates: ' + r.candidates.length); console.log('bulk import ms', Date.now() - t0);
ok(row(a.code).status === 'pending' && !row(a.code).qr_token, 'bulk preview leaves all pending, no tokens');

// confirm: preview -> human confirm workflow (P0-1 regression tests)
// (a) import preview with TID match + sender mismatch warns CHECK SENDER, stays pending
[s, a] = await R({ txn_id: 'SENDER00001', mobile: '03011000009', name: 'Bilal Ahmed' }); const SND = a.code;
r = await IMP('SENDER00001 Rs 300 from Unknown Person');
ok(r.candidates.length === 1 && r.candidates[0].nameSeen === false && r.candidates[0].phoneSeen === false && r.candidates[0].warnings.includes('CHECK SENDER') && r.candidates[0].confidence === 'medium', 'preview sender mismatch warns CHECK SENDER: ' + JSON.stringify(r.candidates));
ok(row(SND).status === 'pending' && !row(SND).qr_token, 'sender-mismatch preview: no approval, no token');
// confirm requires admin key and a reason
[s, a] = await R({ txn_id: 'CONFIRM0001', mobile: '03011000010' }); const C1 = row(a.code);
[s, a] = await R({ txn_id: 'CONFIRM0002', mobile: '03011000011' }); const C2 = row(a.code);
let badConf = await con.onRequestPost({ request: rq({ ids: [C2.id], reason: 'x' }, { 'x-admin-key': 'wrong' }), env });
ok(badConf.status === 401, 'confirm requires admin key');
let [cs, cr] = await CONF([C2.id], '');
ok(cs === 400, 'confirm without reason rejected: ' + cs);
ok(row(C2.code).status === 'pending', 'rejected confirm leaves row pending');
// (b) confirm approves only the selected ids
[cs, cr] = await CONF([C1.id], 'statement batch 1');
ok(cs === 200 && cr.ok === true && cr.results.length === 1 && cr.results[0].ok === true && cr.results[0].code === C1.code, 'confirm approves selected id: ' + JSON.stringify(cr));
ok(row(C1.code).status === 'approved' && row(C1.code).qr_token.length === 24, 'confirmed row approved with 24-char token');
ok(row(C2.code).status === 'pending' && !row(C2.code).qr_token, 'unselected candidate stays pending');
ok(decCount(C1.id) === 1, 'one decisions row per approval');
const tokC1 = row(C1.code).qr_token;
// (c) double-confirm is safe
[cs, cr] = await CONF([C1.id], 'statement batch 1');
ok(cs === 200 && cr.results[0].ok === false && /not pending/i.test(cr.results[0].error), 'double-confirm fails gracefully: ' + JSON.stringify(cr.results));
ok(row(C1.code).status === 'approved' && row(C1.code).qr_token === tokC1, 'status stays approved, no second token');
ok(decCount(C1.id) === 1, 'no duplicate decisions row on double-confirm');
// (d) confirm rejects a non-pending id (already rejected)
[s, a] = await R({ txn_id: 'CONFIRM0003', mobile: '03011000012' }); const C3 = row(a.code);
await dec.onRequestPost({ request: rq({ action: 'reject', id: C3.id, reason: 'test' }, A), env });
[cs, cr] = await CONF([C3.id], 'statement batch 1');
ok(cr.results[0].ok === false && /not pending/i.test(cr.results[0].error), 'confirm rejects rejected id: ' + JSON.stringify(cr.results));
ok(row(C3.code).status === 'rejected', 'rejected row unchanged by confirm');
// confirm of an unknown id fails per-id without failing the batch
[cs, cr] = await CONF(['no-such-id', C2.id], 'statement batch 2');
ok(cs === 200 && cr.results[0].ok === false && cr.results[1].ok === true, 'batch continues past unknown id: ' + JSON.stringify(cr.results));
ok(row(C2.code).status === 'approved' && decCount(C2.id) === 1, 'valid id in same batch still approved + logged');

// decide
let q = await dec.onRequestPost({ request: rq({ action: 'approve', id: 'nope', reason: 'test' }, A), env }); ok(q.status === 404, 'approve unknown -> 404');
q = await dec.onRequestPost({ request: rq({ action: 'approve', id: 5 }, A), env }); ok(q.status === 400, 'bad id');
[s, a] = await R({ txn_id: 'MANUAL000001', mobile: '03033000001' }); const M = row(a.code);
q = await dec.onRequestPost({ request: rq({ action: 'approve', id: M.id, reason: 'manual review' }, A), env }); ok(q.status === 200 && row(a.code).status === 'approved', 'manual approve');
// decide requires a reason and writes a decisions row (actor "admin")
q = await dec.onRequestPost({ request: rq({ action: 'approve', id: M.id }, A), env }); ok(q.status === 400, 'approve without reason rejected: ' + q.status);
q = await dec.onRequestPost({ request: rq({ action: 'reject', id: M.id }, A), env }); ok(q.status === 400, 'reject without reason rejected: ' + q.status);
ok(decCount(M.id) === 1, 'manual approve writes one decisions row');
const dM = db.prepare('SELECT * FROM decisions WHERE reg_id=?').get(M.id);
ok(dM.actor === 'Admin' && dM.action === 'approve' && dM.old_status === 'pending' && dM.new_status === 'approved' && dM.reason === 'manual review', 'decisions row fields: ' + JSON.stringify(dM));
ok(row(a.code).decided_by === 'Admin', 'decided_by recorded on approve');
// scan
const tok = row(a.code).qr_token; const G = { 'x-admin-key': env.GATE_KEY };
const S = async (t, h = G) => (await scan.onRequestPost({ request: rq({ token: t }, h), env })).json();
let sc1 = await S(tok); ok(sc1.result === 'ok' && sc1.category === 'Student' && sc1.institution === 'KMU' && sc1.code === a.code && sc1.txn, 'scan raw token first ok + category/institution + code/txn');
let sc2 = await S(tok); ok(sc2.result === 'used' && sc2.category === 'Student' && sc2.institution === 'KMU' && sc2.at, 'scan second used + category/institution + first-entry time');
// rejected-after-approval unused token => invalid
[s, a] = await R({ txn_id: 'MANUAL000002', mobile: '03033000002' }); const M2 = row(a.code);
await dec.onRequestPost({ request: rq({ action: 'approve', id: M2.id, reason: 'manual review' }, A), env });
const tok2 = row(a.code).qr_token;
await dec.onRequestPost({ request: rq({ action: 'reject', id: M2.id, note: 'x', reason: 'payment not verified' }, A), env });
ok((await S(tok2)).result === 'invalid', 'rejected pass invalid at gate');
ok(decCount(M2.id) === 2, 'approve + reject both logged for M2');
const dM2 = db.prepare("SELECT * FROM decisions WHERE reg_id=? AND action='reject'").get(M2.id);
ok(dM2 && dM2.actor === 'Admin' && dM2.old_status === 'approved' && dM2.new_status === 'rejected' && dM2.reason === 'payment not verified', 'reject of approved pass logged: ' + JSON.stringify(dM2));
ok(row(M2.code).decided_by === 'Admin', 'decided_by recorded on reject');
// reject of used pass refused
q = await dec.onRequestPost({ request: rq({ action: 'reject', id: M.id, reason: 'test' }, A), env }); ok(q.status === 409, 'cannot reject used pass');
// re-approve a rejected row whose mobile/txn was re-registered -> 409 not 500
let [rsM2] = await R({ txn_id: 'MANUAL000002', mobile: base({}).mobile }, '7.7.7.7');
ok(rsM2 === 200, 're-register freed TID after reject succeeds: ' + rsM2);
[s, a] = await R({ txn_id: 'MANUAL000003', mobile: '03033000003' }); const M3 = row(a.code);
await dec.onRequestPost({ request: rq({ action: 'reject', id: M3.id, reason: 'test' }, A), env });
let [rsM3] = await R({ txn_id: 'MANUAL000003', mobile: '03033000003' }, '7.7.7.8');
ok(rsM3 === 200, 're-register same mobile + TID after reject succeeds: ' + rsM3);
q = await dec.onRequestPost({ request: rq({ action: 'approve', id: M3.id, reason: 'test' }, A), env }); ok(q.status === 409, 're-approve conflict gives 409: ' + q.status);

// wrong-key brute force limiting
let last = 0; for (let i = 0; i < 25; i++) last = (await scan.onRequestPost({ request: rq({ token: 'x' }, { 'x-admin-key': 'bad' + i, ip: '6.6.6.6' }), env })).status;
ok(last === 429, 'wrong gate keys rate limited: ' + last);
last = 0; for (let i = 0; i < 25; i++) last = (await lst.onRequestGet({ request: rq(null, { 'x-admin-key': 'bad' + i, ip: '6.6.6.7' }, 'GET'), env })).status;
ok(last === 429, 'wrong admin keys rate limited on list');
ok((await lst.onRequestGet({ request: rq(null, A, 'GET'), env })).status === 200, 'admin list ok');
// gate key must not open admin
ok((await lst.onRequestGet({ request: rq(null, G, 'GET'), env })).status === 401, 'gate key cannot use admin');
// cursor pagination walks every pending row exactly once
const pendN = db.prepare("SELECT COUNT(*) c FROM registrations WHERE status='pending'").get().c;
let seen = new Set(), cur2 = null, pages = 0;
for (;;) {
  const lq = await lst.onRequestGet({ request: new Request('http://x/?status=pending&limit=50' + (cur2 ? '&cursor=' + cur2 : ''), { method: 'GET', headers: A }), env });
  const lj = await lq.json();
  ok(lq.status === 200, 'list page ok');
  for (const rw of lj.rows) { ok(!seen.has(rw.id), 'no duplicate row across pages'); seen.add(rw.id); }
  pages++;
  if (!lj.nextCursor) break;
  cur2 = lj.nextCursor;
  if (pages > 50) break;
}
ok(seen.size === pendN, 'pagination covers all pending: ' + seen.size + ' of ' + pendN);
const badCur = await lst.onRequestGet({ request: new Request('http://x/?status=pending&cursor=nope', { method: 'GET', headers: A }), env });
ok(badCur.status === 400, 'bad cursor rejected');
const capped = await (await lst.onRequestGet({ request: new Request('http://x/?status=pending&limit=500', { method: 'GET', headers: A }), env })).json();
ok(capped.rows.length <= 100, 'limit capped at 100');

// rate window resets
const lim = (await I('lib/util.js')).limited; for (let i = 0; i < 3; i++) await lim(env, 'k1', 2, 60);
db.prepare("UPDATE rate SET reset_at=1 WHERE k='k1'").run(); ok(!(await lim(env, 'k1', 2, 60)), 'expired window restarts');

// csv injection
await R({ name: '=HYPERLINK("http://evil","x")', txn_id: 'CSV000000001', mobile: '03044000001' }, '4.4.4.4');
const csvOut = await (await exp.onRequestGet({ request: rq(null, A, 'GET'), env })).text(); ok(csvOut.includes(`"'=HYPERLINK`), 'csv formula neutralised');
// export reports its row count and completeness in headers
const exRes = await exp.onRequestGet({ request: rq(null, A, 'GET'), env });
const totalN = db.prepare('SELECT COUNT(*) c FROM registrations').get().c;
ok(Number(exRes.headers.get('x-exported-rows')) === totalN, 'export header row count: ' + exRes.headers.get('x-exported-rows') + ' of ' + totalN);
ok(!exRes.headers.get('x-export-incomplete'), 'export not flagged incomplete under cap');
// status
const st = await sta.onRequestPost({ request: rq({ code: A1, mobile: '03001111111' }), env }); ok(st.status === 200, 'status ok');
// status by mobile + transaction ID (forgotten-code lookup; A1 registered with txn ABC12345678)
let st2 = await sta.onRequestPost({ request: rq({ txn: 'ABC12345678', mobile: '03001111111' }), env }); let st2d = await st2.json(); ok(st2.status === 200 && st2d.code === A1, 'status by mobile+txn ok');
st2 = await sta.onRequestPost({ request: rq({ txn: 'abc-123 45678', mobile: '03001111111' }), env }); ok(st2.status === 200, 'status by mobile+txn normalised');
st2 = await sta.onRequestPost({ request: rq({ txn: 'ABC12345678', mobile: '03002222222' }), env }); ok(st2.status === 404, 'status by txn + wrong mobile denied');
st2 = await sta.onRequestPost({ request: rq({ txn: 'NOPE00000000', mobile: '03001111111' }), env }); ok(st2.status === 404, 'status by wrong txn denied');
st2 = await sta.onRequestPost({ request: rq({ mobile: '03001111111' }), env }); ok(st2.status === 400, 'status with neither code nor txn rejected');
// CORS allowlist: only the two Pages origins get ACAO
const mwRes = async (origin, method = 'GET') => mw.onRequest({ request: new Request('http://x/api/config', { method, headers: origin ? { origin } : {} }), next: async () => new Response('{}', { headers: { 'content-type': 'application/json' } }) });
let m = await mwRes('https://nnc2027-test.pages.dev'); ok(m.headers.get('access-control-allow-origin') === 'https://nnc2027-test.pages.dev', 'test origin allowed');
m = await mwRes('https://nnc2027.pages.dev'); ok(m.headers.get('access-control-allow-origin') === 'https://nnc2027.pages.dev', 'live origin allowed');
m = await mwRes('https://evil.example'); ok(!m.headers.get('access-control-allow-origin'), 'unknown origin gets no ACAO');
m = await mwRes('https://nnc2027-test.pages.dev', 'OPTIONS'); ok(m.status === 204 && m.headers.get('access-control-allow-origin') === 'https://nnc2027-test.pages.dev' && m.headers.get('access-control-allow-methods') === 'GET, POST, OPTIONS', 'preflight allowed origin');
m = await mwRes('https://evil.example', 'OPTIONS'); ok(m.status === 204 && !m.headers.get('access-control-allow-origin'), 'preflight unknown origin gets no CORS headers');
// ---- Phase 4 (audit section 10 regressions that are locally testable) ----
// wrong amount: correct TID but an amount that is not the registration's fee
[s, a] = await R({ txn_id: 'WRONGAMT0001', mobile: '03011000030', category: 'Student' }); // fee 300
r = await IMP('WRONGAMT0001 Rs 500 paid');
ok(r.candidates.length === 0, 'correct TID but wrong amount must not match');
ok(row(a.code).status === 'pending' && !row(a.code).qr_token, 'wrong-amount preview leaves pending, no token');
// wrong TID: correct fee but a transaction ID that matches nobody
r = await IMP('NOTAREALTID1 Rs 300 paid');
ok(r.candidates.length === 0, 'correct fee but unknown TID must not match');
r = await IMP('WRONGAMT0002 Rs 300 paid');
ok(r.candidates.length === 0, 'one-character-off TID must not match');
// NOTE (audit section 10, not assertable as must-not-match without a backend change):
// the matcher treats ANY number in a statement unit as a possible amount and has no
// credit/debit direction, so a balance-only line ("BALONLY00001 Closing Balance Rs 300")
// and a debit row ("DEBIT0000001 Outgoing Debit Rs 300") both produce a candidate today
// (verified by probe 2026-12-02). Those need the parser to map credit/amount columns
// (audit P0-1) before a regression test can assert no-match. Import is preview-only, so
// a candidate alone never approves anyone; finance still confirms by hand.
// two registrations race to claim the same TID: at most one proceeds
const raceRes = await Promise.all([
  R({ txn_id: 'RACE00000001', mobile: '03011000031' }, '11.11.11.1'),
  R({ txn_id: 'RACE00000001', mobile: '03011000032' }, '11.11.11.2'),
]);
const raceCodes = raceRes.map(x => x[0]).sort();
ok(raceCodes[0] === 200 && raceCodes[1] === 409, 'TID race: exactly one wins: ' + JSON.stringify(raceCodes));
// an approved registration's TID stays claimed
[s] = await R({ txn_id: 'CONFIRM0001', mobile: '03011000033' });
ok(s === 409, 'approved TID still claimed: ' + s);
// two simultaneous gate scans: exactly one succeeds
[s, a] = await R({ txn_id: 'SCANRACE0001', mobile: '03011000034' });
const SR = row(a.code);
await dec.onRequestPost({ request: rq({ action: 'approve', id: SR.id, reason: 'race test' }, A), env });
const stok = row(a.code).qr_token;
const scans = await Promise.all([S(stok), S(stok)]);
const scanResults = scans.map(x => x.result).sort();
ok(scanResults[0] === 'ok' && scanResults[1] === 'used', 'simultaneous scans: exactly one ok: ' + JSON.stringify(scanResults));
// scale: seed 800 more pending registrations, then walk every pending row via cursor
for (let i = 0; i < 800; i++) await R({ txn_id: 'SCALE' + String(10000000 + i), mobile: '0333' + String(1000000 + i) }, '10.10.' + (i % 250) + '.1');
const pendN2 = db.prepare("SELECT COUNT(*) c FROM registrations WHERE status='pending'").get().c;
ok(pendN2 > 500, 'pending rows past 500 for scale test: ' + pendN2);
let seen2 = new Set(), cur3 = null, pages2 = 0;
for (;;) {
  const lq = await lst.onRequestGet({ request: new Request('http://x/?status=pending&limit=50' + (cur3 ? '&cursor=' + cur3 : ''), { method: 'GET', headers: A }), env });
  const lj = await lq.json();
  ok(lq.status === 200, 'scale list page ok');
  for (const rw of lj.rows) { ok(!seen2.has(rw.id), 'scale: no duplicate row across pages'); seen2.add(rw.id); }
  pages2++;
  if (!lj.nextCursor) break;
  cur3 = lj.nextCursor;
  if (pages2 > 100) break;
}
ok(seen2.size === pendN2, 'scale pagination covers all pending: ' + seen2.size + ' of ' + pendN2);
// export batching: total rows past 1,000, so the export loop must cross a batch boundary
const totalN2 = db.prepare('SELECT COUNT(*) c FROM registrations').get().c;
ok(totalN2 > 1000, 'total rows past 1000 for export batching: ' + totalN2);
const ex2 = await exp.onRequestGet({ request: rq(null, A, 'GET'), env });
const csv2 = await ex2.text();
ok(Number(ex2.headers.get('x-exported-rows')) === totalN2, 'batched export header row count: ' + ex2.headers.get('x-exported-rows') + ' of ' + totalN2);
ok(!ex2.headers.get('x-export-incomplete'), 'batched export not flagged incomplete');
ok(csv2.split('\n').length === totalN2 + 1, 'batched export CSV has every row: ' + csv2.split('\n').length + ' lines');
// ---- Per-person logins + President view-only ----
// (Node crypto SHA-256 hex must match the Worker's crypto.subtle SHA-256 hex —
// this insert + login round-trip proves they agree.)
const mkUser = (name, role, key) => {
  const id = 'u-' + name.replace(/\s+/g, '-').toLowerCase();
  db.prepare('INSERT INTO admin_users(id,name,role,key_hash,created_at) VALUES(?,?,?,?,?)')
    .run(id, name, role, createHash('sha256').update(key, 'utf8').digest('hex'), new Date().toISOString());
  return id;
};
mkUser('Khaista Rehman', 'viewer', 'NNC27-VIEWER-TESTKEY1');
mkUser('Finance One', 'admin', 'NNC27-ADMIN-TESTKEY1');
const login = async key => { const r = await lgn.onRequestPost({ request: rq({ key }), env }); return [r.status, await r.json()]; };
let [ls, lb] = await login('NNC27-VIEWER-TESTKEY1');
ok(ls === 200 && lb.role === 'viewer' && lb.name === 'Khaista Rehman' && typeof lb.token === 'string' && lb.token.length >= 20, 'viewer login ok: ' + JSON.stringify(lb));
const viewerTok = lb.token;
[ls, lb] = await login('NNC27-ADMIN-TESTKEY1');
ok(ls === 200 && lb.role === 'admin' && lb.name === 'Finance One' && lb.token, 'admin login ok');
const adminTok = lb.token;
[ls, lb] = await login('NNC27-WRONG-KEYXXXX');
ok(ls === 401, 'wrong login key rejected: ' + ls);
[ls, lb] = await login(env.ADMIN_KEY);
ok(ls === 200 && lb.legacy === true && lb.role === 'admin' && lb.token === null, 'legacy admin key logs in without a session');
const V = { 'x-session': viewerTok }, AT = { 'x-session': adminTok };
ok((await lst.onRequestGet({ request: rq(null, V, 'GET'), env })).status === 200, 'viewer list ok');
ok((await exp.onRequestGet({ request: rq(null, V, 'GET'), env })).status === 200, 'viewer export ok');
ok((await sts.onRequestGet({ request: rq(null, V, 'GET'), env })).status === 200, 'viewer stats ok');
// viewer cannot decide / confirm / import
[s, a] = await R({ txn_id: 'VIEWER0000001', mobile: '03055000001' }); const VW = row(a.code);
q = await dec.onRequestPost({ request: rq({ action: 'approve', id: VW.id, reason: 'x' }, V), env }); ok(q.status === 403, 'viewer decide rejected: ' + q.status);
ok(row(VW.code).status === 'pending', 'viewer decide changed nothing');
const CONFt = async (ids, reason, h) => { const r = await con.onRequestPost({ request: rq({ ids, reason }, h), env }); return [r.status, await r.json()]; };
let [csV] = await CONFt([VW.id], 'x', V); ok(csV === 403, 'viewer confirm rejected: ' + csV);
let impV = await imp.onRequestPost({ request: rq({ csv: 'x' }, V), env }); ok(impV.status === 403, 'viewer import rejected: ' + impV.status);
// admin session CAN decide, and the actor name + decided_by are recorded
q = await dec.onRequestPost({ request: rq({ action: 'approve', id: VW.id, reason: 'session approve' }, AT), env }); ok(q.status === 200, 'admin session decide ok: ' + q.status);
ok(row(VW.code).status === 'approved' && row(VW.code).decided_by === 'Finance One', 'decided_by is the admin name');
ok(db.prepare('SELECT actor FROM decisions WHERE reg_id=?').get(VW.id).actor === 'Finance One', 'decisions actor is the admin name');

// ---- Activity log endpoint ----
// decisions already logged above: M approved, M2 approved+rejected, VW approved by Finance One
const rqGet = (q, h = {}) => new Request('http://x/' + q, { method: 'GET', headers: { 'cf-connecting-ip': '1.1.1.1', ...h } });
let acR = await act.onRequestGet({ request: rq(null, A, 'GET'), env });
let acJ = await acR.json();
ok(acR.status === 200 && acJ.ok === true && Array.isArray(acJ.rows) && acJ.rows.length >= 3, 'activity returns rows: ' + acJ.rows.length);
ok(acJ.rows[0].created_at >= acJ.rows[acJ.rows.length - 1].created_at, 'activity newest first');
const acM2 = acJ.rows.find(r => r.code === M2.code && r.action === 'reject');
ok(acM2 && acM2.actor === 'Admin' && acM2.old_status === 'approved' && acM2.new_status === 'rejected' && acM2.reason === 'payment not verified' && acM2.name, 'activity reject row joins student name/code/reason: ' + JSON.stringify(acM2));
const acVW = acJ.rows.find(r => r.code === VW.code);
ok(acVW && acVW.actor === 'Finance One' && acVW.action === 'approve', 'activity actor is the admin name');
ok(acJ.rows.every(r => typeof r.id === 'string' && typeof r.actor === 'string' && typeof r.action === 'string' && typeof r.created_at === 'string' && typeof r.reg_id === 'string'), 'activity row shape');
acR = await act.onRequestGet({ request: rq(null, V, 'GET'), env }); ok(acR.status === 200, 'viewer activity ok: ' + acR.status);
acR = await act.onRequestGet({ request: rq(null, { 'x-admin-key': 'wrong' }, 'GET'), env }); ok(acR.status === 401, 'wrong key activity rejected: ' + acR.status);
acR = await act.onRequestGet({ request: rqGet('?limit=1', A), env }); acJ = await acR.json();
ok(acR.status === 200 && acJ.rows.length === 1 && acJ.nextCursor, 'activity limit=1 + nextCursor');
const acFirst = acJ.rows[0].id;
acR = await act.onRequestGet({ request: rqGet('?limit=1&cursor=' + encodeURIComponent(acJ.nextCursor), A), env }); acJ = await acR.json();
ok(acR.status === 200 && acJ.rows.length === 1 && acJ.rows[0].id !== acFirst, 'activity cursor page 2 differs');
acR = await act.onRequestGet({ request: rqGet('?cursor=nope', A), env }); ok(acR.status === 400, 'activity bad cursor 400: ' + acR.status);

// ---- Stats endpoint ----
let stR = await sts.onRequestGet({ request: rq(null, AT, 'GET'), env });
let stJ = await stR.json();
ok(stR.status === 200 && stJ.ok === true && Array.isArray(stJ.days) && stJ.days.length === 30, 'stats returns 30 days');
ok(stJ.days.every(d => typeof d.date === 'string' && typeof d.registrations === 'number' && typeof d.approved === 'number' && typeof d.amount === 'number'), 'stats day shape');
const todayStr = new Date().toISOString().slice(0, 10);
const todayRow = stJ.days.find(d => d.date === todayStr);
ok(todayRow && todayRow.registrations > 0, 'stats today bucket has registrations');
ok(Array.isArray(stJ.byCategory) && stJ.byCategory.length > 0 && stJ.byCategory.every(x => typeof x.n === 'number' && typeof x.approved === 'number' && typeof x.amount === 'number'), 'stats byCategory shape');
ok(Array.isArray(stJ.byProvince) && stJ.byProvince.length > 0 && stJ.byProvince.every(x => typeof x.n === 'number'), 'stats byProvince shape');
ok((await sts.onRequestGet({ request: rq(null, {}, 'GET'), env })).status === 401, 'stats requires auth');
// expired session is refused, and a bad token never falls through to the legacy key
db.prepare("UPDATE sessions SET expires_at='2000-01-01T00:00:00.000Z' WHERE token=?").run(viewerTok);
ok((await lst.onRequestGet({ request: rq(null, V, 'GET'), env })).status === 401, 'expired session rejected');
ok((await lst.onRequestGet({ request: rq(null, { 'x-session': 'no-such-token' }, 'GET'), env })).status === 401, 'unknown session token rejected');

// ---- Status returns category/institution/gender/cnic ----
[s, a] = await R({ txn_id: 'STATUSFLD0001', mobile: '03055000002', gender: 'Female', cnic: '35202-1234567-1', category: 'Intern', institution: 'AKU' });
const SF = row(a.code);
await dec.onRequestPost({ request: rq({ action: 'approve', id: SF.id, reason: 'fields test' }, A), env });
let stF = await sta.onRequestPost({ request: rq({ code: a.code, mobile: '03055000002' }), env });
let stFd = await stF.json();
ok(stF.status === 200 && stFd.category === 'Intern' && stFd.institution === 'AKU' && stFd.gender === 'Female' && stFd.cnic === '3520212345671', 'status returns category/institution/gender/cnic: ' + JSON.stringify(stFd));

// ---- Markup: accordion, scan choice-first, premium pass, dropdowns, graphs ----
const read = p => fs.readFileSync(root + p, 'utf8');
for (const p of ['public/admin.html', 'public/demo/admin.html']) {
  const h = read(p);
  ok(!h.includes('acc-head') && !h.includes('acc-body') && h.includes('dc-card') && h.includes('openDetail') && h.includes('student-row') && h.includes('total-card') && h.includes('renderGraphs') && h.includes('loadStats') && h.includes('Logged in as') && h.includes('View-only') && h.includes('/api/admin/login'), 'admin markup ' + p);
}
for (const p of ['public/scan.html', 'public/demo/scan.html']) {
  const h = read(p);
  ok(h.includes('Scan with camera') && h.includes('Enter code manually') && h.includes('showResult'), 'scan choice-first markup ' + p);
}
for (const p of ['public/pass.html', 'public/demo/pass.html']) {
  const h = read(p);
  ok(h.includes('passtype') && h.includes('OFFICIAL GATE PASS') && h.includes('qr-logo') && h.includes('CorrectLevel.H') && h.includes('Bring your CNIC'), 'premium pass markup ' + p);
}
for (const p of ['public/register.html', 'public/demo/index.html']) {
  const h = read(p);
  const psel = h.match(/<select id="province"[^>]*>([\s\S]*?)<\/select>/);
  ok(psel && ['Punjab', 'Sindh', 'Khyber Pakhtunkhwa', 'Balochistan'].every(x => psel[1].includes(x)), 'province 4 options in ' + p);
  const gsel = h.match(/<select id="gender"[^>]*>([\s\S]*?)<\/select>/);
  ok(gsel && gsel[1].includes('<option>Male</option>') && gsel[1].includes('<option>Female</option>') && !gsel[1].includes('Custom') && !gsel[1].includes('Prefer not to say') && !gsel[1].includes('Other'), 'gender exactly Male/Female in ' + p);
  ok(h.includes('id="cnic"'), 'CNIC field in ' + p);
}
ok(read('public/demo/index.html').includes('used only for gate identity checks'), 'demo form states CNIC use');
ok(read('public/demo/privacy.html').includes('used only for gate identity checks'), 'privacy states CNIC use');
// demo source and deployed demo copy stay in sync (only the logo src differs)
const normLogo = s => s.split('https://nnc2027.pages.dev/images/nsm-logo.png').join('images/nsm-logo.png');
for (const p of ['admin.html', 'scan.html', 'pass.html', 'index.html', 'app.css']) {
  ok(normLogo(read('public/demo/' + p)) === fs.readFileSync(root + '../nnc2027-demo/' + p, 'utf8'), 'demo source in sync: ' + p);
}
// ---- Gate scan: raw 24-char token (rotating QR removed 2026-12-04) ----
// helper: register + approve, returns {code, mobile, token}
const approveNew = async (txn, mobile) => {
  const [ss, aa] = await R({ txn_id: txn, mobile });
  ok(ss === 200, 'approveNew register ok: ' + ss);
  const rw = row(aa.code);
  const dd = await dec.onRequestPost({ request: rq({ action: 'approve', id: rw.id, reason: 'raw token scan test' }, A), env });
  ok(dd.status === 200, 'approveNew approve ok: ' + dd.status);
  return { code: aa.code, mobile, token: row(aa.code).qr_token };
};
// scan raw token: first scan ok (with code + txn), second scan used
const S1 = await approveNew('SCANRAW00001', '03066000011');
let scR = await S(S1.token);
ok(scR.result === 'ok' && scR.category === 'Student' && scR.institution === 'KMU' && scR.code === S1.code && scR.txn, 'scan raw token ok: ' + JSON.stringify(scR));
scR = await S(S1.token);
ok(scR.result === 'used' && scR.at && scR.reason === 'Already scanned', 'scan raw token second time used: ' + JSON.stringify(scR));
// scan unknown 24-char token -> invalid / Code not found
scR = await S('AAAAAAAAAAAAAAAAAAAAAAAA');
ok(scR.result === 'invalid' && scR.reason === 'Code not found', 'scan unknown raw token invalid: ' + JSON.stringify(scR));
// scan a rejected pass token -> invalid / Registration not approved
const S2 = await approveNew('SCANRAW00002', '03066000012');
await dec.onRequestPost({ request: rq({ action: 'reject', id: row(S2.code).id, reason: 'test' }, A), env });
scR = await S(S2.token);
ok(scR.result === 'invalid' && scR.reason === 'Registration not approved', 'scan rejected pass token invalid: ' + JSON.stringify(scR));
// old CODE:ENTRY format is no longer accepted
scR = await S(S1.code + ':FFFFFFFF');
ok(scR.result === 'invalid', 'scan old CODE:ENTRY format invalid');
scR = await S('NNC27-AAAAAAAAAA');
ok(scR.result === 'invalid', 'scan bare registration code invalid');
// invalid attempts did not consume the pass: a fresh approved token still scans ok
const S3 = await approveNew('SCANRAW00003', '03066000013');
scR = await S('ZZZZZZZZZZZZZZZZZZZZZZZZ');
ok(scR.result === 'invalid', 'scan malformed 24-char token invalid');
scR = await S(S3.token);
ok(scR.result === 'ok', 'scan raw token ok after invalid attempts: ' + JSON.stringify(scR));
// bare transaction ID still gives its own specific reason (not a pass)
scR = await S('99999999999');
ok(scR.result === 'invalid' && scR.reason === 'No transaction ID found', 'scan bare unknown TID reason: ' + JSON.stringify(scR));
// ---- Frontend marker assertions (Fixes 1-6, merged from tests/_snippets-frontend.mjs) ----
const rootPass = read('public/pass.html'), demoPass = read('public/demo/pass.html'), srcPass = read('../nnc2027-demo/pass.html');
const rootReg = read('public/register.html'), demoReg = read('public/demo/index.html'), srcReg = read('../nnc2027-demo/index.html');
const rootAdmin = read('public/admin.html'), demoAdmin = read('public/demo/admin.html'), srcAdmin = read('../nnc2027-demo/admin.html');
const rootScan = read('public/scan.html'), demoScan = read('public/demo/scan.html'), srcScan = read('../nnc2027-demo/scan.html');
const rootCss = read('public/app.css'), demoCss = read('public/demo/app.css'), srcCss = read('../nnc2027-demo/app.css');
const demoPriv = read('public/demo/privacy.html'), srcPriv = read('../nnc2027-demo/privacy.html');

const passes = [rootPass, demoPass, srcPass], regs = [rootReg, demoReg, srcReg],
  admins = [rootAdmin, demoAdmin, srcAdmin], scanPages = [rootScan, demoScan, srcScan],
  csss = [rootCss, demoCss, srcCss], privs = [demoPriv, srcPriv];
const every = (arr, s, m) => arr.forEach((x, i) => ok(x.includes(s), m + ' [' + i + ']'));
const none = (arr, s, m) => arr.forEach((x, i) => ok(!x.includes(s), m + ' [' + i + ']'));

// Fix 1 — print on one page
csss.forEach((c, i) => {
  ok(c.includes('@media print'), 'print block present [' + i + ']');
  ok(c.includes('#f') && c.includes('#out .msg'), 'print hides #f and #out .msg [' + i + ']');
  ok(c.includes('.top') && c.includes('.mainnav') && c.includes('.sitefoot'), 'print hides header/nav/footer [' + i + ']');
  ok(c.includes('.passcard') && c.includes('page-break-inside:avoid'), 'print page-break-inside avoid on .passcard [' + i + ']');
  ok(c.includes('#qr') && c.includes('.pass-qrwrap'), 'print hides #qr / .pass-qrwrap [' + i + ']');
  ok(c.includes('.print-note'), 'print-note CSS present [' + i + ']');
});
every(passes, 'Entry needs the live QR on your phone — show this pass on your phone at the gate.', 'print-note text in pass page');
every(passes, "className='print-note'", 'print-note element created in pass JS');

// Fix 2 — CNIC required
every(regs, 'CNIC number *', 'CNIC label starred in registration form');
every(regs, 'CNIC is required.', 'CNIC required field error in registration form');
ok(/id="cnic"[^>]*required/.test(rootReg), 'root CNIC input has required attribute');
ok(/id="cnic"[^>]*required/.test(demoReg) && /id="cnic"[^>]*required/.test(srcReg), 'demo CNIC input has required attribute');
every(regs, 'CNIC must be 13 digits.', '13-digit CNIC check kept in registration form');
ok(demoReg.includes('Your CNIC number is required and used only for gate identity checks.'), 'demo form hint says CNIC required');
every(privs, 'CNIC number — required.', 'privacy says CNIC required');
none(privs, 'CNIC number — optional', 'privacy no longer says CNIC optional');

// Fix 3 — student card small, modal instead of accordion
// Redesign (2026-12-04) replaced the modal with the dedicated detail card.
every(admins, 'dc-card', 'detail card markup exists in admin page');
every(admins, 'detailRoot', 'detail root exists in admin page');
every(admins, 'openDetail', 'openDetail used in admin page');
every(admins, 'student-row', 'compact one-line row class in admin page');
none(admins, 'acc-body', 'acc-body expansion gone from admin HTML');
none(admins, 'acc-head', 'acc-head gone from admin HTML');
none(admins, "class='acc", 'acc class gone from admin JS');
csss.forEach((c, i) => { ok(!c.includes('.acc-body') && !c.includes('.acc-head'), 'accordion CSS removed [' + i + ']'); ok(c.includes('.modal'), 'modal CSS present [' + i + ']'); });

// Fix 4 — compact counter
// Redesign (2026-12-04) replaced the statline counter with the dark total card.
every(admins, 'total-card', 'dark total card in admin page');
['tc-total', 'tc-bar', 'tc-legend', 'tc-today-amt'].forEach(cls =>
  admins.forEach((a, i) => ok(a.includes(cls), 'counter class ' + cls + ' kept [' + i + ']')));
none(admins, '<div class="stat ', 'old big .stat cards gone from admin HTML');
none(admins, 'class="stat ok"', 'old stat ok card gone from admin HTML');
csss.forEach((c, i) => { ok(!c.includes('.stat{') && !c.includes('.stat b{'), 'old big .stat CSS gone [' + i + ']'); ok(c.includes('.stats{'), 'slim .stats CSS present [' + i + ']'); });

// Fix 5 — gate/admin key examples, clear not faint
every(scanPages, 'Example: NNC27-TEST-GATE-XXXXXXXXXXXXXXXX', 'gate key example hint in scan page');
every(admins, 'Example: NNC27-TEST-ADMIN-XXXXXXXXXXXXXXXX', 'admin key example hint in admin page');
csss.forEach((c, i) => ok(c.includes('.key-hint'), 'key-hint CSS present [' + i + ']'));

// Fix 6 — rotating QR REMOVED (2026-12-04): pass shows the fixed raw token, no expiry
every(passes, 'text:d.token', 'pass QR generated from raw token');
every(passes, "'Pass code: '+d.token", 'pass code shows raw token');
every(passes, 'Entry needs the live QR on your phone — show this pass on your phone at the gate.', 'print-note text (no expiry claim) in pass page');
every(passes, "className='print-note'", 'print-note element created in pass JS');
every(passes, 'This pass has already been used at the gate.', 'used-pass note in pass page');
none(passes, '/api/pass-code', 'pass-code fetch gone from pass page');
none(passes, 'setInterval(fetchCode', '60s pass-code refresh gone from pass page');
none(passes, "id='countdown'", 'countdown element gone from pass page');
none(passes, 'Next code in ', 'countdown text gone from pass page');
none(passes, 'Gate code', 'Gate code text gone from pass page');
none(passes, 'changes every minute', 'changes-every-minute text gone from pass page');
none(passes, 'Could not refresh the code', 'refresh-failure hint gone from pass page');
none(passes, 'Code expired', 'Code expired text gone from pass page');
every(scanPages, 'Type the pass code', 'scan manual label in scan page');
every(scanPages, 'Enter the pass code from the pass, e.g. ABCDEFGHJKLMNPQRSTUVWXYZ', 'raw-token hint in scan page');
none(scanPages, 'Code expired', 'Code expired text gone from scan page');
none(scanPages, ':AB12CD34', 'CODE:ENTRY example gone from scan page');

// Option A — 5 tabs on the Students page (All, Pending, Approved, Rejected, Entered)
// Tabs are rendered by JS, so assert the tab definitions + the data-tab template.
['{key:"all",label:"All"}', '{key:"pending",label:"Pending"}', '{key:"approved",label:"Approved"}', '{key:"rejected",label:"Rejected"}', '{key:"entered",label:"Entered"}'].forEach(s =>
  every(admins, s, 'tab ' + s + ' in admin page'));
every(admins, 'data-tab="\'+t.key+\'"', 'tab data-tab template in admin page');
every(admins, 'getAttribute("data-tab")', 'tab click handler in admin page');
every(admins, 'class="tab-bar"', 'tab bar in admin page');
every(admins, 'enteredListHtml', 'entered list renderer in admin page');
every(admins, "/api/admin/entered", 'entered endpoint wired in admin page');
none(admins, 'enteredHtml()', 'pinned Entered section call gone from admin page');
none(admins, 'entered-card', 'pinned Entered card markup gone from admin page');
none(admins, 'class="chip', 'filter chips gone from admin page');
none(admins, 'class="filter-row"', 'filter-row gone from admin page');
none(admins, 'chipCounts', 'chipCounts gone from admin page');

// Activity log — 5th bottom-nav tab (admin + viewer), newest-first list with search
every(admins, '{key:"activity", label:"Activity", ic:"clock"}', 'Activity nav item in admin page');
every(admins, "/api/admin/activity", 'activity endpoint wired in admin page');
every(admins, 'renderActivity', 'activity renderer in admin page');
every(admins, 'activityListHtml', 'activity list renderer in admin page');
every(admins, 'loadActivity', 'activity loader in admin page');
every(admins, 'menuActivity', 'Activity shortcut in profile menu');
every(admins, 'activitySearchInput', 'activity search input in admin page');
every(admins, '.act-reason', 'activity reason CSS in admin page');

console.log(`passed ${pass}, failed ${fail}`);
