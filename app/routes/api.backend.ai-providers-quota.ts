import type { LoaderFunctionArgs } from 'react-router';
import { authenticate } from '../shopify.server';

export async function loader({ request }: LoaderFunctionArgs) {
  await authenticate.admin(request);
  const authorization = request.headers.get('authorization');
  const headers = { 'Cache-Control': 'no-store' };
  if (!authorization) return Response.json({ message: 'Missing Shopify ID token.' }, { status: 401, headers });
  try {
    const base = process.env.ACA_LOCALE_BACKEND_URL ?? 'http://127.0.0.1:3001';
    const response = await fetch(`${base}/api/v1/ai/providers/quota`, { headers: { Authorization: authorization }, signal: AbortSignal.timeout(15000), cache: 'no-store' });
    return new Response(await response.text(), { status: response.status, headers: { ...headers, 'Content-Type': 'application/json' } });
  } catch { return Response.json({ message: 'Provider quota unavailable.' }, { status: 502, headers }); }
}
