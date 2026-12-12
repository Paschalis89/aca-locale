import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';
const backendUrl = process.env.ACA_LOCALE_BACKEND_URL ?? 'http://127.0.0.1:3001';
function token(request: Request) { const authorization = request.headers.get('authorization'); if (!authorization?.startsWith('Bearer ')) return null; return authorization; }
async function proxy(request: Request, method: 'GET'|'PUT'|'POST') {
  const authorization = token(request);
  if (!authorization) return Response.json({ message: 'Missing Shopify ID token.' }, { status: 401 });
  try {
    const response = await fetch(`${backendUrl}/api/v1/translations/jobs/automation/policy`, { method, headers: { Authorization: authorization, ...(method === 'PUT' ? { 'Content-Type': 'application/json' } : {}) }, ...(method === 'PUT' ? { body: await request.text() } : {}) });
    return new Response(await response.text(), { status: response.status, headers: { 'Content-Type': response.headers.get('content-type') ?? 'application/json' } });
  } catch { return Response.json({ message: 'Automation backend unavailable.' }, { status: 502 }); }
}
export const loader = ({request}: LoaderFunctionArgs) => proxy(request, "GET");
export const action = ({request}: ActionFunctionArgs) => request.method === "PUT" ? proxy(request, "PUT") : Response.json({message:"Method not allowed"},{status:405});
