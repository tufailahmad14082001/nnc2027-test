import { json, guardAdmin } from '../../../lib/util.js';
// GET /api/admin/entered — who has entered the hall (pass scanned + allowed).
// Read-only, so viewers (President view-only login) are allowed too.
// A row is "entered" when used_at is set: scan.js sets used_at only on an
// allowed scan of an approved, unused pass, so every entered row is approved.
// { ok, count, rows: [{id,code,name,category,institution,city,used_at}] newest first }
// Rows are capped at 500; count is the true total (the UI notes it if capped).
export async function onRequestGet({ request, env }) {
  const auth = await guardAdmin(request, env, false);
  if (auth instanceof Response) return auth;
  const c = await env.DB.prepare('SELECT COUNT(*) n FROM registrations WHERE used_at IS NOT NULL').first();
  const { results } = await env.DB.prepare(
    `SELECT id,code,name,category,institution,city,used_at FROM registrations WHERE used_at IS NOT NULL ORDER BY used_at DESC, id DESC LIMIT 500`).all();
  return json({ ok: true, count: (c && c.n) || 0, rows: results || [] });
}
