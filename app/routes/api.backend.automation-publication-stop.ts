import type { ActionFunctionArgs } from 'react-router';
export const action=async({request}:ActionFunctionArgs)=>{
  if(request.method!=='POST')return Response.json({message:'Method not allowed'},{status:405});
  const token=request.headers.get('authorization');
  if(!token?.startsWith('Bearer '))return Response.json({message:'Missing ID token'},{status:401});
  try {
    const r=await fetch(`${process.env.ACA_LOCALE_BACKEND_URL ?? 'http://127.0.0.1:3001'}/api/v1/translations/jobs/automation/publications/stop`,{method:'POST',headers:{authorization:token}});
    return new Response(await r.text(),{status:r.status,headers:{'content-type':'application/json'}});
  }catch{return Response.json({message:'Backend unavailable'},{status:502});}
};
