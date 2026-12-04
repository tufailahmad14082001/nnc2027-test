import { json, guardAdmin } from '../../../lib/util.js';
// GET /api/admin/activity — audit log of every approve/reject decision, newest first.
// Read-only, so viewers (President view-only login) are allowed too.
// Cursor (keyset) pagination like list.js: ?cursor=<last decision id>&limit=<n>.
// limit defaults to 50, max 100. Rows are ordered created_at DESC, id DESC.
// Each row joins its registration for the student name + code (a decision whose
// registration is missing still shows, with name/code null).
// { ok, rows: [{id, actor, action, old_status, new_status, reason, created_at, reg_id, name, code}], nextCursor }
export async function onRequestGet({ request, env }) {
  const auth = await guardAdmin(request, env, false);
  if (auth instanceof Response) return auth;
  const p = new URL(request.url).searchParams;
  let limit = parseInt(p.get('limit') || '50', 10);
  if (!Number.isFinite(limit) || limit < 1) limit = 50;
  if (limit > 100) limit = 100;
  const cursor = p.get('cursor') || null;
  const SEL = 'SELECT d.id, d.actor, d.action, d.old_status, d.new_status, d.reason, d.created_at, d.reg_id, r.name, r.code FROM decisions d LEFT JOIN registrations r ON r.id = d.reg_id';
  let results;
  if (cursor) {
    const cur = await env.DB.prepare('SELECT created_at FROM decisions WHERE id=?').bind(cursor).first();
    if (!cur) return json({ error: 'Bad cursor.' }, 400);
    ({ results } = await env.DB.prepare(
      `${SEL} WHERE (d.created_at < ? OR (d.created_at = ? AND d.id < ?)) ORDER BY d.created_at DESC, d.id DESC LIMIT ?`)
      .bind(cur.created_at, cur.created_at, cursor, limit + 1).all());
  } else {
    ({ results } = await env.DB.prepare(
      `${SEL} ORDER BY d.created_at DESC, d.id DESC LIMIT ?`).bind(limit + 1).all());
  }
  const nextCursor = results.length > limit ? results[limit - 1].id : null;
  if (results.length > limit) results = results.slice(0, limit);
  return json({ ok: true, rows: results, nextCursor });
}
