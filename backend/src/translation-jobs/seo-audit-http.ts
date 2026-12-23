import {lookup} from 'node:dns/promises';
import {BlockList,isIP} from 'node:net';
import {request} from 'node:https';

const denied=new BlockList();
for(const [ip,prefix] of [
 ['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],
 ['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],['192.88.99.0',24],['192.168.0.0',16],
 ['198.18.0.0',15],['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',4],['240.0.0.0',4],
 ['168.63.129.16',32],
] as const)denied.addSubnet(ip,prefix,'ipv4');
export function isPublicIpv4(ip:string){return isIP(ip)===4&&!denied.check(ip,'ipv4');}
// Only the URLs produced by the authenticated Shopify resolver reach this function.
// No literal IP, custom port, username, query, fragments, redirects, proxy or cookies.
export function safeAuditUrl(input:unknown):URL|null{
 if(typeof input!=='string'||input.length>2048)return null;
 try{
  const u=new URL(input);
  if(u.protocol!=='https:'||u.port||u.username||u.password||u.search||u.hash||!u.hostname.includes('.')||
   isIP(u.hostname)||!/^[a-z0-9.-]+$/.test(u.hostname)||u.hostname.endsWith('.')||
   /(?:^|\.)(?:localhost|local|internal|test|invalid|example|onion|home|lan)$/.test(u.hostname)||
   !/^\/(?:[\w-]+\/)*(?:products|collections|pages|blogs)\/[\p{L}\p{M}\p{N}_%/-]+$/u.test(u.pathname)||
   u.pathname.split('/').some(x=>{try{return !/^[\p{L}\p{M}\p{N}_-]*$/u.test(decodeURIComponent(x));}catch{return true;}}))return null;
  return u;
 }catch{return null;}
}
export type AuditResponse={status:number;contentType:string;robots:string;redirect:string|null;html:string|null;reason:string|null};
export const HTTP_LIMIT=2*1024*1024;
export async function readPublicPage(input:string):Promise<AuditResponse>{
 const u=safeAuditUrl(input);
 if(!u)throw Error('UNSAFE_URL');
 const deadline=AbortSignal.timeout(9000);
 // Resolve once, require every returned IPv4 address to be public, then pin the
 // actual TLS connection to one checked address. IPv6-only origins fail closed.
 const addresses=await Promise.race([lookup(u.hostname,{family:4,all:true}),new Promise<never>((_,reject)=>deadline.addEventListener('abort',()=>reject(Error('HTTP_TIMEOUT')),{once:true}))]);
 if(!addresses.length||addresses.some(x=>!isPublicIpv4(x.address)))throw Error('UNSAFE_DNS');
 if(deadline.aborted)throw Error('HTTP_TIMEOUT');
 return new Promise((resolve,reject)=>{
  const req=request(u,{method:'GET',agent:false,family:4,signal:deadline,
   lookup:(_host,_options,cb)=>cb(null,addresses[0].address,4),
   headers:{'User-Agent':'ACA-Locale-SEO-Audit/1.0','Accept':'text/html,application/xhtml+xml','Accept-Encoding':'identity'},
   maxHeaderSize:32768,
  },res=>{
   const base={status:res.statusCode??0,contentType:String(res.headers['content-type']??''),robots:String(res.headers['x-robots-tag']??'').slice(0,1000),redirect:null as string|null,html:null as string|null,reason:null as string|null};
   if(base.status>=300&&base.status<400){
    // Report only a sanitized HTTPS destination, never follow it.
    try{const x=new URL(String(res.headers.location??''),u);if(x.protocol==='https:'&&!x.username&&!x.password&&res.headers.location){x.search='';x.hash='';base.redirect=x.href.slice(0,2048);}}catch{}
    resolve({...base,reason:'REDIRECT'});res.destroy();return;
   }
   if(base.status!==200){resolve({...base,reason:'HTTP_STATUS'});res.destroy();return;}
   if(!/^text\/html(?:\s*;|$)/i.test(base.contentType)||/charset\s*=\s*["']?(?!utf-8\b|utf8\b)[\w-]+/i.test(base.contentType)||
      (res.headers['content-encoding']&&res.headers['content-encoding']!=='identity')){
    resolve({...base,reason:'UNSUPPORTED_DOCUMENT'});res.destroy();return;
   }
   const chunks:Buffer[]=[];let size=0;
   res.on('data',(chunk:Buffer)=>{size+=chunk.length;if(size>HTTP_LIMIT){resolve({...base,reason:'BODY_LIMIT'});res.destroy();return;}chunks.push(chunk);});
   res.on('end',()=>resolve({...base,html:Buffer.concat(chunks).toString('utf8')}));
   res.on('error',e=>reject(deadline.aborted?Error('HTTP_TIMEOUT'):e));res.on('aborted',()=>reject(Error(deadline.aborted?'HTTP_TIMEOUT':'HTTP_INTERRUPTED')));
  });
  req.on('error',e=>reject(deadline.aborted?Error('HTTP_TIMEOUT'):e));
  req.end();
 });
}
