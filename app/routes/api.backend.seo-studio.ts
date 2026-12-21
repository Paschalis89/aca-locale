import type { LoaderFunctionArgs } from "react-router";
export async function loader({request}:LoaderFunctionArgs) {
  const headers={"Content-Type":"application/json","Cache-Control":"private, no-store"};
  const authorization=request.headers.get("authorization");
  if(!authorization) return Response.json({message:"Missing Shopify ID token."},{status:401,headers});
  const base=process.env.ACA_LOCALE_BACKEND_URL??"http://127.0.0.1:3001";
  const url=new URL(base+"/api/v1/translations/seo-studio");
  const locale=new URL(request.url).searchParams.get("locale");
  if(locale!==null)url.searchParams.set("locale",locale);
  try{
    const response=await fetch(url,{headers:{authorization},signal:request.signal});
    return new Response(await response.text(),{status:response.status,headers});
  }catch{
    return Response.json({message:"SEO snapshot unavailable."},{status:502,headers});
  }
}
