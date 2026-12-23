import {useEffect,useMemo,useRef,useState} from "react";
import {useLoaderData} from "react-router";
import {adminDestination,previewUnavailableMessage} from "./resource-destinations";
import {ScanLoading} from "./scan-loading";
import type {SeoScanTarget} from "./seo-resource-scope";
import "./seo-audit.css";

type Resource=Pick<SeoScanTarget,"gid"|"title"|"resourceType">&{fields?:string[]};
type Severity="PASS"|"WARNING"|"ERROR"|"NOT_CHECKED";
type Check={code:string;severity:Severity;detail?:string};
type Page={url:string;httpStatus:number|null;checkedAt:string;checks:Check[];title?:string;description?:string;declaredLanguage?:string;canonical?:string;redirect?:string};
type Result=Resource&{checkedAt:string;pages:Page[];reason:string|null;omitted:number};
type Run={id:string;locale:string;status:"RUNNING"|"STOPPED"|"COMPLETED"|"INTERRUPTED";plan:Resource[];results:Result[];total:number;completed:number;busy:boolean;createdAt:string;finishedAt:string|null;updatedAt:string};
type History={runs:Run[];active:Pick<Run,"id"|"locale"|"status"|"busy">|null;eligible:boolean;limits:{resources:number;daily:number;markets:number;history:number}};
type Read=(url:string,options?:RequestInit,debug?:boolean)=>Promise<any>;
type Props={it:boolean;locale:string;resources:Resource[];initialGid:string;read:Read;confirm:(title:string,description:string,action:string)=>Promise<boolean>;onContent:(gid:string,field?:string)=>void;onScan:(target:SeoScanTarget)=>void};
const resourceTypes:Record<string,[string,string]>={PRODUCT:["Prodotto","Product"],COLLECTION:["Collezione","Collection"],PAGE:["Pagina","Page"],ARTICLE:["Articolo","Article"],BLOG:["Blog","Blog"]};
const types=new Set(Object.keys(resourceTypes));
const endpoint="/api/backend/seo-audit";
const labels:Record<string,[string,string]>={HTTP:["Risposta HTTP","HTTP response"],INDEXABILITY:["Direttive di indicizzazione","Indexability directives"],LANGUAGE:["Lingua dichiarata (HTML)","Declared HTML language"],CANONICAL:["Canonical URL","Canonical URL"],HREFLANG:["Hreflang dichiarati","Declared hreflang"],TITLE:["Titolo SEO","SEO title"],DESCRIPTION:["Meta descrizione","Meta description"],H1:["Intestazione H1","H1 heading"],OPEN_GRAPH:["Open Graph","Open Graph"],JSON_LD:["JSON-LD (sintassi)","JSON-LD syntax"]};
const messages:Record<string,[string,string]>={RUNNING:["In corso","Running"],COMPLETED:["Completato","Completed"],STOPPED:["Interrotto","Stopped"],INTERRUPTED:["Sessione scaduta","Expired session"],PASS:["Superato","Passed"],WARNING:["Avviso","Warning"],ERROR:["Problema","Issue"],NOT_CHECKED:["Non verificato","Not checked"],SHOPIFY_UNAVAILABLE:["Impossibile leggere gli URL da Shopify.","Could not resolve URLs from Shopify."],AUDIT_UNAVAILABLE:["Verifica non disponibile.","Audit unavailable."],RESOURCE_UNAVAILABLE:["Risorsa non disponibile.","Resource unavailable."],UNSAFE_DNS:["Indirizzo di rete non consentito.","Network address not allowed."],UNSAFE_URL:["URL non consentito.","URL not allowed."],HTTP_TIMEOUT:["Tempo di risposta superato.","Request timed out."],HTTP_UNAVAILABLE:["Pagina non raggiungibile.","Page unreachable."],HTTP_STATUS:["Risposta HTTP non valida.","Unsuccessful HTTP response."],REDIRECT:["Redirect rilevato; non seguito.","Redirect detected; not followed."],BODY_LIMIT:["Documento oltre il limite di 2 MiB.","Document exceeds 2 MiB."],UNSUPPORTED_DOCUMENT:["Formato o codifica non supportati.","Unsupported format or encoding."],INCOMPLETE_HTML:["HTML incompleto o non riconoscibile.","Incomplete or unrecognized HTML."],PASSWORD_PAGE:["Pagina protetta, non verificabile.","Password-protected page, not auditable."],NO_NOINDEX_DETECTED:["Nessuna direttiva noindex rilevata.","No noindex directive detected."],MISSING:["Assente","Missing"],MISSING_OR_INVALID:["Assente o non valido","Missing or invalid"],MULTIPLE:["Più dichiarazioni","Multiple declarations"],PRESENT:["Presente","Present"],SEO_AUDIT_RATE_LIMIT:["Limite di frequenza raggiunto. Controlla lo storico prima di riprovare.","Rate limit reached. Check history before retrying."],SEO_AUDIT_IN_PROGRESS:["Esiste già un audit in corso.","An audit is already running."],SEO_AUDIT_LOCALE_UNPUBLISHED:["Lingua non pubblicata.","Language is not published."]};
const wait=()=>new Promise<void>(resolve=>setTimeout(resolve,900));
function safeHref(raw:string){try{const u=new URL(raw);return u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&!u.search&&!u.hash?u.href:undefined;}catch{return undefined;}}
export function SeoAudit({it,locale,resources,initialGid,read,confirm,onContent,onScan}:Props){
 const t=(a:string,b:string)=>it?a:b, index=it?0:1, {shop}=useLoaderData<{shop:string}>();
 const label=(code:string)=>messages[code]?.[index]??code;
 const fmt=(value:string)=>new Date(value).toLocaleString(it?"it-IT":"en-GB");
 const candidates=useMemo(()=>resources.filter(r=>types.has(r.resourceType)),[resources]);
 const [data,setData]=useState<History|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState("");
 const [selected,setSelected]=useState<string[]>(initialGid&&candidates.some(r=>r.gid===initialGid)?[initialGid]:[]);
 const [search,setSearch]=useState(""),[page,setPage]=useState(1),[kind,setKind]=useState("ALL");
 const [selectedRun,setSelectedRun]=useState(""),[localBusy,setLocalBusy]=useState(false),[stopping,setStopping]=useState(false),[filter,setFilter]=useState("ALL");
 const mounted=useRef(false),driving=useRef(false),operation=useRef(false),readRef=useRef(read);
 readRef.current=read;
 const showError=(e:unknown)=>{if(mounted.current)setError(e instanceof Error&&Object.hasOwn(messages,e.message)?e.message:"AUDIT_UNAVAILABLE");};
 async function load(){
  const v=await readRef.current(endpoint+"?locale="+encodeURIComponent(locale),{},false) as History;
  if(!v||!Array.isArray(v.runs)||!v.limits||typeof v.eligible!=="boolean")throw Error("AUDIT_UNAVAILABLE");
  if(mounted.current)setData(v);
  return v;
 }
 useEffect(()=>{
  mounted.current=true;
  void load().catch(showError).finally(()=>{if(mounted.current)setLoading(false);});
  return()=>{mounted.current=false;driving.current=false;};
 },[]);
 // Passive polling is history-only. Opening or returning to the panel never initiates a public read.
 useEffect(()=>{
  if(!data?.active?.busy||localBusy||stopping)return;
  const timer=setInterval(()=>void load().catch(showError),3000);
  return()=>clearInterval(timer);
 },[data?.active?.busy,localBusy,stopping]);
 async function post(body:Record<string,unknown>){return readRef.current(endpoint,{method:"POST",body:JSON.stringify(body)},false) as Promise<Run>;}
 async function drive(run:Run){
  driving.current=true;
  while(mounted.current&&driving.current&&run.status==="RUNNING"&&!run.busy){
   await wait();
   if(!mounted.current||!driving.current)break;
   run=await post({action:"step",runId:run.id});
   if(!mounted.current)break;
   await load();
  }
 }
 async function perform(gids?:string[],resume?:Run){
  if(operation.current||!data||(!resume&&!gids?.length))return;
  operation.current=true;
  try{
   if(!resume){
    const yes=await confirm(t("Avvia audit tecnico","Start technical audit"),t("Controllo HTTP pubblico in sola lettura di "+gids!.length+" risorse (fino a 3 URL per risorsa). Nessun consumo IA o DeepL, nessuna pubblicazione.","Read-only public HTTP inspection of "+gids!.length+" resources (up to 3 URLs each). No AI or DeepL usage, no publishing."),t("Avvia audit","Start audit"));
    if(!yes||!mounted.current)return;
   }
   setError("");setLocalBusy(true);
   const run=resume??await post({action:"start",locale,gids});
   if(!mounted.current)return;
   setSelectedRun(run.id);setFilter("ALL");await load();await drive(run);
  }catch(e){showError(e);}
  finally{
   driving.current=false;
   if(mounted.current){try{await load();}catch(e){showError(e);}setLocalBusy(false);}
   operation.current=false;
  }
 }
 async function stop(runId:string){
  driving.current=false;setStopping(true);setError("");
  try{await post({action:"stop",runId});await load();}catch(e){showError(e);}finally{if(mounted.current)setStopping(false);}
 }
 async function refresh(){setError("");setLoading(true);try{await load();}catch(e){showError(e);}finally{if(mounted.current)setLoading(false);}}
 const active=data?.active, run=data?.runs.find(r=>r.id===selectedRun)??data?.runs[0];
 const current=active?.locale===locale?data?.runs.find(r=>r.id===active.id):undefined;
 const locked=!!active||localBusy||stopping||loading||!data?.eligible;
 const filtered=candidates.filter(r=>(kind==="ALL"||r.resourceType===kind)&&[r.title,r.gid].some(v=>v.toLowerCase().includes(search.trim().toLowerCase())));
 const pageCount=Math.max(1,Math.ceil(filtered.length/10)),shownPage=Math.min(page,pageCount);
 const visible=filtered.slice((shownPage-1)*10,shownPage*10);
 const allPages=run?.results.flatMap(r=>r.pages)??[];
 const checks=allPages.flatMap(p=>p.checks);
 const counts={verified:allPages.filter(p=>p.checks.some(c=>c.code==="HTTP"&&c.severity==="PASS")).length,pass:checks.filter(c=>c.severity==="PASS").length,errors:checks.filter(c=>c.severity==="ERROR").length,warnings:checks.filter(c=>c.severity==="WARNING").length,unavailable:run?.results.filter(r=>!r.pages.length||r.pages.some(p=>p.checks.some(c=>c.severity==="NOT_CHECKED"))||r.omitted>0).length??0};
 const relevant=(r:Result)=>filter==="ALL"||(filter==="NOT_CHECKED"?!!r.reason||r.omitted>0||r.pages.some(p=>p.checks.some(c=>c.severity==="NOT_CHECKED")):r.pages.some(p=>p.checks.some(c=>c.severity===filter)));
 const pill=(code:string)=><span className={"seo-audit-badge audit-"+code.toLowerCase()}>{label(code)}</span>;
 const lastByGid=new Map<string,Result>();
 for(const h of data?.runs??[])for(const r of h.results)if(!lastByGid.has(r.gid))lastByGid.set(r.gid,r);
 const toggle=(gid:string)=>setSelected(old=>old.includes(gid)?old.filter(x=>x!==gid):old.length<(data?.limits.resources??10)?[...old,gid]:old);
 return <section className="aca-13d3-seo-audit">
  <div className="seo-studio-panel seo-audit-head"><div className="seo-studio-panel-heading"><div><h2>{t("Audit SEO tecnico","Technical SEO audit")}</h2><p>{t("Verifica il sorgente HTML pubblico delle risorse per lingua e URL di mercato.","Inspect public HTML source by resource, language and market URL.")}</p></div><button className="aca-btn" disabled={loading||localBusy} onClick={()=>void refresh()}>{t("Aggiorna storico","Refresh history")}</button></div>
   <div className="seo-audit-note">{t("Sola lettura · 0 token IA e DeepL. Non è un controllo dell’indice Google: nessun rendering JavaScript, verifica robots.txt, reciprocità hreflang o test dei risultati avanzati. I redirect non vengono seguiti. Se il negozio è protetto da password, le pagine protette risultano non verificabili.","Read only · 0 AI and DeepL tokens. Not a Google index check: no JavaScript rendering, robots.txt, reciprocal hreflang or rich-result testing. Redirects are not followed. If the store is password-protected, protected pages cannot be audited.")}</div>
   {error&&<div className="seo-studio-warning" role="alert">{label(error)} {t("Nessun nuovo tentativo automatico.","No automatic retry.")}</div>}
   {loading&&<ScanLoading it={it} title={t("Caricamento storico audit…","Loading audit history…")}/>}
   {data&&!data.eligible&&<div className="seo-studio-warning">{t("Lingua non pubblicata o non registrata. È disponibile soltanto lo storico.","Language not published or recorded. Only history is available.")}</div>}
   {active&&active.locale!==locale&&<div className="seo-studio-warning">{t("È già attivo un audit in un’altra lingua: ","An audit is already active in another language: ")}{active.locale}</div>}
   {current&&<div className="seo-audit-progress"><div className="seo-studio-panel-heading"><strong>{t("Audit in corso","Audit in progress")} · {current.completed}/{current.total}</strong>{pill(current.status)}</div>
     <progress max={current.total} value={current.completed} aria-label={t("Avanzamento audit","Audit progress")}/>
     {(current.busy||localBusy)&&<ScanLoading it={it} title={t("Verifica in corso…","Inspection in progress…")} detail={t("I risultati vengono salvati risorsa per risorsa.","Results are saved one resource at a time.")}/>}
     <div className="aca-actions">{current.status==="RUNNING"&&<><button className="aca-btn" disabled={localBusy||current.busy||stopping||!data?.eligible} onClick={()=>void perform(undefined,current)}>{t("Riprendi audit","Resume audit")}</button><button className="aca-btn" disabled={stopping} onClick={()=>void stop(current.id)}>{t("Interrompi audit","Stop audit")}</button></>}</div>
     <small>{t("Interrompi blocca le prossime risorse; quella in corso può completarsi. Uscendo dalla sezione, nessuna nuova risorsa viene avviata.","Stop prevents further resources; the in-flight resource may finish. Leaving this tab starts no further resources.")}</small></div>}
  </div>
  <div className="seo-studio-panel"><div className="seo-studio-panel-heading"><div><h2>{t("Seleziona risorse","Select resources")}</h2><small>{selected.length}/{data?.limits.resources??10} {t("selezionate","selected")} · {candidates.length} {t("risorse registrate con tipo supportato","recorded resources of supported types")}</small></div><button className="aca-btn aca-btn-primary" disabled={locked||!selected.length} onClick={()=>void perform(selected)}>{t("Avvia audit","Start audit")} ({selected.length})</button></div>
   <div className="seo-audit-filters"><input aria-label={t("Cerca risorsa","Search resource")} placeholder={t("Cerca risorsa…","Search resource…")} value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}}/><select aria-label={t("Tipo risorsa","Resource type")} value={kind} onChange={e=>{setKind(e.target.value);setPage(1);}}><option value="ALL">{t("Tutti i tipi","All types")}</option>{[...new Set(candidates.map(r=>r.resourceType))].sort().map(v=><option key={v} value={v}>{resourceTypes[v]?.[index]??v}</option>)}</select><button className="aca-btn" disabled={locked||!visible.length} onClick={()=>setSelected(old=>[...new Set([...old,...visible.map(r=>r.gid)])].slice(0,10))}>{t("Seleziona pagina","Select page")}</button><button className="aca-btn" disabled={locked||!selected.length} onClick={()=>setSelected([])}>{t("Azzera","Clear")}</button></div>
   {visible.length? <div className="seo-audit-resources">{visible.map(r=><label key={r.gid} className="seo-audit-resource"><input type="checkbox" checked={selected.includes(r.gid)} disabled={locked||(!selected.includes(r.gid)&&selected.length>=10)} onChange={()=>toggle(r.gid)}/><div><strong>{r.title}</strong><small>{resourceTypes[r.resourceType]?.[index]??r.resourceType} · {lastByGid.has(r.gid)?t("Ultimo controllo: ","Last check: ")+fmt(lastByGid.get(r.gid)!.checkedAt):t("Non ancora controllata","Not checked yet")}</small></div></label>)}</div>:<p className="seo-studio-empty">{t("Nessuna risorsa con URL pubblico supportato in questo campione.","No supported public URL resource in this sample.")}</p>}
   <div className="seo-studio-pagination"><small>{t("Pagina","Page")} {shownPage}/{pageCount}</small><div className="aca-actions"><button className="aca-btn" disabled={shownPage<=1} onClick={()=>setPage(shownPage-1)}>{t("Precedente","Previous")}</button><button className="aca-btn" disabled={shownPage>=pageCount} onClick={()=>setPage(shownPage+1)}>{t("Successiva","Next")}</button></div></div>
   <small>{t("Massimo 10 risorse per audit, 3 URL di mercato per risorsa, 60 risorse prenotate nelle 24 ore. Metaobject e media senza URL pubblico verificabile sono esclusi.","At most 10 resources per audit, 3 market URLs per resource, 60 reserved resources per 24 hours. Metaobjects and media without verifiable public URLs are excluded.")}</small>
  </div>
  <div className="seo-studio-panel"><div className="seo-studio-panel-heading"><div><h2>{t("Risultati e storico","Results and history")}</h2><small>{t("Ultimi 20 audit di questa lingua · conservati nel database","Latest 20 audits for this language · saved in database")}</small></div>{run&&<select aria-label={t("Seleziona audit salvato","Select saved audit")} value={run.id} onChange={e=>{setSelectedRun(e.target.value);setFilter("ALL");}}>{data?.runs.map(r=><option key={r.id} value={r.id}>{fmt(r.createdAt)} · {label(r.status)} · {r.completed}/{r.total}</option>)}</select>}</div>
   {!run?<div className="seo-studio-empty">{t("Nessun audit salvato per questa lingua.","No saved audit for this language.")}</div>:<>
    <div className="seo-audit-summary">{pill(run.status)} <small>{fmt(run.createdAt)} · {run.completed}/{run.total} {t("risorse elaborate","resources processed")}</small></div>
    <div className="seo-audit-kpis">{[{k:"ALL",n:counts.verified,l:t("Pagine HTML verificate","HTML pages checked")},{k:"PASS",n:counts.pass,l:t("Controlli superati","Passed checks")},{k:"ERROR",n:counts.errors,l:t("Problemi","Issues")},{k:"WARNING",n:counts.warnings,l:t("Avvisi","Warnings")},{k:"NOT_CHECKED",n:counts.unavailable,l:t("Risorse con esito parziale / assente","Partial / unavailable resources")}].map(k=><button type="button" className={"seo-audit-kpi audit-"+k.k.toLowerCase()+(filter===k.k?" selected":"")} key={k.k} onClick={()=>setFilter(k.k)} aria-pressed={filter===k.k}><small>{k.l}</small><strong>{k.n}</strong></button>)}</div>
    <div className="seo-audit-filters"><button className="aca-btn" onClick={()=>setFilter("ALL")}>{t("Mostra tutti i risultati","Show all results")}</button><span>{filter==="ALL"?t("Tutti","All"):label(filter)}</span></div>
    {run.results.filter(relevant).map(r=><article key={r.gid} className="seo-audit-result"><div className="seo-studio-panel-heading"><div><small>{resourceTypes[r.resourceType]?.[index]??r.resourceType} · {fmt(r.checkedAt)}</small><h3>{r.title}</h3></div><div className="aca-actions">{adminDestination(shop,r.gid)&&<a className="aca-btn" href={adminDestination(shop,r.gid)!} target="_blank" rel="noopener noreferrer">{t("Apri editor Shopify","Open Shopify editor")} ↗</a>}<button className="aca-btn" disabled={!candidates.some(x=>x.gid===r.gid)} onClick={()=>onContent(r.gid)}>{t("Contenuto SEO","SEO content")}</button><button className="aca-btn" onClick={()=>onScan({...r,locale})}>{t("Scansiona risorsa","Scan resource")}</button><button className="aca-btn" disabled={locked||!candidates.some(x=>x.gid===r.gid)} onClick={()=>void perform([r.gid])}>{t("Ripeti audit","Repeat audit")}</button></div></div>
     {r.reason&&<div className="seo-studio-warning">{messages[r.reason]?label(r.reason):previewUnavailableMessage(r.reason,it)}</div>}
     {r.omitted>0&&<div className="seo-studio-warning">{r.omitted} {t("URL di mercato non verificati per il limite di campionamento.","market URLs not checked due to sampling limit.")}</div>}
     {r.pages.map((p,i)=><details className="seo-audit-page" key={p.url+":"+i} open={r.pages.length===1}><summary><span><strong>{p.url||t("URL non consentito","URL not allowed")}</strong><small>{p.httpStatus!==null?"HTTP "+p.httpStatus:t("Nessuna risposta HTTP","No HTTP response")} · {p.checks.filter(c=>c.severity==="ERROR").length} {t("problemi","issues")} · {p.checks.filter(c=>c.severity==="WARNING").length} {t("avvisi","warnings")}</small></span></summary>
       {safeHref(p.url)&&<a className="aca-btn" href={safeHref(p.url)} target="_blank" rel="noopener noreferrer">{t("Apri pagina pubblica","Open public page")} ↗</a>}
       {p.redirect&&<div className="seo-audit-note">{t("Destinazione redirect (non verificata): ","Redirect destination (not verified): ")}{p.redirect}</div>}
       {(p.title!==undefined||p.description!==undefined)&&<div className="seo-studio-snippet"><small>{t("Meta tag HTML rilevati · non risultato Google","Observed HTML metadata · not a Google result")}</small><div className="seo-snippet-title">{p.title||"—"}</div><p>{p.description||"—"}</p></div>}
       <div className="seo-audit-checks">{p.checks.map(c=><div key={c.code} className="seo-audit-check"><div><strong>{labels[c.code]?.[index]??c.code}</strong>{c.detail&&<small>{label(c.detail)}</small>}</div>{pill(c.severity)}{["TITLE","DESCRIPTION"].includes(c.code)&&c.severity!=="PASS"&&c.severity!=="NOT_CHECKED"&&candidates.some(x=>x.gid===r.gid&&x.fields?.includes(c.code))&&<button className="aca-btn" onClick={()=>onContent(r.gid,c.code)}>{t("Ottimizza contenuto","Optimize content")} →</button>}</div>)}</div>
     </details>)}
    </article>)}
    {!run.results.filter(relevant).length&&<p className="seo-studio-empty">{t("Nessun risultato corrispondente.","No matching results.")}</p>}
   </>}
  </div>
 </section>;
}
