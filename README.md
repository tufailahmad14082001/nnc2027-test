# NNC 2027 Registration System (test project)

Pages: /register.html  /pass.html  /admin.html (finance)  /scan.html (gate)

## Setup (one time, about 20 minutes)
Install Node.js from nodejs.org. Open a terminal in this folder, then:

1. npm install -g wrangler
2. wrangler login
3. wrangler d1 create nnc2027-test-db
   -> copy the database_id it prints into wrangler.toml (replace PASTE_DATABASE_ID_HERE)
   (Use nnc2027-test-db, NOT nnc2027-db — that name belongs to the live site.
   A separate test database keeps test registrations away from live data.)
4. wrangler d1 execute nnc2027-test-db --remote --file=schema.sql
   (TEST database name. Never run this against nnc2027-db, which is the live site. Safe to re-run on an existing test database to add the new indexes.)
5. wrangler pages project create nnc2027-test --production-branch=main
6. wrangler pages deploy public --project-name=nnc2027-test
7. wrangler pages secret put ADMIN_KEY --project-name=nnc2027-test   (type a long secret, for finance)
8. wrangler pages secret put GATE_KEY --project-name=nnc2027-test    (another secret, for gate staff)
9. wrangler pages deploy public --project-name=nnc2027-test   (deploy again so secrets apply)

Open https://nnc2027-test.pages.dev/register.html to test.
IMPORTANT: change EARLY_BIRD_END in wrangler.toml, then deploy again.
Deploy to a NEW project (nnc2027-test) first. Do not overwrite your live site until tested.

## How a day works
1. Student pays to the official account, then fills register.html once.
2. Finance opens admin.html, pastes the account statement, taps "Match and approve".
   Anyone not matched stays Pending: check them by hand (Approve / Reject).
3. Student opens pass.html with code + mobile and gets the QR pass.
4. Gate staff open scan.html, enter the gate key, scan. Green = allow. Red = stop.

## Safety rules built in
- Same transaction ID twice: refused. A statement line can approve only one person.
- Fee is calculated by the server, not the form.
- Pass tokens are random; a pass works once (atomic check at the gate).
- Status check needs code + mobile and is rate limited.
- No screenshots are stored (less private data to leak).

## Known limits (be honest with your team)
- Match needs the transaction ID (8+ characters, as a whole word, not inside a longer number) AND an accepted fee on the same statement line.
  Check the "Matched:" lines in admin to confirm the sender name looks right.
- Use admin.html and scan.html only on trusted phones. Keep ADMIN_KEY secret.
- Add Cloudflare Turnstile later: set TURNSTILE_SECRET and add the widget to register.html.
- Add your privacy policy and your official payment account text in register.html (id="acct").
- Not tested on live Cloudflare yet. Logic was tested locally; test the full flow with fake data first.

## Checked before deployment (2026-12-01, local logic tests)
- Core flow tested locally with a real SQLite database standing in for D1:
  register, duplicate transaction ID refused, server-side fees, statement
  match-and-approve, QR pass issue, gate scan once then refused second time,
  manual approve/reject, re-register after reject, rate limiting. 1552 checks passed.
- Fixes applied in this folder: QR libraries are now vendored in
  public/vendor/ (no CDN dependency); security headers added
  (public/_headers); robots.txt blocks search engines and every page is
  noindex (this is a test project); the pass page now shows the pass code as
  text under the QR so gate staff can type it if the camera fails; the
  register page no longer promises a fee preview it does not show.
- TODO before any real use (do NOT guess these):
  1. EARLY_BIRD_END in wrangler.toml — the 2027-01-15 date in the file is
     unconfirmed. Set the real Early Bird end date, then redeploy.
  2. Official payment account text in public/register.html (id="acct") —
     still "to be announced". Publish the real account and warn students to
     pay no other account.
  3. Privacy policy — none in this package. Add one before collecting
     CNICs and personal data for real.
  4. ADMIN_KEY and GATE_KEY — choose two different long random secrets.
     Never reuse the live site's admin code here.
- Known gaps found in review (not fixed, decide first):
  - Statement matching is substring-based: a transaction ID that appears
    inside a longer number on the same line as the fee can wrongly approve
    someone. Finance must check every "Matched:" line by eye.
  - A transaction ID of 6–7 characters can register but can never be
    auto-matched (import needs 8+). Such students need manual approval.
  - Admin list caps at 500 rows per status and has no pagination; there is
    no delete, no CSV export, no activity log, and no contact/sponsorship
    inbox (the live site has all of these).
  - This package is only the registration flow — it has no public website
    pages (no home, about, agenda, speakers). Do not replace the live site
    with it.

## Backup and confirmation email

- **Backup:** the Finance dashboard has a "Download backup (CSV)" button (GET /api/admin/export, admin key required). It downloads every registration — pending, approved and rejected — as a CSV. Download it regularly and keep a copy; the database itself saves every registration the second it happens.
- **Duplicate mobile:** a mobile number that already has a pending or approved registration cannot register again (409 "This mobile number is already registered."). After a rejection the same mobile may register again.
- **Confirmation email:** when finance approves a student, the system sends a confirmation email to the email the student gave at registration — but only when email is configured. Setup: create a free account at resend.com, add an API key as the Cloudflare secret RESEND_API_KEY, and set EMAIL_FROM to a verified sender address (for testing, Resend's onboarding@resend.dev only delivers to the Resend account owner's inbox). Until those two secrets are set, approvals work normally and the email is skipped.

## Review fixes (2026-12-02)
- Statement matching: line by line unless the paste has real blank-line separators; the ID must be a whole token; a short paste can no longer mix one payment's ID with another payment's amount. Approvals are written in batches of 40 (300 matches tested). A "CHECK SENDER" warning shows when neither the student's name nor the last 7 digits of their mobile appear in the matched text.
- Early Bird: a student who registers up to 72 hours (EARLY_GRACE_HOURS, optional variable) after EARLY_BIRD_END may still match the Early Bird fee. A missing or invalid EARLY_BIRD_END now stops registration with a clear error instead of silently charging the Regular fee.
- Wrong admin/gate keys are rate limited (20 per 10 minutes per IP). Mobile uniqueness is enforced by the database (run schema.sql again to add the index; if the test database already holds duplicate mobiles, delete or reject them first).
- Gate scan shows "invalid" for rejected passes. Approve/reject return proper errors (404/409) instead of false success or a crash. The CSV backup neutralises spreadsheet formulas. The rate-limit table is cleaned occasionally and has an index. 0092... mobiles are accepted. The PDF reader runs with eval disabled.
- Still open (needs a decision): nobody proves a registrant owns the mobile number or the payment (no OTP, no sender match); a squatter who learns someone's transaction ID can register it first, and finance must reject that entry to free it. Admin list is still capped at 500 rows, no activity log, one shared admin key, pdf.js 3.11.174 is old (upgrade when convenient), no privacy policy, EARLY_BIRD_END unconfirmed.
