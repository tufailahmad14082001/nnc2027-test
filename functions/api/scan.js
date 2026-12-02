import { json, guard, limited, readJson } from '../../lib/util.js';
export async function onRequestPost({ request, env }) {
  const denied = await guard(request, env, true); if (denied) return denied;
  const ip = request.headers.get('cf-connecting-ip') || 'x';
  if (await limited(env, 'scan:' + ip, 300, 60)) return json({ error: 'Slow down.' }, 429);
  const b = await readJson(request, 2 * 1024 * 1024);
  if (b instanceof Response) return b;
  const t = String(b.token || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{24}$/.test(t)) return json({ result: 'invalid' });
  const now = new Date().toISOString();
  const up = await env.DB.prepare("UPDATE registrations SET used_at=? WHERE qr_token=? AND status='approved' AND used_at IS NULL").bind(now, t).run();
  const r = await env.DB.prepare('SELECT name,category,institution,used_at,status FROM registrations WHERE qr_token=?').bind(t).first();
  if (!r || r.status !== 'approved') return json({ result: 'invalid' });
  if (up.meta.changes === 1) return json({ result: 'ok', name: r.name, category: r.category, institution: r.institution });
  return json({ result: 'used', name: r.name, category: r.category, institution: r.institution, at: r.used_at });
}
