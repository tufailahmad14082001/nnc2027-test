import { json, guardAdmin, sha, acceptableFees, readJson } from '../../../lib/util.js';
// PREVIEW ONLY — this endpoint never changes a registration status and never issues a QR token.
// Paste a bank / Easypaisa / JazzCash statement. A pending student becomes a match CANDIDATE when
// ONE statement unit contains BOTH their transaction ID (as a whole token, never inside a longer
// number) and an accepted fee. A unit is one line. Only when the paste has real blank-line
// separators (two or more blocks) is a block of 2-6 lines treated as one unit (ID on one line,
// amount on another). A paste with no blank lines is always matched line by line, so two different
// payments can never be combined. Each unit matches one person, ever. Transaction IDs shorter than
// 8 characters never match. A finance operator reviews the candidates and approves selected ones
// separately via POST /api/admin/confirm, with a reason recorded in the decisions audit log.
const ID_MIN = 8, MAX_JOIN = 5;
const NUM_RE = /(?<![A-Za-z0-9])\d{1,3}(?:,\d{3})+(?:\.\d+)?(?![A-Za-z0-9])|(?<![A-Za-z0-9])\d+(?:\.\d+)?(?![A-Za-z0-9])/g;
const NAME_STOP = new Set(['MR', 'MRS', 'MS', 'MUHAMMAD', 'MOHAMMAD', 'MUHAMMED', 'KHAN']);
const norm = l => ({ raw: l, alnum: l.toUpperCase().replace(/[^A-Z0-9]/g, ''),
  tokens: l.toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean),
  nums: (l.match(NUM_RE) || []).map(x => parseFloat(x.replace(/,/g, ''))) });
export async function onRequestPost({ request, env }) {
  // Statement matching is a finance action: viewers (President view-only) get 403.
  const auth = await guardAdmin(request, env, true); if (auth instanceof Response) return auth;
  const b = await readJson(request, 2 * 1024 * 1024);
  if (b instanceof Response) return b;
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
  const { results } = await env.DB.prepare("SELECT id,code,name,mobile,category,created_at,txn_id,txn_norm,fee FROM registrations WHERE status='pending' ORDER BY created_at").all();
  const used = new Set((await env.DB.prepare('SELECT claimed_line FROM registrations WHERE claimed_line IS NOT NULL').all()).results.map(r => r.claimed_line));
  const usedUnits = new Set(), candidates = [];
  for (const r of results) {
    const cands = r.txn_norm.length >= ID_MIN ? index.get(r.txn_norm) : null;
    let hit = -1, amount = null;
    if (cands) {
      const fees = acceptableFees(env, r.category, r.created_at, r.fee);
      for (const ui of cands) {
        if (usedUnits.has(ui)) continue;
        const nums = units[ui].flatMap(x => x.nums);
        const m = nums.find(n => fees.has(n));
        if (m !== undefined) { hit = ui; amount = m; break; }
      }
    }
    if (hit < 0) continue;
    const u = units[hit], key = await sha(u.map(x => x.alnum).join(''));
    if (used.has(key)) continue; // statement line already claimed by an approved registration
    usedUnits.add(hit); used.add(key);
    const text = u.map(x => x.raw).join(' | ');
    const upper = text.toUpperCase();
    const words = r.name.toUpperCase().split(/[^A-Z]+/).filter(w => w.length >= 3 && !NAME_STOP.has(w));
    const nameSeen = words.some(w => upper.includes(w));
    const phoneSeen = upper.replace(/\D/g, '').includes(r.mobile.slice(-7));
    const warnings = [];
    if (!nameSeen && !phoneSeen) warnings.push('CHECK SENDER');
    const confidence = (nameSeen || phoneSeen) ? 'high' : 'medium';
    candidates.push({ id: r.id, code: r.code, name: r.name, mobile: r.mobile, category: r.category,
      fee: r.fee, txn: r.txn_id, amount, nameSeen, phoneSeen, warnings, confidence });
  }
  return json({ ok: true, candidates });
}
