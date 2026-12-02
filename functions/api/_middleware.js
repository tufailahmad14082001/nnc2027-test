// CORS for the API (audit P1-2, Phase 2): explicit allowlist, no wildcard.
// Only the test deployment and the live site may call these endpoints from a browser.
// Origins not on the list get no CORS headers at all (browser blocks the cross-origin
// read); same-origin and non-browser calls are unaffected. Security does not depend on
// CORS: admin/gate routes still need their keys, checked server-side. Public routes
// were already public.
const ALLOWED = new Set(['https://nnc2027-test.pages.dev', 'https://nnc2027.pages.dev']);
export async function onRequest(context) {
  const origin = context.request.headers.get('origin') || '';
  const ok = ALLOWED.has(origin);
  if (context.request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: ok ? {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Headers': 'content-type, x-admin-key',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    } : {} });
  }
  const res = await context.next();
  if (!ok) return res;
  const headers = new Headers(res.headers);
  headers.set('Access-Control-Allow-Origin', origin);
  return new Response(res.body, { status: res.status, headers });
}
