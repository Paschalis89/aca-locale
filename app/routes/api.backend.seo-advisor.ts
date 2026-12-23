import type {ActionFunctionArgs,LoaderFunctionArgs} from "react-router";
async function proxy(request:Request,write:boolean){
 const headers={"Content-Type":"application/json","Cache-Control":"private, no-store"};
 const authorization=request.headers.get("authorization");
 if(!authorization)return Response.json({message:"Missing Shopify ID token."},{status:401,headers});
 if(write&&request.method!=="POST")return Response.json({message:"Method not allowed."},{status:405,headers});
 const url=new URL((process.env.ACA_LOCALE_BACKEND_URL??"http://127.0.0.1:3001")+"/api/v1/translations/seo-advisor");
 if(!write){const id=new URL(request.url).searchParams.get("stateId");if(id!==null)url.searchParams.set("stateId",id);}
 try{
  const body=write?await request.text():undefined;
  if(body&&body.length>4000)return Response.json({message:"Invalid SEO request."},{status:400,headers});
  const response=await fetch(url,{method:write?"POST":"GET",headers:{authorization,"Content-Type":"application/json"},body,...(!write?{signal:request.signal}:{})});
  return new Response(await response.text(),{status:response.status,headers});
 }catch{return Response.json({message:"SEO_ADVISOR_UNAVAILABLE"},{status:502,headers});}
}
export const loader=({request}:LoaderFunctionArgs)=>proxy(request,false);
export const action=({request}:ActionFunctionArgs)=>proxy(request,true);
