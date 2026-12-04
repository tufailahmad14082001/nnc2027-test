import { json, guard, limited, readJson, entryCode, entryWindow, normTxn } from '../../lib/util.js';
// Rotating QR: the gate accepts ONLY the combined format "CODE:ENTRY", where ENTRY is
// the 8-char HMAC entry code for the current (or previous) 60-second window, keyed by
// the registration's qr_token (see lib/util.js entryCode/entryWindow). The old raw
// 24-char qr_token is REJECTED, so a photographed pass cannot be reused later.
//
// Rejection reasons are SPECIFIC, never a generic "Invalid". The API returns
// `reason` (short title) + `reasonDetail` (one full sentence) on every used/invalid
// response; the frontend displays them in the reason box:
//   Already scanned           — the pass was already used at the gate.
//   Code not found            — the code does not match any pass.
//   Registration not approved — the registration exists but is not approved yet.
//   Code expired              — the rotating-QR entry code is stale (not this or last minute).
//   No transaction ID found   — a transaction-ID lookup matched no registration.
// The accept response also carries `code` (registration code) and `txn`
// (transaction ID) so the gate can show both on the ALLOW card.
const REASONS = {
  scanned: ['Already scanned', 'This pass was already used at the gate.'],
  notFound: ['Code not found', 'This code does not match any pass.'],
  notApproved: ['Registration not approved', 'This registration is not approved yet.'],
  expired: ['Code expired', 'This QR code has expired. Open the pass again for a new code.'],
  noTxn: ['No transaction ID found', 'No transaction ID found for this pass.'],
};
const withReason = (d, key) => { const [reason, reasonDetail] = REASONS[key]; return json({ ...d, reason, reasonDetail }); };

export async function onRequestPost({ request, env }) {
  const denied = await guard(request, env, true); if (denied) return denied;
  const ip = request.headers.get('cf-connecting-ip') || 'x';
  if (await limited(env, 'scan:' + ip, 300, 60)) return json({ error: 'Slow down.' }, 429);
  const b = await readJson(request, 2 * 1024 * 1024);
  if (b instanceof Response) return b;
  const t = String(b.token || '').trim().toUpperCase();
  // --- Pass-code scan: "CODE:ENTRY" (rotating QR) ---
  if (/^NNC27-[A-Z0-9]{10}:[0-9A-F]{8}$/.test(t)) {
    const [code, entry] = t.split(':');
    const r = await env.DB.prepare(
      'SELECT name,category,institution,used_at,status,qr_token,txn_id FROM registrations WHERE code=?'
    ).bind(code).first();
    if (!r) return withReason({ result: 'invalid' }, 'notFound');
    if (r.status !== 'approved') return withReason({ result: 'invalid', name: r.name, category: r.category, institution: r.institution, code }, 'notApproved');
    if (!r.qr_token) return withReason({ result: 'invalid', name: r.name, category: r.category, institution: r.institution, code }, 'notFound');
    if (r.used_at) return withReason({ result: 'used', name: r.name, category: r.category, institution: r.institution, at: r.used_at, code, txn: r.txn_id }, 'scanned');
    const w = entryWindow();
    const cur = await entryCode(r.qr_token, w);
    const prev = await entryCode(r.qr_token, w - 1);
    if (entry !== cur && entry !== prev) return withReason({ result: 'invalid', name: r.name, category: r.category, institution: r.institution, code }, 'expired');
    const now = new Date().toISOString();
    const up = await env.DB.prepare(
      "UPDATE registrations SET used_at=? WHERE code=? AND status='approved' AND used_at IS NULL"
    ).bind(now, code).run();
    if (up.meta.changes === 1) return json({ result: 'ok', name: r.name, category: r.category, institution: r.institution, code, txn: r.txn_id });
    const r2 = await env.DB.prepare('SELECT name,category,institution,used_at,txn_id FROM registrations WHERE code=?').bind(code).first();
    return withReason({ result: 'used', name: r2.name, category: r2.category, institution: r2.institution, at: r2.used_at, code, txn: r2.txn_id }, 'scanned');
  }
  // --- Transaction-ID lookup: a bare transaction ID (not a pass code) ---
  // The gate never admits by transaction ID (the QR pass is the entry proof).
  // This only produces the specific "No transaction ID found" reason (or the
  // registration's own state when the ID does match). A raw 24-char token is
  // excluded here: it is a pass token, not a transaction ID, so it is "Code
  // not found" instead.
  const nt = normTxn(t);
  if (nt.length >= 6 && nt.length <= 30 && nt.length !== 24 && !t.startsWith('NNC27')) {
    const r = await env.DB.prepare(
      'SELECT name,category,institution,used_at,status,code,txn_id FROM registrations WHERE txn_norm=?'
    ).bind(nt).first();
    if (!r) return withReason({ result: 'invalid' }, 'noTxn');
    if (r.status !== 'approved') return withReason({ result: 'invalid', name: r.name, category: r.category, institution: r.institution, code: r.code, txn: r.txn_id }, 'notApproved');
    if (r.used_at) return withReason({ result: 'used', name: r.name, category: r.category, institution: r.institution, at: r.used_at, code: r.code, txn: r.txn_id }, 'scanned');
    return withReason({ result: 'invalid', name: r.name, category: r.category, institution: r.institution, code: r.code, txn: r.txn_id }, 'notFound');
  }
  // Anything else (malformed code, raw 24-char token, too short/long) is not a pass.
  return withReason({ result: 'invalid' }, 'notFound');
}
