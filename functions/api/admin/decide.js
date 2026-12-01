import { json, isAdmin, rand, clean } from '../../../lib/util.js';
export async function onRequestPost({ request, env }) {
  if (!isAdmin(request, env)) return json({ error: 'Wrong admin key.' }, 401);
  const b = await request.json().catch(() => ({}));
  const now = new Date().toISOString();
  if (b.action === 'approve') {
    await env.DB.prepare("UPDATE registrations SET status='approved',qr_token=?,decided_at=?,note=NULL WHERE id=? AND status!='approved'").bind(rand(24), now, b.id).run();
  } else if (b.action === 'reject') {
    await env.DB.prepare("UPDATE registrations SET status='rejected',decided_at=?,note=? WHERE id=? AND used_at IS NULL").bind(now, clean(b.note || 'Payment could not be verified.', 200), b.id).run();
  } else return json({ error: 'Bad action.' }, 400);
  return json({ ok: true });
}
