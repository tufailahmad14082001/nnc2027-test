import { json, guardAdmin } from '../../../lib/util.js';
// GET /api/admin/stats — graphs data for the finance dashboard. Read-only, so viewers
// (President view-only login) are allowed too.
// { days: [{date, registrations, approved, amount}] for the last 30 days (UTC dates),
//   byCategory: [{category, n, approved, amount}], byProvince: [{province, n, approved, amount}] }
// "amount" is the sum of fees of APPROVED registrations only (money actually collected).
export async function onRequestGet({ request, env }) {
  const auth = await guardAdmin(request, env, false);
  if (auth instanceof Response) return auth;
  const days = [];
  const today = new Date(); today.setUTCHours(0, 0, 0, 0);
  for (let i = 29; i >= 0; i--) days.push(new Date(today.getTime() - i * 86400000).toISOString().slice(0, 10));
  const start = days[0] + 'T00:00:00.000Z';
  const { results } = await env.DB.prepare(
    `SELECT substr(created_at,1,10) d, COUNT(*) n,
      SUM(CASE WHEN status='approved' THEN 1 ELSE 0 END) appr,
      SUM(CASE WHEN status='approved' THEN fee ELSE 0 END) amt
     FROM registrations WHERE created_at >= ? GROUP BY d`).bind(start).all();
  const byDay = days.map(d => {
    const r = results.find(x => x.d === d);
    return { date: d, registrations: r ? r.n : 0, approved: r ? (r.appr || 0) : 0, amount: r ? (r.amt || 0) : 0 };
  });
  const byCat = (await env.DB.prepare(
    `SELECT category, COUNT(*) n,
      SUM(CASE WHEN status='approved' THEN 1 ELSE 0 END) approved,
      SUM(CASE WHEN status='approved' THEN fee ELSE 0 END) amount
     FROM registrations GROUP BY category ORDER BY n DESC`).all()).results;
  const byProv = (await env.DB.prepare(
    `SELECT province, COUNT(*) n,
      SUM(CASE WHEN status='approved' THEN 1 ELSE 0 END) approved,
      SUM(CASE WHEN status='approved' THEN fee ELSE 0 END) amount
     FROM registrations GROUP BY province ORDER BY n DESC`).all()).results;
  return json({ ok: true, days: byDay, byCategory: byCat, byProvince: byProv });
}
