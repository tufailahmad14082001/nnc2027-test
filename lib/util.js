export const json = (d, s = 200) => new Response(JSON.stringify(d), {
  status: s, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const AL = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const rand = n => [...crypto.getRandomValues(new Uint8Array(n))].map(x => AL[x % 32]).join('');
export const normTxn = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const normMobile = s => { let d = String(s || '').replace(/\D/g, ''); if (d.startsWith('0092')) d = '0' + d.slice(4); else if (d.startsWith('92')) d = '0' + d.slice(2); return d; };
export const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, n);
export async function sha(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
export function safeEq(a, b) {
  a = String(a); b = String(b); let r = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) r |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return r === 0;
}
export const isAdmin = (req, env) => !!env.ADMIN_KEY && safeEq(req.headers.get('x-admin-key') || '', env.ADMIN_KEY);
export const isGate = (req, env) => {
  const k = req.headers.get('x-admin-key') || '';
  return (!!env.GATE_KEY && safeEq(k, env.GATE_KEY)) || (!!env.ADMIN_KEY && safeEq(k, env.ADMIN_KEY));
};
export async function limited(env, key, max, sec) {
  const now = Math.floor(Date.now() / 1000);
  if (Math.random() < 0.02) await env.DB.prepare('DELETE FROM rate WHERE reset_at < ?').bind(now).run();
  const r = await env.DB.prepare(
    `INSERT INTO rate(k,n,reset_at) VALUES(?,1,?)
     ON CONFLICT(k) DO UPDATE SET n = CASE WHEN reset_at < ? THEN 1 ELSE n+1 END,
       reset_at = CASE WHEN reset_at < ? THEN ? ELSE reset_at END
     RETURNING n`
  ).bind(key, now + sec, now, now, now + sec).first();
  return r.n > max;
}
// Returns null when the key is right; otherwise a ready 401/429 response. Wrong keys are rate limited per IP.
export async function guard(req, env, gate = false) {
  if (gate ? isGate(req, env) : isAdmin(req, env)) return null;
  const ip = req.headers.get('cf-connecting-ip') || 'x';
  if (await limited(env, 'badkey:' + ip, 20, 600)) return json({ error: 'Too many wrong keys. Wait 10 minutes.' }, 429);
  return json({ error: gate ? 'Wrong gate key.' : 'Wrong admin key.' }, 401);
}
const FEES = { early: { student: 300, other: 500 }, regular: { student: 500, other: 700 } };
export function earlyEnd(env) {
  const t = Date.parse(env.EARLY_BIRD_END);
  if (Number.isNaN(t)) throw new Error('EARLY_BIRD_END is missing or invalid');
  return t;
}
export function feeFor(env, category, now = Date.now()) {
  const student = category === 'Student';
  const early = now <= earlyEnd(env);
  return { period: early ? 'Early Bird' : 'Regular', fee: FEES[early ? 'early' : 'regular'][student ? 'student' : 'other'] };
}
// Fees a statement line may legitimately show for a registration.
// Grace REMOVED (audit P0-4 / P1-4, Phase 2): after the Early Bird deadline only the
// Regular fee is acceptable. The registration-time grace window could approve an Early
// Bird amount without any proof the payment itself was made before the deadline.
export function acceptableFees(env, category, createdAtIso, fee) {
  return new Set([fee]);
}
// Read a JSON request body with a byte-size cap. Returns the parsed body, or a ready
// Response (413 when over the cap, 400 when malformed) that the handler returns as-is.
// The byte length is checked BEFORE JSON.parse, so an oversized body is never parsed.
export async function readJson(req, maxBytes) {
  const len = Number(req.headers.get('content-length'));
  if (Number.isFinite(len) && len > maxBytes) return json({ error: 'Request too large.' }, 413);
  const raw = await req.text();
  if (new TextEncoder().encode(raw).length > maxBytes) return json({ error: 'Request too large.' }, 413);
  try { return JSON.parse(raw); } catch { return json({ error: 'Bad request.' }, 400); }
}
export async function turnstileOk(env, token, ip) {
  if (!env.TURNSTILE_SECRET) return true;
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST', body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token || '', remoteip: ip }) });
  return !!(await r.json()).success;
}
