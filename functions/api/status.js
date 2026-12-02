import { json, normMobile, normTxn, limited, readJson } from '../../lib/util.js';
export async function onRequestPost({ request, env }) {
  const ip = request.headers.get('cf-connecting-ip') || 'x';
  const b = await readJson(request, 2 * 1024 * 1024);
  if (b instanceof Response) return b;
  const mobile = normMobile(b.mobile);
  const code = String(b.code || '').trim().toUpperCase().slice(0, 30);
  const txn = normTxn(b.txn || b.txn_id || '');
  const SEL = 'SELECT name,mobile,status,fee,qr_token,used_at,code,note,category,institution,gender,cnic FROM registrations ';
  let r = null;
  if (code) {
    if (await limited(env, 'st:' + ip, 15, 600) || await limited(env, 'stc:' + code, 8, 600))
      return json({ error: 'Too many attempts. Wait 10 minutes.' }, 429);
    r = await env.DB.prepare(SEL + 'WHERE code=?').bind(code).first();
    if (!r || r.mobile !== mobile) return json({ error: 'Code and mobile number do not match.' }, 404);
  } else if (txn) {
    // Forgotten-code lookup: the student proves identity with the mobile number
    // plus the transaction ID from their own payment receipt. Same rate limits
    // as the code path (per IP + per transaction ID). Prefer the live row if a
    // transaction ID was ever reused after a rejection.
    if (await limited(env, 'st:' + ip, 15, 600) || await limited(env, 'stt:' + txn, 8, 600))
      return json({ error: 'Too many attempts. Wait 10 minutes.' }, 429);
    r = await env.DB.prepare(SEL + "WHERE txn_norm=? ORDER BY (status='rejected') ASC, created_at DESC").bind(txn).first();
    if (!r || r.mobile !== mobile) return json({ error: 'Mobile number and transaction ID do not match.' }, 404);
  } else {
    return json({ error: 'Enter your registration code, or your transaction ID.' }, 400);
  }
  return json({ name: r.name, status: r.status, fee: r.fee, code: r.code, note: r.status === 'rejected' ? r.note : null,
    category: r.category || null, institution: r.institution || null,
    gender: r.gender || null, cnic: r.cnic || null,
    token: r.status === 'approved' ? r.qr_token : null, used: !!r.used_at });
}
