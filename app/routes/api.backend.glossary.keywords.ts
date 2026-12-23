import { authenticate } from "../shopify.server";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
async function forward(request:Request) {
  await authenticate.admin(request);
  const authorization=request.headers.get("authorization");
  if(!authorization)return Response.json({message:"Missing Shopify ID token."},{status:401});
  if(!["GET","POST"].includes(request.method))return Response.json({message:"Method not allowed."},{status:405});
  const base=process.env.ACA_LOCALE_BACKEND_URL??"http://127.0.0.1:3001";
  try{
    const response=await fetch(base+"/api/v1/glossaries/keywords",{method:request.method,headers:{authorization,"Content-Type":"application/json"},
      ...(request.method==="POST"?{body:await request.text()}:{}),signal:AbortSignal.timeout(65000)});
    return new Response(await response.text(),{status:response.status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
  }catch{return Response.json({message:"Keyword intelligence unavailable."},{status:502});}
}
export const loader=({request}:LoaderFunctionArgs)=>forward(request);
export const action=({request}:ActionFunctionArgs)=>forward(request);
