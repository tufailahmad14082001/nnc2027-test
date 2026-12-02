import { json, rand, normTxn, normMobile, clean, feeFor, limited, turnstileOk, readJson } from '../../lib/util.js';
const CATS = ['Student', 'Intern', 'Staff Nurse', 'Registered Nurse'];
const GEN = ['Male', 'Female'];
const PROVINCES = ['Punjab', 'Sindh', 'Khyber Pakhtunkhwa', 'Balochistan'];
// Payment-method values exactly as offered by the form (public/demo/index.html and
// public/register.html): Easypaisa, JazzCash, Bank transfer, Other. Anything else is rejected.
const METHODS = ['Easypaisa', 'JazzCash', 'Bank transfer', 'Other'];
export async function onRequestPost({ request, env }) {
  const ip = request.headers.get('cf-connecting-ip') || 'x';
  const b = await readJson(request, 20 * 1024);
  if (b instanceof Response) return b;
  if (!b || typeof b !== 'object') return json({ error: 'Bad request.' }, 400);
  if (await limited(env, 'reg:' + ip, 30, 3600)) return json({ error: 'Too many attempts. Try again later.' }, 429);
  if (!(await turnstileOk(env, b.turnstile, ip))) return json({ error: 'Bot check failed.' }, 403);
  // Privacy (audit P0-3, Phase 2): father's name is NOT collected. CNIC is REQUIRED
  // (13 digits, stored normalised) and used only for gate identity checks.
  // If an old form still sends a father's name it is accepted but ignored (never read, never stored).
  // Gender is optional: a valid value is stored, a missing/invalid one is stored as ''.
  const cnic = String(b.cnic || '').replace(/\D/g, '');
  const f = { name: clean(b.name, 80), mobile: normMobile(b.mobile), email: clean(b.email, 100).toLowerCase(),
    province: clean(b.province, 40), city: clean(b.city, 60), institution: clean(b.institution, 120),
    gender: GEN.includes(b.gender) ? b.gender : '', cnic,
    designation: clean(b.designation, 60),
    pnc: clean(b.pnc, 30), category: b.category, method: clean(b.method, 30), txn_id: clean(b.txn_id, 40) };
  const txn = normTxn(f.txn_id);
  for (const k of ['name', 'province', 'city', 'institution'])
    if (!f[k]) return json({ error: 'Please fill all required fields.' }, 400);
  if (!PROVINCES.includes(f.province)) return json({ error: 'Select a province.' }, 400);
  if (cnic.length !== 13) return json({ error: 'CNIC is required. Enter your 13-digit CNIC.' }, 400);
  if (!/^03\d{9}$/.test(f.mobile)) return json({ error: 'Enter mobile as 03XXXXXXXXX.' }, 400);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email)) return json({ error: 'Enter a valid email.' }, 400);
  if (!CATS.includes(f.category)) return json({ error: 'Select a category.' }, 400);
  if (!METHODS.includes(f.method)) return json({ error: 'Select a payment method.' }, 400);
  if (txn.length < 6 || txn.length > 30) return json({ error: 'Transaction ID looks wrong. Copy it exactly from your receipt.' }, 400);
  if (b.consent !== true) return json({ error: 'Please tick the confirmation box.' }, 400);
  const dup = await env.DB.prepare("SELECT id FROM registrations WHERE mobile=? AND status!='rejected'").bind(f.mobile).first();
  if (dup) return json({ error: 'This mobile number is already registered.' }, 409);
  let fee, period;
  try { ({ fee, period } = feeFor(env, f.category)); }
  catch { return json({ error: 'Registration is temporarily unavailable. Please contact the organisers.' }, 503); }
  const code = 'NNC27-' + rand(10);
  try {
    await env.DB.prepare(`INSERT INTO registrations(id,code,mobile,name,email,province,city,institution,gender,cnic,
      designation,pnc,category,period,fee,txn_id,txn_norm,method,status,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'pending',?)`)
      .bind(crypto.randomUUID(), code, f.mobile, f.name, f.email, f.province, f.city, f.institution, f.gender, f.cnic,
        f.designation, f.pnc, f.category, period, fee, f.txn_id, txn, f.method, new Date().toISOString()).run();
  } catch (e) {
    const m = String(e.message);
    if (/registrations\.mobile/i.test(m)) return json({ error: 'This mobile number is already registered.' }, 409);
    if (/registrations\.code/i.test(m)) return json({ error: 'Please try again.' }, 503);
    if (/UNIQUE/i.test(m)) return json({ error: 'This transaction ID is already used by another registration.' }, 409);
    throw e;
  }
  return json({ ok: true, code, fee, period });
}
