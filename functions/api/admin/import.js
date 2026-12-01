import { json, isAdmin, rand, sha } from '../../../lib/util.js';
// Paste a bank / Easypaisa / JazzCash statement. A pending student is approved only when ONE statement line
// contains BOTH their transaction ID and their exact fee. Each line can approve only one person, ever.
export async function onRequestPost({ request, env }) {
  if (!isAdmin(request, env)) return json({ error: 'Wrong admin key.' }, 401);
  const b = await request.json().catch(() => ({}));
  const lines = String(b.csv || '').split(/\r?\n/).filter(l => l.trim()).slice(0, 20000);
  if (!lines.length) return json({ error: 'Statement is empty.' }, 400);
  const L = lines.map(raw => ({ raw, alnum: raw.toUpperCase().replace(/[^A-Z0-9]/g, ''),
    nums: (raw.match(/(?<![A-Za-z0-9])\d{1,3}(?:,\d{3})+(?:\.\d+)?(?![A-Za-z0-9])|(?<![A-Za-z0-9])\d+(?:\.\d+)?(?![A-Za-z0-9])/g) || []).map(x => parseFloat(x.replace(/,/g, ''))) }));
  const { results } = await env.DB.prepare("SELECT id,name,txn_norm,fee FROM registrations WHERE status='pending'").all();
  const approved = [], left = []; const now = new Date().toISOString();
  for (const r of results) {
    const hit = r.txn_norm.length >= 8 ? L.find(l => l.alnum.includes(r.txn_norm) && l.nums.includes(r.fee)) : null;
    if (!hit) { left.push(r.name); continue; }
    try {
      const u = await env.DB.prepare("UPDATE registrations SET status='approved',qr_token=?,claimed_line=?,matched_line=?,decided_at=? WHERE id=? AND status='pending'")
        .bind(rand(24), await sha(hit.alnum), hit.raw.slice(0, 300), now, r.id).run();
      if (u.meta.changes) approved.push({ name: r.name, line: hit.raw.slice(0, 120) });
    } catch (e) { left.push(r.name + ' (statement line already used)'); }
  }
  return json({ approved, left });
}
