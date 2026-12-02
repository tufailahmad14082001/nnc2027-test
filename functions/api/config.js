import { json, feeFor, earlyEnd } from '../../lib/util.js';
// Public fee/config endpoint (audit P0-4, Phase 2). No admin key: the frontend shows the
// current fee and period BEFORE the visitor pays, from the same server-side feeFor()
// the registration endpoint uses. The backend stays the final authority on fees.
// paymentAccount is the literal "TO BE ANNOUNCED" until Esum confirms the real account.
const CATS = ['Student', 'Intern', 'Staff Nurse', 'Registered Nurse'];
export async function onRequestGet({ env }) {
  let period;
  try { period = Date.now() <= earlyEnd(env) ? 'early' : 'regular'; }
  catch { return json({ error: 'Configuration is temporarily unavailable. Please contact the organisers.' }, 503); }
  const fees = {};
  for (const c of CATS) fees[c] = feeFor(env, c).fee;
  return json({ ok: true, period, earlyBirdEnd: env.EARLY_BIRD_END, paymentAccount: 'TO BE ANNOUNCED', fees });
}
