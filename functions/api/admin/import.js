import { json, guard, rand, sha, acceptableFees } from '../../../lib/util.js';
// Paste a bank / Easypaisa / JazzCash statement. A pending student is approved when ONE statement unit
// contains BOTH their transaction ID (as a whole token, never inside a longer number) and an accepted fee.
// A unit is one line. Only when the paste has real blank-line separators (two or more blocks) is a block of
// 2-6 lines treated as one unit (ID on one line, amount on another). A paste with no blank lines is always
// matched line by line, so two different payments can never be combined. Each unit approves one person, ever.
// Transaction IDs shorter than 8 characters never auto-match. Approvals are written in batches.
const ID_MIN = 8, MAX_JOIN = 5, CHUNK = 40;
const NUM_RE = /(?<![A-Za-z0-9])\d{1,3}(?:,\d{3})+(?:\.\d+)?(?![A-Za-z0-9])|(?<![A-Za-z0-9])\d+(?:\.\d+)?(?![A-Za-z0-9])/g;
const NAME_STOP = new Set(['MR', 'MRS', 'MS', 'MUHAMMAD', 'MOHAMMAD', 'MUHAMMED', 'KHAN']);
const norm = l => ({ raw: l, alnum: l.toUpperCase().replace(/[^A-Z0-9]/g, ''),
  tokens: l.toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean),
  nums: (l.match(NUM_RE) || []).map(x => parseFloat(x.replace(/,/g, ''))) });
export async function onRequestPost({ request, env }) {
  const denied = await guard(request, env); if (denied) return denied;
  const b = await request.json().catch(() => ({}));
  const rawLines = String(b.csv || '').split(/\r?\n/).slice(0, 20000);
  const blocks = []; let cur = [];
  for (const raw of rawLines) {
    if (!raw.trim()) { if (cur.length) { blocks.push(cur); cur = []; } continue; }
    cur.push(raw);
  }
  if (cur.length) blocks.push(cur);
  if (!blocks.length) return json({ error: 'Statement is empty.' }, 400);
  const useBlocks = blocks.length >= 2;
  const units = [];
  for (const g of blocks) {
    if (!useBlocks || g.length === 1 || g.length > 6) { for (const l of g) units.push([norm(l)]); }
    else units.push(g.map(norm));
  }
  // Index: every run of up to MAX_JOIN adjacent tokens on a line (joined) -> units that contain it.
  const index = new Map();
  units.forEach((u, ui) => {
    u.forEach(line => {
      const t = line.tokens;
      for (let i = 0; i < t.length; i++) {
        let j = '';
        for (let k = i; k < Math.min(t.length, i + MAX_JOIN); k++) {
          j += t[k]; if (j.length > 40) break;
          if (j.length >= ID_MIN) { let a = index.get(j); if (!a) index.set(j, a = new Set()); a.add(ui); }
        }
      }
    });
  });
  const { results } = await env.DB.prepare("SELECT id,name,mobile,category,created_at,txn_norm,fee FROM registrations WHERE status='pending' ORDER BY created_at").all();
  const used = new Set((await env.DB.prepare('SELECT claimed_line FROM registrations WHERE claimed_line IS NOT NULL').all()).results.map(r => r.claimed_line));
  const usedUnits = new Set(), plan = [], left = [];
  for (const r of results) {
    const cands = r.txn_norm.length >= ID_MIN ? index.get(r.txn_norm) : null;
    let hit = -1;
    if (cands) {
      const fees = acceptableFees(env, r.category, r.created_at, r.fee);
      for (const ui of cands) {
        if (usedUnits.has(ui)) continue;
        if (units[ui].flatMap(x => x.nums).some(n => fees.has(n))) { hit = ui; break; }
      }
    }
    if (hit < 0) { left.push(r.name); continue; }
    const u = units[hit], key = await sha(u.map(x => x.alnum).join(''));
    if (used.has(key)) { left.push(r.name + ' (statement line already used)'); continue; }
    usedUnits.add(hit); used.add(key);
    const text = u.map(x => x.raw).join(' | ');
    const upper = text.toUpperCase();
    const words = r.name.toUpperCase().split(/[^A-Z]+/).filter(w => w.length >= 3 && !NAME_STOP.has(w));
    const nameSeen = words.some(w => upper.includes(w)) || upper.replace(/\D/g, '').includes(r.mobile.slice(-7));
    plan.push({ r, key, text, nameSeen });
  }
  const approved = [], now = new Date().toISOString();
  const stmt = p => env.DB.prepare("UPDATE registrations SET status='approved',qr_token=?,claimed_line=?,matched_line=?,decided_at=? WHERE id=? AND status='pending'")
    .bind(rand(24), p.key, p.text.slice(0, 300), now, p.r.id);
  const ok = p => approved.push({ name: p.r.name, line: p.text.slice(0, 120), nameSeen: p.nameSeen });
  for (let i = 0; i < plan.length; i += CHUNK) {
    const part = plan.slice(i, i + CHUNK);
    try { await env.DB.batch(part.map(stmt)); part.forEach(ok); }
    catch {
      for (const p of part) {
        try { const u = await stmt(p).run(); if (u.meta.changes) ok(p); } catch { left.push(p.r.name + ' (statement line already used)'); }
      }
    }
  }
  return json({ approved, left });
}
