import type { LoaderFunctionArgs, ActionFunctionArgs } from "react-router";

async function forward(request: Request) {
  const headers = { "Content-Type": "application/json", "Cache-Control": "private, no-store" };
  const authorization = request.headers.get("authorization");
  if (!authorization) return Response.json({message:"Missing Shopify ID token."},{status:401,headers});
  if (!["GET","POST"].includes(request.method)) return Response.json({}, {status:405,headers});
  const base = process.env.ACA_LOCALE_BACKEND_URL ?? "http://127.0.0.1:3001";
  try {
    const response = await fetch(base+"/api/v1/translations/workspace",{
      method: request.method, headers: {authorization,"Content-Type":"application/json"},
      ...(request.method==="POST"?{body:await request.text()}:{}), signal:request.signal,
    });
    return new Response(await response.text(),{status:response.status,headers});
  } catch {
    return Response.json({message:"Workspace unavailable."},{status:502,headers});
  }
}
export const loader=({request}:LoaderFunctionArgs)=>forward(request);
export const action=({request}:ActionFunctionArgs)=>forward(request);
