import type {LoaderFunctionArgs} from "react-router";
import {completion,internalGsc,proof} from "../lib/gsc-oauth.server";
export async function loader({request}:LoaderFunctionArgs){
 const q=new URL(request.url).searchParams,states=q.getAll("state"),codes=q.getAll("code");
 if(q.has("error")||states.length!==1||codes.length!==1)return completion(false);
 const data=await internalGsc("callback",{state:states[0],code:codes[0],proof:proof(request)});
 return completion(data?.connected===true);
}
