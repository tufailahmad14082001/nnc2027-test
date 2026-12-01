import { json, isAdmin, rand, sha } from '../../../lib/util.js';
// Paste a bank / Easypaisa / JazzCash statement. A pending student is approved when ONE transaction
// block contains BOTH their transaction ID and their exact fee. A block is a group of lines separated
// by blank lines (a single line on its own is a block too), so it works when the app puts the ID on one
// line and the amount on another. Groups longer than 6 lines only match per line, so a long paste with
// no blank lines behaves exactly as before. Each block can approve only one person, ever.
// Transaction IDs shorter than 8 characters never auto-match.
export async function onRequestPost({ request, env }) {
  if (!isAdmin(request, env)) return json({ error: 'Wrong admin key.' }, 401);
  const b = await request.json().catch(() => ({}));
  const rawLines = String(b.csv || '').split(/\r?\n/).slice(0, 20000);
  // Split into blocks on blank lines, keeping each line's raw text.
  const blocks = [];
  let cur = [];
  for (const raw of rawLines) {
    if (!raw.trim()) { if (cur.length) { blocks.push(cur); cur = []; } continue; }
    cur.push(raw);
  }
  if (cur.length) blocks.push(cur);
  if (!blocks.length) return json({ error: 'Statement is empty.' }, 400);
  const norm = l => ({ raw: l, alnum: l.toUpperCase().replace(/[^A-Z0-9]/g, ''),
    nums: (l.match(/(?<![A-Za-z0-9])\d{1,3}(?:,\d{3})+(?:\.\d+)?(?![A-Za-z0-9])|(?<![A-Za-z0-9])\d+(?:\.\d+)?(?![A-Za-z0-9])/g) || []).map(x => parseFloat(x.replace(/,/g, ''))) });
  // A match unit is either one line, or a whole block of 2-6 lines (ID on one line, amount on another).
  const units = [];
  for (const g of blocks) {
    if (g.length === 1 || g.length > 6) { for (const l of g) units.push([norm(l)]); }
    else units.push(g.map(norm));
  }
  const { results } = await env.DB.prepare("SELECT id,name,txn_norm,fee FROM registrations WHERE status='pending'").all();
  const approved = [], left = []; const now = new Date().toISOString();
  for (const r of results) {
    const hit = r.txn_norm.length >= 8 ? units.find(u => {
      const alnum = u.map(x => x.alnum).join('');
      const nums = u.flatMap(x => x.nums);
      return alnum.includes(r.txn_norm) && nums.includes(r.fee);
    }) : null;
    if (!hit) { left.push(r.name); continue; }
    const text = hit.map(x => x.raw).join(' | ');
    try {
      const u = await env.DB.prepare("UPDATE registrations SET status='approved',qr_token=?,claimed_line=?,matched_line=?,decided_at=? WHERE id=? AND status='pending'")
        .bind(rand(24), await sha(hit.map(x => x.alnum).join('')), text.slice(0, 300), now, r.id).run();
      if (u.meta.changes) approved.push({ name: r.name, line: text.slice(0, 120) });
    } catch (e) { left.push(r.name + ' (statement line already used)'); }
  }
  return json({ approved, left });
}
