import { parseThemeResourceId } from "./theme-resource-identity";
import { resourceIdentity } from "./resource-destinations";

export type SnippetPart = {text:string;match:boolean};
const entities:Record<string,string>={amp:"&",lt:"<",gt:">",quot:'"',apos:"'",nbsp:" ",rsquo:"’",lsquo:"‘",rdquo:"”",ldquo:"“",hellip:"…"};
export function plainPreview(value:string):string {
  // Always return plain text, never executable markup. Ignore script/style/comment bodies.
  return value.slice(0,250000)
    .replace(/<!--[\s\S]*?(?:-->|$)/g," ")
    .replace(/<(?:script|style|iframe|template)\b[^>]*>[\s\S]*?(?:<\/(?:script|style|iframe|template)\s*>|$)/gi," ")
    .replace(/<\/?(?:p|div|li|br|h[1-6]|tr|td|section|article|hr)\b[^>]*>/gi," ")
    .replace(/<\/?[a-z][^>]*>/gi,"")
    .replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi,(all,key:string)=>{
      if(key[0]!=="#")return Object.hasOwn(entities,key.toLowerCase())?entities[key.toLowerCase()]:all;
      const n=key[1]?.toLowerCase()==="x"?parseInt(key.slice(2),16):Number(key.slice(1));
      return Number.isInteger(n)&&n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):all;
    }).replace(/\s+/gu," ").trim();
}
function queryRegex(search:string) {
  const q=search.trim().replace(/\s+/gu," ").slice(0,200);
  return q?new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"),"giu"):null;
}
export function searchSnippet(value:string,search="",limit=180):{parts:SnippetPart[];matched:boolean} {
  const plain=plainPreview(value);
  const pattern=queryRegex(search);
  const hit=pattern?.exec(plain);
  const max=Math.min(300,Math.max(40,limit));
  const span=Math.max(max,hit?.[0].length??0);
  let start=hit?Math.max(0,hit.index-Math.floor((span-hit[0].length)/2)):0;
  let end=Math.min(plain.length,start+span);
  if(hit&&end===plain.length)start=Math.max(0,end-span);
  if(start>0&&start<(hit?.index??0)){const next=plain.indexOf(" ",start);if(next>=0&&next<(hit?.index??0)&&next-start<20)start=next+1;}
  if(end<plain.length){const prev=plain.lastIndexOf(" ",end);if(prev>Math.max(start+40,(hit?.index??0)+(hit?.[0].length??0))&&end-prev<20)end=prev;}
  // Never split surrogate pairs.
  if(start>0&&/[\uDC00-\uDFFF]/u.test(plain[start]))start--;
  if(end<plain.length&&/[\uDC00-\uDFFF]/u.test(plain[end]))end++;
  const text=(start>0?"… ":"")+plain.slice(start,end)+(end<plain.length?" …":"");
  const parts:SnippetPart[]=[];
  let offset=0;
  if(pattern){pattern.lastIndex=0;for(const m of text.matchAll(pattern)){const index=m.index!;if(index>offset)parts.push({text:text.slice(offset,index),match:false});parts.push({text:m[0],match:true});offset=index+m[0].length;}}
  if(offset<text.length)parts.push({text:text.slice(offset),match:false});
  return {parts,matched:!!hit};
}

