// CORS for the API: lets other front-ends (e.g. the nnc2027-demo redesign
// preview on its own origin) call these endpoints from a browser.
// Security does not depend on CORS: admin/gate routes still need their keys,
// which are checked server-side. Public routes were already public.
export async function onRequest(context) {
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'content-type, x-admin-key',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  };
  if (context.request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: cors });
  }
  const res = await context.next();
  const headers = new Headers(res.headers);
  headers.set('Access-Control-Allow-Origin', '*');
  return new Response(res.body, { status: res.status, headers });
}
