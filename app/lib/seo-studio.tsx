import {useEffect,useMemo,useRef,useState} from "react";
import {auditSeoField,displayCounts,fieldNames,filterStudioRows,findingText,seoFieldType,stateNames,studioRows,suggestedRange,groupSeoResources,recordedDateRange,type SeoSnapshot,type StudioRow} from "./international-seo";
import {SeoKeywordStudio} from "./seo-keyword";
import {SeoAudit} from "./seo-audit";
import {GscStudio,GscResourcePanel} from "./gsc-studio";
import {SeoIntelligence} from "./seo-intelligence";
import {SeoAdvisor} from "./seo-advisor";
import {isSeoScanResource,type SeoScanTarget} from "./seo-resource-scope";
import {ScanLoading} from "./scan-loading";
import {ResourceLinks} from "./scan-availability";
import type {UiLanguage} from "./ui-language";
type Read=(url:string,options?:RequestInit,debug?:boolean)=>Promise<any>;
type Props={language:UiLanguage;read:Read;onScan:(target?:SeoScanTarget)=>void;confirm:(title:string,description:string,action:string)=>Promise<boolean>;onReview:(jobId:string,itemId:string,status:string)=>void};
const PAGE=10;
const fmt=(locale:string,language:UiLanguage)=>{
  try{return new Intl.DisplayNames([language],{type:"language"}).of(locale)??locale;}catch{return locale;}
};
const date=(v:string,lang:UiLanguage)=>new Date(v).toLocaleString(lang==="it"?"it-IT":"en-GB");
const input={width:"100%",padding:"10px 12px",border:"1px solid #dfe3e9",borderRadius:9,background:"#fff",color:"#20334a",font:"inherit"} as const;
const types:Record<string,[string,string]>={PRODUCT:["Prodotto","Product"],COLLECTION:["Collezione","Collection"],PAGE:["Pagina","Page"],ARTICLE:["Articolo","Article"],BLOG:["Blog","Blog"],MEDIA_IMAGE:["Immagine","Image"],METAFIELD:["Metafield","Metafield"],METAOBJECT:["Metaobject","Metaobject"]};
const itemStates:Record<string,[string,string]>={VALIDATED:["Validata","Validated"],NEEDS_REVIEW:["Da revisionare","Needs review"],APPROVED:["Approvata","Approved"],PUBLISHED:["Pubblicata (storico)","Published (history)"]};


