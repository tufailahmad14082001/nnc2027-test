import { json, isAdmin } from '../../../lib/util.js';
export async function onRequestGet({ request, env }) {
  if (!isAdmin(request, env)) return json({ error: 'Wrong admin key.' }, 401);
  const s = new URL(request.url).searchParams.get('status') || 'pending';
  if (!['pending', 'approved', 'rejected'].includes(s)) return json({ error: 'Bad status.' }, 400);
  const { results } = await env.DB.prepare(
    'SELECT id,code,name,mobile,category,institution,city,fee,period,txn_id,method,matched_line,note,used_at,created_at FROM registrations WHERE status=? ORDER BY created_at DESC LIMIT 500').bind(s).all();
  const c = await env.DB.prepare("SELECT status, COUNT(*) n, SUM(fee) total FROM registrations GROUP BY status").all();
  return json({ rows: results, counts: c.results });
}