export type PreviewImage={url:string;alt:string};
export type ThemeLocation={path:string[];types:string[];settings:string[];disabled:boolean;image:PreviewImage|null};
export type ThemeManifest={gid:string;filename:string;role:string;locations:ThemeLocation[]};
export function imageUrl(value:unknown):string|null {
  if(typeof value!=="string"||value.length>2048)return null;
  try {
    const u=new URL(value);
    if(u.protocol!=="https:"||u.username||u.password||u.port||u.hash||!["cdn.shopify.com","cdn.shopifycdn.net","cdn.shopifycdn.com"].includes(u.hostname))return null;
    if(!/\.(?:png|jpe?g|webp|gif|avif|bmp|tiff?)$/i.test(u.pathname))return null;
    // Keep only public delivery parameters. No signed or unrelated query parameters.
    for(const k of [...u.searchParams.keys()])if(!["v","width","height","crop","format"].includes(k))u.searchParams.delete(k);
    u.searchParams.set("width","240");
    return u.href;
  } catch{return null;}
}
export function storeImage(node:unknown,gid:string):PreviewImage|null {
  const r=resourceIdentity(gid);
  if(!r||!node||typeof node!=="object")return null;
  const n=node as {id?:unknown;__typename?:unknown;featuredMedia?:{__typename?:unknown;preview?:{image?:{url?:unknown;altText?:unknown}}};image?:{url?:unknown;altText?:unknown}};
  if(n.id!==gid||n.__typename!==r.kind)return null;
  const i=r.kind==="Product"?n.featuredMedia?.__typename==="MediaImage"?n.featuredMedia.preview?.image:undefined:r.kind==="Collection"||r.kind==="Article"?n.image:undefined;
  const url=imageUrl(i?.url);
  return url?{url,alt:typeof i?.altText==="string"?i.altText.slice(0,180):""}:null;
}
export function themeFilename(gid:string):string|null {
  const identity=parseThemeResourceId(gid);
  if(!identity||identity.resourceName.includes("..")||! /^[A-Za-z0-9][A-Za-z0-9_.-]{0,100}$/.test(identity.resourceName))return null;
  if(identity.resourceType==="OnlineStoreThemeJsonTemplate")return "templates/"+identity.resourceName+".json";
  if(identity.resourceType==="OnlineStoreThemeSectionGroup")return "sections/"+identity.resourceName+".json";
  return null;
}
export type RawThemeLocation=Omit<ThemeLocation,"image">&{imageRef:string|null};
const object=(value:unknown):Record<string,unknown>|null=>value!==null&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:null;
const safeKey=(value:string)=>/^[a-zA-Z0-9_-]{1,100}$/.test(value)&&!["__proto__","constructor","prototype"].includes(value);
const typeLabel=(value:unknown)=>typeof value==="string"&&/^[a-zA-Z0-9_-]{1,80}$/.test(value)?value:"";
const imageNames=/^(?:image|image_desktop|desktop_image|image_mobile|mobile_image|background_image|image_background|banner_image|cover_image|photo|picture)$/i;
export function shopImageFilename(value:unknown):string|null {
  if(typeof value!=="string"||!value.startsWith("shopify://shop_images/"))return null;
  try {
    const name=decodeURIComponent(value.slice("shopify://shop_images/".length));
    return /^[\p{L}\p{N}_ .-]{1,150}\.(?:png|jpe?g|webp|gif|avif|bmp|tiff?)$/iu.test(name)&&!name.includes("..")?name:null;
  }catch{return null;}
}
export function extractThemeLocations(content:string):RawThemeLocation[]|null {
  if(typeof content!=="string"||content.length>600000)return null;
  let parsed:unknown;
  try {parsed=JSON.parse(content.replace(/^\uFEFF?\s*(?:\/\*[\s\S]*?\*\/\s*)?/,"").replace(/^\s*\/\*[\s\S]*?\*\/\s*/,""));} catch{return null;}
  const sections=object(object(parsed)?.sections);
  if(!sections)return null;
  const out:RawThemeLocation[]=[];
  let truncated=false;
  function walk(nodes:Record<string,unknown>,path:string[],types:string[],disabled:boolean,inherited:string|null){
    if(path.length>=6){truncated=true;return;}
    for(const [id,value] of Object.entries(nodes)){
      if(out.length>=300){truncated=true;return;}
      if(!safeKey(id))continue;
      const node=object(value);if(!node)continue;
      const settings=object(node.settings)??{};
      const keys=Object.keys(settings).filter(k=>safeKey(k)&&typeof settings[k]==="string");
      if(keys.length>100){truncated=true;return;}
      const refs=[...new Set(Object.entries(settings).filter(([k])=>imageNames.test(k)).map(([,v])=>typeof v==="string"&&(imageUrl(v)||shopImageFilename(v))?v:null).filter((v):v is string=>!!v))];
      // Multiple different images are ambiguous: don't assign one arbitrarily.
      const ref=refs.length===1?refs[0]:refs.length>1?null:inherited;
      const currentPath=[...path,id], currentTypes=[...types,typeLabel(node.type)||id];
      const isDisabled=disabled||node.disabled===true;
      out.push({path:currentPath,types:currentTypes,settings:keys,disabled:isDisabled,imageRef:ref});
      const children=object(node.blocks);if(children)walk(children,currentPath,currentTypes,isDisabled,ref);
    }
  }
  walk(sections,[],[],false,null);
  return truncated?null:out;
}
export function locateThemeField(manifest:ThemeManifest,field:string):ThemeLocation|null {
  if(!field||field.length>500)return null;
  const identity=parseThemeResourceId(manifest.gid);
  if(!identity||themeFilename(manifest.gid)!==manifest.filename)return null;
  const key=field.split(":")[0];
  const prefix="section."+identity.resourceName;
  const matches=manifest.locations.filter(row=>row.settings.some(setting=>{
    const tail=row.path.join(".")+"."+setting;
    return key===prefix+"."+tail||key===prefix+".json."+tail;
  }));
  return matches.length===1?matches[0]:null;
}
export function exactFileImages(names:string[],nodes:unknown,hasNext:boolean):Map<string,PreviewImage> {
  const result=new Map<string,PreviewImage>();
  if(hasNext||!Array.isArray(nodes))return result;
  const candidates=new Map<string,{id:string;image:PreviewImage}[]>();
  for(const node of nodes){
    if(node?.__typename!=="MediaImage"||typeof node?.id!=="string")continue;
    const url=imageUrl(node.image?.url);if(!url)continue;
    let basename:string;try{basename=decodeURIComponent(new URL(url).pathname.split("/").pop()??"");}catch{continue;}
    if(!names.includes(basename))continue;
    const list=candidates.get(basename)??[];
    if(!list.some(row=>row.id===node.id))list.push({id:node.id,image:{url,alt:typeof node.image?.altText==="string"?node.image.altText.slice(0,180):""}});
    candidates.set(basename,list);
  }
  for(const [name,list] of candidates)if(list.length===1)result.set(name,list[0].image);
  return result;
}
