import { json, guard, limited, readJson, entryCode, entryWindow } from '../../lib/util.js';
// Rotating QR: the gate accepts ONLY the combined format "CODE:ENTRY", where ENTRY is
// the 8-char HMAC entry code for the current (or previous) 60-second window, keyed by
// the registration's qr_token (see lib/util.js entryCode/entryWindow). The old raw
// 24-char qr_token is REJECTED, so a photographed pass cannot be reused later.
export async function onRequestPost({ request, env }) {
  const denied = await guard(request, env, true); if (denied) return denied;
  const ip = request.headers.get('cf-connecting-ip') || 'x';
  if (await limited(env, 'scan:' + ip, 300, 60)) return json({ error: 'Slow down.' }, 429);
  const b = await readJson(request, 2 * 1024 * 1024);
  if (b instanceof Response) return b;
  const t = String(b.token || '').trim().toUpperCase();
  if (!/^NNC27-[A-Z0-9]{10}:[0-9A-F]{8}$/.test(t)) return json({ result: 'invalid' });
  const [code, entry] = t.split(':');
  const r = await env.DB.prepare(
    'SELECT name,category,institution,used_at,status,qr_token FROM registrations WHERE code=?'
  ).bind(code).first();
  if (!r || r.status !== 'approved' || !r.qr_token) return json({ result: 'invalid' });
  if (r.used_at) return json({ result: 'used', name: r.name, category: r.category, institution: r.institution, at: r.used_at });
  const w = entryWindow();
  const cur = await entryCode(r.qr_token, w);
  const prev = await entryCode(r.qr_token, w - 1);
  if (entry !== cur && entry !== prev) return json({ result: 'invalid' });
  const now = new Date().toISOString();
  const up = await env.DB.prepare(
    "UPDATE registrations SET used_at=? WHERE code=? AND status='approved' AND used_at IS NULL"
  ).bind(now, code).run();
  if (up.meta.changes === 1) return json({ result: 'ok', name: r.name, category: r.category, institution: r.institution });
  const r2 = await env.DB.prepare('SELECT name,category,institution,used_at FROM registrations WHERE code=?').bind(code).first();
  return json({ result: 'used', name: r2.name, category: r2.category, institution: r2.institution, at: r2.used_at });
}