const emptyFilters={status:"ALL",type:"ALL",field:"ALL",search:""};
const fieldKeys:("TITLE"|"DESCRIPTION"|"HANDLE"|"ALT")[]=["TITLE","DESCRIPTION","HANDLE","ALT"];
export function SeoStudio({language,read,onScan,onReview,confirm}:Props){
  const it=language==="it", t=(a:string,b:string)=>it?a:b, index=it?0:1;
  const [tab,setTab]=useState<"overview"|"content"|"audit"|"keywords"|"gsc"|"advisor"|"lab">("overview");
  const [auditGid,setAuditGid]=useState("");
  const [keywordTarget,setKeywordTarget]=useState<{country:string;marketId:string;resourceId:string}|undefined>();
  const [locale,setLocale]=useState("");
  const [knownLocales,setKnownLocales]=useState<string[]>([]);
  const [snapshot,setSnapshot]=useState<SeoSnapshot|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState(false);
  const [refresh,setRefresh]=useState(0);
  const [filters,setFilters]=useState({...emptyFilters});
  const [page,setPage]=useState(1);
  const [selectedId,setSelectedId]=useState("");
  const [draft,setDraft]=useState<{key:string;value:string;locale:string;from:string}|null>(null);
  const readRef=useRef(read);readRef.current=read;
  useEffect(()=>{
    const controller=new AbortController();let cancelled=false;
    setLoading(true);setError(false);setSnapshot(null);
    setSelectedId("");setDraft(null);setPage(1);setFilters({...emptyFilters});
    const url="/api/backend/seo-studio"+(locale?"?locale="+encodeURIComponent(locale):"");
    void readRef.current(url,{signal:controller.signal},false).then((data:SeoSnapshot)=>{
      if(cancelled)return;
      if(!data||!Array.isArray(data.rows)||!Array.isArray(data.locales)||typeof data.truncated!=="boolean"||(locale&&data.locale!==locale))throw Error("Invalid SEO snapshot");
      setSnapshot(data);setKnownLocales(data.locales);
    }).catch(()=>{if(!cancelled)setError(true);}).finally(()=>{if(!cancelled)setLoading(false);});
    return()=>{cancelled=true;controller.abort();};
  },[locale,refresh]);
  const activeLocale=snapshot?.locale??locale;
  const rows=useMemo(()=>studioRows(snapshot?.rows??[],snapshot?.locale??""),[snapshot]);
  const counts=useMemo(()=>displayCounts(rows),[rows]);
  const allGroups=useMemo(()=>groupSeoResources(rows),[rows]);
  const resultRows=useMemo(()=>filterStudioRows(rows,filters),[rows,filters]);
  const groups=useMemo(()=>groupSeoResources(rows,resultRows),[rows,resultRows]);
  const dates=useMemo(()=>recordedDateRange(rows),[rows]);
  const rowTypes=[...new Set(rows.map(r=>r.resourceType))].sort();
  const resetSelection=()=>{setPage(1);setSelectedId("");};
  const updateFilter=(key:keyof typeof filters,value:string)=>{setFilters(f=>({...f,[key]:value}));resetSelection();};
  const showResults=(status:string,field="ALL")=>{setFilters({...emptyFilters,status,field});resetSelection();setTab("content");};
  const visiblePages=Math.max(1,Math.ceil(groups.length/PAGE)),visiblePage=Math.min(page,visiblePages);
  const currentPage=groups.slice((visiblePage-1)*PAGE,visiblePage*PAGE);
  const focusedGroup=currentPage.find(g=>g.fields.some(r=>r.id===selectedId))??currentPage[0]??null;
  const focused=focusedGroup?.fields.find(r=>r.id===selectedId)??focusedGroup?.matched[0]??null;
  const openDraft=(row:StudioRow)=>{setDraft({key:row.key,value:row.candidate?.value??row.translatedValue??"",locale:activeLocale,from:row.id});setTab("lab");};
  const audit=draft?.value.trim()?auditSeoField({key:draft.key,locale:draft.locale,value:draft.value}):null;
  const resourceName=(r:StudioRow)=>r.title?.trim()||t("Risorsa","Resource")+" "+r.gid.split("/").pop();
  const typeName=(r:StudioRow)=>types[r.resourceType]?.[index]??r.resourceType;
  const chip=(r:StudioRow)=><span className={"seo-chip seo-chip-"+r.result.toLowerCase()}>{stateNames[r.result][index]}</span>;
  const labels=[
    {status:"ALL",label:t("Risorse registrate","Recorded resources"),n:allGroups.length,note:t(counts.total+" campi SEO",counts.total+" SEO fields"),tone:"blue"},
    {status:"TRANSLATION",label:t("Da tradurre / aggiornare","Missing / outdated"),n:counts.missing,note:t("Traduzioni mancanti o obsolete","Missing or outdated translations"),tone:"red"},
    {status:"QUALITY",label:t("Da migliorare / controllare","Needs improvement / checking"),n:counts.attention,note:t("Controlli editoriali","Editorial checks"),tone:"amber"},
    {status:"OPTIONAL",label:t("URL facoltativi","Optional URLs"),n:counts.optional,note:t("Non bloccano la traduzione","Not blocking translation"),tone:"neutral"},
    {status:"PASS",label:t("Senza avvisi","No warnings"),n:counts.pass,note:t("Controlli locali superati","Local checks passed"),tone:"green"},
  ];
  const titleField=draft&&seoFieldType(draft.key)==="TITLE",descField=draft&&seoFieldType(draft.key)==="DESCRIPTION";
  const draftRow=rows.find(r=>r.id===draft?.from);
  const companion=(kind:"TITLE"|"DESCRIPTION")=>draftRow?rows.find(r=>r.gid===draftRow.gid&&r.resourceType===draftRow.resourceType&&r.audit.field===kind)?.translatedValue:null;
  const ready=!!snapshot&&!loading&&!error;
  const snippet=(title:string|null|undefined,description:string|null|undefined)=><div className="seo-studio-snippet"><small>{t("Anteprima indicativa · non è il risultato Google effettivo","Illustrative preview · not an actual Google result")}</small><div className="seo-snippet-title">{title||t("Titolo non disponibile","Title unavailable")}</div><p>{description||t("Descrizione non disponibile","Description unavailable")}</p></div>;
  const auditResources=allGroups.map(g=>{const r=g.fields[0];return {gid:r.gid,title:resourceName(r),resourceType:r.resourceType,fields:g.fields.map(f=>f.audit.field)};});
  const openAuditContent=(gid:string,field?:string)=>{
    const g=allGroups.find(x=>x.fields[0]?.gid===gid);if(!g)return;
    const r=g.fields.find(x=>x.audit.field===field)??g.fields[0];
    const next={...emptyFilters,search:gid};const matching=groupSeoResources(rows,filterStudioRows(rows,next));const pos=matching.findIndex(x=>x.id===g.id);
    setFilters(next);setPage(Math.max(1,Math.floor(pos/PAGE)+1));setSelectedId(r.id);setTab("content");
  };
  const scopeHelp=<details className="seo-studio-panel"><summary>{t("Come leggere i controlli SEO","How to read SEO checks")}</summary><ul><li>{t("Le lunghezze sono riferimenti editoriali, non requisiti di Google; cambiano anche in base alla lingua.","Lengths are editorial guidance, not Google requirements; they also vary by language.")}</li><li>{t("URL localizzati: facoltativi. Modificare gli indirizzi può richiedere verifiche dei redirect.","Localized URLs are optional. Changing addresses may require redirect checks.")}</li><li>{t("ALT: si controlla il testo, non l’immagine. I campi con sorgente vuota non sono valutati; potrebbero avere un fallback.","ALT checks text, not the image. Empty source fields are not evaluated; fallback text may exist.")}</li></ul><small>{t("Non verifica indicizzazione, canonical, hreflang, disponibilità Markets, posizionamento o qualità semantica. I dati sono locali, non il sito live.","Does not check indexing, canonical, hreflang, Markets availability, ranking or semantic quality. Data is local, not the live site.")}</small></details>;
  return <section className="aca-seo-studio" aria-label={t("SEO internazionale","International SEO")}>
    <style>{studioCss}</style>
    <div className="aca-13d1-seo-header aca-13d41-seo-header seo-studio-panel">
      <div className="seo-studio-intro"><div><h1>{t("SEO internazionale","International SEO")}</h1><p>{t("Individua le priorità e ottimizza i contenuti per lingua.","Find priorities and optimize content by language.")}</p></div>
        <div className="seo-header-actions"><label>{t("Lingua di destinazione","Target language")}<select style={input} value={activeLocale} disabled={loading||!knownLocales.length} onChange={e=>{setLoading(true);setLocale(e.target.value);}}>{!activeLocale&&<option value="">{t("Selezione automatica","Automatic selection")}</option>}{[...new Set([...knownLocales,...(activeLocale?[activeLocale]:[])])].map(l=><option key={l} value={l}>{fmt(l,language)} ({l})</option>)}</select></label><button className="aca-btn" onClick={()=>{setLoading(true);setRefresh(n=>n+1);}} disabled={loading}>{t("↻ Aggiorna dati","↻ Refresh data")}</button></div>
      </div>
      <nav className="seo-nav" aria-label={t("Sezioni SEO","SEO sections")}>{([["overview","Panoramica","Overview"],["content","Contenuti SEO","SEO content"],["audit","Audit tecnico","Technical audit"],["keywords","Keyword e strategia","Keywords and strategy"],["gsc","Google Search Console","Google Search Console"],["advisor","SEO Advisor","SEO Advisor"],["lab","Laboratorio SEO","SEO draft checker"]] as const).map(([v,a,b])=><button key={v} className={tab===v?"active":""} aria-pressed={tab===v} onClick={()=>{if(v==="keywords")setKeywordTarget(undefined);setTab(v);}}>{t(a,b)}</button>)}</nav>
    </div>
    {tab!=="audit"&&tab!=="gsc"&&tab!=="advisor"&&<div className="seo-studio-scope aca-13d41-seo-source">
      <div className="seo-source-copy">
        <strong>{t("Dati acquisiti da Shopify Admin","Data collected from Shopify Admin")}</strong>
        <p>{loading?t("Caricamento delle rilevazioni salvate…","Loading saved observations…"):error?t("Rilevazioni non disponibili.","Observations unavailable."):ready&&dates?(dates.first===dates.last?t("Campi rilevati il ","Fields recorded on ")+date(dates.first,language):t("Campi rilevati dal ","Fields recorded from ")+date(dates.first,language)+t(" al "," to ")+date(dates.last,language)):t("Nessuna rilevazione SEO salvata per questa lingua.","No saved SEO observations for this language.")}</p>
        <p>{t("Sono i dati salvati dalle scansioni, non una verifica del sito pubblico. Restano utilizzabili anche con il negozio protetto da password.","These are saved scan data, not a public-site check. They remain usable even when the store is password-protected.")}</p>
      </div>
      <button className="aca-btn" onClick={()=>onScan()}>{t("Vai a Scansione","Go to Scan")} →</button>
    </div>}
    {snapshot?.truncated&&<div className="seo-studio-warning" role="status">{t("Campione parziale: raggiunto il limite di "+snapshot.limit+" campi candidati più recenti per lingua. Conteggi e duplicati riguardano solo questo campione.","Partial sample: limit of "+snapshot.limit+" latest candidate fields per language reached. Counts and duplicates refer only to this sample.")}</div>}
    {loading?<ScanLoading it={it} title={t("Caricamento dei dati SEO…","Loading SEO data…")}/>:error?<div className="seo-studio-warning" role="alert">{t("Impossibile caricare i dati SEO. Premi Aggiorna dati per riprovare.","Could not load SEO data. Press Refresh data to retry.")}</div>:null}
    {ready&&tab!=="lab"&&tab!=="audit"&&tab!=="keywords"&&tab!=="gsc"&&tab!=="advisor"&&rows.length===0&&<div className="seo-studio-panel"><div className="seo-studio-empty">{t("Nessun campo SEO registrato per questa lingua. Esegui una scansione Shopify.","No SEO fields recorded for this language. Run a Shopify scan.")}</div><button className="aca-btn" onClick={()=>onScan()}>{t("Apri scansione","Open scan")}</button></div>}
    {ready&&tab==="overview"&&rows.length>0&&<div className="aca-13d1-seo-overview">
      <div className="seo-studio-kpis">{labels.map(k=><button type="button" className={"seo-studio-kpi seo-kpi-"+k.tone} key={k.status} onClick={()=>showResults(k.status)}><span>{k.label}</span><strong>{k.n}</strong><small>{k.note}</small><span className="seo-kpi-link">{t("Visualizza","View")} →</span></button>)}</div>
      <div className="seo-overview-grid">
        <div className="seo-studio-panel"><div className="seo-studio-panel-heading"><h2>{t("Stato dei campi SEO","SEO field status")}</h2><small>{counts.total} {t("campi","fields")}</small></div>
          <div className="seo-segment-legend">{labels.slice(1).map(l=><span key={l.status}><i className={"seo-dot-"+l.tone}/>{l.label}</span>)}<span><i className="seo-dot-empty"/>{t("Non valutati","Not evaluated")}</span></div>
          {fieldKeys.map(k=>{const c=displayCounts(rows.filter(r=>r.audit.field===k));return <button key={k} className="seo-breakdown-row" onClick={()=>showResults("ALL",k)}><div><strong>{fieldNames[k][index]}</strong><small>{c.total} {t("campi","fields")} · {c.missing+c.attention} {t("da controllare","need attention")}</small></div><div className="seo-segments" aria-label={t("Traduzioni "+c.missing+", qualità "+c.attention+", facoltativi "+c.optional+", senza avvisi "+c.pass+", non valutati "+c.empty,"Translations "+c.missing+", quality "+c.attention+", optional "+c.optional+", no warnings "+c.pass+", not evaluated "+c.empty)}>{([{n:c.missing,tone:"red"},{n:c.attention,tone:"amber"},{n:c.optional,tone:"neutral"},{n:c.pass,tone:"green"},{n:c.empty,tone:"empty"}]).filter(x=>x.n>0).map(x=><i key={x.tone} className={"seo-dot-"+x.tone} style={{flex:x.n}}/>)}</div><span aria-hidden="true">→</span></button>})}
          {counts.empty>0&&<button className="aca-btn" onClick={()=>showResults("EMPTY_SOURCE")}>{counts.empty} {t("campi non valutati","fields not evaluated")} →</button>}
        </div>
        <div className="seo-studio-panel"><h2>{t("Priorità operative","Action priorities")}</h2>
          {([{s:"TRANSLATION",n:counts.missing,title:t("Completa le traduzioni","Complete translations"),desc:t("Titoli, descrizioni e altri campi da tradurre o aggiornare.","Titles, descriptions and other fields missing or outdated.")},{s:"QUALITY",n:counts.attention,title:t("Migliora i testi","Improve text"),desc:t("Lunghezza, formato e potenziali duplicati.","Length, format and potential duplicates.")},{s:"DUPLICATE",n:counts.duplicates,title:t("Verifica testi ripetuti","Check repeated text"),desc:t("Titoli e descrizioni ripetuti tra risorse del campione; possono essere legittimi.","Repeated titles and descriptions across sampled resources; may be legitimate.")},{s:"OPTIONAL",n:counts.optional,title:t("Valuta gli URL localizzati","Consider localized URLs"),desc:t("Opzionali, non sono errori di traduzione.","Optional, not translation errors.")}]).map(a=><button className="seo-priority-row" key={a.s} onClick={()=>showResults(a.s)}><div><strong>{a.title}</strong><small>{a.desc}</small></div><b>{a.n}</b><span aria-hidden="true">→</span></button>)}
          <small>{t("I duplicati sono già inclusi nella qualità. I contatori indicano campi, non pagine.","Duplicates are included in quality. Counts refer to fields, not pages.")}</small>
        </div>
      </div>{scopeHelp}
    </div>}
    {ready&&tab==="content"&&rows.length>0&&<>
      <div className="seo-studio-panel"><div className="seo-studio-panel-heading"><h2>{t("Contenuti SEO per risorsa","SEO content by resource")}</h2><small>{groups.length} / {allGroups.length} {t("risorse","resources")} · {resultRows.length} {t("campi corrispondenti","matching fields")}</small></div>
      <div className="seo-studio-filters seo-content-filters">
        <label>{t("Stato","Status")}<select style={input} value={filters.status} onChange={e=>updateFilter("status",e.target.value)}><option value="ALL">{t("Tutti","All")}</option><option value="ATTENTION">{t("Richiede attenzione","Needs attention")}</option><option value="TRANSLATION">{t("Da tradurre / aggiornare","Missing / outdated")}</option><option value="QUALITY">{t("Da migliorare / controllare","Needs improvement / checking")}</option><option value="DUPLICATE">{t("Potenziali duplicati","Potential duplicates")}</option>{Object.entries(stateNames).map(([v,n])=><option key={v} value={v}>{n[index]}</option>)}</select></label>
        <label>{t("Tipo di risorsa","Resource type")}<select style={input} value={filters.type} onChange={e=>updateFilter("type",e.target.value)}><option value="ALL">{t("Tutti","All")}</option>{rowTypes.map(r=><option key={r} value={r}>{types[r]?.[index]??r}</option>)}</select></label>
        <label>{t("Campo SEO","SEO field")}<select style={input} value={filters.field} onChange={e=>updateFilter("field",e.target.value)}><option value="ALL">{t("Tutti","All")}</option>{fieldKeys.map(k=><option key={k} value={k}>{fieldNames[k][index]}</option>)}</select></label>
        <label>{t("Cerca contenuto","Search content")}<input style={input} value={filters.search} placeholder={t("Nome, testo o campo…","Name, text or field…")} onChange={e=>updateFilter("search",e.target.value)}/></label>
        <button className="aca-btn" onClick={()=>{setFilters({...emptyFilters});resetSelection();}}>{t("Azzera filtri","Reset filters")}</button>
      </div></div>
      {!groups.length?<div className="seo-studio-panel seo-studio-empty">{t("Nessun risultato corrisponde ai filtri.","No results match the filters.")}</div>:<div className="seo-studio-layout">
        <div className="seo-studio-panel"><div className="seo-studio-panel-heading"><h2>{t("Risorse","Resources")}</h2><small>{(visiblePage-1)*PAGE+1}–{Math.min(visiblePage*PAGE,groups.length)} / {groups.length}</small></div>
          <div className="seo-studio-list">{currentPage.map(g=>{const r=g.matched[0];return <button key={g.id} type="button" className={"aca-13d1-seo-resource seo-studio-row"+(focusedGroup?.id===g.id?" selected":"")} aria-pressed={focusedGroup?.id===g.id} onClick={()=>setSelectedId(r.id)}><div className="seo-row-main"><small>{typeName(r)}</small><strong>{resourceName(r)}</strong><span>{g.matched.length===g.fields.length?g.fields.length:g.matched.length+"/"+g.fields.length} {t("campi","fields")}</span><div className="seo-resource-tags">{fieldKeys.filter(k=>g.fields.some(f=>f.audit.field===k)).map(k=><span key={k}>{fieldNames[k][index]}</span>)}</div></div><div className="seo-row-meta">{chip(r)}<span aria-hidden="true">→</span></div></button>})}</div>
          <div className="seo-studio-pagination"><small>{t("Pagina","Page")} {visiblePage}/{visiblePages}</small><div className="aca-actions"><button className="aca-btn" disabled={visiblePage<=1} onClick={()=>{setSelectedId("");setPage(p=>Math.max(1,p-1));}}>{t("Precedente","Previous")}</button><button className="aca-btn" disabled={visiblePage>=visiblePages} onClick={()=>{setSelectedId("");setPage(p=>Math.min(visiblePages,p+1));}}>{t("Successiva","Next")}</button></div></div>
        </div>
        {focused&&focusedGroup&&<div className="seo-studio-panel aca-13d1-seo-detail">
          <div className="seo-studio-panel-heading"><div><small>{typeName(focused)} · {activeLocale.toUpperCase()}</small><h2>{resourceName(focused)}</h2></div>{chip(focused)}</div>
          <ResourceLinks it={it} read={read} gid={focused.gid} locale={activeLocale}/>
          <div className="seo-fields"><strong>{t("Campi registrati della risorsa","Recorded resource fields")}</strong>{focusedGroup.fields.map(r=><button key={r.id} className={"seo-field-button"+(r.id===focused.id?" active":"")} aria-pressed={r.id===focused.id} onClick={()=>setSelectedId(r.id)}><div><strong>{fieldNames[r.audit.field][index]}</strong><small>{r.key}</small></div>{chip(r)}</button>)}</div>
          <div className="seo-studio-panel-heading"><h3>{fieldNames[focused.audit.field][index]}</h3><small>{t("Dato rilevato","Recorded at")}: {date(focused.scannedAt,language)}</small></div>
          <div className="seo-studio-compare"><div><strong>{t("Originale","Original")} ({focused.sourceLocale.toUpperCase()})</strong><p>{focused.sourceValue||"—"}</p></div><div><strong>{t("Traduzione registrata","Recorded translation")} ({activeLocale.toUpperCase()})</strong><p>{focused.translatedValue||"—"}</p></div></div>
          <small>{focused.audit.length} {t("caratteri","characters")} · {t("Intervallo indicativo","Suggested range")}: {suggestedRange(focused.audit.field,it)}</small>
          <div className="seo-studio-findings">
            {focused.result==="OUTDATED"&&<div className="seo-studio-warning">{t("Il testo sorgente è cambiato: la traduzione registrata potrebbe non corrispondere più.","The source changed: the recorded translation may no longer match.")}</div>}
            {focused.result==="MISSING"&&<div className="seo-studio-warning">{t("La scansione ha registrato un campo senza traduzione.","The scan recorded an untranslated field.")}</div>}
            {focused.result==="OPTIONAL"&&<div className="seo-studio-scope">{t("Localizzare l’handle è facoltativo. La traduzione mancante o obsoleta dell’URL non è una priorità obbligatoria. Verifica eventuali redirect prima di modificare indirizzi.","Localizing handles is optional. Missing or outdated URLs are not a mandatory priority. Check redirects before changing addresses.")}</div>}
            {focused.result==="EMPTY_SOURCE"&&<div className="seo-studio-empty">{t("Sorgente vuota: campo non valutato. Verifica eventuali fallback su Shopify.","Empty source: not evaluated. Check possible Shopify fallback.")}</div>}
            {focused.result!=="EMPTY_SOURCE"&&focused.result!=="OPTIONAL"&&focused.audit.findings.map(f=><div key={f.code} className="seo-studio-warning">{findingText(f,it)}</div>)}
            {focused.result==="PASS"&&<p className="seo-studio-good">{t("Nessun avviso nei controlli editoriali.","No warnings in editorial checks.")}</p>}
          </div>
          {(focused.audit.field==="TITLE"||focused.audit.field==="DESCRIPTION")&&snippet(focusedGroup.fields.find(r=>r.audit.field==="TITLE")?.translatedValue,focusedGroup.fields.find(r=>r.audit.field==="DESCRIPTION")?.translatedValue)}
          <GscResourcePanel key={focused.gid+activeLocale} it={it} read={read} gid={focused.gid} locale={activeLocale}/>
          {focused.audit.field!=="HANDLE"&&focused.audit.field!=="OTHER"&&<SeoAdvisor key={JSON.stringify([focused.id,focused.sourceValue,focused.translatedValue,focused.status,activeLocale])} row={focused} locale={activeLocale} it={it} read={read} confirm={confirm} onUse={value=>{setDraft({key:focused.key,value,locale:activeLocale,from:focused.id});setTab("lab");}}/>}
          {focused.candidate&&<div className="seo-studio-proposal"><strong>{t("Proposta nel lavoro","Job proposal")} · {itemStates[focused.candidate.status][index]}</strong><p>{focused.candidate.value??"—"}</p><button className="aca-btn" onClick={()=>onReview(focused.candidate!.jobId,focused.candidate!.id,focused.candidate!.status)}>{focused.candidate.status==="PUBLISHED"?t("Apri storico","Open history"):t("Apri in Revisione","Open in Review")} →</button></div>}
          <div className="aca-actions"><button className="aca-btn aca-btn-primary" onClick={()=>openDraft(focused)}>{t("Prova una modifica","Try an edit")}</button><button className="aca-btn" disabled={!isSeoScanResource(focused.resourceType,focused.gid)} onClick={()=>onScan({gid:focused.gid,resourceType:focused.resourceType,locale:activeLocale,title:resourceName(focused)})}>{t("Scansiona questa risorsa","Scan this resource")} →</button>{["PRODUCT","COLLECTION","PAGE","ARTICLE","BLOG"].includes(focused.resourceType)&&<button className="aca-btn" onClick={()=>{setAuditGid(focused.gid);setTab("audit");}}>{t("Audit live","Live audit")} →</button>}</div>
        </div>}
      </div>}
    </>}
    {ready&&tab==="keywords"&&activeLocale&&<SeoKeywordStudio key={activeLocale+":"+JSON.stringify(keywordTarget??null)} locale={activeLocale} initialContext={keywordTarget} it={it} read={read} confirm={confirm} canOpenContent={r=>allGroups.some(g=>g.fields[0]?.gid===r.gid)||isSeoScanResource(r.type,r.gid)} onContent={r=>{if(allGroups.some(g=>g.fields[0]?.gid===r.gid))openAuditContent(r.gid);else if(isSeoScanResource(r.type,r.gid))onScan({gid:r.gid,resourceType:r.type,locale:activeLocale,title:r.title});}}/>}
    {ready&&tab==="audit"&&activeLocale&&<SeoAudit key={activeLocale+":"+auditGid} it={it} locale={activeLocale} resources={auditResources} initialGid={auditGid} read={read} confirm={confirm} onContent={openAuditContent} onScan={onScan}/>}
    {tab==="advisor"&&(activeLocale||snapshot?.sourceLocale)&&<SeoIntelligence key={activeLocale||snapshot?.sourceLocale||"source"} locale={activeLocale||snapshot?.sourceLocale||"it"} sourceLocale={snapshot?.sourceLocale??null} it={it} read={read} confirm={confirm} onSection={setTab} onTarget={r=>{
      if(r.kind==="GSC_CTR"||r.kind==="GSC_POSITION"){setTab("gsc");return;}
      if(r.kind==="AUDIT"){setAuditGid(r.gid);if(r.locale!==activeLocale)setLocale(r.locale);setTab("audit");return;}
      if(r.kind==="KEYWORD_MAPPING"||r.kind==="KEYWORD_COVERAGE"||r.kind==="KEYWORD_OVERLAP"){if(r.locale===snapshot?.sourceLocale){setTab("content");return;}setKeywordTarget({country:r.country,marketId:r.marketId,resourceId:r.resourceId});if(r.locale!==activeLocale)setLocale(r.locale);setTab("keywords");return;}
      if(r.locale===activeLocale&&(r.kind==="METADATA"||r.kind==="METADATA_DUPLICATE")&&allGroups.some(g=>g.fields[0]?.gid===r.gid)){openAuditContent(r.gid);return;}
      if(r.locale!==snapshot?.sourceLocale&&isSeoScanResource(r.resourceType,r.gid))onScan(r);
      else if(r.locale===snapshot?.sourceLocale){if(r.kind==="METADATA"){setDraft({key:r.fieldKey,value:r.source,locale:r.locale,from:""});setTab("lab");}else setTab("content");}
    }}/>}
    {tab==="gsc"&&<GscStudio it={it} read={read} confirm={confirm}/>}
    {tab==="lab"&&!loading&&<div className="aca-13d1-seo-lab"><div className="seo-studio-panel"><div className="seo-studio-panel-heading"><h2>{t("Laboratorio SEO","SEO draft checker")}</h2>{draft&&<button className="aca-btn" onClick={()=>setDraft(null)}>{t("Svuota","Clear")}</button>}</div>
          <p className="seo-help">{t("Prova un testo senza salvare, tradurre con IA o pubblicare. Le correzioni definitive si fanno in Revisione o Shopify.","Try text without saving, AI translation or publishing. Make final edits in Review or Shopify.")}</p>
          {!draft?<button className="aca-btn" onClick={()=>setDraft({key:"meta_title",value:"",locale:activeLocale||"en",from:""})}>{t("Nuovo test","New test")}</button>:<>
            <div className="seo-studio-filters"><label>{t("Campo","Field")}<select style={input} value={seoFieldType(draft.key)} onChange={e=>setDraft({...draft,key:({TITLE:"meta_title",DESCRIPTION:"meta_description",HANDLE:"handle",ALT:"image_alt"} as Record<string,string>)[e.target.value],from:""})}>{Object.entries(fieldNames).filter(([k])=>k!=="OTHER").map(([k,n])=><option key={k} value={k}>{n[index]}</option>)}</select></label><label>{t("Lingua del test","Test language")}<select style={input} value={draft.locale} onChange={e=>setDraft({...draft,locale:e.target.value,from:""})}>{[...new Set([...(knownLocales),draft.locale])].map(l=><option key={l} value={l}>{fmt(l,language)} ({l})</option>)}</select></label></div>
            <textarea style={{...input,minHeight:100,resize:"vertical"}} aria-label={t("Testo SEO proposto","Proposed SEO text")} value={draft.value} placeholder={t("Inserisci il testo da controllare…","Enter text to check…")} onChange={e=>setDraft({...draft,value:e.target.value})}/>
            <div className="seo-studio-meter"><span>{audit?.length??0} {t("caratteri","characters")}</span><strong>{t("Obiettivo indicativo","Suggested range")}: {suggestedRange(seoFieldType(draft.key),it)}</strong></div>
            {audit&&<div className="seo-studio-findings">{audit.findings.length?audit.findings.map(f=><div key={f.code} className="seo-studio-warning">{findingText(f,it)}</div>):<p className="seo-studio-good">{t("Nessun avviso editoriale.","No editorial warnings.")}</p>}</div>}
            {(titleField||descField)&&draft.value.trim()&&<div className="seo-studio-snippet"><small>{t("Anteprima indicativa nei motori di ricerca","Illustrative search result preview")}</small><div className="seo-snippet-title">{titleField?draft.value:(draft.from&&draft.locale===activeLocale?companion("TITLE"):null)||t("Titolo non disponibile","Title unavailable")}</div><p>{descField?draft.value:(draft.from&&draft.locale===activeLocale?companion("DESCRIPTION"):null)||t("Descrizione non disponibile","Description unavailable")}</p></div>}
          </>}
        </div>
{scopeHelp}</div>}
  </section>;
}
const studioCss=`
.aca-seo-studio{display:grid;gap:16px;color:#21374e}
.seo-studio-intro,.seo-studio-panel-heading,.seo-studio-pagination,.seo-studio-meter{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.seo-studio-intro h1,.seo-studio-panel h2,.seo-studio-panel h3{margin:0;color:#153b80}
.seo-studio-intro h1{font-size:23px}.seo-studio-intro p,.seo-help{color:#647487;margin:6px 0;font-size:13px}
.seo-studio-scope{padding:13px 15px;border:1px solid #dbe5ed;background:#f2f7fb;border-radius:12px;display:flex;align-items:center;flex-wrap:wrap;gap:10px;font-size:12px}
.seo-studio-scope span{flex:1;min-width:190px;color:#607185}
.seo-studio-kpis{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:12px}
.seo-studio-kpi{background:white;border:1px solid #e4e6ea;border-radius:12px;padding:14px;text-align:left;color:#203a59;cursor:pointer;display:grid;gap:5px;font:inherit}
.seo-studio-kpi.active{border:2px solid #254b91;background:#eef3fc;padding:13px}.seo-studio-kpi strong{font-size:26px;color:#16418a}.seo-studio-kpi span{font-size:12px;font-weight:650}
.seo-studio-layout{display:grid;grid-template-columns:minmax(0,0.78fr) minmax(0,1.22fr);gap:15px;align-items:start}
.seo-studio-right,.seo-studio-panel{display:grid;gap:14px;min-width:0}
.seo-studio-panel{background:white;border:1px solid #e0e3e7;border-radius:14px;padding:17px}
.seo-studio-panel-heading h2{font-size:17px}.seo-studio-panel-heading span,.seo-studio-panel small{color:#65758a;font-size:11px}
.seo-studio-filters{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;align-items:end}
.seo-studio-filters label{display:grid;gap:5px;font-size:12px;font-weight:650;min-width:0}
.seo-studio-list{display:grid;gap:8px}.seo-studio-row{font:inherit;text-align:left;display:flex;align-items:flex-start;justify-content:space-between;gap:12px;width:100%;border:1px solid #dfe3e9;border-radius:10px;background:white;padding:12px;color:#25364a;cursor:pointer}
.seo-studio-row.selected{border:2px solid #2450a0;background:#f0f5ff;padding:11px}.seo-row-main,.seo-row-meta{display:grid;gap:5px;min-width:0}.seo-row-main strong,.seo-row-main span{overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.seo-row-main span{font-size:12px;color:#536578}.seo-row-meta{text-align:right;justify-items:end;flex:none}
.seo-studio-empty{background:#f4f3ed;color:#647185;border-radius:10px;padding:22px;text-align:center;font-size:13px}
.seo-studio-field-label{font-size:12px;color:#607085;font-weight:650}
.seo-studio-compare{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.seo-studio-compare>div,.seo-studio-proposal{padding:12px;border:1px solid #dfe4ea;border-radius:10px;background:#f7f8fa;min-width:0}
.seo-studio-compare p,.seo-studio-proposal p{white-space:pre-wrap;overflow-wrap:anywhere;max-height:230px;overflow:auto;margin:8px 0 0;font-size:13px}
.seo-studio-proposal p{margin-bottom:10px}.seo-studio-warning{background:#fff5e7;border:1px solid #f1d8b2;border-radius:8px;padding:10px;color:#8b5810;font-size:12px}
.seo-studio-findings{display:grid;gap:7px}.seo-studio-findings p{font-size:12px;margin:0}.seo-studio-good{color:#14785a;background:#edf8f2;padding:10px;border-radius:8px}
.seo-studio-meter{font-size:12px}.seo-studio-snippet{border:1px solid #e2e5e9;padding:14px;border-radius:10px;overflow-wrap:anywhere}.seo-snippet-title{font-size:18px;color:#194391;margin-top:8px}.seo-studio-snippet p{font-size:13px;margin:5px 0;white-space:pre-wrap}
.seo-studio-panel summary{font-weight:750;color:#254778;cursor:pointer}.seo-studio-panel ul{margin:0;padding-left:18px;font-size:12px;line-height:1.55}
@media(max-width:1050px){.seo-studio-layout{grid-template-columns:1fr}}
@media(max-width:620px){.seo-studio-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.seo-studio-filters,.seo-studio-compare{grid-template-columns:1fr}.seo-studio-row{flex-direction:column}.seo-row-meta{justify-items:start;text-align:left}}

.aca-seo-studio button:focus-visible,.aca-seo-studio select:focus-visible,.aca-seo-studio input:focus-visible{outline:2px solid #2556a5;outline-offset:2px}
.aca-13d1-seo-header{padding-bottom:0;background:#fff}
.aca-13d41-seo-header .seo-studio-intro h1{font-size:23px;margin:0;color:#153b80}
.aca-13d41-seo-header .seo-studio-intro p{margin:5px 0 0}
.aca-13d41-seo-source .seo-source-copy{flex:1;min-width:0;line-height:1.55;overflow-wrap:anywhere}
.aca-13d41-seo-source .seo-source-copy strong{font-size:13px}
.aca-13d41-seo-source .seo-source-copy p+p{margin-top:5px}
@media(max-width:620px){.aca-13d41-seo-source .seo-source-copy{flex-basis:100%}}
.seo-studio-intro h2{font-size:23px;margin:0;color:#153b80}.seo-header-actions{display:flex;align-items:end;gap:12px;flex-wrap:wrap}.seo-header-actions label{display:grid;gap:5px;font-size:12px;font-weight:650;min-width:175px}
.seo-nav{display:flex;gap:20px;flex-wrap:wrap;border-top:1px solid #e6e9ed}.seo-nav button{background:none;border:0;border-bottom:3px solid transparent;color:#607185;font:inherit;font-size:13px;font-weight:650;padding:13px 2px 11px;cursor:pointer}.seo-nav button.active{border-color:#19448d;color:#19448d}
.seo-studio-scope{justify-content:space-between}.seo-studio-scope p{margin:4px 0 0;color:#647487}
.aca-13d1-seo-overview,.aca-13d1-seo-lab{display:grid;gap:15px}.seo-studio-kpi{border-top:3px solid #244c93;min-width:0;align-content:start}.seo-studio-kpi:hover,.seo-priority-row:hover,.seo-breakdown-row:hover,.seo-field-button:hover,.seo-studio-row:hover{background:#f0f5ff}.seo-studio-kpi small{color:#647487;font-size:11px;line-height:1.4}.seo-studio-kpi .seo-kpi-link{color:#17458a;margin-top:8px;font-size:11px}.seo-kpi-red{border-top-color:#b85452}.seo-kpi-amber{border-top-color:#dfa54d}.seo-kpi-neutral{border-top-color:#91a5bd}.seo-kpi-green{border-top-color:#2b9676}
.seo-overview-grid{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:15px;align-items:start}.seo-overview-grid h2{font-size:17px}
.seo-segment-legend{display:flex;flex-wrap:wrap;gap:10px;font-size:11px;color:#536578}.seo-segment-legend span{display:inline-flex;align-items:center;gap:5px}.seo-segment-legend i{width:9px;height:9px;border-radius:3px}.seo-dot-red{background:#c96c6a}.seo-dot-amber{background:#e5ad5c}.seo-dot-neutral{background:#a7b9d1}.seo-dot-green{background:#4b9d82}.seo-dot-empty{background:#d9d8d0}
.seo-breakdown-row,.seo-priority-row,.seo-field-button{font:inherit;text-align:left;color:#25364a;border:1px solid #e0e4ea;background:#fff;border-radius:10px;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:10px;padding:12px;cursor:pointer;width:100%}.seo-breakdown-row{grid-template-columns:minmax(105px,1fr) minmax(50px,1fr) auto}.seo-breakdown-row div:first-child,.seo-priority-row div,.seo-field-button div{display:grid;gap:4px;min-width:0;overflow-wrap:anywhere}.seo-priority-row{grid-template-columns:minmax(0,1fr) auto auto}.seo-priority-row b{font-size:20px;color:#19448d}.seo-segments{height:9px;display:flex;gap:1px;overflow:hidden;border-radius:6px;background:#eeeee9}.seo-segments i{min-width:0}
.seo-content-filters{grid-template-columns:repeat(3,minmax(0,1fr)) minmax(0,1.5fr) auto}.seo-chip{display:inline-flex;border-radius:20px;padding:4px 8px;font-size:11px;font-weight:650;white-space:normal;line-height:1.3;background:#eeedf0;color:#596579}.seo-chip-missing,.seo-chip-error{background:#fcebea;color:#9e3f3b}.seo-chip-outdated,.seo-chip-review{background:#fff1df;color:#945b14}.seo-chip-pass{background:#e9f6ef;color:#187555}.seo-chip-optional{background:#edf1f8;color:#425b78}.seo-resource-tags{display:flex;flex-wrap:wrap;gap:4px}.seo-resource-tags span{background:#f2f3ef;border-radius:5px;padding:3px 6px;font-size:10px}.seo-fields{display:grid;gap:6px}.seo-fields>strong{font-size:12px;color:#5a6d82}.seo-field-button.active{border-color:#2c579d;background:#edf3ff}.seo-field-button strong{font-size:12px}.seo-field-button small{overflow-wrap:anywhere}.aca-13d1-seo-detail h3{font-size:16px}.aca-13d1-seo-lab textarea{box-sizing:border-box}.aca-seo-studio input,.aca-seo-studio select{box-sizing:border-box}
@media(max-width:1300px){.seo-studio-kpis{grid-template-columns:repeat(3,minmax(0,1fr))}.seo-content-filters{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:1050px){.seo-overview-grid{grid-template-columns:1fr}}
@media(max-width:620px){.seo-studio-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.seo-content-filters{grid-template-columns:1fr}.seo-breakdown-row{grid-template-columns:minmax(0,1fr) minmax(0,1fr) auto}.seo-header-actions{width:100%}.seo-header-actions label{flex:1;min-width:0}}
`;
