import { timingSafeEqual } from 'node:crypto';
import type { ActionFunctionArgs } from 'react-router';
import { unauthenticated } from '../shopify.server';
import { assertAutomationTheme, scanThemeCatalogPage, verifyAutomationField } from '../lib/theme-catalog.server';
import { THEME_CATEGORIES } from '../lib/theme-studio-domain';

export async function action({request}:ActionFunctionArgs){
  const reply=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
  if(request.method!=='POST')return reply({message:'Not allowed'},405);
  const a=Buffer.from(process.env.ACA_LOCALE_INTERNAL_SECRET?.trim()??'');
  const b=Buffer.from(request.headers.get('x-aca-locale-internal-secret')?.trim()??'');
  if(!a.length||a.length!==b.length||!timingSafeEqual(a,b))return reply({message:'Unauthorized'},401);
  try{
    const v=await request.json();
    if(!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(v?.shopifyDomain??'')||
      typeof v?.themeId!=='string'||!/^[1-9][0-9]{0,19}$/.test(v.themeId)||v?.targetLocale!=='en')return reply({message:'Invalid scope'},400);
    const {admin}=await unauthenticated.admin(v.shopifyDomain);
    if(v.intent==='verify'){
      if(typeof v.resourceGid!=='string'||typeof v.key!=='string'||typeof v.digest!=='string')return reply({message:'Invalid field'},400);
      return reply({field:await verifyAutomationField(admin,v.themeId,v.resourceGid,v.key,v.digest)});
    }
    const gid=await assertAutomationTheme(admin,v.themeId);
    if(v.intent==='identity')return reply({themeId:v.themeId});
    if(v.intent!=='scan')return reply({message:'Invalid intent'},400);
    const result={themeId:v.themeId,resources:0,missing:0,outdated:0,excluded:0,unknown:0,candidates:[] as {resourceGid:string;key:string;digest:string;characters:number}[]};
    const seen=new Set<string>();
    let pages=0;
    for(const category of THEME_CATEGORIES){
      let after:string|null=null;
      const cursors=new Set<string>();
      do{
        if(++pages>200||request.signal.aborted)throw new Error('Incomplete theme catalog.');
        const page=await scanThemeCatalogPage(admin,{themeId:gid,numericId:v.themeId,locale:'en',category:category.type,after,drafts:new Map(),automation:true});
        result.unknown+=page.unknown;
        for(const row of page.resources){
          if(seen.has(row.resourceId))throw new Error('Duplicate resource across pages.');
          seen.add(row.resourceId);result.resources++;result.missing+=row.counts.missing;result.outdated+=row.counts.outdated;result.excluded+=row.counts.excluded;
          for(const candidate of row.candidates??[])result.candidates.push({resourceGid:row.resourceId,...candidate});
          if(result.candidates.length>10000)throw new Error('Theme candidate limit exceeded.');
        }
        after=page.nextCursor;
        if(after){if(cursors.has(after))throw new Error('Catalog pagination loop.');cursors.add(after);}
      }while(after);
    }
    await assertAutomationTheme(admin,v.themeId);
    return reply(result);
  }catch(e){console.error('[ACA Theme automation]',e);return reply({message:'Theme scan/verification failed; check the selected published theme and permissions.'},502);}
}
