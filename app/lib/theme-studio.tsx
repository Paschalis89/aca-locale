import {ContentIdentity} from "./content-preview";
import {MAX_THEME_EVIDENCE,validThemeSignatures,reconcileThemeCoverage,type CoverageEvidence} from "./theme-coverage-evidence";
import {ScanLoading} from "./scan-loading";
import { useEffect, useRef, useState } from "react";
import { THEME_CATEGORIES, emptyCounts, themeResourceName, type Counts, type StudioField, type ThemeCategory } from "./theme-studio-domain";
import {FieldComparison} from "./field-inspector";
import {THEME_SELECTION_LIMIT,eligibleThemeField,themeTextTotal,themeCoverage,themeFieldPresentation,themeGroupName,filterThemeFields,groupThemeFields,themeSelection,themePlaceholderNames} from "./theme-workspace-domain";
import "./theme-studio.css";

type Theme = {id:string;name:string;role:string};
type Locale = {locale:string;name?:string;primary?:boolean;published?:boolean};
type Resource = {resourceId:string;category:ThemeCategory;counts:Counts;draft:{id:string;status:string;archived:boolean}|null;fields?:StudioField[]};
type Page = {signatures?:string[]|null;resources:Resource[];nextCursor:string|null;unknown:number;otherThemes:number;scanned:number;category?:ThemeCategory;themeId:string;locale:string};
type CategoryReport = {type:ThemeCategory;complete:boolean;unknown:number;otherThemes:number;scanned:number;pages:number;error?:string};
type Read = (url:string,options?:RequestInit,debug?:boolean)=>Promise<any>;
type Props = {active:boolean;language:"it"|"en";themes:Theme[];locales:Locale[];read:Read;inventoryBusy:boolean;inventoryError:string|null;onReload:()=>void;onOpenDraft:(id:string,key?:string)=>void};
type ScopeSnapshot={scannedAt?:string;rows:Resource[];report:{categories:CategoryReport[];parentFields:number|null;coverageEvidence?:CoverageEvidence|null};category:ThemeCategory|"ALL";filter:string;page:number;selected:string;search:string};
const MAX_PAGES_PER_CATEGORY=40;
const PAGE_SIZE=12;
function sum(rows:Resource[]):Counts {
  return rows.reduce((acc,r)=>{for(const key of Object.keys(acc) as (keyof Counts)[])acc[key]+=r.counts[key];return acc;},emptyCounts());
}

export function ThemeTranslationStudio(props:Props) {
  const {language,themes,locales}=props;
  const it=language==="it";
  const cache=useRef(new Map<string,ScopeSnapshot>());
  const [pickedTheme,setTheme]=useState("");
  const [pickedLocale,setLocale]=useState("");
  const [restored,setRestored]=useState(false);
  const [restoreError,setRestoreError]=useState(false);
  useEffect(()=>{
    if(!props.active)return;
    setRestored(false);setRestoreError(false);
    let cancelled=false;
    void props.read("/api/shopify/scan-snapshot?kind=THEME",{},false).then(data=>{
      if(cancelled)return;
      const snap=data?.snapshot;if(!snap)return;
      cache.current.set(snap.themeId+"|"+snap.locale,{rows:snap.rows,report:snap.report,scannedAt:snap.scannedAt,category:"ALL",filter:"ALL",page:0,selected:"",search:""});
      setTheme(snap.themeId);setLocale(snap.locale);
    }).catch(()=>{if(!cancelled)setRestoreError(true)}).finally(()=>{if(!cancelled)setRestored(true)});
    return ()=>{cancelled=true};
  },[props.active]);
  const availableLocales=locales.filter(l=>!l.primary&&l.locale!=="it");
  const theme=themes.find(t=>t.id===pickedTheme)??(!pickedTheme?themes.find(t=>t.role==="MAIN"):undefined);
  const locale=availableLocales.find(l=>l.locale===pickedLocale)?.locale??(!pickedLocale?(availableLocales.find(l=>l.locale==="en")??availableLocales[0])?.locale:"")??"";
  return <section className="aca-ts">
    <div className="aca-ts-card aca-ts-scan-config">
      <header className="aca-ts-head"><div><h2>{it?"Traduzioni del tema":"Theme translations"}</h2><p>{it?"Controlla testi, sezioni e messaggi del tuo tema.":"Check theme text, sections and messages."}</p></div><button type="button" className="aca-btn" disabled={props.inventoryBusy} onClick={props.onReload}>{it?"Aggiorna temi e lingue":"Refresh themes and languages"}</button></header>
      {props.inventoryError&&<div role="alert" className="aca-ts-note warning">{props.inventoryError}</div>}
      <div className="aca-ts-controls">
        <label>{it?"Tema Shopify":"Shopify theme"}<select disabled={!restored} value={theme?.id??""} onChange={e=>setTheme(e.target.value)}><option value="">{it?"Seleziona un tema":"Select a theme"}</option>{themes.map(t=><option key={t.id} value={t.id}>{t.name} · {t.role==="MAIN"?(it?"Pubblicato":"Live"):t.role}</option>)}</select></label>
        <label>{it?"Lingua di destinazione":"Target language"}<select disabled={!restored} value={locale} onChange={e=>setLocale(e.target.value)}><option value="">{it?"Seleziona una lingua":"Select a language"}</option>{availableLocales.map(l=><option key={l.locale} value={l.locale}>{l.name??l.locale} ({l.locale}){l.published===false?(it?" · Non pubblicata":" · Unpublished"):""}</option>)}</select></label>
      </div>
      {theme&&theme.role!=="MAIN"&&<div className="aca-ts-note warning">{it?"Stai lavorando su un tema non attivo. Le traduzioni riguarderanno questo tema, non quello pubblicato.":"You selected a non-live theme. Translations will target this theme, not the live one."}</div>}
      {restoreError&&<div className="aca-ts-note warning">{it?"Storico scansioni non disponibile. Puoi continuare con una scansione manuale.":"Scan history unavailable. You can continue with a manual scan."}</div>}
      {!restored?<ScanLoading it={it} title={it?"Caricamento ultima scansione…":"Loading latest scan…"} detail={it?"Recupero dei risultati salvati.":"Retrieving saved results."}/>:theme&&locale&&!props.inventoryError?<Scope key={theme.id+"|"+locale} {...props} theme={theme} locale={locale} initial={cache.current.get(theme.id+"|"+locale)} remember={snapshot=>{
        const key=theme.id+"|"+locale;
        cache.current.delete(key);cache.current.set(key,snapshot);
        if(cache.current.size>6)cache.current.delete(cache.current.keys().next().value!);
      }}/>:<div className="aca-ts-note" role="status">{it?"Seleziona un tema e una lingua disponibile in Shopify per iniziare.":"Select a theme and a locale available in Shopify to begin."}</div>}
    </div>
  </section>;
}

