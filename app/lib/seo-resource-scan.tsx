import {useState} from "react";
import {ScanLoading} from "./scan-loading";
import {ResourceLinks,useAvailability,type ExistingClaim} from "./scan-availability";
import type {SeoScanResult,SeoScanTarget} from "./seo-resource-scope";
type Read=(url:string,options?:RequestInit,debug?:boolean)=>Promise<any>;
export function SeoResourceScan({target,result,busy,error,it,read,retry,back,seo,openClaim,create}:{target:SeoScanTarget;result:SeoScanResult|null;busy:boolean;error:boolean;it:boolean;read:Read;retry:()=>void;back:()=>void;seo:()=>void;openClaim:(claim:ExistingClaim)=>void;create:(maxItems:number)=>Promise<void>}){
 const t=(a:string,b:string)=>it?a:b;
 const [page,setPage]=useState(1);
 const manual=["PRODUCT","COLLECTION","ARTICLE","BLOG","PAGE"].includes(target.resourceType);
 const planner=manual||target.resourceType==="METAOBJECT";
 const scope=result&&planner?new URLSearchParams({type:target.resourceType,locale:target.locale,resource:target.gid}).toString():null;
 const availability=useAvailability(scope,read,"resource-fields");
 const report=availability.report;
 const fields=result?.fields??[];
 const pages=Math.max(1,Math.ceil(fields.length/10)),current=Math.min(page,pages);
 const available=report?.counts.available??0;
 const label={EMPTY_SOURCE:t("Sorgente vuota","Empty source"),MISSING:t("Da tradurre","Missing"),OUTDATED:t("Da aggiornare","Outdated"),TRANSLATED:t("Tradotta","Translated")};
 return <section className="aca-13d2-targeted-scan aca-store-content-studio" style={{display:"grid",gap:16}}>
  <div className="aca-sc-config" style={{display:"grid",gap:12}}>
   <header className="aca-sc-config-heading"><div><small>{t("Scansione singola da SEO","Single resource scan from SEO")} · {target.resourceType} · {target.locale.toUpperCase()}</small><h2>{target.title}</h2></div><div className="aca-actions"><button className="aca-btn" disabled={busy} onClick={seo}>{t("Torna a SEO","Back to SEO")}</button><button className="aca-btn" disabled={busy} onClick={back}>{t("Scansione generale","General scan")}</button></div></header>
   <div className="aca-sc-notice">{t("Solo la risorsa selezionata e la lingua indicata. Non verranno scansionate altre risorse, né avviate traduzioni o pubblicazioni.","Only the selected resource and language. No other resources, translation or publishing will be started.")}</div>
   <ResourceLinks it={it} read={read} gid={target.gid} locale={target.locale}/>
   <div className="aca-actions"><button className="aca-btn" disabled={busy} onClick={()=>{setPage(1);retry();}}>{t("Ripeti scansione singola","Repeat single scan")}</button></div>
   {busy&&<ScanLoading it={it} title={t("Operazione sulla singola risorsa…","Working on the selected resource…")}/>}
   {error&&<div className="aca-sc-notice warning" role="alert">{t("Scansione non completata. Nessuna scansione globale avviata. Riprova solo questa risorsa.","Scan not completed. No full scan started. Retry only this resource.")}</div>}
   {result&&<><small>{t("Risultati salvati","Saved results")} · {new Date(result.scannedAt).toLocaleString(it?"it-IT":"en-GB")}</small>
   <div className="aca-stat-grid-4">{[["ALL",t("Campi","Fields")],["MISSING",label.MISSING],["OUTDATED",label.OUTDATED],["TRANSLATED",label.TRANSLATED]].map(([k,l])=><div key={k} className="aca-sc-notice"><small>{l}</small><div style={{fontWeight:700,fontSize:23}}>{k==="ALL"?fields.length:fields.filter(f=>f.status===k).length}</div></div>)}</div>
   {manual&&<div className="aca-actions"><button className="aca-btn aca-btn-primary" disabled={busy||!report||available<1} onClick={()=>void create(Math.min(available,500))}>{t("Crea lavoro per questa risorsa","Create job for this resource")} ({Math.min(available,500)})</button></div>}
   {!manual&&<small>{t("Per questo tipo di risorsa la creazione manuale del lavoro non è abilitata. Restano disponibili i risultati della scansione e gli eventuali lavori già assegnati.","Manual job creation is not enabled for this resource type. Scan results and existing assigned jobs remain available.")}</small>}
   </>}
  </div>
  {result&&<div className="aca-sc-config" style={{display:"grid",gap:12}}><h2>{t("Campi della risorsa","Resource fields")}</h2>{fields.slice((current-1)*10,current*10).map(f=><div key={f.key} style={{padding:12,border:"1px solid #dfe3e9",borderRadius:9,display:"grid",gap:8}}><div className="aca-actions"><strong>{f.key}</strong><small>{label[f.status]}</small></div><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(240px,100%),1fr))",gap:12}}><div style={{overflowWrap:"anywhere"}}><small>{t("Originale","Original")}</small><p style={{whiteSpace:"pre-wrap"}}>{f.sourceValue||"—"}</p></div><div style={{overflowWrap:"anywhere"}}><small>{t("Traduzione registrata","Recorded translation")}</small><p style={{whiteSpace:"pre-wrap"}}>{f.translatedValue??"—"}</p></div></div></div>)}<div className="aca-actions"><button className="aca-btn" disabled={current===1} onClick={()=>setPage(current-1)}>{t("Precedente","Previous")}</button><small>{current}/{pages}</small><button className="aca-btn" disabled={current===pages} onClick={()=>setPage(current+1)}>{t("Successiva","Next")}</button></div></div>}
  {result&&planner&&<div className="aca-sc-config" style={{display:"grid",gap:12}}><h2>{t("Lavori già assegnati","Existing assignments")}</h2>{!report&&!availability.error&&<ScanLoading it={it}/>}
  {availability.error&&<button className="aca-btn" onClick={availability.refresh}>{t("Ricarica assegnazioni","Reload assignments")}</button>}
  {report&&<>{report.fields.filter(f=>f.claims.length).map(f=><div key={f.id} className="aca-actions"><strong>{f.key}</strong>{f.claims.map(c=><button key={c.id} className="aca-btn" onClick={()=>openClaim(c)}>{t("Apri revisione / lavoro","Open review / job")} · {c.status}</button>)}</div>)}<div className="aca-actions"><button className="aca-btn" disabled={report.page<=1} onClick={()=>availability.choose("resource-fields",report.page-1)}>{t("Precedente","Previous")}</button><small>{report.page}/{report.pages}</small><button className="aca-btn" disabled={report.page>=report.pages} onClick={()=>availability.choose("resource-fields",report.page+1)}>{t("Successiva","Next")}</button></div></>}
  </div>}
 </section>;
}
