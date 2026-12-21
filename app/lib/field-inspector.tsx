import {createElement,useEffect,useRef,useState,type ReactNode} from "react";
import {parseReviewPreview,type PreviewNode} from "./review-studio";
import {ScanLoading} from "./scan-loading";
import type {ExistingClaim} from "./scan-availability";
type Read=(url:string,options?:RequestInit,debug?:boolean)=>Promise<any>;
type InspectorJob=ExistingClaim&{currentSnapshot:boolean;updatedAt:string};
type Inspection={fieldId:string;resource:string;locale:string;source:string;status:string;scannedAt:string;sourceValue:string;sourceTruncated:boolean;translatedValue:string|null;translatedTruncated:boolean;jobs:InspectorJob[]};
function Preview({value,truncated,code,it}:{value:string;truncated:boolean;code:boolean;it:boolean}){
  const tree=code||truncated?null:parseReviewPreview(value);
  function node(n:PreviewNode,i:number):ReactNode{
    if(typeof n==="string")return n;
    if(n.tag==="img")return <span key={i}>{it?"[Immagine non caricata]":"[Image not loaded]"}</span>;
    if(n.tag==="br"||n.tag==="hr")return createElement(n.tag,{key:i});
    return createElement(n.tag==="a"?"span":n.tag,{key:i},n.children.map(node));
  }
  return tree===null?<pre>{value}{truncated?"…":""}</pre>:<div className="aca-sc-compare-preview">{tree.map(node)}</div>;
}
export function FieldInspector({scope,gid,fieldId,source,it,read,openJob,busy,view}:{view:"compare"|"jobs";scope:string;gid:string;fieldId:string;source:string;it:boolean;read:Read;openJob:(claim:ExistingClaim)=>void;busy:boolean}){
  const [data,setData]=useState<Inspection|null>(null);
  const [error,setError]=useState(false);
  const [attempt,setAttempt]=useState(0);
  const [code,setCode]=useState(false);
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
      {view==="compare"&&<>
      <div className="aca-sc-inspector-head"><strong>{it?"Confronto testi":"Compare text"}</strong><button type="button" className="aca-btn" aria-pressed={code} onClick={()=>setCode(v=>!v)}>{code?(it?"Anteprima":"Preview"):(it?"Codice":"Code")}</button><small>{it?"Ultima rilevazione Shopify":"Last Shopify scan"} · {new Date(data.scannedAt).toLocaleString(it?"it-IT":"en-US")}</small></div>
      {data.status==="OUTDATED"&&<p role="status">{it?"La traduzione rilevata è da aggiornare.":"The recorded translation is outdated."}</p>}
      <div className="aca-sc-compare-grid">
        <div><b>{it?"Originale":"Original"} · {data.source.toUpperCase()}</b><Preview value={data.sourceValue} truncated={data.sourceTruncated} it={it} code={code}/></div>
        <div><b>{it?"Traduzione rilevata su Shopify":"Recorded Shopify translation"} · {data.locale.toUpperCase()}</b><Preview value={data.translatedValue|| (it?"Nessuna traduzione rilevata":"No recorded translation")} truncated={data.translatedTruncated} it={it} code={code}/></div>
      </div>
      <small>{it?"Anteprima in sola lettura (massimo 4.000 caratteri per lato; markup troncato o non supportato mostrato come codice). Non è una rilettura live né una proposta ACA.":"Read-only preview (up to 4,000 characters per side; truncated or unsupported markup shown as code). Not a live read or an ACA proposal."}</small>
      </>}
      <strong>{it?"Lavori ACA associati al campo":"ACA jobs associated with this field"}</strong>
      {!data.jobs.length?<small>{it?"Nessun lavoro ACA associato: il testo potrebbe essere stato tradotto fuori da ACA.":"No associated ACA job: the text may have been translated outside ACA."}</small>:<>
        <small>{it?"Fino a 5 lavori per versione corrente e precedenti. Il collegamento non certifica quale proposta sia live.":"Up to 5 jobs for the current and previous source versions. A link does not certify which proposal is live."}</small>
        {data.jobs.map(job=><div key={job.id} className="aca-sc-inspector-job"><div><b>{job.currentSnapshot?(it?"Sorgente attuale":"Current source"):(it?"Sorgente precedente":"Previous source")}</b><small>{job.status} · {new Date(job.updatedAt).toLocaleString(it?"it-IT":"en-US")}</small></div><button type="button" className="aca-btn" disabled={busy} onClick={()=>openJob(job)}>{it?"Apri lavoro":"Open job"} →</button></div>)}
      </>}
    </>}
  </div>;
}
