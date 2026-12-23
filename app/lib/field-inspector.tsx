import {createElement,useEffect,useRef,useState,type ReactNode} from "react";
import {parseReviewPreview,type PreviewNode} from "./review-studio";
import {previewLanguageName} from "./resource-destinations";
import {ScanLoading} from "./scan-loading";
import type {ExistingClaim} from "./scan-availability";
type Read=(url:string,options?:RequestInit,debug?:boolean)=>Promise<any>;
type InspectorJob=ExistingClaim&{currentSnapshot:boolean;updatedAt:string};
type Inspection={fieldId:string;resource:string;locale:string;source:string;status:string;scannedAt:string;sourceValue:string;sourceTruncated:boolean;translatedValue:string|null;translatedTruncated:boolean;jobs:InspectorJob[]};
// A language icon is only a visual cue, not a market or publication indicator.
function languageFlag(locale:string):string {
  const key=locale.toLowerCase().replace(/_/g,"-");
  const flags:Record<string,string>={it:"🇮🇹",en:"🇬🇧","en-us":"🇺🇸","en-au":"🇦🇺","en-ca":"🇨🇦",de:"🇩🇪",fr:"🇫🇷",es:"🇪🇸",ja:"🇯🇵","zh-tw":"🇹🇼","zh-cn":"🇨🇳","zh-hk":"🇭🇰",pt:"🇵🇹","pt-br":"🇧🇷",nl:"🇳🇱",ko:"🇰🇷"};
  return flags[key]??flags[key.split("-")[0]]??"🌐";
}
function previewState(value:string,truncated:boolean){
  const markup=/<[a-z!/]/i.test(value)||/^\s*\{\s*"type"\s*:\s*"root"/.test(value);
  // Plain text remains readable even when its bounded preview is truncated.
  const tree=markup&&truncated?null:parseReviewPreview(value);
  return {markup,tree};
}
function Preview({value,truncated,code,it,tree,markup}:{value:string;truncated:boolean;code:boolean;it:boolean;tree:PreviewNode[]|null;markup:boolean}){
  function node(n:PreviewNode,i:number):ReactNode{
    if(typeof n==="string")return n;
    if(n.tag==="img")return <span key={i}>{it?"[Immagine non caricata]":"[Image not loaded]"}</span>;
    if(n.tag==="br"||n.tag==="hr")return createElement(n.tag,{key:i});
    return createElement(n.tag==="a"?"span":n.tag,{key:i},n.children.map(node));
  }
  if((code&&markup)||tree===null)return <>
    {!code&&tree===null&&<small className="aca-sc-compare-fallback">{it?(truncated?"HTML troncato: codice mostrato per sicurezza.":"HTML non supportato: codice mostrato per sicurezza."):(truncated?"Truncated HTML: code shown safely.":"Unsupported HTML: code shown safely.")}</small>}
    <pre>{value}{truncated?"…":""}</pre>
  </>;
  return <div className="aca-sc-compare-preview">{tree.map(node)}{truncated?"…":""}</div>;
}

export function FieldComparison({data,it,context="store"}:{context?:"store"|"theme";data:Pick<Inspection,"source"|"locale"|"sourceValue"|"translatedValue"|"sourceTruncated"|"translatedTruncated"|"status"|"scannedAt">;it:boolean}){
  const [code,setCode]=useState(false);
  const target=data.translatedValue??"";
  const original=previewState(data.sourceValue,data.sourceTruncated);
  const translated=previewState(target,data.translatedTruncated);
  const canToggle=(original.markup&&original.tree!==null)||(translated.markup&&translated.tree!==null);
  const showCode=canToggle&&code;
  return <>
    <div className="aca-sc-inspector-head">
      <strong>{it?"Confronto testi":"Compare text"}</strong>
      <div className="aca-sc-compare-tools">
        {canToggle&&<div className="aca-sc-compare-mode" role="group" aria-label={it?"Modalità visualizzazione":"Display mode"}>
          <button type="button" className="aca-btn" aria-pressed={!showCode} onClick={()=>setCode(false)}>{it?"Anteprima":"Preview"}</button>
          <button type="button" className="aca-btn" aria-pressed={showCode} onClick={()=>setCode(true)}>{it?"Codice":"Code"}</button>
        </div>}
        <small>{context==="theme"?(it?"Lettura Shopify":"Shopify read"):(it?"Ultima rilevazione Shopify":"Last Shopify scan")} · {new Date(data.scannedAt).toLocaleString(it?"it-IT":"en-US")}</small>
      </div>
    </div>
    {data.status==="OUTDATED"&&<p role="status">{it?"La traduzione rilevata è da aggiornare.":"The recorded translation is outdated."}</p>}
    <div className="aca-sc-compare-grid">
      <div className="aca-sc-compare-card aca-sc-compare-original">
        <b className="aca-sc-compare-title"><span aria-hidden="true">{languageFlag(data.source)}</span> {it?"Originale":"Original"} <span className="aca-sc-compare-locale">{data.source.toUpperCase()}</span></b>
        <div lang={data.source}><Preview value={data.sourceValue} truncated={data.sourceTruncated} it={it} code={showCode} {...original}/></div>
      </div>
      <div className="aca-sc-compare-card aca-sc-compare-translated" data-empty={context==="theme"&&!target.trim()}>
        <b className="aca-sc-compare-title"><span aria-hidden="true">{languageFlag(data.locale)}</span> {previewLanguageName(data.locale,it)}</b>
        {(context==="theme"?target.trim():target)?<div lang={data.locale}><Preview value={target} truncated={data.translatedTruncated} it={it} code={showCode} {...translated}/></div>:<small className="aca-sc-compare-empty">{it?"Nessuna traduzione rilevata":"No recorded translation"}</small>}
      </div>
    </div>
    <small>{context==="theme"?(it?"Testi letti da Shopify, in sola lettura (max 800 caratteri per lato). Non è la pagina renderizzata né una proposta ACA.":"Read-only text read from Shopify (max 800 characters per side). Not a rendered page or ACA proposal."):(it?"Originale e traduzione rilevata su Shopify in sola lettura (max 4.000 caratteri per lato). Non è un'anteprima live né una proposta ACA.":"Read-only original and recorded Shopify translation (max 4,000 characters per side). Not a live preview or ACA proposal.")}</small>
  </>;
}
export function FieldInspector({scope,gid,fieldId,source,it,read,openJob,busy,view}:{view:"compare"|"jobs";scope:string;gid:string;fieldId:string;source:string;it:boolean;read:Read;openJob:(claim:ExistingClaim)=>void;busy:boolean}){
  const [data,setData]=useState<Inspection|null>(null);
  const [error,setError]=useState(false);
  const [attempt,setAttempt]=useState(0);
  const readRef=useRef(read);readRef.current=read;
  const navigationRef=useRef({openJob,busy});navigationRef.current={openJob,busy};
  useEffect(()=>{
    const controller=new AbortController();const params=new URLSearchParams(scope);
    params.set("resource",gid);params.set("fieldId",fieldId);
    setData(null);setError(false);
    void readRef.current("/api/backend/translation-field-inspector?"+params,{signal:controller.signal},false).then(value=>{
      if(controller.signal.aborted)return;
      if(value.fieldId!==fieldId||value.resource!==gid||value.locale!==params.get("locale")||value.source!==source||!Array.isArray(value.jobs)||value.jobs.some((j:InspectorJob)=>typeof j?.id!=="string"||!j.id||typeof j.jobId!=="string"||!j.jobId||typeof j.currentSnapshot!=="boolean")||typeof value.sourceValue!=="string"||(value.translatedValue!==null&&typeof value.translatedValue!=="string"))throw new Error("Invalid inspector response");
      setData(value);
      // The explicit "Open job" action can go directly to a unique current-source item.
      // Multiple matches or a previous source always require the reviewer to choose.
      if(view==="jobs"&&value.jobs.length===1&&value.jobs[0].currentSnapshot===true&&!navigationRef.current.busy)
        navigationRef.current.openJob(value.jobs[0]);
    }).catch(()=>{if(!controller.signal.aborted)setError(true)});
    return ()=>controller.abort();
  },[scope,gid,fieldId,source,attempt,view]);
  return <div className="aca-sc-inspector">
    {error?<div role="alert">{it?"Confronto non disponibile.":"Comparison unavailable."} <button type="button" className="aca-btn" onClick={()=>setAttempt(n=>n+1)}>{it?"Riprova":"Retry"}</button></div>:!data?<ScanLoading it={it} title={view==="jobs"?(it?"Ricerca lavoro associato…":"Finding associated job…"):(it?"Caricamento confronto…":"Loading comparison…")}/>:<>
      {view==="compare"&&<FieldComparison data={data} it={it}/>}
      <strong>{it?"Lavori ACA associati al campo":"ACA jobs associated with this field"}</strong>
      {!data.jobs.length?<small>{it?"Nessun lavoro ACA associato: il testo potrebbe essere stato tradotto fuori da ACA.":"No associated ACA job: the text may have been translated outside ACA."}</small>:<>
        <small>{it?"Fino a 5 lavori per versione corrente e precedenti. Il collegamento non certifica quale proposta sia live.":"Up to 5 jobs for the current and previous source versions. A link does not certify which proposal is live."}</small>
        {data.jobs.map(job=><div key={job.id} className="aca-sc-inspector-job"><div><b>{job.currentSnapshot?(it?"Sorgente attuale":"Current source"):(it?"Sorgente precedente":"Previous source")}</b><small>{job.status} · {new Date(job.updatedAt).toLocaleString(it?"it-IT":"en-US")}</small></div><button type="button" className="aca-btn" disabled={busy} onClick={()=>openJob(job)}>{it?"Apri lavoro":"Open job"} →</button></div>)}
      </>}
    </>}
  </div>;
}
