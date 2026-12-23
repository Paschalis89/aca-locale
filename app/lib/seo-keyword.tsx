import {useEffect,useMemo,useRef,useState} from "react";
import {ScanLoading} from "./scan-loading";
import "./seo-keyword.css";

type Role="PRIMARY"|"SECONDARY"|"VARIANT"|"LONG_TAIL";
type Intent="INFORMATIONAL"|"COMMERCIAL"|"TRANSACTIONAL"|"NAVIGATIONAL";
type Keyword={phrase:string;role:Role;intent:Intent};
type Coverage=Keyword&{fields:string[];occurrences:number;checkedFields:number;potentialRepetition:boolean};
type Resource={id:string;gid:string;type:string;title:string;fields:number;currentFields:number};
type Mapping={resourceId:string;revision:number;keywords:Keyword[];coverage:Coverage[];updatedAt:string};
type Scope={locale:string;country:string;marketId:string};
type Proposal={resourceId:string;keywords:Keyword[];priority:string;reason:string;action:string};
type Run={id:string;current:boolean;selection:string[];provider:string;model:string;status:string;createdAt:string;finishedAt:string|null;inputTokens:number|null;outputTokens:number|null;estimatedCostUsd:number|null;report:null|{resources:Proposal[];clusters:{name:string;reason:string;resourceIds:string[]}[];gaps:{topic:string;reason:string;priority:string}[]}};
type Snapshot={scope:Scope;selected:string[];fingerprint:string;markets:{id:string;name:string;status:string}[];configured:boolean;provider:string|null;model:string|null;rates:{inputPerMillionUsd:number;outputPerMillionUsd:number}|null;truncated:boolean;sampleLimit:number;resources:Resource[];mappings:Mapping[];overlaps:{phrase:string;resourceIds:string[]}[];runs:Run[]};
type Props={it:boolean;locale:string;read:(url:string,options?:RequestInit,debug?:boolean)=>Promise<any>;confirm:(title:string,description:string,action:string)=>Promise<boolean>;onContent:(resource:Resource)=>void;canOpenContent:(resource:Resource)=>boolean};
const endpoint="/api/backend/seo-keywords";
const roles:Record<Role,[string,string]>={PRIMARY:["Principale","Primary"],SECONDARY:["Secondaria","Secondary"],VARIANT:["Variante","Variant"],LONG_TAIL:["Long-tail","Long-tail"]};
const intents:Record<Intent,[string,string]>={INFORMATIONAL:["Informativo","Informational"],COMMERCIAL:["Commerciale","Commercial"],TRANSACTIONAL:["Transazionale","Transactional"],NAVIGATIONAL:["Navigazionale","Navigational"]};
const countries="US JP GB IT DE FR ES CA AU CH AT NL BE PT SE DK NO FI IE PL CZ GR KR CN HK SG AE SA IN BR MX NZ AD AF AG AI AL AM AO AQ AR AS AW AX AZ BA BB BD BF BG BH BI BJ BL BM BN BO BQ BS BT BV BW BY BZ CC CD CF CG CI CK CL CM CO CR CU CV CW CX CY DJ DM DO DZ EC EE EG EH ER ET FJ FK FM FO GA GD GE GF GG GH GI GL GM GN GP GQ GS GT GU GW GY HM HN HR HT HU ID IL IM IO IQ IR IS JE JM JO KE KG KH KI KM KN KP KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MY MZ NA NC NE NF NG NI NP NR NU OM PA PE PF PG PH PK PM PN PR PS PW PY QA RE RO RS RU RW SB SC SD SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW".split(" ");
const defaultCountry=(locale:string)=>locale.match(/-([A-Z]{2})$/)?.[1]??({ja:"JP",de:"DE",fr:"FR",es:"ES",it:"IT",pt:"PT",ko:"KR",zh:"CN"} as Record<string,string>)[locale.split("-")[0]]??"US";
const newKeyword=(role:Role):Keyword=>({phrase:"",role,intent:"COMMERCIAL"});
const clean=(v:string)=>v.normalize("NFKC").trim().toLowerCase().replace(/\s+/gu," ");
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);

