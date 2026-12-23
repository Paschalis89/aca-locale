import {useEffect,useRef,useState} from "react";
import {ScanLoading} from "./scan-loading";
import {isSeoScanResource,type SeoScanTarget} from "./seo-resource-scope";
import "./seo-intelligence.css";

type Read=(url:string,options?:RequestInit,debug?:boolean)=>Promise<any>;
type Target=SeoScanTarget&{kind:string;fieldKey:string;country:string;marketId:string;resourceId:string;source:string};
type Scope={locale:string;country:string;marketId:string};
type Policy={mode:string;useGsc:boolean;frequency:string;enabled:boolean;monthlyCapCents:number;version:number;provider:string|null;model:string|null;nextRunAt:string|null;lastError:string|null};
type Summary={resources:number;checked:number;passed:number;score:number|null;translated:number;missing:number;outdated:number;unscanned:number;validationFailures:number;metadataWarnings:number;mapped:number;auditChecked:number;auditUnavailable:number;googleMatched:number;findings:number;highPriority:number;partial:boolean;oldest:string|null;newest:string|null;primary:boolean;googleStatus:string;googleReportId:string|null;googleLastError:string|null};
type Finding={evidenceKey:string;resourceId:string;gid:string;resourceType:string;title:string;kind:string;fieldKey:string;priority:string;evidence:Record<string,unknown>;action:string;reason:string;impact:string};
type Task=Finding&{id:string;status:string;note:string;version:number;lastRunId:string;firstSeenAt:string;lastSeenAt:string;history:{from:string;to:string;note:string;at:string}[]};
type Snapshot={summary:Summary;resources:{resourceId:string}[];findings:Finding[]};
type Run={id:string;status:string;origin:string;mode:string;useGsc:boolean;provider:string;model:string;createdAt:string;finishedAt:string|null;errorCode:string|null;costUsd:number|null;inputTokens:number|null;outputTokens:number|null;reservedMicrousd:number;snapshot?:Snapshot;report?:{summary:string;recommendations:{evidenceKey:string;priority:string;reason:string;action:string;impact:string}[]}|null};
type ResponseData={scope:Scope;marketName:string|null;sourceLocale:string;locales:{locale:string;primary:boolean;published:boolean}[];markets:{id:string;name:string;status:string}[];policy:Policy;provider:string|null;model:string|null;configured:boolean;rates:{inputPerMillionUsd:number;outputPerMillionUsd:number}|null;budget:{month:string;advisorMicrousd:number;unsettledMicrousd:number;unknown:number;globalMicrousd:number;globalBudgetCents:number;globalIncomplete:boolean;capCents:number;estimateMicrousd:number|null;blocked:string|null};fingerprint:string;summary:Summary;preview:Finding[];runs:Run[];selected:Run|null;previous:{id:string;createdAt:string;snapshot:Snapshot}|null;tasks:Task[];tasksTruncated:boolean;taskCounts:{status:string;count:number}[];busy:boolean;sampleLimit:number;taskLimit:number};
const endpoint="/api/backend/seo-intelligence";
const nations="US IT JP GB DE FR ES CA AU CH AT NL BE PT SE DK NO FI IE PL CZ GR KR CN HK SG AE SA IN BR MX NZ AD AF AG AI AL AM AO AQ AR AS AW AZ BA BB BD BF BG BH BI BJ BL BM BN BO BQ BS BT BV BW BY BZ CC CD CF CG CI CK CL CM CO CR CU CW CX CY DJ DM DO DZ EC EE EG EH ER ET FJ FK FM FO GA GD GE GF GG GH GI GL GM GN GP GQ GS GT GU GW GY HM HN HR HT HU ID IL IM IO IQ IR IS JE JM JO KE KG KH KI KM KN KP KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MZ NA NC NE NF NG NI NP NR NU OM PA PE PF PG PH PK PM PN PR PS PW PY QA RE RO RS RU RW SB SC SD SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW".split(" ");
const statusNames:Record<string,[string,string]>={TODO:["Da fare","To do"],IN_PROGRESS:["In lavorazione","In progress"],DONE:["Completata","Done"],VERIFIED:["Verificata manualmente","Manually verified"],DISMISSED:["Ignorata","Dismissed"],RUNNING:["In corso","Running"],COMPLETED:["Completata","Completed"],FAILED:["Non riuscita","Failed"],INTERRUPTED:["Interrotta","Interrupted"]};
const kindNames:Record<string,[string,string]>={TRANSLATION:["Traduzione","Translation"],SCAN:["Scansione","Scan"],VALIDATION:["Validazione e glossario","Validation & glossary"],METADATA:["Metadati SEO","SEO metadata"],KEYWORD_MAPPING:["Mapping keyword","Keyword mapping"],KEYWORD_COVERAGE:["Copertura keyword","Keyword coverage"],KEYWORD_OVERLAP:["Sovrapposizione keyword","Keyword overlap"],METADATA_DUPLICATE:["Metadati duplicati","Duplicate metadata"],AUDIT:["Audit tecnico","Technical audit"],GSC_CTR:["CTR Google","Google CTR"],GSC_POSITION:["Posizionamento Google","Google position"]};
const blockedNames:Record<string,[string,string]>={SEO_INTELLIGENCE_PROVIDER_REQUIRED:["Configura il modello di revisione IA.","Configure an AI review model."],SEO_INTELLIGENCE_PRICING_REQUIRED:["Manca una tariffa esatta input/output per il modello o il campione eccede il limite.","Exact input/output model pricing missing or sample exceeds the limit."],SEO_INTELLIGENCE_NO_DATA:["Non ci sono testi esaminabili nel campione.","No reviewable text in the sample."],SEO_INTELLIGENCE_CAP_REQUIRED:["Salva un tetto mensile dedicato maggiore di zero.","Save a positive dedicated monthly cap."],SEO_INTELLIGENCE_CAP_EXCEEDED:["Tetto mensile Advisor raggiunto o riserva insufficiente.","Advisor monthly cap reached or insufficient reserve."],SEO_INTELLIGENCE_GLOBAL_BUDGET:["Il budget generale registrato non consente questa riserva.","Recorded global budget does not allow this reserve."],SEO_INTELLIGENCE_RATE_LIMIT:["Limite temporaneo: 1 analisi/minuto, 6 in 24 ore.","Rate limit: 1 analysis/minute, 6 in 24 hours."],SEO_INTELLIGENCE_PROVIDER_FAILED:["La richiesta IA non è riuscita; nessun nuovo tentativo automatico.","AI request failed; no automatic retry."],SEO_INTELLIGENCE_INVALID_RESPONSE:["Risposta IA non valida; nessuna attività creata.","Invalid AI response; no tasks created."],SEO_INTELLIGENCE_BUSY:["Un’altra analisi è in corso.","Another analysis is running."],SEO_INTELLIGENCE_USAGE_UNCERTAIN:["Costo sconosciuto o superiore alla riserva: pianificazione sospesa.","Unknown cost or cost above reserve: scheduling paused."],SEO_INTELLIGENCE_INTERRUPTED:["Analisi interrotta; nessun tentativo automatico.","Analysis interrupted; no automatic retry."]};
const googleNames:Record<string,[string,string]>={NOT_REQUESTED:["Non inclusa","Not included"],NOT_CONNECTED:["Proprietà non selezionata","No selected property"],COUNTRY_UNSUPPORTED:["Paese non supportato dall’associazione GSC","Unsupported country mapping"],NO_REPORT:["Nessun report disponibile","No report available"],OBSERVED:["Dati osservati nel campione","Observed sample data"],NO_MATCHED_DATA:["Nessuna osservazione associata","No matched observations"]};
const priorityNames:Record<string,[string,string]>={HIGH:["Alta","High"],MEDIUM:["Media","Medium"],LOW:["Bassa","Low"]};
const frequencies:Record<string,[string,string]>={MANUAL:["Manuale","Manual"],DAILY:["Ogni 24 ore","Every 24 hours"],WEEKLY:["Ogni 7 giorni","Every 7 days"],MONTHLY:["Ogni 30 giorni","Every 30 days"]};
const escCsv=(value:unknown)=>{let v=String(value??"");if(/^\s*[=+\-@\t\r]/.test(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"';};
function downloadCsv(data:ResponseData){
 const selected=data.selected;
 const rows:unknown[][]=[["Sezione","Lingua","Paese","Mercato","Risorsa","Campo","Tipo","Priorità","Stato","Motivazione","Azione","Impatto stimato","Evidenze / Note","Rilevazione"]];
 const scope=[data.scope.locale,data.scope.country,data.marketName??""];
 const summary=selected?.snapshot?.summary??data.summary;
 for(const [k,v] of Object.entries(summary))rows.push(["Riepilogo",...scope,"","",k,"","","","","",v,selected?.createdAt??"Anteprima corrente"]);
 if(selected?.report)rows.push(["Sintesi IA",...scope,"","","","","",selected.report.summary,"","","",selected.createdAt]);
 for(const task of data.tasks)rows.push(["Piano operativo",...scope,task.title,task.fieldKey,task.kind,task.priority,task.status,task.reason,task.action,task.impact,JSON.stringify(task.evidence)+" "+task.note,task.lastSeenAt]);
 const file=new Blob(["\uFEFF"+rows.map(r=>r.map(escCsv).join(";")).join("\r\n")],{type:"text/csv;charset=utf-8"});
 const url=URL.createObjectURL(file),a=document.createElement("a");a.href=url;a.download="ACA-SEO-Advisor-"+data.scope.locale+"-"+data.scope.country+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}

export function SeoIntelligence({locale,sourceLocale,it,read,confirm,onTarget,onSection}:{locale:string;sourceLocale:string|null;it:boolean;read:Read;confirm:(title:string,description:string,action:string)=>Promise<boolean>;onTarget:(target:Target)=>void;onSection:(tab:"audit"|"gsc"|"keywords"|"content")=>void}){
 const ix=it?0:1,t=(a:string,b:string)=>it?a:b;
 const [scope,setScope]=useState<Scope>({locale,country:locale==="it"?"IT":locale==="ja"?"JP":"US",marketId:""});
 const [data,setData]=useState<ResponseData|null>(null),[draft,setDraft]=useState<Policy|null>(null);
 const [cap,setCap]=useState("5"),[runId,setRunId]=useState(""),[refresh,setRefresh]=useState(0);
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [statusFilter,setStatusFilter]=useState("OPEN"),[priorityFilter,setPriorityFilter]=useState("ALL"),[kindFilter,setKindFilter]=useState("ALL"),[search,setSearch]=useState(""),[page,setPage]=useState(1);
 const [editing,setEditing]=useState<{id:string;version:number;status:string;note:string}|null>(null);
 const mounted=useRef(false),lock=useRef(false),readRef=useRef(read);readRef.current=read;
 const labels=(v:string,dict:Record<string,[string,string]>)=>dict[v]?.[ix]??v;
 const money=(v:number|null)=>v===null?"—":new Intl.NumberFormat(it?"it-IT":"en-US",{style:"currency",currency:"USD",maximumFractionDigits:6}).format(v);
 const date=(v:string|null|undefined)=>v?new Date(v).toLocaleString(it?"it-IT":"en-GB"):"—";
 const countryLabel=(v:string)=>{try{return new Intl.DisplayNames([it?"it":"en"],{type:"region"}).of(v)??v;}catch{return v;}};
 const localeLabel=(v:string)=>{try{return new Intl.DisplayNames([it?"it":"en"],{type:"language"}).of(v)??v;}catch{return v;}};
 const explain=(code:string)=>labels(code,blockedNames);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{
  if(!scope.locale)return;
  const controller=new AbortController();let cancelled=false;
  const params=new URLSearchParams({...scope,...(runId?{runId}:{})});
  void readRef.current(endpoint+"?"+params,{signal:controller.signal},false).then((result:ResponseData)=>{
   if(cancelled)return;if(!result?.policy||!Array.isArray(result.tasks)||!Array.isArray(result.runs))throw Error("Invalid response");
   setData(result);
  }).catch((e:any)=>{if(!cancelled)setError(e?.message||"SEO_INTELLIGENCE_UNAVAILABLE");}).finally(()=>{if(!cancelled)setLoading(false);});
  return()=>{cancelled=true;controller.abort();};
 },[scope.locale,scope.country,scope.marketId,runId,refresh]);
 useEffect(()=>{
  if(!data)return;
  setDraft(data.policy);setCap(data.policy.version?String(data.policy.monthlyCapCents/100):"5");
 },[data?.scope.locale,data?.scope.country,data?.scope.marketId,data?.policy.version]);
 useEffect(()=>{if(!data?.busy)return;const id=setInterval(()=>setRefresh(n=>n+1),5000);return()=>clearInterval(id);},[data?.busy]);
 const changeScope=(patch:Partial<Scope>)=>{if(lock.current)return;setScope(s=>({...s,...patch}));setData(null);setDraft(null);setEditing(null);setRunId("");setPage(1);setLoading(true);setError("");setNotice("");};
 const write=async(body:Record<string,unknown>,question?:[string,string,string])=>{
  if(lock.current)return;lock.current=true;
  try{
   if(question&&!await confirm(...question))return;
   if(!mounted.current)return;
   setBusy(true);setError("");setNotice("");
   const result=await readRef.current(endpoint,{method:"POST",body:JSON.stringify({scope,...body})},false);
   if(mounted.current){if(body.action==="analyze"){setRunId(result.runId??"");setNotice(t("Analisi avviata. Puoi cambiare pagina: il lavoro continua sul server.","Analysis started. You can leave this page: it continues on the server."));}
   else{setNotice(t("Modifica salvata.","Changes saved."));if(body.action==="task")setEditing(null);}setRefresh(n=>n+1);}
  }catch(e:any){if(mounted.current){setError(e?.message??"SEO_INTELLIGENCE_UNAVAILABLE");setRefresh(n=>n+1);}}
  finally{lock.current=false;if(mounted.current)setBusy(false);}
 };
 const savePolicy=()=>{
  if(!draft||!data)return;
  const cents=Math.round(Number(cap)*100);
  if(!cap.trim()||!Number.isFinite(cents)||cents<0||cents>100000)return;
  void write({action:"policy",mode:draft.mode,useGsc:draft.useGsc,frequency:draft.frequency,enabled:draft.enabled,monthlyCapCents:cents,expectedVersion:data.policy.version,confirmProviderUsage:draft.enabled},
   draft.enabled?[t("Attiva analisi SEO periodiche","Enable scheduled SEO analysis"),t("Autorizzi chiamate IA periodiche a consumo per questo contesto, modello "+data.model+". Tetto Advisor condiviso tra i mercati; nessuna pubblicazione. Al primo errore o costo incerto lo scheduler può sospendersi. "+(draft.useGsc?"Verranno inclusi anche aggregati GSC registrati.":""),"You authorize billable scheduled AI calls for this context and model "+data.model+". Shared Advisor cap; no publication. Scheduling may pause on failures/unknown costs. "+(draft.useGsc?"Saved aggregate GSC observations will be included.":"")),t("Salva e attiva","Save and enable")]:undefined);
 };
 const analyze=()=>{
  if(!data||data.busy||data.budget.blocked)return;
  void write({action:"analyze",fingerprint:data.fingerprint,previousAttemptId:data.runs[0]?.id??null,confirmProviderUsage:true},[t("Avvia ACA SEO Advisor","Start ACA SEO Advisor"),t("Una richiesta a consumo al modello "+data.model+". Riserva stimata "+money(data.budget.estimateMicrousd===null?null:data.budget.estimateMicrousd/1000000)+". Verranno inviati estratti di contenuto e regole applicabili; nessuna modifica su Shopify."+ (data.policy.useGsc?" Anche metriche GSC aggregate salvate, senza query grezze.":""),"One billable request to "+data.model+". Estimated reserve "+money(data.budget.estimateMicrousd===null?null:data.budget.estimateMicrousd/1000000)+". Content excerpts and applicable rules will be sent; no Shopify changes."+ (data.policy.useGsc?" Saved aggregate GSC metrics, without raw queries, will also be included.":"")),t("Avvia analisi","Start analysis")]);
 };
 const dirty=!!draft&&!!data&&(["mode","useGsc","frequency","enabled"] as const).some(k=>draft[k]!==data.policy[k])||!!draft&&!!data&&Math.round(Number(cap)*100)!==data.policy.monthlyCapCents;
 const summary=data?.summary;
 const completed=(data?.taskCounts??[]).filter(a=>["DONE","VERIFIED"].includes(a.status)).reduce((n,a)=>n+a.count,0);
 const open=(data?.taskCounts??[]).filter(a=>["TODO","IN_PROGRESS"].includes(a.status)).reduce((n,a)=>n+a.count,0);
 const tasks=(data?.tasks??[]).filter(a=>(statusFilter==="ALL"||statusFilter==="OPEN"&&["TODO","IN_PROGRESS"].includes(a.status)||a.status===statusFilter)&&(priorityFilter==="ALL"||a.priority===priorityFilter)&&(kindFilter==="ALL"||a.kind===kindFilter)&&(!search||[a.title,a.fieldKey,a.reason,a.action].join(" ").toLowerCase().includes(search.toLowerCase()))).sort((a,b)=>["HIGH","MEDIUM","LOW"].indexOf(a.priority)-["HIGH","MEDIUM","LOW"].indexOf(b.priority)||b.lastSeenAt.localeCompare(a.lastSeenAt));
 const pages=Math.max(1,Math.ceil(tasks.length/10)),actualPage=Math.min(page,pages);
 const selected=data?.selected,prior=data?.previous,priorSummary=prior?.snapshot.summary,selectedSummary=selected?.snapshot?.summary;
 const sameSample=!!prior&&!!selected?.snapshot&&JSON.stringify(prior.snapshot.resources.map(r=>r.resourceId).sort())===JSON.stringify(selected.snapshot.resources.map(r=>r.resourceId).sort());
 const priority=(v:string)=><span className={"seo-chip "+(v==="HIGH"?"seo-chip-error":v==="MEDIUM"?"seo-chip-review":"seo-chip-optional")}>{labels(v,priorityNames)}</span>;
 const target=(f:Finding)=>onTarget({gid:f.gid,resourceType:f.resourceType,title:f.title,locale:scope.locale,kind:f.kind,fieldKey:f.fieldKey,country:scope.country,marketId:scope.marketId,resourceId:f.resourceId,source:typeof f.evidence.source==="string"?f.evidence.source:""});
 const canTarget=(f:Finding)=>["AUDIT","GSC_CTR","GSC_POSITION","KEYWORD_MAPPING","KEYWORD_COVERAGE","KEYWORD_OVERLAP"].includes(f.kind)||isSeoScanResource(f.resourceType,f.gid);
 const evidence=(f:Finding)=><details className="advisor-evidence"><summary>{t("Evidenze registrate","Recorded evidence")}</summary><dl>{Object.entries(f.evidence).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v===null?"—":typeof v==="object"?JSON.stringify(v):String(v)}</dd></div>)}</dl></details>;
 return <section className="aca-13d6-advisor">
  <div className="seo-studio-panel advisor-header">
   <div className="seo-studio-panel-heading"><div><h2>ACA SEO Advisor</h2><p className="seo-help">{t("Strategia internazionale basata sui contenuti, sulle keyword e sulle verifiche registrate.","International strategy based on recorded content, keywords and checks.")}</p></div><div className="aca-actions"><button className="aca-btn" disabled={busy||loading} onClick={()=>{setError("");setLoading(true);setRefresh(n=>n+1);}}>{t("↻ Aggiorna","↻ Refresh")}</button><button className="aca-btn" disabled={!data||busy} onClick={()=>data&&downloadCsv(data)}>{t("Esporta CSV","Export CSV")}</button></div></div>
   <div className="advisor-context">
    <label>{t("Lingua","Language")}<select disabled={busy||loading} value={scope.locale} onChange={e=>changeScope({locale:e.target.value})}>{[...new Set([scope.locale,...(sourceLocale?[sourceLocale]:[]),...(data?.locales.map(l=>l.locale)??[])])].map(l=><option key={l} value={l}>{localeLabel(l)} ({l}){l===(data?.sourceLocale??sourceLocale)?t(" · Originale"," · Source"):""}</option>)}</select></label>
    <label>{t("Paese target","Target country")}<select disabled={busy||loading} value={scope.country} onChange={e=>changeScope({country:e.target.value})}>{nations.map(n=><option key={n} value={n}>{countryLabel(n)} ({n})</option>)}</select></label>
    <label>{t("Mercato Shopify (facoltativo)","Shopify market (optional)")}<select disabled={busy||loading||!data} value={scope.marketId} onChange={e=>changeScope({marketId:e.target.value})}><option value="">{t("Nessuna associazione","No association")}</option>{data?.markets.map(m=><option key={m.id} value={m.id}>{m.name} · {m.status}</option>)}</select></label>
   </div>
   <div className="seo-studio-scope"><strong>{t("Dati locali · Nessuna pubblicazione","Local data · No publication")}</strong><span>{t("Il paese è un contesto editoriale, non una conferma della disponibilità del mercato. Non viene eseguito alcun crawling o accesso a Google durante l’analisi.","The country is editorial context, not market availability. Analysis never crawls the site or calls Google.")}</span></div>
  </div>
  {loading&&!data&&<ScanLoading it={it} title={t("Caricamento ACA SEO Advisor…","Loading ACA SEO Advisor…")}/>}
  {error&&<div className="seo-studio-warning" role="alert">{explain(error)}</div>}
  {notice&&<div className="seo-studio-good" role="status">{notice}</div>}
  {data&&draft&&summary&&<>
   <div className="advisor-kpis">
    <div className="seo-studio-panel advisor-kpi"><small>{t("Preparazione dei campi","Field readiness")}</small><strong>{summary.score===null?"—":summary.score+"/100"}</strong><div className="advisor-meter"><span style={{width:(summary.score??0)+"%"}}/></div><small>{summary.passed}/{summary.checked} {t("campi senza avvisi rilevati","fields without detected issues")}</small></div>
    <div className="seo-studio-panel advisor-kpi"><small>{t("Opportunità nel campione","Sample opportunities")}</small><strong>{summary.findings}</strong><small>{summary.highPriority} {t("ad alta priorità locale","high local priority")}</small></div>
    <div className="seo-studio-panel advisor-kpi"><small>{t("Risorse campionate","Sampled resources")}</small><strong>{summary.resources}</strong><small>{summary.mapped} {t("con keyword approvate","with approved keywords")}</small></div>
    <div className="seo-studio-panel advisor-kpi"><small>{t("Attività da fare","Open tasks")}</small><strong>{open}</strong><small>{completed} {t("completate o verificate","done or verified")}</small></div>
   </div>
   <div className="seo-studio-panel advisor-data">
    <div className="seo-studio-panel-heading"><h2>{t("Copertura delle evidenze","Evidence coverage")}</h2><small>{summary.partial?t("Campione parziale","Partial sample"):t("Campione registrato","Recorded sample")}</small></div>
    <div className="advisor-evidence-grid">
     <div><small>{t("Contenuti","Content")}</small><strong>{summary.primary?t("Lingua originale","Source language"):summary.translated+" "+t("correnti","current")}</strong><small>{summary.missing} {t("mancanti","missing")} · {summary.outdated} {t("obsoleti","outdated")} · {summary.unscanned} {t("non rilevati","not scanned")}</small></div>
     <div><small>{t("Qualità tecnica","Technical quality")}</small><strong>{summary.validationFailures} {t("campi con avvisi","fields with issues")}</strong><small>{summary.metadataWarnings} {t("lunghezze SEO da valutare","SEO lengths to review")}</small></div>
     <div><small>{t("Audit tecnico salvato","Saved technical audit")}</small><strong>{summary.auditChecked} {t("risorse controllate","checked resources")}</strong><small>{summary.auditUnavailable} {t("audit senza esito disponibile","audits without usable results")}</small></div>
     <div><small>Google Search Console</small><strong>{labels(summary.googleStatus,googleNames)}</strong><small>{summary.googleMatched} {t("risorse con righe associate","resources with matched rows")}{summary.googleLastError?" · "+t("Verifica connessione","Check connection"):""}</small></div>
    </div>
    <small>{t("Il punteggio è la percentuale dei campi testuali esaminabili senza problemi deterministici o di lunghezza indicativa. Non include segnali trasversali come duplicati e keyword. Non misura ranking, qualità semantica o l’intero negozio. Campione massimo ","The score is the share of reviewable text fields without deterministic issues or indicative length warnings. It does not measure ranking, semantics or the entire store. Sample limit ")}{data.sampleLimit} {t("risorse; fino a ","resources; up to ")}{data.taskLimit} {t("attività per analisi.","tasks per analysis.")} {summary.oldest&&date(summary.oldest)+" – "+date(summary.newest)}</small>
   </div>
   <div className="seo-studio-panel advisor-settings">
    <div className="seo-studio-panel-heading"><div><h2>{t("Analisi e pianificazione","Analysis and schedule")}</h2><p className="seo-help">{data.provider??"—"} · {data.model??"—"}</p></div><span className={"seo-chip "+(data.policy.enabled?"seo-chip-pass":"seo-chip-optional")}>{data.policy.enabled?t("Scheduler attivo","Scheduler active"):t("Scheduler disattivato","Scheduler off")}</span></div>
    <div className="advisor-context">
     <label>{t("Modalità","Mode")}<select disabled={busy} value={draft.mode} onChange={e=>setDraft({...draft,mode:e.target.value,...(e.target.value==="PRE_LAUNCH"?{useGsc:false}:{})})}><option value="PRE_LAUNCH">Pre-lancio / Pre-launch</option><option value="POST_LAUNCH">Post-lancio / Post-launch</option></select></label>
     <label>{t("Frequenza","Frequency")}<select disabled={busy} value={draft.frequency} onChange={e=>setDraft({...draft,frequency:e.target.value,...(e.target.value==="MANUAL"?{enabled:false}:{})})}>{Object.keys(frequencies).map(k=><option key={k} value={k}>{labels(k,frequencies)}</option>)}</select></label>
     <label>{t("Tetto Advisor mensile (USD)","Advisor monthly cap (USD)")}<input type="number" min="0" max="1000" step="0.01" value={cap} disabled={busy} onChange={e=>setCap(e.target.value)}/></label>
    </div>
    <div className="advisor-toggles"><label><input type="checkbox" checked={draft.enabled} disabled={draft.frequency==="MANUAL"||busy} onChange={e=>setDraft({...draft,enabled:e.target.checked})}/>{t("Abilita analisi periodiche a consumo","Enable billable scheduled runs")}</label><label><input type="checkbox" checked={draft.useGsc} disabled={draft.mode!=="POST_LAUNCH"||busy} onChange={e=>setDraft({...draft,useGsc:e.target.checked})}/>{t("Includi aggregati Google registrati nel prompt IA","Include saved Google aggregates in AI prompt")}</label></div>
    <div className="advisor-budget-grid">
     <div><small>{t("Consumo Advisor del mese UTC","Advisor spend, UTC month")} · {data.budget.month}</small><strong>{money(data.budget.advisorMicrousd/1000000)} / {money(data.budget.capCents/100)}</strong></div>
     <div><small>{t("Riserve non regolate","Unsettled reserves")}</small><strong>{money(data.budget.unsettledMicrousd/1000000)} <small>({data.budget.unknown})</small></strong></div>
     <div><small>{t("Riserva stimata prossima analisi","Estimated next-run reserve")}</small><strong>{money(data.budget.estimateMicrousd===null?null:data.budget.estimateMicrousd/1000000)}</strong></div>
     <div><small>{t("Prossima esecuzione","Next run")}</small><strong>{date(data.policy.nextRunAt)}</strong></div>
    </div>
    {data.budget.globalBudgetCents>0&&<small>{t("Budget ACA registrato","Recorded ACA budget")}: {money(data.budget.globalMicrousd/1000000)} / {money(data.budget.globalBudgetCents/100)}{data.budget.globalIncomplete?" · "+t("Copertura costi incompleta","Incomplete cost coverage"):""}</small>}
    {data.policy.lastError&&<div className="seo-studio-warning">{explain(data.policy.lastError)}</div>}
    {data.budget.blocked&&<div className="seo-studio-warning">{explain(data.budget.blocked)}</div>}
    <small>{t("Il tetto più basso non nullo tra i contesti è condiviso dal negozio. La riserva usa una stima prudenziale, non una tariffa garantita dal provider; il totale reale può differire. 1 richiesta/minuto, 6/24 ore. Nessun retry a consumo.","The lowest positive cap across contexts is shared by the shop. The reserve is a conservative estimate, not guaranteed provider pricing; actual totals may differ. 1 request/minute, 6/24h. No billable retries.")}</small>
    <div className="aca-actions"><button className="aca-btn" disabled={busy||!dirty||!Number.isFinite(Number(cap))||Number(cap)<0||Number(cap)>1000||!cap.trim()} onClick={savePolicy}>{t("Salva configurazione","Save settings")}</button><button className="aca-btn aca-btn-primary" disabled={busy||loading||data.busy||dirty||!!data.budget.blocked} onClick={analyze}>{t("Avvia analisi IA","Run AI analysis")}</button>{dirty&&<small>{t("Salva prima di avviare un’analisi.","Save before starting analysis.")}</small>}</div>
    {(data.busy||busy)&&<ScanLoading it={it} title={data.busy?t("ACA SEO Advisor sta elaborando…","ACA SEO Advisor is working…"):t("Operazione in corso…","Working…")}/>}
   </div>
   <div className="seo-studio-panel">
    <div className="seo-studio-panel-heading"><h2>{t("Report e storico","Reports and history")}</h2><small>{data.runs.length} {t("ultime esecuzioni","recent runs")}</small></div>
    {!data.runs.length?<div className="seo-studio-empty">{t("Nessun report IA salvato. Le opportunità locali sopra non richiedono consumo IA.","No saved AI report. The local opportunities above do not use AI.")}</div>:<>
     <label className="advisor-history-select">{t("Analisi","Analysis")}<select value={selected?.id??""} disabled={busy} onChange={e=>{setRunId(e.target.value);setRefresh(n=>n+1);}}>{data.runs.map(r=><option key={r.id} value={r.id}>{date(r.createdAt)} · {labels(r.status,statusNames)} · {r.origin==="SCHEDULED"?t("Periodica","Scheduled"):t("Manuale","Manual")}</option>)}</select></label>
     {selected&&<div className="advisor-report">
      <div className="seo-studio-panel-heading"><span className={"seo-chip "+(selected.status==="COMPLETED"?"seo-chip-pass":"seo-chip-review")}>{labels(selected.status,statusNames)}</span><small>{selected.mode==="PRE_LAUNCH"?t("Pre-lancio","Pre-launch"):t("Post-lancio","Post-launch")} · {selected.provider} · {selected.model} · {money(selected.costUsd)} · {selected.inputTokens??"—"} IN / {selected.outputTokens??"—"} OUT</small></div>
      {selected.errorCode&&<div className="seo-studio-warning">{explain(selected.errorCode)}</div>}
      {selected.report&&<><h3>{t("Sintesi IA","AI summary")}</h3><p>{selected.report.summary}</p><small>{t("Raccomandazioni qualitative: verifica i fatti prima di intervenire.","Qualitative recommendations: verify facts before taking action.")}</small></>}
      {selectedSummary&&<div className="advisor-budget-grid"><div><small>{t("Preparazione all’analisi","Readiness at analysis")}</small><strong>{selectedSummary.score??"—"}</strong></div><div><small>{t("Opportunità registrate","Recorded opportunities")}</small><strong>{selectedSummary.findings}</strong></div><div><small>{t("Google osservato","Google observed")}</small><strong>{selectedSummary.googleMatched}</strong></div><div><small>{t("Confronto precedente","Previous comparison")}</small><strong>{sameSample&&priorSummary?.score!=null&&selectedSummary.score!=null?((selectedSummary.score-priorSummary.score)>=0?"+":"")+(selectedSummary.score-priorSummary.score)+" pt":"—"}</strong></div></div>}
      {prior&&!sameSample&&<small>{t("Il campione di risorse è cambiato: il confronto diretto dei punteggi non è disponibile.","Resource sample changed: direct score comparison unavailable.")}</small>}
      {selected.report&&selected.snapshot&&<details><summary>{t("Piano del report salvato","Saved report plan")} ({selected.snapshot.findings.length})</summary><div className="advisor-history-list">{selected.snapshot.findings.map(f=>{const a=selected.report?.recommendations.find(x=>x.evidenceKey===f.evidenceKey);return <div key={f.evidenceKey}><strong>{f.title} · {labels(f.kind,kindNames)}</strong>{priority(a?.priority??f.priority)}<p>{a?.action??f.action}</p><small>{a?.reason??f.reason}</small></div>})}</div></details>}
     </div>}
    </>}
   </div>
   <div className="seo-studio-panel">
    <div className="seo-studio-panel-heading"><div><h2>{t("Piano operativo SEO","SEO action plan")}</h2><p className="seo-help">{t("Le attività sono deduplicate per risorsa, campo e problema. Lo stato è deciso dal team e non cambia automaticamente.","Tasks are deduplicated by resource, field and issue. Status is controlled by the team and never changes automatically.")}</p></div><small>{tasks.length} / {data.tasks.length}</small></div>
    <div className="advisor-context advisor-filters">
     <label>{t("Cerca","Search")}<input value={search} placeholder={t("Risorsa, campo, azione…","Resource, field, action…")} onChange={e=>{setSearch(e.target.value);setPage(1);}}/></label>
     <label>{t("Stato","Status")}<select value={statusFilter} onChange={e=>{setStatusFilter(e.target.value);setPage(1);}}><option value="OPEN">{t("Da lavorare","Open")}</option><option value="ALL">{t("Tutti","All")}</option>{["TODO","IN_PROGRESS","DONE","VERIFIED","DISMISSED"].map(s=><option key={s} value={s}>{labels(s,statusNames)}</option>)}</select></label>
     <label>{t("Priorità","Priority")}<select value={priorityFilter} onChange={e=>{setPriorityFilter(e.target.value);setPage(1);}}><option value="ALL">{t("Tutte","All")}</option>{Object.keys(priorityNames).map(s=><option key={s} value={s}>{labels(s,priorityNames)}</option>)}</select></label>
     <label>{t("Categoria","Category")}<select value={kindFilter} onChange={e=>{setKindFilter(e.target.value);setPage(1);}}><option value="ALL">{t("Tutte","All")}</option>{Object.keys(kindNames).map(s=><option key={s} value={s}>{labels(s,kindNames)}</option>)}</select></label>
    </div>
    {data.tasksTruncated&&<small>{t("Mostrate/esportate le 500 attività più recenti; lo storico resta nel database.","Showing/exporting the latest 500 tasks; history remains in the database.")}</small>}
    {!data.tasks.length&&data.preview.length>0&&<div className="advisor-preview"><h3>{t("Prime priorità locali (anteprima)","Top local priorities (preview)")}</h3>{data.preview.map(f=><div key={f.evidenceKey}><strong>{f.title} · {labels(f.kind,kindNames)}</strong>{priority(f.priority)}<p>{f.reason}</p><button className="aca-btn" disabled={!canTarget(f)} onClick={()=>target(f)}>{t("Apri sezione","Open section")} →</button></div>)}</div>}
    {!tasks.length&&<div className="seo-studio-empty">{t("Nessuna attività corrispondente. Avvia un’analisi per creare il piano oppure modifica i filtri.","No matching tasks. Run an analysis to create the plan or change filters.")}</div>}
    <div className="advisor-task-list">{tasks.slice((actualPage-1)*10,actualPage*10).map(f=><article key={f.id} className="advisor-task">
     <div className="seo-studio-panel-heading"><div><small>{f.resourceType} · {labels(f.kind,kindNames)}{f.fieldKey?" · "+f.fieldKey:""}</small><h3>{f.title}</h3></div><div className="advisor-tags">{priority(f.priority)}<span className={"seo-chip "+(["VERIFIED","DONE"].includes(f.status)?"seo-chip-pass":"seo-chip-optional")}>{labels(f.status,statusNames)}</span></div></div>
     <p>{f.reason}</p><p><strong>{t("Azione","Action")}:</strong> {f.action}</p><small>{t("Impatto potenziale (stima qualitativa)","Potential impact (qualitative estimate)")}: {labels(f.impact,priorityNames)} · {t("Ultima osservazione","Last observed")}: {date(f.lastSeenAt)}{data.runs[0]?.status==="COMPLETED"&&f.lastRunId!==data.runs[0].id?" · "+t("Non presente nell’ultimo piano; non significa risolto","Not in latest plan; does not mean resolved"):""}</small>
     {evidence(f)}
     {["DONE","VERIFIED"].includes(f.status)&&f.history.length>0&&Date.parse(f.lastSeenAt)>Date.parse(f.history[f.history.length-1].at)&&<div className="seo-studio-warning">{t("L’evidenza è stata osservata nuovamente dopo l’ultimo aggiornamento di stato. Verifica se occorre riaprire l’attività.","Evidence was observed again after the last status update. Check whether to reopen the task.")}</div>}
     {f.note&&<small>{t("Nota","Note")}: {f.note}</small>}
     {!!f.history.length&&<details><summary>{t("Storico stato","Status history")} ({f.history.length})</summary>{f.history.slice().reverse().map((h,i)=><p key={i}><small>{date(h.at)} · {labels(h.from,statusNames)} → {labels(h.to,statusNames)} {h.note?"· "+h.note:""}</small></p>)}</details>}
     {editing?.id===f.id?<div className="advisor-task-edit"><div className="advisor-context"><label>{t("Stato","Status")}<select value={editing.status} onChange={e=>setEditing({...editing,status:e.target.value})}>{["TODO","IN_PROGRESS","DONE","VERIFIED","DISMISSED"].map(s=><option key={s} value={s}>{labels(s,statusNames)}</option>)}</select></label><label>{t("Nota di verifica o motivazione","Verification note or reason")}<input maxLength={800} value={editing.note} onChange={e=>setEditing({...editing,note:e.target.value})}/></label></div><div className="aca-actions"><button className="aca-btn" disabled={busy} onClick={()=>setEditing(null)}>{t("Annulla","Cancel")}</button><button className="aca-btn aca-btn-primary" disabled={busy||["VERIFIED","DISMISSED"].includes(editing.status)&&!editing.note.trim()} onClick={()=>void write({action:"task",taskId:f.id,expectedVersion:editing.version,status:editing.status,note:editing.note})}>{t("Salva stato","Save status")}</button></div></div>:<div className="aca-actions"><button className="aca-btn" disabled={busy||!canTarget(f)} onClick={()=>target(f)}>{t("Vai all’intervento","Open action")} →</button><button className="aca-btn" disabled={busy} onClick={()=>setEditing({id:f.id,version:f.version,status:f.status,note:f.note})}>{t("Aggiorna stato","Update status")}</button></div>}
    </article>)}</div>
    <div className="seo-studio-pagination"><small>{t("Pagina","Page")} {actualPage}/{pages}</small><div className="aca-actions"><button className="aca-btn" disabled={actualPage<=1} onClick={()=>setPage(actualPage-1)}>{t("Precedente","Previous")}</button><button className="aca-btn" disabled={actualPage>=pages} onClick={()=>setPage(actualPage+1)}>{t("Successiva","Next")}</button></div></div>
   </div>
   <div className="seo-studio-panel advisor-links"><div className="seo-studio-panel-heading"><h2>{t("Approfondisci","Explore")}</h2></div><div className="aca-actions">{([["content",t("Contenuti SEO","SEO content")],["keywords",t("Keyword e strategia","Keywords and strategy")],["audit",t("Audit tecnico","Technical audit")],["gsc","Google Search Console"]] as const).map(([k,label])=><button key={k} className="aca-btn" onClick={()=>onSection(k)}>{label} →</button>)}</div></div>
  </>}
 </section>;
}
