import { timingSafeEqual } from 'node:crypto';
import type { ActionFunctionArgs } from 'react-router';
import { unauthenticated } from '../shopify.server';
import { fetchTranslationPage } from '../lib/shopify-translation-scanner.server';

const ALLOWED = new Set(['PRODUCT','COLLECTION','PAGE','BLOG','ARTICLE']);
function authorized(request:Request) {
  const expected = process.env.ACA_LOCALE_INTERNAL_SECRET?.trim();
  const actual = request.headers.get('x-aca-locale-internal-secret')?.trim();
  if (!expected || !actual || expected.includes(',') || actual.includes(',')) return false;
  const a=Buffer.from(expected), b=Buffer.from(actual);
  return a.length===b.length && timingSafeEqual(a,b);
}
export async function action({request}:ActionFunctionArgs) {
  if (request.method!=='POST') return Response.json({message:'Not allowed'},{status:405});
  if (!authorized(request)) return Response.json({message:'Unauthorized'},{status:401});
  let body:unknown;
  try {body=await request.json();} catch {return Response.json({message:'Invalid JSON'},{status:400});}
  const value=body as {shopifyDomain?:string;resourceTypes?:string[];targetLocale?:string};
  if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(value?.shopifyDomain??'') ||
    value?.targetLocale!=='en' || !Array.isArray(value?.resourceTypes) ||
    value.resourceTypes.length<1 || value.resourceTypes.length>5 ||
    new Set(value.resourceTypes).size!==value.resourceTypes.length ||
    value.resourceTypes.some(t=>!ALLOWED.has(t))) return Response.json({message:'Invalid scan scope'},{status:400});
  const backend=process.env.ACA_LOCALE_BACKEND_URL;
  const secret=process.env.ACA_LOCALE_INTERNAL_SECRET;
  if (!backend || !secret) return Response.json({message:'Gateway unavailable'},{status:503});
  try {
    const {admin}=await unauthenticated.admin(value.shopifyDomain!);
    let scannedResources=0;
    for (const resourceType of value.resourceTypes) {
      const started=new Date().toISOString();
      const seen:string[]=[]; const cursors=new Set<string>(); let cursor:string|null=null;
      for (let pageNum=0;pageNum<200;pageNum++) {
        const page=await fetchTranslationPage(admin,resourceType,value.targetLocale!,cursor);
        const resources=page.resources.map((r:any)=>({resourceId:r.resourceId,content:r.translatableContent??[],translations:r.translations??[]}));
        if (resources.length) {
          await sync({resourceType,targetLocale:value.targetLocale,completeScan:false,resources});
          for (const r of resources) seen.push(r.resourceId);
          scannedResources+=resources.length;
        }
        if (!page.pageInfo.hasNextPage) {
          await sync({resourceType,targetLocale:value.targetLocale,completeScan:true,resources:[],seenResourceIds:seen,scanStartedAt:started});
          break;
        }
        if (!page.pageInfo.endCursor || cursors.has(page.pageInfo.endCursor) || pageNum===199) throw new Error('Pagination limit or loop; partial scans are not finalized.');
        cursor=page.pageInfo.endCursor;cursors.add(cursor!);
      }
    }
    return Response.json({scannedResources,resourceTypes:value.resourceTypes});
    async function sync(scan:Record<string,unknown>) {
      const response=await fetch(`${backend}/api/v1/internal/shopify/automation-sync`,{
        method:'POST',headers:{'Content-Type':'application/json','X-ACA-Locale-Internal-Secret':secret!},
        body:JSON.stringify({shopifyDomain:value.shopifyDomain,scan}),
      });
      if (!response.ok) throw new Error(`Internal persistence rejected scan: HTTP ${response.status}`);
    }
  } catch(e) { console.error('[ACA Locale automation scan]',e);return Response.json({message:'Shopify scan failed; inspect server logs.'},{status:502}); }
}
