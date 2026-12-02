import { json, sha, rand, safeEq, limited, readJson } from '../../../lib/util.js';
// Per-person login for the finance dashboard.
// POST {key} -> {name, role, token} when the key matches a row in admin_users
// (the key is SHA-256 hashed and looked up by key_hash; the key itself is never stored).
// Sessions last 7 days. The legacy shared ADMIN_KEY also logs in here
// (role 'admin', name 'Admin') but returns no session token — the caller keeps
// using x-admin-key exactly as before. Wrong keys are rate-limited per IP.
export async function onRequestPost({ request, env }) {
  const b = await readJson(request, 2 * 1024);
  if (b instanceof Response) return b;
  const key = String(b.key || '');
  if (!key) return json({ error: 'Enter your key.' }, 400);
  const hash = await sha(key);
  const u = await env.DB.prepare('SELECT id,name,role FROM admin_users WHERE key_hash=?').bind(hash).first();
  if (u) {
    const token = rand(32);
    const now = new Date();
    const exp = new Date(now.getTime() + 7 * 24 * 3600 * 1000).toISOString();
    await env.DB.prepare('INSERT INTO sessions(token,user_id,created_at,expires_at) VALUES(?,?,?,?)')
      .bind(token, u.id, now.toISOString(), exp).run();
    return json({ ok: true, name: u.name, role: u.role, token });
  }
  if (env.ADMIN_KEY && safeEq(key, env.ADMIN_KEY)) {
    return json({ ok: true, name: 'Admin', role: 'admin', token: null, legacy: true });
  }
  const ip = request.headers.get('cf-connecting-ip') || 'x';
  if (await limited(env, 'badlogin:' + ip, 20, 600)) return json({ error: 'Too many wrong keys. Wait 10 minutes.' }, 429);
  return json({ error: 'Wrong key.' }, 401);
}
