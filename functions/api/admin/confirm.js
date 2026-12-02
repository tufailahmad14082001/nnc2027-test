import { json, guardAdmin, rand, clean, readJson } from '../../../lib/util.js';
// Second stage of the statement-import workflow (see functions/api/admin/import.js, which is
// preview-only). A finance operator reviews the preview candidates, then confirms selected ones
// here with a reason. Approving issues the QR token exactly as decide.js does (rand(24)) and
// writes one audit-log row per approval into the decisions table.
// Per-person logins: the actor recorded is the name of the person who confirmed
// (or 'Admin' for the legacy shared key), and registrations.decided_by is set to the same
// name. Viewers (President view-only) get 403.
// Only currently-pending registrations can be approved, and only while their transaction ID is
// still unused by any other non-rejected registration. Confirming an already-approved (or
// rejected) id fails per-id with "not pending" and changes nothing, so double-confirm is safe.
// Atomicity (Phase 2): the approval UPDATE and the decisions INSERT run in one env.DB.batch(),
// so either both happen or neither — an approval can never be left unlogged. If the UPDATE
// matched nothing (a concurrent confirm won the race), the audit row the batch just wrote is
// removed again, so the end state is exactly "no approval, no audit row".
export async function onRequestPost({ request, env }) {
  const auth = await guardAdmin(request, env, true); if (auth instanceof Response) return auth;
  const b = await readJson(request, 2 * 1024 * 1024);
  if (b instanceof Response) return b;
  const reason = clean(b.reason || '', 200);
  if (!reason) return json({ error: 'A reason is required to confirm approvals.' }, 400);
  if (!Array.isArray(b.ids) || !b.ids.length || !b.ids.every(x => typeof x === 'string' && x)) {
    return json({ error: 'ids must be a non-empty list of registration ids.' }, 400);
  }
  const now = new Date().toISOString();
  const results = [];
  for (const id of b.ids) {
    const row = await env.DB.prepare('SELECT id,code,txn_norm,status FROM registrations WHERE id=?').bind(id).first();
    if (!row) { results.push({ id, ok: false, error: 'not found' }); continue; }
    if (row.status !== 'pending') { results.push({ id, ok: false, error: 'not pending' }); continue; }
    const clash = await env.DB.prepare("SELECT id FROM registrations WHERE txn_norm=? AND status!='rejected' AND id!=?").bind(row.txn_norm, id).first();
    if (clash) { results.push({ id, ok: false, error: 'transaction ID already used' }); continue; }
    const token = rand(24), decId = rand(16);
    let res;
    try {
      res = await env.DB.batch([
        env.DB.prepare("UPDATE registrations SET status='approved',qr_token=?,decided_at=?,decided_by=?,note=NULL WHERE id=? AND status='pending'").bind(token, now, auth.name, id),
        env.DB.prepare('INSERT INTO decisions(id,reg_id,actor,action,old_status,new_status,reason,created_at) VALUES(?,?,?,?,?,?,?,?)')
          .bind(decId, id, auth.name, 'approve', 'pending', 'approved', reason, now),
      ]);
    } catch (e) {
      if (/UNIQUE/i.test(String(e.message))) { results.push({ id, ok: false, error: 'transaction ID already used' }); continue; }
      throw e;
    }
    if (!res[0].meta.changes) {
      await env.DB.prepare('DELETE FROM decisions WHERE id=?').bind(decId).run();
      results.push({ id, ok: false, error: 'not pending' }); continue;
    }
    results.push({ id, ok: true, code: row.code });
  }
  return json({ ok: true, results });
}
