import { json, normMobile, limited, readJson, entryCode, entryWindow } from '../../lib/util.js';
// POST /api/pass-code {code, mobile}
// Returns the current rotating gate entry code for an approved, unused pass.
// The entry code is an 8-char HMAC (keyed by the registration's qr_token) over the
// current 60-second window, so a photographed / copied pass stops working a minute
// later. The gate (scan.js) accepts the current window and the previous one.
export async function onRequestPost({ request, env }) {
  const ip = request.headers.get('cf-connecting-ip') || 'x';
  const b = await readJson(request, 2 * 1024 * 1024);
  if (b instanceof Response) return b;
  const code = String(b.code || '').trim().toUpperCase().slice(0, 30);
  const mobile = normMobile(b.mobile);
  if (!code) return json({ error: 'Pass not available.' }, 404);
  if (await limited(env, 'pc:' + code, 30, 600) || await limited(env, 'pci:' + ip, 60, 600))
    return json({ error: 'Too many attempts. Wait 10 minutes.' }, 429);
  const r = await env.DB.prepare(
    'SELECT name,mobile,status,fee,qr_token,used_at,code,note,category,institution,gender,cnic FROM registrations WHERE code=?'
  ).bind(code).first();
  if (!r || r.mobile !== mobile || r.status !== 'approved' || r.used_at || !r.qr_token)
    return json({ error: 'Pass not available.' }, 404);
  const entry = await entryCode(r.qr_token, entryWindow());
  const expiresIn = 60 - (Math.floor(Date.now() / 1000) % 60);
  return json({ entry, expiresIn });
}
