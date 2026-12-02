# For the reviewer (Claude) — NNC 2027 test registration system

## What this is
A separate, simpler registration system for the National Nurses Convention
2027 (Peshawar, organiser: Nursing Student Movement). Test project only:
https://nnc2027-test.pages.dev/ — it is NOT the live website.
Stack: Cloudflare Pages + Pages Functions + D1 database. No framework,
plain HTML/CSS/JavaScript. No screenshots are stored.

## Pages (in `public/`)
- `register.html` — student registers once: name, father, gender, CNIC,
  mobile, email, province, city, institution, designation, PNMC number,
  category (Student / Intern / Staff Nurse / Registered Nurse), payment
  method, transaction ID, consent tick. Returns a registration code
  (`NNC27-` + 10 random characters) and the fee.
- `pass.html` — student enters code + mobile, sees status and the QR pass.
- `admin.html` — finance dashboard (admin key in the `x-admin-key` header).
  Students tab, Statement tab (paste or upload a bank statement, Match and
  approve), Backup tab (CSV export).
- `scan.html` — gate scanner (gate key or admin key in the header). Camera
  scan or type the 24-character pass code.

## API (in `functions/`)
- `register.js` — validates, blocks duplicate mobile and duplicate
  transaction ID, calculates the fee.
- `admin/decide.js` — approve (creates the 24-char QR token, sends the
  confirmation email if Resend is configured) or reject with a reason.
- `admin/import.js` — matches statement lines by transaction ID + exact fee.
- `admin/list.js`, `admin/export.js` — list (500 rows max) and CSV backup.
- `status.js` — code + mobile check, rate-limited.
- `scan.js` — marks the QR token used on first scan only.
- `lib/util.js` — keys, rate limits, fee rules.

## Fees (`lib/util.js` feeFor)
- Early Bird: Student Rs 300, others Rs 500. Regular: Student Rs 500,
  others Rs 700. Early Bird ends at `EARLY_BIRD_END` in `wrangler.toml`.

## Please review for
1. Bugs in the registration, approval, QR and gate-scan flow.
2. Security problems: can someone register twice, approve without the key,
   reuse a QR, guess a code, bypass the rate limits, or inject anything?
3. Payment verification correctness: can a wrong payment be approved, or a
   right payment be wrongly rejected?
4. Anything that would break with 1,000+ registrations.

## Known gaps (already found, do not just repeat these — check if they are real and if there are more)
- Statement matching is loose: a transaction ID inside a longer number can
  wrongly match. Finance is told to eyeball every "Matched:" line.
- Transaction IDs of 6–7 characters never auto-match (register accepts 6–30).
- Admin list stops at 500 rows, no pagination, no delete, no activity log.
- No Turnstile bot check unless a secret is set.
- Confirmation email is dormant: it only sends if the Cloudflare secrets
  RESEND_API_KEY and EMAIL_FROM are set.
- EARLY_BIRD_END in `wrangler.toml` is an unconfirmed value from the package.
- One shared admin key for the whole team; no individual logins.

## Notes
- No secrets are in this zip. Keys live only in Cloudflare. If you need to
  test the live test site, ask Esum for the test admin/gate keys separately.
- `schema.sql` is the database schema. `sample-statement.pdf` is a fake
  Easypaisa-style statement used to test the statement matcher.

## Review fixes already applied (2026-12-02)
See the last section of README.md. Not yet fixed: squatting (no payer verification), admin list pagination, activity log, individual logins, pdf.js upgrade, Turnstile.
