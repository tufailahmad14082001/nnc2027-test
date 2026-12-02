# NNC 2027 — Minimalist registration demo (Institutional design)

Design-only demo of the National Nurses Convention 2027 registration system.
**Registration only** — no agenda, speakers, programme, gallery, committee,
FAQs, date, venue or Early Bird sections (those are not finalised).

## Pages

- `index.html` — home + registration form (Register Now, fee line, payment
  steps, transaction ID rule, check-your-pass link, contact line)
- `pass.html` — check status + QR pass (code + mobile)
- `admin.html` — finance dashboard: student list, approve/reject,
  Find by transaction ID, statement Match and approve (paste + PDF upload),
  CSV backup export, CHECK SENDER warning
- `scan.html` — gate scanner: camera scan + type-the-code box
- `privacy.html` — privacy policy (confirmed facts only; retention and privacy contact TO BE ANNOUNCED)
- `terms.html` — terms and refund policy (refund rules, transfers and date/venue TO BE ANNOUNCED)
- `app.css` — Institutional design: navy #17416B, teal #0F766E, background #F7F9FA, gold accent #D6B66D, white cards with 1px borders
- `vendor/` — qrcode, pdf.js, html5-qrcode (copied from the test system)
- `images/nsm-logo.png` — the NSM logo (header of every page + pass card)

## Backend

All API calls go to the live test backend at absolute URL
`https://nnc2027-test.pages.dev` (same endpoints, same request/response
shapes and error messages as the current test pages). No key, password or
secret is in these files — keys are typed in the login boxes.

## CORS / cross-origin deployment

The test backend now has CORS middleware (`functions/api/_middleware.js`) with
an explicit allowlist — only `https://nnc2027-test.pages.dev` and
`https://nnc2027.pages.dev` receive `Access-Control-Allow-Origin`, including on
OPTIONS preflights; other origins get no CORS headers. This demo calls the API
at `https://nnc2027-test.pages.dev`, so it works when served from either
allowlisted origin.

The CSP caveat still applies: `public/_headers` sets `connect-src 'self'`, so
a copy of this demo deployed to any other origin cannot call the API from a
browser unless that origin is added to both `connect-src` in `_headers` and
the CORS allowlist in `functions/api/_middleware.js`. Deploying these files
into the test project (same origin) avoids the issue entirely.

## View locally

```
cd ~/workspace/nnc2027-demo
python3 -m http.server 8000
# open http://localhost:8000/
```
