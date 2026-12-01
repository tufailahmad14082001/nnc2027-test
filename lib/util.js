export const json = (d, s = 200) => new Response(JSON.stringify(d), {
  status: s, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const AL = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const rand = n => [...crypto.getRandomValues(new Uint8Array(n))].map(x => AL[x % 32]).join('');
export const normTxn = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const normMobile = s => { let d = String(s || '').replace(/\D/g, ''); if (d.startsWith('92')) d = '0' + d.slice(2); return d; };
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
  await env.DB.prepare('DELETE FROM rate WHERE reset_at < ?').bind(now).run();
  const r = await env.DB.prepare(
    'INSERT INTO rate(k,n,reset_at) VALUES(?,1,?) ON CONFLICT(k) DO UPDATE SET n=n+1 RETURNING n'
  ).bind(key, now + sec).first();
  return r.n > max;
}
export function feeFor(env, category, now = Date.now()) {
  const student = category === 'Student';
  const early = now <= Date.parse(env.EARLY_BIRD_END);
  return { period: early ? 'Early Bird' : 'Regular', fee: student ? (early ? 300 : 500) : (early ? 500 : 700) };
}
export async function turnstileOk(env, token, ip) {
  if (!env.TURNSTILE_SECRET) return true;
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST', body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token || '', remoteip: ip }) });
  return !!(await r.json()).success;
}
