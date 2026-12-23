import type {AuditResponse} from './seo-audit-http.js';

export type AuditSeverity='PASS'|'WARNING'|'ERROR'|'NOT_CHECKED';
export type AuditCheck={code:string;severity:AuditSeverity;detail?:string};
export type PageAudit={url:string;httpStatus:number|null;checkedAt:string;checks:AuditCheck[];title?:string;description?:string;declaredLanguage?:string;canonical?:string;redirect?:string};
export const CHECKS=['HTTP','INDEXABILITY','LANGUAGE','CANONICAL','HREFLANG','TITLE','DESCRIPTION','H1','OPEN_GRAPH','JSON_LD'] as const;
const field=(s:string,max=500)=>s.replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,max);
function decode(s:string){
 return s.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi,(whole,name:string)=>{
  const named:Record<string,string>={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '};
  if(name in named)return named[name];
  const n=name.toLowerCase().startsWith('#x')?parseInt(name.slice(2),16):Number(name.slice(1));
  return n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):whole;
 });
}
function attributes(raw:string){
 const a:Record<string,string>=Object.create(null);
 const re=/([^\s=/"'<>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>\x60]+)))?/g;
 for(const m of raw.matchAll(re)){const key=m[1].toLowerCase();if(!(key in a))a[key]=decode(m[2]??m[3]??m[4]??'');}
 return a;
}
function urlValue(raw:string,base:string){
 try{
  const u=new URL(raw,base);
  if(!raw.trim()||u.protocol!=='https:'||u.username||u.password||u.hash||u.port)return null;
  return u.href;
 }catch{return null;}
}
function comparable(raw:string){try{const u=new URL(raw);u.pathname=u.pathname.replace(/\/+$/,'')||'/';return u.href;}catch{return raw;}}
function validLang(raw:string){return /^(?:[a-z]{2,8})(?:-[a-z0-9]{1,8})*$/i.test(raw);}
export function unavailablePage(url:string,reason:string,status:number|null=null,redirect?:string):PageAudit{
 return {url,httpStatus:status,checkedAt:new Date().toISOString(),...(redirect?{redirect}:{}),
  checks:[{code:'HTTP',severity:reason==='REDIRECT'?'WARNING':reason==='HTTP_STATUS'?(status!==null&&status>=400?'ERROR':'WARNING'):'NOT_CHECKED',detail:reason},
   ...CHECKS.slice(1).map(code=>({code,severity:'NOT_CHECKED' as const}))]};
}
/** Bounded, non-executing source inspection, not a browser or standards-complete DOM parser. */
export function analyzePage(url:string,locale:string,response:AuditResponse):PageAudit{
 if(response.reason||response.html===null)return unavailablePage(url,response.reason??'UNSUPPORTED_DOCUMENT',response.status,response.redirect??undefined);
 const html=response.html;
 const result:PageAudit={url,httpStatus:response.status,checkedAt:new Date().toISOString(),checks:[]};
 const check=(code:string,severity:AuditSeverity,detail?:string)=>result.checks.push({code,severity,...(detail===undefined?{}:{detail:field(detail,700)})});
 // Use a quote-aware tokenizer. Raw-text elements and comments are skipped;
 // JSON-LD is parsed as data only. Require a recognizable complete HTML response.
 let cursor=0,seenHtml=false,seenHead=false,closedHead=false,seenBody=false,closedHtml=false,inHead=false,lang='',baseHref='',h1=0,templateDepth=0;
 const titles:string[]=[],descriptions:string[]=[],canonicals:string[]=[],robots:string[]=[],alternates:{lang:string;href:string}[]=[],og:Record<string,string>=Object.create(null);
 let ld=0,invalidLd=0,password=false;
 while(cursor<html.length){
  const start=html.indexOf('<',cursor);
  if(start<0)break;
  if(html.startsWith('<!--',start)){
   const end=html.indexOf('-->',start+4);
   if(end<0)return unavailablePage(url,'INCOMPLETE_HTML',response.status);
   cursor=end+3;continue;
  }
  const header=/^<\/?([a-z][a-z0-9:-]*)(?=[\s/>])/i.exec(html.slice(start,start+150));
  if(!header){cursor=start+1;continue;}
  let end=start+header[0].length,quote='';
  for(;end<html.length&&end-start<=65536;end++){
   const char=html[end];
   if(quote){if(char===quote)quote='';}
   else if(char==='"'||char==="'")quote=char;
   else if(char==='>'||char==='<')break;
  }
  if(html[end]!=='>')return unavailablePage(url,'INCOMPLETE_HTML',response.status);
  const name=header[1].toLowerCase(),closing=html[start+1]==='/',a=attributes(html.slice(start+header[0].length,end));
  cursor=end+1;
  if(name==='template'||name==='noscript'){templateDepth=Math.max(0,templateDepth+(closing?-1:1));continue;}
  if(name==='script'||name==='style'||name==='title'||name==='textarea'||name==='xmp'||name==='iframe'||name==='noembed'){
   if(closing)continue;
   const end=new RegExp('</'+name+'\\s*>','ig');end.lastIndex=cursor;
   const tail=end.exec(html);
   if(!tail)return unavailablePage(url,'INCOMPLETE_HTML',response.status);
   const inner=html.slice(cursor,tail.index);cursor=end.lastIndex;
   if(!templateDepth&&name==='title'&&inHead)titles.push(field(decode(inner)));
   if(!templateDepth&&name==='script'&&a.type?.trim().toLowerCase()==='application/ld+json'){
    ld++;try{const v=JSON.parse(inner);if(v===null||typeof v!=='object')invalidLd++;}catch{invalidLd++;}
   }
   continue;
  }
  if(templateDepth)continue;
  if(closing){if(name==='head'){inHead=false;closedHead=true;}if(name==='html')closedHtml=true;continue;}
  if(name==='html'){seenHtml=true;lang=a.lang??'';}
  if(name==='head'){seenHead=true;inHead=true;}
  if(name==='body'){seenBody=true;inHead=false;}
  if(name==='h1')h1++;
  if(name==='form'&&/^\/password(?:[/?#]|$)/i.test(a.action??''))password=true;
  if(a.id?.toLowerCase().includes('shopify-section-password')||a.class?.split(/\s+/).includes('template-password'))password=true;
  if(!inHead)continue;
  if(name==='base'&&a.href)baseHref=a.href;
  if(name==='meta'){
   const n=(a.name??'').toLowerCase(),p=(a.property??'').toLowerCase();
   if(n==='description')descriptions.push(field(a.content??''));
   if(n==='robots'||n==='googlebot')robots.push(a.content??'');
   if(p.startsWith('og:'))og[p]=field(a.content??'');
  }
  if(name==='link'){
   const rel=(a.rel??'').toLowerCase().split(/\s+/);
   if(rel.includes('canonical'))canonicals.push(a.href??'');
   if(rel.includes('alternate')&&'hreflang' in a)alternates.push({lang:a.hreflang.toLowerCase(),href:a.href??''});
  }
 }
 if(password)return unavailablePage(url,'PASSWORD_PAGE',response.status);
 if(!seenHtml||!seenHead||!closedHead||!seenBody||!closedHtml||templateDepth)return unavailablePage(url,'INCOMPLETE_HTML',response.status);
 check('HTTP','PASS','200 · HTML');
 const directives=[response.robots,...robots].join(', ').toLowerCase();
 if(/\b(noindex|none)\b/.test(directives))check('INDEXABILITY','ERROR',directives);
 else if(/\bnofollow\b|\bunavailable_after\b/.test(directives))check('INDEXABILITY','WARNING',directives);
 else check('INDEXABILITY','PASS',directives||'NO_NOINDEX_DETECTED');
 result.declaredLanguage=field(lang,80);
 check('LANGUAGE',!lang||!validLang(lang)?'WARNING':lang.toLowerCase()===locale.toLowerCase()?'PASS':lang.split('-')[0].toLowerCase()===locale.split('-')[0].toLowerCase()?'WARNING':'ERROR',lang||'MISSING');
 const resolvedBase=baseHref?urlValue(baseHref,url):url;
 const canonical=canonicals.length===1&&resolvedBase?urlValue(canonicals[0],resolvedBase):null;
 if(canonical)result.canonical=field(canonical,2048);
 check('CANONICAL',!canonical?'WARNING':comparable(canonical)===comparable(url)?'PASS':'WARNING',canonical??(canonicals.length>1?'MULTIPLE':'MISSING_OR_INVALID'));
 const hrefs=alternates.map(a=>({...a,resolved:resolvedBase?urlValue(a.href,resolvedBase):null}));
 const exact=hrefs.filter(a=>a.lang===locale.toLowerCase());
 const self=exact.length===1&&exact[0].resolved&&comparable(exact[0].resolved)===comparable(url);
 const duplicate=new Set(hrefs.map(a=>a.lang)).size!==hrefs.length;
 // No reciprocal fetches or fabricated language targets. Inspect declarations only.
 check('HREFLANG',hrefs.length&&self&&!duplicate&&hrefs.every(a=>(a.lang==='x-default'||validLang(a.lang))&&a.resolved)?'PASS':'WARNING',
  hrefs.length?hrefs.slice(0,25).map(a=>a.lang+': '+(a.resolved??'INVALID')).join(' · '):'MISSING');
 result.title=titles[0]??'';result.description=descriptions[0]??'';
 check('TITLE',titles.length===1&&result.title.length>=25&&result.title.length<=60?'PASS':'WARNING',`${titles.length} · ${result.title.length} chars`);
 check('DESCRIPTION',descriptions.length===1&&result.description.length>=70&&result.description.length<=160?'PASS':'WARNING',`${descriptions.length} · ${result.description.length} chars`);
 check('H1',h1===1?'PASS':'WARNING',String(h1));
 check('OPEN_GRAPH',og['og:title']&&og['og:description']&&og['og:image']&&urlValue(og['og:image'],url)?'PASS':'WARNING',
  ['og:title','og:description','og:image'].filter(k=>!og[k]||(k==='og:image'&&!urlValue(og[k],url))).join(', ')||'PRESENT');
 check('JSON_LD',ld>0&&invalidLd===0?'PASS':'WARNING',`${ld} JSON-LD · ${invalidLd} invalid`);
 return result;
}
