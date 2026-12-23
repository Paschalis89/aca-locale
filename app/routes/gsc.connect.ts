import type {LoaderFunctionArgs} from "react-router";
import {cookie,completion,internalGsc,securityHeaders} from "../lib/gsc-oauth.server";
export async function loader({request}:LoaderFunctionArgs){
 const tickets=new URL(request.url).searchParams.getAll("ticket");
 if(tickets.length!==1||!/^[a-zA-Z0-9_-]{43}$/.test(tickets[0]))return completion(false);
 const data=await internalGsc("launch",{ticket:tickets[0]});
 if(!data||typeof data.proof!=="string"||!/^[a-zA-Z0-9_-]{43}$/.test(data.proof)||typeof data.url!=="string")return completion(false);
 try{const url=new URL(data.url);if(url.origin!=="https://accounts.google.com"||url.pathname!=="/o/oauth2/v2/auth")return completion(false);
  return new Response(null,{status:302,headers:{...securityHeaders,Location:url.href,"Set-Cookie":cookie(data.proof,600)}});
 }catch{return completion(false);}
}
