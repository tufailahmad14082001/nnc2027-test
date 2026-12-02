import { json, normMobile, limited, readJson } from '../../lib/util.js';
export async function onRequestPost({ request, env }) {
  const ip = request.headers.get('cf-connecting-ip') || 'x';
  const b = await readJson(request, 2 * 1024 * 1024);
  if (b instanceof Response) return b;
  const code = String(b.code || '').trim().toUpperCase().slice(0, 30);
  if (await limited(env, 'st:' + ip, 15, 600) || await limited(env, 'stc:' + code, 8, 600))
    return json({ error: 'Too many attempts. Wait 10 minutes.' }, 429);
  const r = await env.DB.prepare('SELECT name,mobile,status,fee,qr_token,used_at,code,note FROM registrations WHERE code=?').bind(code).first();
  if (!r || r.mobile !== normMobile(b.mobile)) return json({ error: 'Code and mobile number do not match.' }, 404);
  return json({ name: r.name, status: r.status, fee: r.fee, code: r.code, note: r.status === 'rejected' ? r.note : null,
    token: r.status === 'approved' ? r.qr_token : null, used: !!r.used_at });
}
