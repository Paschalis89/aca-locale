import {useEffect,useRef,useState} from "react";
import {ScanLoading} from "./scan-loading";
import type {StudioRow} from "./international-seo";
type Read=(url:string,options?:RequestInit,debug?:boolean)=>Promise<any>;
type Confirm=(title:string,description:string,action:string)=>Promise<boolean>;
type Analysis={id:string;current:boolean;provider:string;model:string;status:string;createdAt:string;finishedAt:string|null;estimatedCostUsd:number|null;inputTokens:number|null;outputTokens:number|null;report:null|{suggestedText:string;observations:string[];keywordIdeas:string[];validation:{passed:boolean;issues?:Array<{message?:string;code?:string}>}}};
type Data={useGsc?:boolean;googleContext?:{reportId:string;period:{start:string;end:string};country:string;queries:unknown[]}|null;keywordContexts:{id:string;country:string;marketId:string;marketName:string|null;revision:number;keywords:{phrase:string;role:string;intent:string}[]}[];keywordContextId:string|null;rates:{inputPerMillionUsd:number;outputPerMillionUsd:number}|null;stateId:string;recorded:{key:string;sourceValue:string;translatedValue:string|null;status:string;locale:string};fingerprint:string;eligible:boolean;configured:boolean;provider:string|null;model:string|null;analyses:Analysis[]};
export function SeoAdvisor({row,locale,it,read,confirm,onUse}:{row:StudioRow;locale:string;it:boolean;read:Read;confirm:Confirm;onUse:(value:string)=>void}){
 const t=(a:string,b:string)=>it?a:b;
 const [data,setData]=useState<Data|null>(null),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(""),[copy,setCopy]=useState("");
 const live=useRef(false),lock=useRef(false),reader=useRef(read);
 reader.current=read;
 const endpoint="/api/backend/seo-advisor";
 const [contextId,setContextId]=useState("");
 const [useGsc,setUseGsc]=useState(false);
 const load=async(signal?:AbortSignal)=>{
  const d=await reader.current(endpoint+"?stateId="+encodeURIComponent(row.id)+(contextId?"&contextId="+encodeURIComponent(contextId):"")+(useGsc?"&gsc=1":""),{signal},false) as Data;
  if(d?.stateId!==row.id||!Array.isArray(d.analyses)||typeof d.fingerprint!=="string")throw Error("Invalid SEO response");
  if(live.current&&!signal?.aborted)setData(d);
 };
 useEffect(()=>{live.current=true;const c=new AbortController();setLoading(true);
  void load(c.signal).catch(()=>{if(!c.signal.aborted)setError(t("Analisi salvate non disponibili.","Saved analyses unavailable."));}).finally(()=>{if(!c.signal.aborted)setLoading(false);});
  return()=>{live.current=false;c.abort();};
 },[row.id,locale,contextId,useGsc]);
 const latest=data?.analyses[0];
 const matches=!!data&&!!data.useGsc===useGsc&&(data.keywordContextId??"")===contextId&&data.recorded.key===row.key&&data.recorded.locale===locale&&data.recorded.sourceValue===row.sourceValue&&data.recorded.translatedValue===row.translatedValue&&data.recorded.status===row.status;
 const run=async()=>{
  if(lock.current||useGsc&&!data?.googleContext||!data?.eligible||!data.configured||!matches||latest?.status==="RUNNING")return;
  lock.current=true;
  try{
   if(!await confirm(t("Genera suggerimento SEO","Generate SEO suggestion"),t("Verrà inviata una richiesta a consumo al modello configurato. Limite: una analisi al minuto, 20 ogni 24 ore. Nessuna traduzione o pubblicazione automatica.","One billable request to the configured model. Limit: one analysis per minute, 20 per 24 hours. No automatic translation or publishing."),t("Analizza con IA","Analyze with AI"))||!live.current)return;
   setBusy(true);setError("");setCopy("");
   await reader.current(endpoint,{method:"POST",body:JSON.stringify({stateId:row.id,fingerprint:data.fingerprint,previousAttemptId:latest?.id??null,confirmProviderUsage:true,contextId:contextId||null,useGsc})},false);
   if(live.current)await load();
  }catch{if(live.current){setError(t("Analisi non completata. Verifica lo storico, la configurazione o il limite di frequenza prima di riprovare.","Analysis not completed. Check history, configuration or rate limit before trying again."));await load().catch(()=>{});}}
  finally{lock.current=false;if(live.current)setBusy(false);}
 };
 const report=(a:Analysis,actions:boolean)=><div className="seo-studio-compare" style={{display:"grid",gridTemplateColumns:"1fr",gap:10}}>
  <div><small>{new Date(a.finishedAt??a.createdAt).toLocaleString(it?"it-IT":"en-GB")} · {a.provider} · {a.model} · {a.status==="COMPLETED"?t("Salvata","Saved"):a.status==="RUNNING"?t("In corso","Running"):t("Non completata","Incomplete")}</small>
   <p>{t("Costo stimato","Estimated cost")}: {a.estimatedCostUsd===null?t("Non reperibile","Unavailable"):a.estimatedCostUsd.toLocaleString(it?"it-IT":"en-US",{maximumFractionDigits:8})+" USD"}{a.inputTokens!==null&&a.outputTokens!==null&&" · "+a.inputTokens+" IN / "+a.outputTokens+" OUT"}</p></div>
  {a.report&&<><div><strong>{t("Testo suggerito","Suggested text")}</strong><p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{a.report.suggestedText}</p></div>
   <div><strong>{t("Osservazioni IA","AI observations")}</strong><ul style={{paddingLeft:20,margin:"8px 0"}}>{a.report.observations.map((v,i)=><li key={i}>{v}</li>)}</ul></div>
   {!!a.report.keywordIdeas.length&&<div><strong>{t("Idee keyword editoriali · senza volumi di ricerca","Editorial keyword ideas · no search volumes")}</strong><div className="seo-resource-tags">{a.report.keywordIdeas.map(v=><span key={v}>{v}</span>)}</div></div>}
   {!a.current||!matches?<div className="seo-studio-warning">{t("Analisi storica: contesto cambiato. Non riutilizzabile direttamente.","Historical analysis: context changed. Cannot be reused directly.")}</div>:!a.report.validation.passed?<div className="seo-studio-warning">{t("Validazione non superata. Suggerimento non applicabile.","Validation failed. Suggestion cannot be applied.")}</div>:null}
   {!!a.report.validation.issues?.length&&<details><summary>{t("Dettagli della validazione","Validation details")} ({a.report.validation.issues.length})</summary><ul style={{paddingLeft:20}}>{a.report.validation.issues.map((issue,i)=><li key={i}>{issue.message??issue.code}</li>)}</ul></details>}
   {actions&&a.current&&matches&&a.report.validation.passed&&<div className="aca-actions"><button className="aca-btn aca-btn-primary" disabled={busy} onClick={()=>onUse(a.report!.suggestedText)}>{t("Prova nel laboratorio","Try in lab")}</button><button className="aca-btn" disabled={busy} onClick={async()=>{try{await navigator.clipboard.writeText(a.report!.suggestedText);setCopy(t("Copiato per la revisione manuale.","Copied for manual review."));}catch{setCopy(t("Seleziona il testo e copialo manualmente.","Select the text and copy manually."));}}}>{t("Copia suggerimento","Copy suggestion")}</button></div>}
  </>}
 </div>;
 if(row.audit.field==="HANDLE"||row.audit.field==="OTHER")return null;
 return <section className="aca-13d2-seo-advisor seo-studio-panel" aria-label={t("Consulente SEO IA","AI SEO advisor")} style={{display:"grid",gap:12}}>
  <div className="seo-studio-panel-heading"><div><h3>{t("Consulente SEO IA","AI SEO advisor")}</h3><small>{t("Suggerimenti contestuali, salvati per questa versione del campo.","Contextual suggestions saved for this field version.")}</small></div>
  <div className="aca-actions"><button className="aca-btn" disabled={loading||busy} onClick={()=>{setLoading(true);setError("");void load().catch(()=>setError(t("Dati non disponibili.","Data unavailable."))).finally(()=>setLoading(false));}}>{t("Aggiorna storico","Refresh history")}</button><button className="aca-btn aca-btn-primary" disabled={loading||busy||useGsc&&!data?.googleContext||!matches||!data?.eligible||!data?.configured||latest?.status==="RUNNING"} onClick={()=>void run()}>{latest?t("Nuova analisi IA","New AI analysis"):t("Suggerimenti IA","AI suggestions")}</button></div></div>
  {(busy||loading)&&<ScanLoading it={it} title={busy?t("Analisi SEO in corso…","Analyzing SEO…"):t("Caricamento storico…","Loading history…")} detail={busy?t("Il risultato verrà registrato nel database.","The result will be recorded in the database."):undefined}/>}
  {error&&<div role="alert" className="seo-studio-warning">{error}</div>}
  {data&&!matches&&<div className="seo-studio-warning">{t("I dati SEO sono cambiati. Aggiorna i dati della pagina.","SEO data changed. Refresh the page data.")}</div>}
  {data&&!data.eligible&&<p>{t("Campo non idoneo all’analisi testuale.","Field not eligible for text analysis.")}</p>}
  {data&&!data.configured&&<p>{t("Configura un modello di revisione IA supportato in Impostazioni.","Configure a supported AI review model in Settings.")}</p>}
  {!!data?.keywordContexts?.length&&<div className="seo-studio-compare" style={{gridTemplateColumns:"1fr"}}><div><label style={{display:"grid",gap:6}}>{t("Contesto keyword approvate","Approved keyword context")}<select aria-label={t("Contesto keyword","Keyword context")} value={contextId} disabled={loading||busy} onChange={e=>{setLoading(true);setUseGsc(false);setContextId(e.target.value);}}><option value="">{t("Nessun contesto editoriale","No editorial context")}</option>{data.keywordContexts.map(c=><option key={c.id} value={c.id}>{c.country} · {c.marketId?(c.marketName??c.marketId):t("Senza mercato","No market")} · {c.keywords.find(k=>k.role==="PRIMARY")?.phrase}</option>)}</select></label>{contextId&&<div className="seo-resource-tags" style={{marginTop:8}}>{data.keywordContexts.find(c=>c.id===contextId)?.keywords.map(k=><span key={k.phrase}>{k.phrase}</span>)}</div>}<small>{t("Indicazioni editoriali facoltative: non sostituiscono il glossario.","Optional editorial guidance: does not replace glossary.")}</small></div></div>}
  {contextId&&<div className="gsc-info"><label><input type="checkbox" checked={useGsc} disabled={loading||busy} onChange={e=>{setUseGsc(e.target.checked);setLoading(true);}}/> {t("Includi osservazioni Google Search Console nel prompt IA","Include Google Search Console observations in AI prompt")}</label>{useGsc&&<p>{data?.googleContext?t("Dati verificati: ","Verified data: ")+data.googleContext.period.start+" – "+data.googleContext.period.end+" · "+data.googleContext.country+" · "+data.googleContext.queries.length+" query":t("Non ci sono osservazioni utilizzabili per il paese e gli URL verificati. Aggiorna il report Google non filtrato e verifica gli URL della risorsa, oppure deseleziona.","No usable observations for country and verified URLs. Refresh the unfiltered Google report and verify resource URLs, or deselect.")}</p>}</div>}
  {data?.configured&&<small>{data.provider} · {data.model} · {t("Su richiesta, a consumo","On demand, billable")}{data.rates?" · "+data.rates.inputPerMillionUsd+" IN / "+data.rates.outputPerMillionUsd+" OUT USD / 1M token":" · "+t("Tariffa esatta non reperibile","Exact rate unavailable")}</small>}
  {latest&&report(latest,true)}
  {!latest&&!loading&&data&&<p>{t("Nessuna analisi salvata.","No saved analysis.")}</p>}
  {data&&data.analyses.length>1&&<details><summary>{t("Analisi precedenti","Previous analyses")} ({data.analyses.length-1})</summary><div style={{display:"grid",gap:12,marginTop:12}}>{data.analyses.slice(1).map(a=><div key={a.id}>{report(a,false)}</div>)}</div></details>}
  {copy&&<small role="status">{copy}</small>}
  <small>{t("Nessuna modifica Shopify. Per applicare il testo, usa la revisione manuale con i normali controlli e consensi.","No Shopify changes. Apply text through manual review with the normal checks and consents.")}</small>
 </section>;
}
