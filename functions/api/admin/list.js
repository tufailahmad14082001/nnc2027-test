import { json, guardAdmin } from '../../../lib/util.js';
// Cursor (keyset) pagination (audit P1-3, Phase 2): ?status=pending&cursor=<last id>&limit=<n>.
// limit defaults to 50, max 100. Rows are ordered created_at DESC, id DESC; the cursor is
// the id of the last row of the previous page. nextCursor is null when there are no more rows.
// Read-only: viewers (President view-only login) are allowed too.
const COLS = 'id,code,name,mobile,email,province,gender,cnic,category,institution,city,fee,period,txn_id,method,matched_line,note,used_at,created_at,decided_by';
export async function onRequestGet({ request, env }) {
  const auth = await guardAdmin(request, env, false); if (auth instanceof Response) return auth;
  const p = new URL(request.url).searchParams;
  const s = p.get('status') || 'pending';
  if (!['pending', 'approved', 'rejected'].includes(s)) return json({ error: 'Bad status.' }, 400);
  let limit = parseInt(p.get('limit') || '50', 10);
  if (!Number.isFinite(limit) || limit < 1) limit = 50;
  if (limit > 100) limit = 100;
  const cursor = p.get('cursor') || null;
  let results;
  if (cursor) {
    const cur = await env.DB.prepare('SELECT created_at FROM registrations WHERE id=?').bind(cursor).first();
    if (!cur) return json({ error: 'Bad cursor.' }, 400);
    ({ results } = await env.DB.prepare(
      `SELECT ${COLS} FROM registrations WHERE status=? AND (created_at < ? OR (created_at = ? AND id < ?)) ORDER BY created_at DESC, id DESC LIMIT ?`)
      .bind(s, cur.created_at, cur.created_at, cursor, limit + 1).all());
  } else {
    ({ results } = await env.DB.prepare(
      `SELECT ${COLS} FROM registrations WHERE status=? ORDER BY created_at DESC, id DESC LIMIT ?`).bind(s, limit + 1).all());
  }
  const nextCursor = results.length > limit ? results[limit - 1].id : null;
  if (results.length > limit) results = results.slice(0, limit);
  const c = await env.DB.prepare("SELECT status, COUNT(*) n, SUM(fee) total FROM registrations GROUP BY status").all();
  return json({ rows: results, nextCursor, counts: c.results });
}
