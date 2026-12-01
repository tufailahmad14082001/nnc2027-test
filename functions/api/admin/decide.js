import { json, isAdmin, rand, clean } from '../../../lib/util.js';
// Approving a registration also sends the student a confirmation email, when email is configured
// (Cloudflare secrets RESEND_API_KEY and EMAIL_FROM). Without those secrets the approval still
// works and the email is skipped. The email never blocks or fails an approval.
export async function onRequestPost({ request, env }) {
  if (!isAdmin(request, env)) return json({ error: 'Wrong admin key.' }, 401);
  const b = await request.json().catch(() => ({}));
  const now = new Date().toISOString();
  if (b.action === 'approve') {
    const row = await env.DB.prepare('SELECT email,name,code,fee,period FROM registrations WHERE id=?').bind(b.id).first();
    const u = await env.DB.prepare("UPDATE registrations SET status='approved',qr_token=?,decided_at=?,note=NULL WHERE id=? AND status!='approved'").bind(rand(24), now, b.id).run();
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
    await env.DB.prepare("UPDATE registrations SET status='rejected',decided_at=?,note=? WHERE id=? AND used_at IS NULL").bind(now, clean(b.note || 'Payment could not be verified.', 200), b.id).run();
  } else return json({ error: 'Bad action.' }, 400);
  return json({ ok: true });
}
