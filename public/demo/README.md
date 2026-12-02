# NNC 2027 — Minimalist registration demo (Neomorphism)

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
- `app.css` — Neomorphism (soft UI): navy #0a2547, teal #0a6b66, white
- `vendor/` — qrcode, pdf.js, html5-qrcode (copied from the test system)
- `images/nsm-logo.png` — the NSM logo (header of every page + pass card)

## Backend

All API calls go to the live test backend at absolute URL
`https://nnc2027-test.pages.dev` (same endpoints, same request/response
shapes and error messages as the current test pages). No key, password or
secret is in these files — keys are typed in the login boxes.

## Known limitation — CORS

The test backend's API responses do not send `Access-Control-Allow-Origin`
on the actual POST/GET responses (verified 2026-12-02: POST /api/status
returned no ACAO header; the OPTIONS preflight returns 405 without
Allow-Headers/Allow-Methods). A browser page served from any origin other
than `nnc2027-test.pages.dev` will therefore have its API calls blocked by
CORS. To use this demo live, either deploy these files into the test
project (same origin) or add CORS headers to the backend API responses.
This demo was verified for pages, assets and JS syntax only — the API
calls were not runnable from a browser here.

## View locally

```
cd ~/workspace/nnc2027-demo
python3 -m http.server 8000
# open http://localhost:8000/
```