function Scope({language,theme,locale,read,onOpenDraft,initial,remember}:Props&{theme:Theme;locale:string;initial?:ScopeSnapshot;remember:(s:ScopeSnapshot)=>void}) {
  const it=language==="it";
  const [rows,setRows]=useState<Resource[]>(initial?.rows??[]);
  const [report,setReport]=useState<{categories:CategoryReport[];parentFields:number|null;coverageEvidence?:CoverageEvidence|null}|null>(initial?.report??null);
  const [scanProgress,setScanProgress]=useState("");
  const [scannedAt,setScannedAt]=useState(initial?.scannedAt);
  const [snapshotError,setSnapshotError]=useState(false);
  const scanController=useRef<AbortController|null>(null);
  useEffect(()=>()=>scanController.current?.abort(),[]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [category,setCategory]=useState<ThemeCategory|"ALL">(initial?.category??"ALL");
  const [filter,setFilter]=useState(initial?.filter??"ALL");
  const [page,setPage]=useState(initial?.page??0);
  const [selected,setSelected]=useState(initial?.selected??"");
  const [search,setSearch]=useState(initial?.search??"");
  const rememberRef=useRef(remember);rememberRef.current=remember;
  useEffect(()=>{if(report&&!busy)rememberRef.current({report,rows,category,filter,page,selected,search,scannedAt});},[report,rows,category,filter,page,selected,search,busy,scannedAt]);
  const url=(extra:Record<string,string>={})=>"/api/shopify/theme-studio?"+new URLSearchParams({themeId:theme.id,locale,...extra});
  async function scan() {
    if(scanController.current)return;
    const controller=new AbortController();scanController.current=controller;
    const signal=controller.signal;
    setBusy(true);setError("");setSnapshotError(false);setSelected("");setPage(0);
    const resources=new Map<string,Resource>();
    const reports:CategoryReport[]=[];
    const signatures=new Set<string>();let evidenceComplete=true;let signatureCount=0;
    try {
      for(const [index,c] of THEME_CATEGORIES.entries()){
        const state:CategoryReport={type:c.type,complete:false,unknown:0,otherThemes:0,scanned:0,pages:0};
        const seen=new Set<string>();let next:string|null=null;
        setScanProgress((index+1)+"/"+THEME_CATEGORIES.length+" · "+(it?c.it:c.en));
        try{
          for(let i=0;i<MAX_PAGES_PER_CATEGORY;i++){
            const result:Page=await read(url({category:c.type,evidence:"1",...(next?{after:next}:{})}),{signal},false);
            if(signal.aborted)return;
            if(result.themeId!==theme.id||result.locale!==locale||result.category!==c.type||!Array.isArray(result.resources)||
              !Number.isInteger(result.unknown)||!Number.isInteger(result.otherThemes)||!Number.isInteger(result.scanned)||
              (result.nextCursor!==null&&typeof result.nextCursor!=="string"))throw new Error(it?"Risposta non valida":"Invalid response");
            // Validate the entire page before adding any of its rows.
            const ids=new Set<string>();
            for(const row of result.resources){
              if(row.category!==c.type||ids.has(row.resourceId)||resources.has(row.resourceId))throw new Error(it?"Risorsa duplicata o categoria inattesa":"Duplicate or unexpected resource");
              ids.add(row.resourceId);
            }
            for(const row of result.resources)resources.set(row.resourceId,row);
            const expected=themeTextTotal(sum(result.resources));
            if(!validThemeSignatures(result.signatures,expected)||signatureCount+expected>MAX_THEME_EVIDENCE)evidenceComplete=false;
            else if(evidenceComplete){signatureCount+=expected;for(const signature of result.signatures)signatures.add(signature);}
            state.pages++;state.unknown+=result.unknown;state.otherThemes+=result.otherThemes;state.scanned+=result.scanned;
            next=result.nextCursor;
            // Keep the previous scan visible until the new report is usable.
            if(!next){state.complete=true;break;}
            if(seen.has(next))throw new Error(it?"Cursore Shopify ripetuto":"Repeated Shopify cursor");
            seen.add(next);
          }
          if(!state.complete)state.error=it?"Limite di pagine raggiunto":"Page limit reached";
        }catch(e){if(signal.aborted)return;state.error=e instanceof Error?e.message:String(e);}
        reports.push(state);
      }
      let parentFields:number|null=null;
      let coverageEvidence:CoverageEvidence|null=null;
      setScanProgress(it?"Diagnostica del tema":"Theme diagnostics");
      try{
        const data=await read(url({diagnostic:"parent",evidence:"1"}),{signal},false);
        if(data.themeId===theme.id&&data.locale===locale&&Number.isInteger(data.parentFields)&&data.parentFields>=0){
          parentFields=data.parentFields;
          coverageEvidence=reconcileThemeCoverage(data,signatures,evidenceComplete&&reports.length===THEME_CATEGORIES.length&&reports.every(c=>c.complete&&c.unknown===0));
        }
      }catch{ /* Parent diagnostics cannot invalidate the selected category catalog. */ }
      if(!signal.aborted){
        if(!reports.some(c=>c.pages>0))throw new Error(it?"Scansione non riuscita. L’ultima rilevazione resta disponibile.":"Scan failed. The last scan remains available.");
        const nextReport={categories:reports,parentFields,coverageEvidence};
        const nextRows=[...resources.values()];
        let at=new Date().toISOString();
        // Keep a useful previous scan if every category fails; persist partial, clearly labelled reports otherwise.
        try{
          const saved=await read("/api/shopify/scan-snapshot",{method:"POST",body:JSON.stringify({kind:"THEME",snapshot:{themeId:theme.id,locale,rows:nextRows,report:nextReport}})},false);
          at=saved.scannedAt;
        }catch{if(!signal.aborted)setSnapshotError(true);}
        if(!signal.aborted){setRows(nextRows);setReport(nextReport);setScannedAt(at);}
      }
    }catch(e){if(!signal.aborted)setError(e instanceof Error?e.message:String(e));}
    finally{if(scanController.current===controller){scanController.current=null;if(!signal.aborted)setBusy(false);}}
  }
  const totals=sum(rows);
  const denominator=totals.translated+totals.missing+totals.outdated;
  const complete=!!report&&report.categories.every(c=>c.complete&&c.unknown===0);
  const verified=!!report&&complete&&rows.length>0;
  const kpiValue=(v:number)=>rows.length||verified?v:"—";
  const list=rows.filter(r=>(category==="ALL"||r.category===category)&&
    (filter==="ALL"||filter==="AVAILABLE"&&r.counts.available>0||filter==="ASSIGNED"&&(r.counts.assigned>0||!!r.draft)||filter==="EXCLUDED"&&r.counts.excluded>0||filter==="TRANSLATED"&&r.counts.translated>0)&&
    (!search.trim()||[r.resourceId,themeResourceName(r.resourceId,it)].join(" ").toLowerCase().includes(search.trim().toLowerCase())));
  const categoryRows=rows.filter(r=>category==="ALL"||r.category===category);
  const categoryCounts=sum(categoryRows);
  const categoryVerified=category==="ALL"?verified:!!report?.categories.some(c=>c.type===category&&c.complete&&c.unknown===0);
  const categoryCoverage=categoryVerified?themeCoverage(categoryCounts):null;
  const currentPage=Math.min(page,Math.max(0,Math.ceil(list.length/PAGE_SIZE)-1));
  function updateResource(data:Resource){
    const {fields:_,...summary}=data;
    setRows(old=>old.map(r=>r.resourceId===summary.resourceId?summary:r));
  }
  return <>
    <div className="aca-ts-scan-results">
      <header className="aca-ts-head aca-ts-scan-action"><div><div className="aca-ts-theme-context"><span className="aca-ts-theme-state" data-live={theme.role==="MAIN"}>{theme.role==="MAIN"?(it?"Tema pubblicato":"Live theme"):(it?"Tema non pubblicato":"Unpublished theme")}</span><strong>IT → {locale.toUpperCase()}</strong></div><p>{it?"La scansione legge Shopify e le bozze esistenti. Non traduce e non pubblica.":"Scanning reads Shopify and existing drafts. It does not translate or publish."}</p></div><button className="aca-btn aca-btn-primary" type="button" disabled={busy} onClick={()=>void scan()}>{busy?(it?"Scansione in corso…":"Scanning…"):report?(it?"Aggiorna scansione":"Refresh scan"):(it?"Scansiona tema":"Scan theme")}</button></header>
      {error&&<div role="alert" className="aca-ts-note warning">{error}</div>}
      {snapshotError&&<div className="aca-ts-note warning">{it?"Risultato disponibile, ma non salvato nello storico.":"Result available, but not saved in history."}</div>}
      {report&&scannedAt&&<div className="aca-ts-note aca-scan-snapshot-note"><strong>{it?"Ultima scansione":"Latest scan"}: {new Date(scannedAt).toLocaleString(it?"it-IT":"en-GB")}</strong><p>{it?"Risultati della rilevazione salvata. Aprendo una risorsa, i campi vengono riletti da Shopify.":"Saved scan results. Opening a resource reloads its fields from Shopify."}</p></div>}
      {busy&&<ScanLoading it={it} title={it?"Scansione tema in corso…":"Scanning theme…"} detail={scanProgress}/>}
      {!report&&<section className="aca-ts-before-scan" aria-label={it?"Contenuti del tema":"Theme content"}>
        <header className="aca-ts-head"><h3>{it?"Contenuti del tema":"Theme content"}</h3><span role="status">{busy?(it?"Analisi in corso":"Analyzing"):(it?"Non ancora analizzato":"Not analyzed yet")}</span></header>
        <div className="aca-ts-categories aca-ts-category-preview">{THEME_CATEGORIES.map(c=><div key={c.type} className="aca-ts-category-info"><div className="aca-ts-category-top"><span className="aca-ts-symbol">{c.icon}</span><span>{it?c.it:c.en}</span></div><small>{it?c.descIt:c.descEn}</small></div>)}</div>
      </section>}
      {report&&<>
        {!verified&&<div role="alert" className="aca-ts-note warning"><strong>{it?"Copertura del tema da verificare":"Theme coverage needs verification"}</strong><p>{!rows.length?(it?"Nessuna risorsa riconosciuta nelle categorie lette. Non significa che il tema non abbia testi da tradurre.":"No recognized resources in the categories read. This does not mean the theme has no text to translate."):(it?"Alcune categorie sono incomplete o contengono identificativi non riconosciuti. I valori sono parziali.":"Some categories are incomplete or contain unrecognized IDs. Counts are partial.")}</p></div>}
        <div className="aca-ts-kpis">{[[it?"Risorse rilevate":"Detected resources",kpiValue(rows.length)],[it?"Testi tradotti":"Translated texts",kpiValue(totals.translated)],[it?"Da tradurre ora":"Available now",kpiValue(totals.available)],[it?"Mancanti già assegnati":"Untranslated & assigned",kpiValue(totals.assigned)],[it?"Esclusi":"Excluded",kpiValue(totals.excluded)]].map(([label,n])=><div key={label}><span>{label}</span><strong>{n}</strong></div>)}</div>
        {totals.blocked>0&&<div className="aca-ts-note warning">{totals.blocked} {it?"campi nuovi temporaneamente non disponibili: bozza archiviata, in elaborazione o limite raggiunto.":"new fields temporarily unavailable: archived, busy or draft limit reached."}</div>}
        <div className="aca-ts-cover"><span>{it?"Copertura dei testi riconosciuti":"Recognized text coverage"}{verified&&denominator>0?" · "+totals.translated+"/"+denominator:""}</span><strong>{verified&&denominator?(Math.round(totals.translated*1000/denominator)/10).toLocaleString(it?"it-IT":"en-US")+"%":"—"}</strong></div>{verified&&denominator>0&&<progress max={denominator} value={totals.translated}/>}
        {report.coverageEvidence?.state==="complete"&&!!report.coverageEvidence.unmatched&&<p className="aca-ts-note warning">{report.coverageEvidence.unmatched} {it?"campi testuali diretti senza corrispondenza esatta nelle categorie. Sono fuori dal flusso operativo; verifica in Impostazioni → Diagnostica sviluppatore.":"direct text fields without an exact category match. They are outside the workflow; check Settings → Developer diagnostics."}</p>}
        {report.coverageEvidence?.state!=="complete"&&<p className="aca-ts-note">{it?"Copertura limitata alle sei categorie. Il confronto con i campi diretti non è verificato.":"Coverage is limited to the six categories. Comparison with direct fields is unverified."}</p>}
        <details className="aca-ts-diagnostics"><summary>{it?"Diagnostica della scansione":"Scan diagnostics"}</summary>
          <p>{it?"Campi diretti del parent (possono sovrapporsi ai testi delle categorie; non sommati ai conteggi):":"Direct parent fields (may overlap category text; not added to totals):"} {report.parentFields??"—"}</p>
          {report.coverageEvidence&&<p>{it?"Campi diretti testuali confrontabili":"Comparable direct text fields"}: {report.coverageEvidence.eligible} · {it?"Esclusi":"Excluded"}: {report.coverageEvidence.excluded} · {it?"Corrispondenze esatte (chiave, tipo, lingua e testo sorgente)":"Exact matches (key, type, locale and source text)"}: {report.coverageEvidence.matched??"—"} · {it?"Senza corrispondenza":"Unmatched"}: {report.coverageEvidence.unmatched??"—"}. {it?"Non è una prova di identità delle risorse Shopify; i conteggi restano separati.":"This is not proof of Shopify resource identity; counts remain separate."}</p>}
          {report.categories.map(c=><p key={c.type}><strong>{THEME_CATEGORIES.find(d=>d.type===c.type)?.[it?"it":"en"]}</strong> · {c.pages} {it?"pagine":"pages"} · {c.otherThemes} {it?"risorse di altri temi ignorate":"other-theme resources ignored"} · {c.unknown} {it?"ID non riconosciuti":"unrecognized IDs"} · {c.complete?(it?"Letta":"Read"):(c.error??(it?"Incompleta":"Incomplete"))}</p>)}
        </details>
      </>}
    </div>
    {report&&!busy&&<div className="aca-ts-workspace">
      <section className="aca-ts-category-panel"><header className="aca-ts-head"><div><h3>{it?"Categorie del tema":"Theme categories"}</h3><small>{rows.length} {it?"risorse rilevate":"resources found"}</small></div><button type="button" aria-pressed={category==="ALL"} className="aca-btn aca-ts-all-categories" onClick={()=>{setCategory("ALL");setPage(0);setSelected("")}}>{it?"Tutte le categorie":"All categories"}</button></header>
        <div className="aca-ts-categories">
          {THEME_CATEGORIES.map(c=>{const group=rows.filter(r=>r.category===c.type);const n=sum(group);const result=report.categories.find(r=>r.type===c.type);const ok=!!result?.complete&&!result.unknown;return <button key={c.type} type="button" aria-pressed={category===c.type} className={category===c.type?"active":""} onClick={()=>{setCategory(c.type);setPage(0);setSelected("")}}><div className="aca-ts-category-top"><span className="aca-ts-symbol">{c.icon}</span><span>{it?c.it:c.en}</span></div><small>{it?c.descIt:c.descEn}</small><div className="aca-ts-category-metrics"><b>{ok||group.length?n.available:"—"} {it?"disponibili":"available"}</b><span>{ok||group.length?group.length:"—"} {it?"risorse":"resources"}</span><span>{ok?(it?"Categoria letta":"Category read"):(it?"Da verificare":"Needs verification")}</span></div></button>})}
        </div>
      </section>
      <section className="aca-ts-content-panel"><header className="aca-ts-head"><h3>{category==="ALL"?(it?"Contenuti del tema":"Theme content"):THEME_CATEGORIES.find(c=>c.type===category)?.[it?"it":"en"]}</h3><span>{list.length} {it?"risorse rilevate":"resources found"}</span></header>
        <div className="aca-ts-category-summary">
          <div><small>{it?"Testi tradotti":"Translated texts"}</small><strong>{categoryVerified||categoryRows.length?categoryCounts.translated:"—"}</strong></div>
          <div><small>{it?"Da tradurre ora":"Available now"}</small><strong>{categoryVerified||categoryRows.length?categoryCounts.available:"—"}</strong></div>
          <div><small>{it?"Mancanti già assegnati":"Untranslated & assigned"}</small><strong>{categoryVerified||categoryRows.length?categoryCounts.assigned:"—"}</strong></div>
          <div><small>{it?"Copertura":"Coverage"}</small><strong>{categoryCoverage===null?"—":categoryCoverage.toLocaleString(it?"it-IT":"en-US")+"%"}</strong>{categoryCoverage!==null&&<progress value={categoryCounts.translated} max={themeTextTotal(categoryCounts)}/>}</div>
        </div>
        <div className="aca-ts-controls"><input aria-label={it?"Cerca contenuto":"Search content"} placeholder={it?"Cerca pagina, sezione…":"Search page, section…"} value={search} onChange={e=>{setSearch(e.target.value);setPage(0);setSelected("")}}/><select aria-label={it?"Filtra campi":"Filter fields"} value={filter} onChange={e=>{setFilter(e.target.value);setPage(0);setSelected("")}}>{[["ALL","Tutti","All"],["AVAILABLE","Da tradurre","Available"],["ASSIGNED","Con lavoro ACA","With ACA job"],["TRANSLATED","Tradotti","Translated"],["EXCLUDED","Esclusi","Excluded"]].map(([v,a,b])=><option key={v} value={v}>{it?a:b}</option>)}</select></div>
        <div className="aca-ts-list">{list.slice(currentPage*PAGE_SIZE,(currentPage+1)*PAGE_SIZE).map(r=>{
          const total=themeTextTotal(r.counts);const expanded=selected===r.resourceId;
          const state=r.counts.available>0?[it?"Da tradurre":"Available","orange"]:r.counts.assigned>0?[it?"Già assegnato":"Assigned","blue"]:r.counts.blocked>0?[it?"Da verificare":"Needs verification","orange"]:total>0&&r.counts.translated===total?[it?"Completato":"Complete","green"]:[it?"Nessun testo traducibile":"No translatable text","neutral"];
          return <article key={r.resourceId} className="aca-ts-resource-row" data-expanded={expanded}>
            <div className="aca-ts-resource-main">
              <div className="aca-ts-resource-info"><ContentIdentity gid={r.resourceId} it={it}><strong>{themeResourceName(r.resourceId,it)}</strong><small>{r.counts.translated}/{total} {it?"testi tradotti":"texts translated"} · {r.counts.available} {it?"disponibili":"available"} · {r.counts.assigned} {it?"mancanti assegnati":"untranslated assigned"} · {r.counts.excluded} {it?"esclusi":"excluded"}{r.counts.blocked>0?" · "+r.counts.blocked+" "+(it?"bloccati":"blocked"):""}</small>{total>0&&<progress aria-label={it?"Copertura della risorsa":"Resource coverage"} value={r.counts.translated} max={total}/>}</ContentIdentity></div>
              <div className="aca-ts-resource-actions"><span className="aca-ts-badge" data-tone={state[1]}>{state[0]}</span><button type="button" className="aca-btn" aria-expanded={expanded} onClick={()=>setSelected(expanded?"":r.resourceId)}>{expanded?(it?"Chiudi dettagli":"Hide details"):(it?"Dettagli traduzioni":"Translation details")} <span className="aca-ts-chevron" aria-hidden="true"/></button>{r.draft&&<button type="button" className="aca-btn" onClick={()=>onOpenDraft(r.draft!.id)}>{it?"Apri lavoro →":"Open job →"}</button>}</div>
            </div>
            {expanded&&<div className="aca-ts-detail"><Detail key={r.resourceId} row={r} it={it} themeId={theme.id} locale={locale} read={read} onOpenDraft={onOpenDraft} onResource={updateResource} url={url({resourceId:r.resourceId})}/></div>}
          </article>;
        })}</div>
        {!list.length&&<p>{categoryVerified?(it?"Nessun contenuto nei filtri.":"No content matches the filters."):(it?"Nessun contenuto rilevato nei filtri. Controlla la diagnostica prima di concludere che non ci siano testi da tradurre.":"No content found in these filters. Check diagnostics before concluding no text needs translation.")}</p>}
        {list.length>PAGE_SIZE&&<div className="aca-ts-pagination"><button type="button" className="aca-btn" disabled={currentPage===0} onClick={()=>{setPage(currentPage-1);setSelected("")}}>{it?"Precedente":"Previous"}</button><span>{currentPage+1}/{Math.max(1,Math.ceil(list.length/PAGE_SIZE))}</span><button type="button" className="aca-btn" disabled={(currentPage+1)*PAGE_SIZE>=list.length} onClick={()=>{setPage(currentPage+1);setSelected("")}}>{it?"Successiva":"Next"}</button></div>}
      </section>
    </div>}
  </>;
}

const fieldLabels:Record<string,[string,string]>={MISSING:["Da tradurre","Missing"],OUTDATED:["Da aggiornare","Outdated"],TRANSLATED:["Tradotto","Translated"],EXCLUDED:["Escluso","Excluded"],PENDING:["In attesa","Pending"],NEEDS_REVIEW:["Da revisionare","Review needed"],APPROVED:["Approvato","Approved"],PUBLISHED:["Pubblicato","Published"],FAILED:["Errore","Failed"],VALIDATION_FAILED:["Validazione fallita","Validation failed"],REJECTED:["Rifiutato","Rejected"],DISCARDED:["Scartato","Discarded"]};
const reasons:Record<string,[string,string]>={URI:["URL","URL"],TYPE:["Tipo tecnico","Technical type"],EMPTY:["Sorgente vuota","Empty source"],SOURCE_LOCALE:["Sorgente non italiana","Non-Italian source"],LIMIT:["Limite o digest","Limit or digest"],TECHNICAL:["Contenuto tecnico","Technical content"],AMBIGUOUS:["Traduzioni ambigue","Ambiguous translations"]};
function fieldLabel(value:string,it:boolean){return fieldLabels[value]?.[it?0:1]??value;}
function Detail({row,it,themeId,locale,read,onOpenDraft,onResource,url}:{row:Resource;it:boolean;themeId:string;locale:string;read:Read;onOpenDraft:(id:string,key?:string)=>void;onResource:(data:Resource)=>void;url:string}) {
  const [live,setLive]=useState<Resource|null>(null);
  const [readAt,setReadAt]=useState("");
  const [busy,setBusy]=useState(false);
  const [creating,setCreating]=useState(false);
  const [error,setError]=useState("");
  const [picked,setPicked]=useState<string[]>([]);
  const [status,setStatus]=useState("AVAILABLE");
  const [group,setGroup]=useState("ALL");
  const [search,setSearch]=useState("");
  const [page,setPage]=useState(0);
  const [expanded,setExpanded]=useState<string|null>(null);
  const mounted=useRef(false);
  const lock=useRef(false);
  const active=useRef<AbortController|null>(null);
  const callbacks=useRef({read,onOpenDraft,onResource});callbacks.current={read,onOpenDraft,onResource};
  async function load(){
    if(lock.current)return;
    const controller=new AbortController();active.current=controller;lock.current=true;
    setBusy(true);setError("");setPicked([]);setLive(null);setPage(0);setExpanded(null);
    try{
      const result:Page=await callbacks.current.read(url,{signal:controller.signal},false);
      const data=result.resources?.length===1?result.resources[0]:null;
      if(result.themeId!==themeId||result.locale!==locale||!data||data.resourceId!==row.resourceId||data.category!==row.category||!Array.isArray(data.fields)||new Set(data.fields.map(f=>f.key)).size!==data.fields.length)throw new Error(it?"Campi non disponibili o identità inattesa":"Fields unavailable or unexpected identity");
      if(controller.signal.aborted||!mounted.current)return;
      setReadAt(new Date().toISOString());setLive(data);callbacks.current.onResource(data);
    }catch(e){if(!controller.signal.aborted&&mounted.current)setError(e instanceof Error?e.message:String(e));}
    finally{if(active.current===controller){active.current=null;lock.current=false;if(mounted.current)setBusy(false);}}
  }
  useEffect(()=>{mounted.current=true;void load();return()=>{mounted.current=false;active.current?.abort();active.current=null;lock.current=false;};},[url]);
  const fields=live?.fields??[];
  const groups=groupThemeFields(fields);
  const filtered=filterThemeFields(fields,status,group,search,it);
  const filteredGroups=groupThemeFields(filtered);
  const list=filteredGroups.flatMap(([,items])=>items);
  const groupCounts=new Map(filteredGroups.map(([id,items])=>[id,items.length]));
  const currentPage=Math.min(page,Math.max(0,Math.ceil(list.length/PAGE_SIZE)-1));
  const visible=groupThemeFields(list.slice(currentPage*PAGE_SIZE,(currentPage+1)*PAGE_SIZE));
  const selectable=filtered.filter(eligibleThemeField);
  const selectableRemaining=selectable.filter(f=>!picked.includes(f.key)).length;
  const filteredKeys=new Set(filtered.map(f=>f.key));
  const hiddenCount=picked.filter(k=>!filteredKeys.has(k)).length;
  const draft=live?live.draft:row.draft;
  const archived=!!draft?.archived;
  const locked=!!draft&&!["DRAFT","PARTIAL_REVIEW","NEEDS_REVIEW","APPROVED","PUBLISHED"].includes(draft.status);
  const disabled=busy||archived||locked;
  async function create(){
    if(lock.current||disabled||!picked.length||!live||error)return;
    const keys=themeSelection([],fields,picked,true);
    if(keys.length!==picked.length)return;
    lock.current=true;setBusy(true);setCreating(true);setError("");
    let refresh=false;
    try{
      const created=await callbacks.current.read("/api/shopify/theme-drafts",{method:"POST",body:JSON.stringify({resourceId:row.resourceId,themeId:themeId.split("/").pop(),locale,keys})});
      if(typeof created.id!=="string"||created.resourceGid!==row.resourceId||created.themeId!==themeId.split("/").pop()||created.targetLocale!==locale||!Array.isArray(created.selectedFields)||keys.some(k=>!created.selectedFields.some((f:{key:string})=>f.key===k)))throw new Error(it?"Lavoro non confermato. Aggiorna i campi prima di riprovare.":"Job not confirmed. Refresh fields before retrying.");
      if(mounted.current){setPicked([]);setLive(null);refresh=true;callbacks.current.onOpenDraft(created.id,keys.length===1?keys[0]:undefined);}
    }catch(e){if(mounted.current){setError(e instanceof Error?e.message:String(e));setPicked([]);setLive(null);}}
    finally{lock.current=false;if(mounted.current){setBusy(false);setCreating(false);if(refresh)void load();}}
  }
  return <>
    <header className="aca-ts-head"><div><h3>{it?"Dettagli delle traduzioni":"Translation details"}</h3><p>{themeResourceName(row.resourceId,it)} · IT → {locale.toUpperCase()}</p></div><button className="aca-btn" type="button" disabled={busy} onClick={()=>void load()}>{live?(it?"Aggiorna campi":"Refresh fields"):(it?"Carica campi":"Load fields")}</button></header>
    {archived&&<div className="aca-ts-note warning">{it?"Lavoro archiviato: ripristinalo in Lavori per aggiungere campi.":"Archived job: restore it in Jobs to add fields."}</div>}
    {locked&&<div className="aca-ts-note warning">{it?"Lavoro non disponibile per aggiungere campi. Controlla lo stato in Lavori e aggiorna.":"This job is unavailable for new fields. Check its status in Jobs and refresh."}</div>}
    {busy&&<ScanLoading it={it} title={creating?(it?"Preparazione del lavoro…":"Preparing job…"):(it?"Caricamento dei testi…":"Loading texts…")}/>}
    {error&&<div className="aca-ts-note warning" role="alert">{error}</div>}
    {live&&<>
      <div className="aca-ts-field-filters">
        <label>{it?"Cerca testo o campo":"Search text or field"}<input value={search} placeholder={it?"Es. spedizioni, carrello…":"E.g. shipping, cart…"} onChange={e=>{setSearch(e.target.value);setPage(0);setExpanded(null);}}/></label>
        <label>{it?"Gruppo":"Group"}<select value={group} onChange={e=>{setGroup(e.target.value);setPage(0);setExpanded(null);}}><option value="ALL">{it?"Tutti i gruppi":"All groups"}</option>{groups.map(([id,items])=><option key={id} value={id}>{themeGroupName(id,it)} ({items.length})</option>)}</select></label>
        <label>{it?"Stato":"Status"}<select value={status} onChange={e=>{setStatus(e.target.value);setPage(0);setExpanded(null);}}>{[["AVAILABLE","Da tradurre ora","Available now"],["ALL","Tutti","All"],["ASSIGNED","In un lavoro ACA","In ACA job"],["TRANSLATED","Tradotti","Translated"],["MISSING","Mancanti","Missing"],["OUTDATED","Da aggiornare","Outdated"],["EXCLUDED","Tecnici esclusi","Excluded technical"],["BLOCKED","Bloccati","Blocked"]].map(([v,a,b])=><option key={v} value={v}>{it?a:b}</option>)}</select></label>
      </div>
      <div className="aca-ts-selection"><div><strong>{picked.length}/{THEME_SELECTION_LIMIT} {it?"selezionati":"selected"} · {filtered.length} {it?"campi nei filtri":"matching fields"}{hiddenCount>0?" · "+hiddenCount+" "+(it?"selezionati fuori dai filtri":"selected outside filters"):""}</strong></div><div className="aca-ts-resource-actions"><button type="button" className="aca-btn" disabled={disabled||picked.length>=THEME_SELECTION_LIMIT||!selectable.some(f=>!picked.includes(f.key))} onClick={()=>setPicked(old=>themeSelection(old,fields,selectable.map(f=>f.key),true))}>{selectableRemaining<=THEME_SELECTION_LIMIT-picked.length?(it?"Seleziona tutti":"Select all")+" ("+selectable.length+")":(it?"Seleziona disponibili (max 50)":"Select available (max 50)")}</button><button type="button" className="aca-btn" disabled={busy||!picked.length} onClick={()=>setPicked([])}>{it?"Deseleziona":"Clear"}</button></div></div>
      <div className="aca-ts-field-list">{visible.map(([id,items])=><section className="aca-ts-field-group" key={id}>
        <header><h4>{themeGroupName(id,it)}</h4><small>{groupCounts.get(id)} {it?"campi":"fields"}</small></header>
        {items.map(f=>{
          const presentation=themeFieldPresentation(f,it);
          const isExpanded=expanded===f.key;
          const eligible=eligibleThemeField(f);
          const placeholders=themePlaceholderNames(f.sourcePreview);
          return <article className="aca-ts-field" key={f.key} data-expanded={isExpanded} data-selected={picked.includes(f.key)}>
            <div className="aca-ts-field-main">
              <div className="aca-ts-field-info"><ContentIdentity gid={row.resourceId} field={f.key} it={it} context>
                <label>{eligible&&<input type="checkbox" aria-label={(it?"Seleziona ":"Select ")+presentation.title} checked={picked.includes(f.key)} disabled={disabled||(!picked.includes(f.key)&&picked.length>=THEME_SELECTION_LIMIT)} onChange={e=>{const checked=e.target.checked;setPicked(old=>themeSelection(old,fields,[f.key],checked));}}/>}<strong>{presentation.title}</strong></label>
                {presentation.variant&&<small>{it?"Variante grammaticale":"Grammatical variant"} · {presentation.variant}</small>}
                {!isExpanded&&presentation.snippet&&<div className="aca-ts-field-snippet">{presentation.snippet}</div>}
                {f.reason&&<small>{reasons[f.reason]?.[it?0:1]??f.reason}</small>}
              </ContentIdentity></div>
              <div className="aca-ts-field-actions">
                <div className="aca-ts-field-statuses"><span className="aca-ts-badge" data-tone={f.status==="TRANSLATED"?"green":f.status==="EXCLUDED"?"neutral":"orange"}>{f.assigned?"Shopify · ":""}{fieldLabel(f.status,it)}</span>{f.assigned&&<span className="aca-ts-badge" data-tone="blue">ACA · {fieldLabel(f.proposalStatus??"PENDING",it)}</span>}{!f.assigned&&f.blocked&&["MISSING","OUTDATED"].includes(f.status)&&<span className="aca-ts-badge" data-tone="orange">{it?"Non disponibile":"Unavailable"}</span>}</div>
                <button type="button" className="aca-btn" aria-expanded={isExpanded} onClick={()=>setExpanded(isExpanded?null:f.key)}>{isExpanded?(it?"Chiudi":"Close"):f.status==="EXCLUDED"?(it?"Dettagli":"Details"):(it?"Confronta testo":"Compare text")} <span className="aca-ts-chevron" aria-hidden="true"/></button>
                {f.assigned&&draft&&<button type="button" className="aca-btn" onClick={()=>onOpenDraft(draft.id,f.key)}>{it?"Apri lavoro →":"Open job →"}</button>}
              </div>
            </div>
            {isExpanded&&<div className="aca-ts-expanded-field">{f.status!=="EXCLUDED"&&<div className="aca-ts-comparison"><FieldComparison it={it} context="theme" data={{source:f.sourceLocale,locale,sourceValue:f.sourcePreview,translatedValue:f.translatedPreview,sourceTruncated:f.sourceTruncated,translatedTruncated:f.translatedTruncated,status:f.status,scannedAt:readAt}}/>{placeholders.length>0&&<small>{it?"Variabili presenti nell’anteprima originale, da preservare:":"Variables in the source preview to preserve:"} {placeholders.join(" · ")}</small>}</div>}
            <details><summary>{it?"Dettagli tecnici":"Technical details"}</summary><small>{f.key} · {f.type}{f.status==="EXCLUDED"?" · "+(it?"Non selezionabile":"Not selectable"):""}</small></details></div>}
          </article>;
        })}
      </section>)}</div>
      {!list.length&&<p>{it?"Nessun campo in questo filtro.":"No matching fields."}</p>}
      {list.length>PAGE_SIZE&&<div className="aca-ts-pagination"><button type="button" className="aca-btn" disabled={currentPage===0} onClick={()=>{setPage(currentPage-1);setExpanded(null);}}>{it?"Precedente":"Previous"}</button><span>{currentPage+1}/{Math.max(1,Math.ceil(list.length/PAGE_SIZE))}</span><button type="button" className="aca-btn" disabled={(currentPage+1)*PAGE_SIZE>=list.length} onClick={()=>{setPage(currentPage+1);setExpanded(null);}}>{it?"Successiva":"Next"}</button></div>}
      <div className="aca-ts-job-footer"><div><small>{it?"Crea o aggiorna il lavoro senza usare DeepL. Traduzione, revisione e pubblicazione restano separate.":"Create or update the job without using DeepL. Translation, review and publishing remain separate."}</small></div><button type="button" className="aca-btn aca-btn-primary" disabled={disabled||!picked.length||!!error} onClick={()=>void create()}>{draft?(it?"Aggiungi al lavoro esistente":"Add to existing job"):(it?"Crea lavoro":"Create job")} ({picked.length})</button></div>
    </>}
  </>;
}
