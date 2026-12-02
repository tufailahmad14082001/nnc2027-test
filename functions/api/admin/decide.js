import { json, guardAdmin, rand, clean, readJson } from '../../../lib/util.js';
// Approving a registration also sends the student a confirmation email, when email is configured
// (Cloudflare secrets RESEND_API_KEY and EMAIL_FROM). Without those secrets the approval still
// works and the email is skipped. The email never blocks or fails an approval.
// Audit (P1-7, Phase 2): every manual approve/reject needs a non-empty reason and writes one
// row into the decisions table. Per-person logins: the actor recorded is the name of the person
// who approved/rejected (or 'Admin' for the legacy shared key), and registrations.decided_by
// is set to the same name. Viewers (President view-only) get 403.
// Rejecting an already-approved pass is allowed only while it has not been used at the gate
// (used_at IS NULL); that rejection is logged too.
export async function onRequestPost({ request, env }) {
  const auth = await guardAdmin(request, env, true); if (auth instanceof Response) return auth;
  const b = await readJson(request, 2 * 1024 * 1024);
  if (b instanceof Response) return b;
  if (typeof b.id !== 'string' || !b.id) return json({ error: 'Bad id.' }, 400);
  const reason = clean(b.reason || '', 200);
  if (!reason) return json({ error: 'A reason is required for manual approve/reject.' }, 400);
  const now = new Date().toISOString();
  const log = (id, oldStatus, newStatus) => env.DB.prepare(
    'INSERT INTO decisions(id,reg_id,actor,action,old_status,new_status,reason,created_at) VALUES(?,?,?,?,?,?,?,?)')
    .bind(rand(16), id, auth.name, newStatus === 'approved' ? 'approve' : 'reject', oldStatus, newStatus, reason, now).run();
  if (b.action === 'approve') {
    const row = await env.DB.prepare('SELECT email,name,code,fee,period,status FROM registrations WHERE id=?').bind(b.id).first();
    if (!row) return json({ error: 'Registration not found.' }, 404);
    let u;
    try {
      u = await env.DB.prepare("UPDATE registrations SET status='approved',qr_token=?,decided_at=?,decided_by=?,note=NULL WHERE id=? AND status!='approved'").bind(rand(24), now, auth.name, b.id).run();
    } catch (e) {
      if (/UNIQUE/i.test(String(e.message))) return json({ error: 'Cannot approve: another active registration already uses this mobile number or transaction ID.' }, 409);
      throw e;
    }
    if (u.meta.changes) await log(b.id, row.status, 'approved');
    let email = 'skipped';
    if (u.meta.changes && row && row.email && env.RESEND_API_KEY && env.EMAIL_FROM) {
      try {
        const res = await fetch('https://api.resend.com/emails', { method: 'POST',
          headers: { 'Authorization': 'Bearer ' + env.RESEND_API_KEY, 'content-type': 'application/json' },
          body: JSON.stringify({ from: env.EMAIL_FROM, to: row.email,
            subject: 'National Nurses Convention 2027 — registration approved',
            text: 'Assalam-o-Alaikum ' + row.name + ',\n\nYour registration for the National Nurses Convention 2027 is approved.\nRegistration code: ' + row.code + '\nFee: Rs ' + row.fee + ' (' + row.period + ')\n\nGet your QR pass here: https://nnc2027-test.pages.dev/pass.html\nEnter your registration code and mobile number to see your pass.\n\n— National Nurses Convention 2027' }) });
        email = res.ok ? 'sent' : 'failed';
      } catch { email = 'failed'; }
    }
    return json({ ok: true, email });
  } else if (b.action === 'reject') {
    const row = await env.DB.prepare('SELECT status FROM registrations WHERE id=?').bind(b.id).first();
    if (!row) return json({ error: 'Registration not found.' }, 404);
    const u = await env.DB.prepare("UPDATE registrations SET status='rejected',decided_at=?,decided_by=?,note=? WHERE id=? AND used_at IS NULL").bind(now, auth.name, clean(b.note || reason, 200), b.id).run();
    if (!u.meta.changes) return json({ error: 'Not found, or the pass was already used at the gate.' }, 409);
    await log(b.id, row.status, 'rejected');
  } else return json({ error: 'Bad action.' }, 400);
  return json({ ok: true });
}
