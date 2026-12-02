import { json, guard, rand, clean } from '../../../lib/util.js';
// Approving a registration also sends the student a confirmation email, when email is configured
// (Cloudflare secrets RESEND_API_KEY and EMAIL_FROM). Without those secrets the approval still
// works and the email is skipped. The email never blocks or fails an approval.
export async function onRequestPost({ request, env }) {
  const denied = await guard(request, env); if (denied) return denied;
  const b = await request.json().catch(() => ({}));
  if (typeof b.id !== 'string' || !b.id) return json({ error: 'Bad id.' }, 400);
  const now = new Date().toISOString();
  if (b.action === 'approve') {
    const row = await env.DB.prepare('SELECT email,name,code,fee,period FROM registrations WHERE id=?').bind(b.id).first();
    if (!row) return json({ error: 'Registration not found.' }, 404);
    let u;
    try {
      u = await env.DB.prepare("UPDATE registrations SET status='approved',qr_token=?,decided_at=?,note=NULL WHERE id=? AND status!='approved'").bind(rand(24), now, b.id).run();
    } catch (e) {
      if (/UNIQUE/i.test(String(e.message))) return json({ error: 'Cannot approve: another active registration already uses this mobile number or transaction ID.' }, 409);
      throw e;
    }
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
    const u = await env.DB.prepare("UPDATE registrations SET status='rejected',decided_at=?,note=? WHERE id=? AND used_at IS NULL").bind(now, clean(b.note || 'Payment could not be verified.', 200), b.id).run();
    if (!u.meta.changes) return json({ error: 'Not found, or the pass was already used at the gate.' }, 409);
  } else return json({ error: 'Bad action.' }, 400);
  return json({ ok: true });
}
