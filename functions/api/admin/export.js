import { guardAdmin } from '../../../lib/util.js';
// Download a full backup of every registration (all statuses) as a CSV file.
// Finance should download this regularly and keep a copy off the system.
// Read-only: viewers (President view-only login) are allowed too.
// Completeness (audit P1-3, Phase 2): rows are read in batches of 1,000 until exhausted,
// up to MAX_ROWS (50,000). If the database holds more, the export stops at the cap and
// flags it — the x-export-incomplete header tells the UI the backup is NOT complete.
// The x-exported-rows header always carries the exported row count so the UI can show it.
const MAX_ROWS = 50000, BATCH = 1000;
const head = ['code', 'name', 'mobile', 'email', 'category', 'institution', 'city', 'province', 'gender', 'cnic', 'fee', 'period', 'status', 'txn_id', 'method', 'matched_line', 'note', 'created_at', 'decided_at', 'decided_by', 'used_at'];
export async function onRequestGet({ request, env }) {
  const auth = await guardAdmin(request, env, false); if (auth instanceof Response) return auth;
  const esc = v => { let s = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; /* stop spreadsheet formulas */ return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const lines = [head.join(',')];
  let exported = 0, incomplete = false, cursor = null, curCreated = null;
  for (;;) {
    const take = Math.min(BATCH, MAX_ROWS - exported);
    if (take <= 0) {
      // At the cap: probe one row past the cursor — only flag incomplete if more rows exist.
      const more = await env.DB.prepare(
        'SELECT id FROM registrations WHERE (created_at < ? OR (created_at = ? AND id < ?)) ORDER BY created_at DESC, id DESC LIMIT 1')
        .bind(curCreated, curCreated, cursor).first();
      incomplete = !!more;
      break;
    }
    let results;
    if (cursor) {
      ({ results } = await env.DB.prepare(
        `SELECT id,${head.join(',')} FROM registrations WHERE (created_at < ? OR (created_at = ? AND id < ?)) ORDER BY created_at DESC, id DESC LIMIT ?`)
        .bind(curCreated, curCreated, cursor, take).all());
    } else {
      ({ results } = await env.DB.prepare(
        `SELECT id,${head.join(',')} FROM registrations ORDER BY created_at DESC, id DESC LIMIT ?`).bind(take).all());
    }
    for (const r of results) lines.push(head.map(k => esc(r[k])).join(','));
    exported += results.length;
    if (results.length < take) break; // exhausted
    const last = results[results.length - 1];
    cursor = last.id; curCreated = last.created_at;
  }
  const csv = lines.join('\n');
  const day = new Date().toISOString().slice(0, 10);
  const headers = { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="nnc2027-test-backup-' + day + '.csv"',
    'cache-control': 'no-store', 'x-exported-rows': String(exported) };
  if (incomplete) headers['x-export-incomplete'] = 'true';
  return new Response(csv, { headers });
}
