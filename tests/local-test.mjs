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
const DB = { prepare: sql => mk(sql), batch: async st => { const out = []; db.exec('BEGIN'); try { for (const s of st) out.push(await s.run()); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } return out; } };
const env = { DB, ADMIN_KEY: 'adminsecretadminsecret', GATE_KEY: 'gatesecretgatesecret', EARLY_BIRD_END: '2027-01-15T23:59:59+05:00' };
const I = p => import(pathToFileURL(root + p).href);
const reg = await I('functions/api/register.js'), imp = await I('functions/api/admin/import.js'), dec = await I('functions/api/admin/decide.js'), con = await I('functions/api/admin/confirm.js'),
  scan = await I('functions/api/scan.js'), exp = await I('functions/api/admin/export.js'), lst = await I('functions/api/admin/list.js'), sta = await I('functions/api/status.js'),
  cfg = await I('functions/api/config.js'), mw = await I('functions/api/_middleware.js');
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : (fail++, console.log('FAIL:', m)); };
const rq = (body, h = {}, method = 'POST') => new Request('http://x/', { method, headers: { 'content-type': 'application/json', 'cf-connecting-ip': h.ip || '1.1.1.1', ...h }, body: method === 'GET' ? undefined : JSON.stringify(body) });
let n = 0;
const base = o => ({ name: 'Ayesha Bibi', father: 'Ali', gender: 'Female', cnic: '', mobile: '0300' + String(1000000 + (++n)), email: 'a@b.pk', province: 'KP', city: 'Peshawar', institution: 'KMU', designation: '', pnc: '', category: 'Student', method: 'Easypaisa', txn_id: 'T' + (59096780000 + n), consent: true, ...o });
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

// privacy (Phase 2): gender optional, payment method allowlisted, father/CNIC not required/stored
[s, a] = await R({ gender: '', father: '', cnic: '35202-1234567-1', txn_id: 'PRIV00000001', mobile: '03011000020' }); ok(s === 200, 'register without gender/father ok: ' + s);
ok(row(a.code).gender === '' && (row(a.code).father === null || row(a.code).father === '') && (row(a.code).cnic === null || row(a.code).cnic === ''), 'father/cnic ignored, not stored');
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
ok(dM.actor === 'admin' && dM.action === 'approve' && dM.old_status === 'pending' && dM.new_status === 'approved' && dM.reason === 'manual review', 'decisions row fields: ' + JSON.stringify(dM));
// scan
const tok = row(a.code).qr_token; const G = { 'x-admin-key': env.GATE_KEY };
const S = async (t, h = G) => (await scan.onRequestPost({ request: rq({ token: t }, h), env })).json();
let sc1 = await S(tok); ok(sc1.result === 'ok' && sc1.category === 'Student' && sc1.institution === 'KMU', 'scan first ok + category/institution');
let sc2 = await S(tok); ok(sc2.result === 'used' && sc2.category === 'Student' && sc2.institution === 'KMU' && sc2.at, 'scan second used + category/institution + first-entry time');
// rejected-after-approval unused token => invalid
[s, a] = await R({ txn_id: 'MANUAL000002', mobile: '03033000002' }); const M2 = row(a.code);
await dec.onRequestPost({ request: rq({ action: 'approve', id: M2.id, reason: 'manual review' }, A), env });
const tok2 = row(a.code).qr_token;
await dec.onRequestPost({ request: rq({ action: 'reject', id: M2.id, note: 'x', reason: 'payment not verified' }, A), env });
ok((await S(tok2)).result === 'invalid', 'rejected token invalid at gate');
ok(decCount(M2.id) === 2, 'approve + reject both logged for M2');
const dM2 = db.prepare("SELECT * FROM decisions WHERE reg_id=? AND action='reject'").get(M2.id);
ok(dM2 && dM2.actor === 'admin' && dM2.old_status === 'approved' && dM2.new_status === 'rejected' && dM2.reason === 'payment not verified', 'reject of approved pass logged: ' + JSON.stringify(dM2));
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
console.log(`passed ${pass}, failed ${fail}`);
