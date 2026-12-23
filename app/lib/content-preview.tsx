import {createContext,useContext,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {createContentPreviewCache} from "./content-preview-cache";
import {imageUrl,locateThemeField,searchSnippet,themeFilename,type PreviewImage,type ThemeLocation,type ThemeManifest} from "./content-preview-domain";
import {resourceIdentity} from "./resource-destinations";
import {parseThemeResourceId} from "./theme-resource-identity";
import {themeResourceName} from "./theme-studio-domain";
import "./content-preview.css";
type Read=(url:string,options?:RequestInit,debug?:boolean)=>Promise<any>;
const Cache=createContext<ReturnType<typeof createContentPreviewCache>|null>(null);
export function ContentPreviewProvider({read,children}:{read:Read;children:ReactNode}) {
  const latest=useRef(read);latest.current=read;
  // The provider is keyed by shop in Index. A new tenant never reuses prior URLs.
  const cache=useMemo(()=>createContentPreviewCache((...args)=>latest.current(...args)),[]);
  const cleanup=useRef<ReturnType<typeof setTimeout>|null>(null);
  useEffect(()=>{
    if(cleanup.current)clearTimeout(cleanup.current);
    return()=>{cleanup.current=setTimeout(()=>cache.dispose(),0);};
  },[cache]);
  return <Cache.Provider value={cache}>{children}</Cache.Provider>;
}
function useContextPreview(gid:string|undefined,field:string|undefined,visible:boolean){
  const cache=useContext(Cache);
  const theme=gid?parseThemeResourceId(gid):null;
  const isTheme=!!theme||resourceIdentity(gid)?.theme===true;
  const target=gid&&(!isTheme||field)?gid:null;
  const [state,setState]=useState<{gid:string;image?:PreviewImage|null;manifest?:ThemeManifest|null}|null>(null);
  useEffect(()=>{
    if(!cache||!target||!visible)return;
    let active=true;
    if(isTheme){void cache.theme(target).then(manifest=>{if(active)setState({gid:target,manifest});});}
    else{void cache.store(target).then(image=>{if(active)setState({gid:target,image});});}
    return()=>{active=false;};
  },[cache,target,isTheme,visible]);
  const current=state?.gid===gid?state:null;
  const location=field&&current?.manifest?locateThemeField(current.manifest,field):null;
  return {image:location?.image??current?.image??null,location,manifest:current?.manifest??null,isTheme,loaded:!!current};
}
const labels:Record<string,[string,string]>={Product:["Prodotto","Product"],Collection:["Collezione","Collection"],Article:["Articolo","Article"],Page:["Pagina","Page"],Blog:["Blog","Blog"],THEME:["Tema","Theme"],MULTI:["Contenuti","Contents"]};
const icons:Record<string,string>={Product:"▧",Collection:"▦",Article:"▤",Page:"▤",Blog:"▤",THEME:"▥",MULTI:"▦"};
function contextText(location:ThemeLocation,it:boolean){
  const friendly:Record<string,[string,string]>={"hero":["Banner","Banner"],"slideshow":["Slideshow","Slideshow"],"rich-text":["Testo","Text"],"image-with-text":["Immagine e testo","Image with text"],"header":["Header","Header"],"footer":["Footer","Footer"],"title":["Titolo","Title"],"text":["Testo","Text"]};
  return location.types.map((v,i)=>friendly[v]?.[it?0:1]??v.replace(/[-_]+/g," ")).join(" → ");
}
export function ContentThumbnail({gid,field,it,large=false,context=false}:{gid?:string;field?:string;it:boolean;large?:boolean;context?:boolean}){
  const ref=useRef<HTMLSpanElement>(null);
  const [visible,setVisible]=useState(false);
  const [failed,setFailed]=useState<string|null>(null);
  useEffect(()=>{
    if(visible)return;
    if(typeof IntersectionObserver==="undefined")return; // no uncontrolled prefetch
    const node=ref.current;if(!node)return;
    const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){setVisible(true);observer.disconnect();}},{rootMargin:"80px"});
    observer.observe(node);return()=>observer.disconnect();
  },[visible,gid]);
  const {image,location,manifest,isTheme,loaded}=useContextPreview(gid,field,visible);
  const safe=imageUrl(image?.url);
  const kind=isTheme?"THEME":resourceIdentity(gid)?.kind??"MULTI";
  const label=labels[kind]?.[it?0:1]??labels.MULTI[it?0:1];
  const loc=location?contextText(location,it):"";
  const tooltip=location?[(it?"Configurazione tema":"Theme configuration"),loc,location.path.join(" / "),location.disabled?(it?"Disattivata":"Disabled"):""].filter(Boolean).join(" · "):label;
  return <span className={"aca-13c3-media"+(large?" aca-13c3-media-large":"")} ref={ref} title={tooltip}>
    <span className="aca-13c3-thumbnail" data-kind={kind}>
      {safe&&failed!==safe?<img key={safe} src={safe} alt={image?.alt||label} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={()=>setFailed(safe)}/>:<span role="img" aria-label={label}>{icons[kind]??icons.MULTI}</span>}
    </span>
    {context&&isTheme&&field?<span className="aca-13c3-location">
      <small>{gid?themeResourceName(gid,it):label}</small>
      {location?<strong>{loc}{location.disabled?(it?" · disattivata":" · disabled"):""}</strong>:<small>{loaded?(it?"Posizione non verificata":"Location unverified"):(it?"Posizione da rilevare":"Location pending")}</small>}
      {large&&manifest?<small>{manifest.filename} · {manifest.role==="MAIN"?(it?"Tema pubblicato":"Live theme"):manifest.role==="UNKNOWN"?(it?"Ruolo non verificato":"Role unverified"):(it?"Tema non pubblicato":"Non-live theme")}</small>:null}
      {large&&location?<small>{location.path.join(" / ")} · {it?"Configurazione attuale, non screenshot.":"Current configuration, not a screenshot."}</small>:null}
    </span>:null}
  </span>;
}
export function ContentIdentity({gid,field,it,context=false,children}:{gid?:string;field?:string;it:boolean;context?:boolean;children:ReactNode}){
  return <div className="aca-13c3-identity"><ContentThumbnail gid={gid} field={field} it={it} context={context}/><div className="aca-13c3-identity-text">{children}</div></div>;
}
export function ContentContextCard({gid,field,it}:{gid?:string;field?:string;it:boolean}){
  return <div className="aca-13c3-context-card">{gid&&parseThemeResourceId(gid)?<details open className="aca-13c3-position"><summary>{it?"Mostra posizione":"Show location"}</summary><ContentThumbnail gid={gid} field={field} it={it} large context/></details>:<ContentThumbnail gid={gid} field={field} it={it} large context/>}<div><strong>{it?"Contesto del contenuto":"Content context"}</strong><small>{gid&&parseThemeResourceId(gid)?(it?"Informazioni dal tema, dove associabili al campo; l'immagine non mostra necessariamente la posizione effettiva online.":"Theme information where linked to the field; the image does not necessarily show the live location."): (it?"Immagine associata su Shopify, se disponibile.":"Associated Shopify image, when available.")}</small></div></div>;
}
function Parts({parts}:{parts:ReturnType<typeof searchSnippet>["parts"]}){return <>{parts.map((p,i)=>p.match?<mark key={i}>{p.text}</mark>:<span key={i}>{p.text}</span>)}</>;}
export function ContentSnippet({source,target,proposal,search,it}:{source:string;target?:string|null;proposal?:string|null;search?:string;it:boolean}){
  const original=searchSnippet(source,search??"");
  const translated=searchSnippet(target??"",search??"");
  // Show matching excerpts on either side, otherwise the available original (or target).
  const prior=searchSnippet(proposal&&proposal!==target?proposal:"",search??"");
  const match=original.matched||translated.matched||prior.matched;
  const rows=[{label:it?"Originale":"Original",value:original,show:match?original.matched:!!original.parts.length},
    {label:it?"Traduzione approvata":"Approved translation",value:translated,show:match?translated.matched:!original.parts.length&&!!translated.parts.length},
    {label:it?"Proposta precedente · non è prova di pubblicazione":"Previous proposal · not proof of publication",value:prior,show:prior.matched&&!translated.matched&&!original.matched}].filter(r=>r.show&&r.value.parts.length);
  return rows.length?<div className="aca-13c3-snippets">{rows.map(row=><div key={row.label}><small>{row.label}</small><p><Parts parts={row.value.parts}/></p></div>)}</div>:null;
}
