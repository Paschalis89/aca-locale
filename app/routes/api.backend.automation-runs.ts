import type { LoaderFunctionArgs } from 'react-router';
export const loader=async({request}:LoaderFunctionArgs)=>{
 const token=request.headers.get('authorization');
 if(!token?.startsWith('Bearer '))return Response.json({message:'Missing ID token'},{status:401});
 try { const r=await fetch(`${process.env.ACA_LOCALE_BACKEND_URL ?? 'http://127.0.0.1:3001'}/api/v1/translations/jobs/automation/runs${new URL(request.url).search}`,{headers:{authorization:token}});
 return new Response(await r.text(),{status:r.status,headers:{'content-type':'application/json'}});
 }catch{return Response.json({message:'Backend unavailable'},{status:502});}
};