export function SeoKeywordStudio({it,locale,read,confirm,onContent,canOpenContent}:Props){
 const t=(a:string,b:string)=>it?a:b, ix=it?0:1;
 const [country,setCountry]=useState(defaultCountry(locale)),[marketId,setMarketId]=useState("");
 const [selected,setSelected]=useState<string[]>([]),[focused,setFocused]=useState("");
 const [data,setData]=useState<Snapshot|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState<""|"ai"|"save">(""),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [search,setSearch]=useState(""),[type,setType]=useState("ALL"),[page,setPage]=useState(1),[mappedOnly,setMappedOnly]=useState(false),[historyId,setHistoryId]=useState("");
 const [draft,setDraft]=useState<{id:string;revision:number;keywords:Keyword[]}|null>(null);
 const [refresh,setRefresh]=useState(0);
 const reader=useRef(read),live=useRef(false),lock=useRef(false);reader.current=read;
 const scope={locale,country,marketId},selection=[...selected].sort(),selectionKey=selection.join(",");
 const matching=!!data&&same(data.scope,scope)&&same(data.selected,selection);
 const disabled=loading||!!busy||!matching;
 const date=(v:string)=>new Date(v).toLocaleString(it?"it-IT":"en-GB");
 const countryName=(code:string)=>{try{return new Intl.DisplayNames([it?"it":"en"],{type:"region"}).of(code)??code;}catch{return code;}};
 useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 useEffect(()=>{
  const controller=new AbortController();let cancelled=false;
  setLoading(true);
  const q=new URLSearchParams({locale,country,marketId,selected:selectionKey});
  void reader.current(endpoint+"?"+q.toString(),{signal:controller.signal},false).then((d:Snapshot)=>{
   if(cancelled)return;
   if(!d||!same(d.scope,{locale,country,marketId})||!same(d.selected,selectionKey?selectionKey.split(","):[])||!Array.isArray(d.resources)||!Array.isArray(d.mappings)||!Array.isArray(d.runs)||!Array.isArray(d.overlaps))throw Error("Invalid keyword snapshot");
   setData(d);
  }).catch(()=>{if(!cancelled){setData(null);setError(t("Dati non disponibili. Verifica lingua, paese o selezione e riprova.","Data unavailable. Check language, country or selection and retry."));}}).finally(()=>{if(!cancelled)setLoading(false);});
  return()=>{cancelled=true;controller.abort();};
 },[locale,country,marketId,selectionKey,refresh]);
 const resources=data?.resources??[],mappings=data?.mappings??[],runs=data?.runs??[];
 const mappingById=useMemo(()=>new Map(mappings.map(m=>[m.resourceId,m])),[mappings]);
 const resourceById=useMemo(()=>new Map(resources.map(r=>[r.id,r])),[resources]);
 const matchesFilter=resources.filter(r=>(type==="ALL"||type===r.type)&&(!mappedOnly||!!mappingById.get(r.id)?.keywords.length)&&(!search||clean(r.title+" "+r.gid+" "+(mappingById.get(r.id)?.keywords.map(k=>k.phrase).join(" ")??"")).includes(clean(search))));
 const pages=Math.max(1,Math.ceil(matchesFilter.length/12)),currentPage=Math.min(page,pages);
 const focus=resourceById.get(focused),mapping=focus?mappingById.get(focus.id):undefined;
 const mapped=mappings.filter(m=>m.keywords.length);
 const totalKeywords=mapped.reduce((sum,m)=>sum+m.keywords.length,0);
 const covered=mapped.filter(m=>m.coverage.some(c=>c.role==="PRIMARY"&&c.occurrences>0)).length;
 const knownPrimary=mapped.filter(m=>m.coverage.some(c=>c.role==="PRIMARY"&&c.checkedFields>0)).length;
 const latest=runs[0],activeRun=runs.find(r=>r.id===historyId)??latest;
 const busyRun=runs.some(r=>r.status==="RUNNING");
 const beginEdit=(id:string)=>{const m=mappingById.get(id);setFocused(id);setDraft({id,revision:m?.revision??0,keywords:m?.keywords.length?m.keywords.map(k=>({...k})):[newKeyword("PRIMARY")]});};
 const updateKeyword=(i:number,patch:Partial<Keyword>)=>setDraft(d=>d?{...d,keywords:d.keywords.map((k,n)=>n===i?{...k,...patch}:k)}:d);
 const draftValid=!!draft&&(draft.keywords.length===0||(draft.keywords.filter(k=>k.role==="PRIMARY").length===1&&draft.keywords.every(k=>clean(k.phrase)&&/[\p{L}\p{N}]/u.test(k.phrase))&&new Set(draft.keywords.map(k=>clean(k.phrase))).size===draft.keywords.length));
 const resetScope=()=>{setError("");setSelected([]);setFocused("");setDraft(null);setHistoryId("");setNotice("");setPage(1);setData(null);};
 const toggle=(id:string)=>{setSelected(prev=>prev.includes(id)?prev.filter(x=>x!==id):prev.length<10?[...prev,id]:prev);setHistoryId("");};
 const write=async(action:"ai"|"save",body:Record<string,unknown>,question?:[string,string,string])=>{
  if(lock.current||disabled)return;
  lock.current=true;
  try{
   if(question&&!await confirm(...question))return;
   if(!live.current)return;
   setBusy(action);setError("");setNotice("");
   await reader.current(endpoint,{method:"POST",body:JSON.stringify(body)},false);
   if(live.current){setNotice(action==="ai"?t("Analisi salvata nel database.","Analysis saved in the database."):t("Keyword salvate. Nessuna modifica su Shopify.","Keywords saved. No Shopify changes."));if(action==="save")setDraft(null);setHistoryId("");}
  }catch{if(live.current)setError(action==="ai"?t("Analisi non completata. Controlla lo storico e i limiti prima di riprovare; nessun tentativo automatico.","Analysis incomplete. Check history and limits before retrying; no automatic retry."):t("Salvataggio non riuscito. I dati potrebbero essere cambiati: aggiorna e verifica prima di riprovare.","Save failed. Data may have changed: refresh and check before retrying."));}
  finally{lock.current=false;if(live.current){setBusy("");setRefresh(n=>n+1);}}
 };
 const runAi=()=>{if(!data||!selected.length||!data.configured||busyRun)return;void write("ai",{action:"analyze",scope,selected:selection,fingerprint:data.fingerprint,previousAttemptId:latest?.id??null,confirmProviderUsage:true},[t("Genera strategia SEO IA","Generate AI SEO strategy"),t("Verrà inviata una richiesta a consumo al modello configurato per "+selected.length+" risorse. Limite: una analisi al minuto, 10 nelle 24 ore. Nessuna modifica automatica a keyword, glossario, traduzioni o Shopify.","One billable request for "+selected.length+" resources. Limit: one analysis per minute, 10 per 24 hours. No automatic changes to keywords, glossary, translations or Shopify."),t("Genera strategia","Generate strategy")]);};
 const saveMapping=()=>{if(!draft||!draftValid)return;void write("save",{action:"save",scope,resourceId:draft.id,keywords:draft.keywords,expectedRevision:draft.revision},draft.keywords.length===0?[t("Rimuovi associazione","Remove mapping"),t("Rimuove solo le keyword editoriali di questa risorsa nel contesto scelto.","Removes only this resource’s editorial keywords in the selected context."),t("Rimuovi","Remove")]:undefined);};
 const apply=(run:Run)=>{if(!data||!run.current||!run.report)return;void write("save",{action:"apply",confirmMapping:true,scope,runId:run.id,fingerprint:data.fingerprint,resourceIds:run.report.resources.map(r=>r.resourceId)},[t("Approva associazioni keyword","Approve keyword mappings"),t("Salva le proposte per tutte le "+run.report.resources.length+" risorse, sostituendo eventuali associazioni nel paese e mercato scelti. Nessuna modifica al glossario o Shopify.","Save proposals for all "+run.report.resources.length+" resources, replacing mappings in this country and market. No changes to glossary or Shopify."),t("Salva tutte le proposte","Save all proposals")]);};
 const priority=(v:string)=>v==="HIGH"?t("Alta","High"):v==="MEDIUM"?t("Media","Medium"):t("Bassa","Low");
 const tag=(k:Keyword)=><span className={"kw-tag "+(k.role==="PRIMARY"?"kw-primary":"")} key={k.phrase}><b>{k.phrase}</b><small>{roles[k.role][ix]} · {intents[k.intent][ix]}</small></span>;
 const titleFor=(id:string)=>resourceById.get(id)?.title??id;
 return <section className="aca-13d4-keywords" aria-label={t("Keyword e strategia SEO","Keyword and SEO strategy")}>
   <div className="seo-studio-panel kw-intro">
    <div className="seo-studio-panel-heading"><div><h2>{t("Keyword internazionali","International keywords")}</h2><p className="seo-help">{t("Definisci le parole chiave e le priorità editoriali per mercato e risorsa.","Define keywords and editorial priorities by market and resource.")}</p></div><button className="aca-btn" disabled={loading||!!busy} onClick={()=>{setError("");setRefresh(n=>n+1);}}>{t("↻ Aggiorna","↻ Refresh")}</button></div>
    <div className="kw-context"><label>{t("Lingua target","Target language")}<strong className="kw-static">{locale.toUpperCase()}</strong></label><label>{t("Paese target","Target country")}<select disabled={!!busy} value={country} onChange={e=>{resetScope();setCountry(e.target.value);}}>{[...new Set([country,...countries])].map(c=><option key={c} value={c}>{countryName(c)} ({c})</option>)}</select></label><label>{t("Mercato Shopify (facoltativo)","Shopify market (optional)")}<select disabled={!!busy||!data} value={marketId} onChange={e=>{resetScope();setMarketId(e.target.value);}}><option value="">{t("Nessun mercato associato","No associated market")}</option>{data?.markets.map(m=><option key={m.id} value={m.id}>{m.name} · {m.status}</option>)}</select></label></div>
    <div className="seo-studio-scope">{t("Contesto editoriale, non prova dell'effettiva disponibilità Markets. Dati da scansioni locali; senza Search Console non conosciamo volumi, concorrenza o posizioni Google.","Editorial context, not proof of actual Markets availability. Local scan data; without Search Console, search volumes, competition and Google rankings are unknown.")}</div>
    {data?.truncated&&<div className="seo-studio-warning">{t("Campione limitato alle "+data.sampleLimit+" risorse registrate più recenti; associazioni e controlli mostrati riguardano il campione.","Sample limited to the "+data.sampleLimit+" latest recorded resources; displayed mappings and checks cover this sample.")}</div>}
   </div>
   {loading&&<ScanLoading it={it} title={t("Caricamento strategia…","Loading strategy…")}/>}
   {busy&&<ScanLoading it={it} title={busy==="ai"?t("Analisi keyword e strategia IA in corso…","Analyzing keywords and strategy…"):t("Salvataggio associazioni…","Saving mappings…")} detail={busy==="ai"?t("Il report e i consumi saranno conservati nello storico. Non sono previste pubblicazioni.","The report and usage will be saved in history. Nothing will be published."):undefined}/>}
   {error&&<div className="seo-studio-warning" role="alert">{error}</div>}{notice&&<div className="seo-studio-good" role="status">{notice}</div>}
   {data&&<><div className="kw-kpis">
    {[[resources.length,t("Risorse nel campione","Sampled resources")],[mapped.length,t("Risorse con keyword","Mapped resources")],[totalKeywords,t("Keyword approvate","Approved keywords")],[covered+"/"+knownPrimary,t("Primarie presenti / verificabili","Primary present / checkable")],[data.overlaps.length,t("Potenziali sovrapposizioni","Potential overlaps")]].map(([n,label])=><div key={label} className="kw-kpi"><small>{label}</small><strong>{n}</strong></div>)}
   </div>
   <div className="kw-workspace">
    <div className="seo-studio-panel"><div className="seo-studio-panel-heading"><h2>{t("Risorse e keyword mapping","Resources and keyword mapping")}</h2><small>{selected.length}/10 {t("selezionate per IA","selected for AI")}</small></div>
     <div className="kw-filters"><input aria-label={t("Cerca risorsa o keyword","Search resource or keyword")} placeholder={t("Cerca risorsa o keyword…","Search resource or keyword…")} value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}}/><select aria-label={t("Tipo di risorsa","Resource type")} value={type} onChange={e=>{setType(e.target.value);setPage(1);}}><option value="ALL">{t("Tutti i tipi","All types")}</option>{[...new Set(resources.map(r=>r.type))].sort().map(v=><option key={v}>{v}</option>)}</select></div>
     <label className="kw-checkbox"><input type="checkbox" checked={mappedOnly} onChange={e=>{setMappedOnly(e.target.checked);setPage(1);}}/>{t("Solo con keyword approvate","Only mapped resources")}</label>
     <div className="kw-selected"><span>{matchesFilter.length} {t("risorse trovate","resources found")}</span><button className="aca-btn" disabled={!!busy||!selected.length} onClick={()=>setSelected([])}>{t("Deseleziona","Clear selection")}</button></div>
     {!matchesFilter.length?<div className="seo-studio-empty">{t("Nessuna risorsa testuale registrata nel filtro.","No recorded textual resources match the filter.")}</div>:<div className="kw-list">{matchesFilter.slice((currentPage-1)*12,currentPage*12).map(r=><div key={r.id} className={"kw-resource "+(focused===r.id?"active":"")}><input type="checkbox" aria-label={t("Seleziona "+r.title,"Select "+r.title)} checked={selected.includes(r.id)} disabled={!!busy||(!selected.includes(r.id)&&selected.length>=10)} onChange={()=>toggle(r.id)}/><button type="button" disabled={!!busy} onClick={()=>beginEdit(r.id)}><small>{r.type} · {r.currentFields}/{r.fields} {t("campi tradotti","translated fields")}</small><strong>{r.title}</strong><span>{mappingById.get(r.id)?.keywords.find(k=>k.role==="PRIMARY")?.phrase??t("Senza keyword principale","No primary keyword")}</span></button><span className={"seo-chip "+(mappingById.get(r.id)?.keywords.length?"seo-chip-pass":"seo-chip-optional")}>{mappingById.get(r.id)?.keywords.length??0}</span></div>)}</div>}
     <div className="seo-studio-pagination"><small>{currentPage}/{pages}</small><div className="aca-actions"><button className="aca-btn" disabled={currentPage<=1} onClick={()=>setPage(currentPage-1)}>{t("Precedente","Previous")}</button><button className="aca-btn" disabled={currentPage>=pages} onClick={()=>setPage(currentPage+1)}>{t("Successiva","Next")}</button></div></div>
    </div>
    <div className="seo-studio-panel">
     <div className="seo-studio-panel-heading"><h2>{t("Associa keyword","Map keywords")}</h2>{focus&&canOpenContent(focus)&&<button className="aca-btn" onClick={()=>onContent(focus)}>{t("Apri contenuto / scansione","Open content / scan")} →</button>}</div>
     {!focus?<div className="seo-studio-empty">{t("Apri una risorsa dalla lista per definire le sue keyword.","Open a resource from the list to define its keywords.")}</div>:<>
      <div className="kw-focus"><small>{focus.type} · {countryName(country)} · {locale.toUpperCase()}</small><h3>{focus.title}</h3>{mapping&&<small>{t("Ultimo salvataggio","Last saved")}: {date(mapping.updatedAt)}</small>}</div>
      {mapping?.coverage.length?<><h3>{t("Copertura nei testi registrati","Coverage in recorded text")}</h3><div className="kw-coverage">{mapping.coverage.map(c=><div key={c.phrase}><div>{tag(c)}{c.potentialRepetition&&<small className="kw-alert">{t("Ripetizione da valutare (≥3 in un campo)","Check repetition (≥3 in one field)")}</small>}</div><div><strong>{c.checkedFields?c.occurrences:"—"}</strong><small>{c.checkedFields?t("occorrenze","occurrences"):t("Non verificabile","Not checkable")}</small></div></div>)}</div><small>{t("Corrispondenze letterali nei soli testi tradotti e attuali del campione; assenza e ripetizione sono indicazioni, non errori SEO.","Literal matches only in current translated sample text; absence and repetition are guidance, not SEO errors.")}</small></>:null}
      {!draft||draft.id!==focus.id?<button className="aca-btn" disabled={disabled} onClick={()=>beginEdit(focus.id)}>{t("Modifica keyword","Edit keywords")}</button>:<>
       <div className="kw-editor">{draft.keywords.map((k,i)=><div key={i} className="kw-editor-row"><label>{t("Keyword","Keyword")}<input value={k.phrase} maxLength={120} disabled={!!busy} onChange={e=>updateKeyword(i,{phrase:e.target.value})}/></label><label>{t("Ruolo","Role")}<select value={k.role} disabled={!!busy} onChange={e=>updateKeyword(i,{role:e.target.value as Role})}>{Object.entries(roles).map(([v,n])=><option key={v} value={v}>{n[ix]}</option>)}</select></label><label>{t("Intento","Intent")}<select value={k.intent} disabled={!!busy} onChange={e=>updateKeyword(i,{intent:e.target.value as Intent})}>{Object.entries(intents).map(([v,n])=><option key={v} value={v}>{n[ix]}</option>)}</select></label><button className="aca-btn" aria-label={t("Rimuovi keyword","Remove keyword")} disabled={!!busy} onClick={()=>setDraft(d=>d?{...d,keywords:d.keywords.filter((_,n)=>n!==i)}:d)}>×</button></div>)}</div>
       {!draftValid&&<small className="kw-alert">{t("Inserisci keyword uniche e una sola principale.","Enter unique keywords and exactly one primary.")}</small>}
       <div className="aca-actions"><button className="aca-btn" disabled={!!busy||draft.keywords.length>=12} onClick={()=>setDraft(d=>d?{...d,keywords:[...d.keywords,newKeyword(d.keywords.length?"SECONDARY":"PRIMARY")]}:d)}>{t("+ Aggiungi keyword","+ Add keyword")}</button><button className="aca-btn aca-btn-primary" disabled={disabled||!draftValid} onClick={saveMapping}>{t("Salva associazione","Save mapping")}</button><button className="aca-btn" disabled={!!busy} onClick={()=>setDraft(null)}>{t("Annulla","Cancel")}</button></div>
      </>}
     </>}
    </div>
   </div>
   <div className="seo-studio-panel"><div className="seo-studio-panel-heading"><div><h2>{t("Strategia SEO con IA","AI SEO strategy")}</h2><p className="seo-help">{t("Suggerimenti per le risorse selezionate, organizzati per intento, cluster e priorità.","Suggestions for selected resources, organized by intent, cluster and priority.")}</p></div><button className="aca-btn aca-btn-primary" disabled={disabled||!data.configured||!selection.length||busyRun} onClick={runAi}>{t("Genera strategia IA","Generate AI strategy")} ({selection.length})</button></div>
    {selection.length>0&&<div className="kw-selection-tags">{selection.map(id=><span key={id}>{titleFor(id)} <button aria-label={t("Rimuovi selezione","Remove selection")} disabled={!!busy} onClick={()=>toggle(id)}>×</button></span>)}</div>}
    <div className="kw-provider"><div><small>{t("Modello di revisione configurato","Configured review model")}</small><strong>{data.configured?data.provider+" · "+data.model:t("Non configurato","Not configured")}</strong></div><div><small>{t("Tariffa per 1M token (USD)","Rate per 1M tokens (USD)")}</small><strong>{data.rates?data.rates.inputPerMillionUsd+" IN / "+data.rates.outputPerMillionUsd+" OUT":t("Prezzo non reperibile","Price unavailable")}</strong></div><small>{t("Facoltativa, a consumo · max 10 risorse, 1 richiesta/min e 10/24h.","Optional, billable · max 10 resources, 1 request/min and 10/24h.")}</small></div>
    {busyRun&&<div className="seo-studio-scope">{t("Una richiesta risulta in corso. Aggiorna lo storico prima di riprovare.","A request is in progress. Refresh history before retrying.")}</div>}
    {!runs.length?<div className="seo-studio-empty">{t("Seleziona le risorse e genera il primo report. Le analisi già eseguite saranno disponibili qui.","Select resources and generate the first report. Saved analyses appear here.")}</div>:<>
     <label className="kw-history">{t("Storico analisi (ultime 10)","Analysis history (last 10)")}<select disabled={!!busy} value={activeRun?.id??""} onChange={e=>setHistoryId(e.target.value)}>{runs.map(r=><option key={r.id} value={r.id}>{date(r.finishedAt??r.createdAt)} · {r.selection.length} {r.selection.length===1?t("risorsa","resource"):t("risorse","resources")} · {r.status==="COMPLETED"?t("Completata","Completed"):r.status==="RUNNING"?t("In corso","Running"):t("Non completata","Incomplete")}</option>)}</select></label>
     {activeRun&&<><div className="kw-run-header"><div><span className={"seo-chip "+(activeRun.status==="COMPLETED"?"seo-chip-pass":"seo-chip-review")}>{activeRun.status==="COMPLETED"?t("Salvata","Saved"):activeRun.status==="RUNNING"?t("In corso","Running"):t("Non completata","Incomplete")}</span><strong>{activeRun.provider} · {activeRun.model}</strong><small>{t("Ultima analisi","Last analysis")}: {date(activeRun.finishedAt??activeRun.createdAt)} · {t("Costo stimato","Estimated cost")}: {activeRun.estimatedCostUsd==null?t("Non reperibile","Unavailable"):activeRun.estimatedCostUsd.toLocaleString(it?"it-IT":"en-US",{maximumFractionDigits:8})+" USD"}{activeRun.inputTokens!=null&&" · "+activeRun.inputTokens+" IN / "+activeRun.outputTokens+" OUT"}</small></div><button className="aca-btn" disabled={!!busy||!activeRun.selection.every(id=>resourceById.has(id))} onClick={()=>setSelected(activeRun.selection)}>{t("Seleziona le risorse del report","Select report resources")}</button></div>
     {activeRun.report&&<>{!activeRun.current&&<div className="seo-studio-warning">{t("Report consultabile. Per applicare tutte le proposte, seleziona le risorse del report; se testi o mapping sono cambiati, è necessario un nuovo report oppure una modifica manuale.","Report available to inspect. Select its resources to apply proposals; if text or mappings changed, generate a new report or edit manually.")}</div>}
      <div className="seo-studio-panel-heading"><h3>{t("Piano operativo per risorsa","Resource action plan")}</h3><button className="aca-btn aca-btn-primary" disabled={disabled||!activeRun.current} onClick={()=>apply(activeRun)}>{t("Salva tutte le proposte","Save all proposals")}</button></div>
      <div className="kw-proposals aca-13d41-action-plan">{activeRun.report.resources.map(p=><article key={p.resourceId}><div className="seo-studio-panel-heading"><strong>{titleFor(p.resourceId)}</strong><span className={"kw-priority "+p.priority}>{t("Priorità","Priority")} {priority(p.priority)}</span></div><div className="kw-tags">{p.keywords.map(tag)}</div><div className="kw-plan-reason"><strong>{t("Analisi","Analysis")}</strong><p>{p.reason}</p></div><div className="kw-plan-action"><strong>{t("Azioni consigliate","Recommended actions")}</strong><p>{p.action}</p></div><button className="aca-btn" disabled={disabled||!resourceById.has(p.resourceId)} onClick={()=>{const m=mappingById.get(p.resourceId);setFocused(p.resourceId);setDraft({id:p.resourceId,revision:m?.revision??0,keywords:p.keywords.map(k=>({...k}))});}}>{t("Carica in editor mapping","Load in mapping editor")}</button></article>)}</div>
      <div className="kw-strategy-grid"><div><h3>{t("Cluster tematici proposti","Suggested topic clusters")}</h3>{activeRun.report.clusters.length?activeRun.report.clusters.map((c,i)=><article key={i}><strong>{c.name}</strong><p>{c.reason}</p><small>{c.resourceIds.map(titleFor).join(" · ")}</small></article>):<small>—</small>}</div><div><h3>{t("Opportunità di contenuti (ipotesi IA)","Content opportunities (AI hypotheses)")}</h3>{activeRun.report.gaps.length?activeRun.report.gaps.map((g,i)=><article key={i}><div className="seo-studio-panel-heading"><strong>{g.topic}</strong><span className={"kw-priority "+g.priority}>{priority(g.priority)}</span></div><p>{g.reason}</p></article>):<small>—</small>}</div></div>
     </>}
     </>}
    </>}
   </div>
   <div className="seo-studio-panel"><h2>{t("Possibili sovrapposizioni","Potential keyword overlaps")}</h2><small>{t("La stessa parola chiave principale è associata a più risorse nello stesso contesto. È un segnale editoriale, non una conferma di cannibalizzazione nei risultati di ricerca.","The same primary keyword is mapped to multiple resources in this context. This is editorial guidance, not proof of search cannibalization.")}</small>{data.overlaps.length?data.overlaps.map(o=><div key={o.phrase} className="kw-overlap"><strong>{o.phrase}</strong><div>{o.resourceIds.map(id=><button key={id} className="aca-btn" disabled={!!busy} onClick={()=>beginEdit(id)}>{titleFor(id)}</button>)}</div></div>):<div className="seo-studio-good">{t("Nessuna sovrapposizione letterale nel campione.","No literal overlap in the sample.")}</div>}</div>
   </>}
 </section>;
}
