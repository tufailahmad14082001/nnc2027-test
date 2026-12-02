import { json, guard } from '../../../lib/util.js';
// Download a full backup of every registration (all statuses) as a CSV file.
// Finance should download this regularly and keep a copy off the system.
export async function onRequestGet({ request, env }) {
  const denied = await guard(request, env); if (denied) return denied;
  const { results } = await env.DB.prepare(
    'SELECT code,name,mobile,email,category,institution,city,province,fee,period,status,txn_id,method,matched_line,note,created_at,decided_at,used_at FROM registrations ORDER BY created_at DESC LIMIT 5000').all();
  const head = ['code', 'name', 'mobile', 'email', 'category', 'institution', 'city', 'province', 'fee', 'period', 'status', 'txn_id', 'method', 'matched_line', 'note', 'created_at', 'decided_at', 'used_at'];
  const esc = v => { let s = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; /* stop spreadsheet formulas */ return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const csv = [head.join(',')].concat(results.map(r => head.map(k => esc(r[k])).join(','))).join('\n');
  const day = new Date().toISOString().slice(0, 10);
  return new Response(csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="nnc2027-test-backup-' + day + '.csv"', 'cache-control': 'no-store' } });
}
