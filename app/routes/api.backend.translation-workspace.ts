import { authenticate } from "../shopify.server";
import { attestDiscardedReopen } from "../lib/discarded-reopen.server";
import type { LoaderFunctionArgs, ActionFunctionArgs } from "react-router";

async function forward(request: Request) {
  const headers = { "Content-Type": "application/json", "Cache-Control": "private, no-store" };
  const authorization = request.headers.get("authorization");
  if (!authorization) return Response.json({message:"Missing Shopify ID token."},{status:401,headers});
  if (!["GET","POST"].includes(request.method)) return Response.json({}, {status:405,headers});
  const base = process.env.ACA_LOCALE_BACKEND_URL ?? "http://127.0.0.1:3001";
  try {
    let body=request.method==="POST"?await request.clone().text():undefined;
    let attestation:Record<string,string>={};
    if(body){
      const input=JSON.parse(body);
      if(input?.action==="REOPEN_DISCARDED"||input?.action==="REVISE"){
        if(input.kind!=="STANDARD"||typeof input.workId!=="string"||typeof input.field!=="string")return Response.json({message:"Invalid workspace action."},{status:400,headers});
        const {admin,session}=await authenticate.admin(request);
        const lookup=await fetch(base+"/api/v1/translations/jobs/"+encodeURIComponent(input.workId),{headers:{authorization},signal:request.signal});
        if(!lookup.ok)return Response.json({message:"Work not found."},{status:lookup.status,headers});
        const job=await lookup.json() as any;
        const item=job.items?.find((i:any)=>i.id===input.field);
        const discarded=input.action==="REOPEN_DISCARDED";
        if(!item||(discarded?(item.status!=="REJECTED"||item.approvedAt||item.publishedAt||!item.translatedValue?.trim()):(!["APPROVED","PUBLISHED"].includes(item.status)||!item.approvedAt||!item.approvedValue?.trim())))return Response.json({message:"Proposal is not eligible for reopening."},{status:409,headers});
        const verified=await attestDiscardedReopen((q,o)=>admin.graphql(q,o),session.shop,{kind:"STANDARD",workId:job.id,field:item.id,
          gid:item.field?.resource?.shopifyResourceId,key:item.field?.key,digest:item.sourceDigest,sourceValue:item.sourceValue,
          sourceLocale:job.sourceLocale,targetLocale:job.targetLocale,revision:new Date(item.updatedAt).toISOString(),allowDigestRefresh:true,allowSourceRefresh:!discarded,sourceType:item.field?.type});
        if(!verified)return Response.json({code:"SOURCE_UNAVAILABLE",message:"Shopify source is unavailable, excluded or ambiguous. No proposal was changed."},{status:409,headers});
        body=JSON.stringify({...input,proof:verified.proof});attestation=verified.headers;
      }
    }
    const response = await fetch(base+"/api/v1/translations/workspace",{
      method: request.method, headers: {authorization,"Content-Type":"application/json",...attestation},
      ...(request.method==="POST"?{body}:{}), signal:request.signal,
    });
    return new Response(await response.text(),{status:response.status,headers});
  } catch {
    return Response.json({message:"Workspace unavailable."},{status:502,headers});
  }
}
export const loader=({request}:LoaderFunctionArgs)=>forward(request);
export const action=({request}:ActionFunctionArgs)=>forward(request);
