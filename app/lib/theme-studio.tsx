import {ScanLoading} from "./scan-loading";
import { useEffect, useRef, useState } from "react";
import { THEME_CATEGORIES, emptyCounts, themeResourceName, themeFieldName, type Counts, type StudioField, type ThemeCategory } from "./theme-studio-domain";
import "./theme-studio.css";

type Theme = {id:string;name:string;role:string};
type Locale = {locale:string;name?:string;primary?:boolean;published?:boolean};
type Resource = {resourceId:string;category:ThemeCategory;counts:Counts;draft:{id:string;status:string;archived:boolean}|null;fields?:StudioField[]};
type Page = {resources:Resource[];nextCursor:string|null;unknown:number;otherThemes:number;scanned:number;category?:ThemeCategory;themeId:string;locale:string};
type CategoryReport = {type:ThemeCategory;complete:boolean;unknown:number;otherThemes:number;scanned:number;pages:number;error?:string};
type Read = (url:string,options?:RequestInit,debug?:boolean)=>Promise<any>;
type Props = {language:"it"|"en";themes:Theme[];locales:Locale[];read:Read;inventoryBusy:boolean;inventoryError:string|null;onReload:()=>void;onOpenDraft:(id:string)=>void};
type ScopeSnapshot={rows:Resource[];report:{categories:CategoryReport[];parentFields:number|null};category:ThemeCategory|"ALL";filter:string;page:number;selected:string;search:string};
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
  const availableLocales=locales.filter(l=>!l.primary&&l.locale!=="it");
  const theme=themes.find(t=>t.id===pickedTheme)??(!pickedTheme?themes.find(t=>t.role==="MAIN"):undefined);
  const locale=availableLocales.find(l=>l.locale===pickedLocale)?.locale??(!pickedLocale?(availableLocales.find(l=>l.locale==="en")??availableLocales[0])?.locale:"")??"";
  return <section className="aca-ts">
    <div className="aca-ts-card aca-ts-scan-config">
      <header className="aca-ts-head"><div><h2>{it?"Traduzioni del tema":"Theme translations"}</h2><p>{it?"Controlla testi, sezioni e messaggi del tuo tema.":"Check theme text, sections and messages."}</p></div><button type="button" className="aca-btn" disabled={props.inventoryBusy} onClick={props.onReload}>{it?"Aggiorna temi e lingue":"Refresh themes and languages"}</button></header>
      {props.inventoryError&&<div role="alert" className="aca-ts-note warning">{props.inventoryError}</div>}
      <div className="aca-ts-controls">
        <label>{it?"Tema Shopify":"Shopify theme"}<select value={theme?.id??""} onChange={e=>setTheme(e.target.value)}><option value="">{it?"Seleziona un tema":"Select a theme"}</option>{themes.map(t=><option key={t.id} value={t.id}>{t.name} · {t.role==="MAIN"?(it?"Pubblicato":"Live"):t.role}</option>)}</select></label>
        <label>{it?"Lingua di destinazione":"Target language"}<select value={locale} onChange={e=>setLocale(e.target.value)}><option value="">{it?"Seleziona una lingua":"Select a language"}</option>{availableLocales.map(l=><option key={l.locale} value={l.locale}>{l.name??l.locale} ({l.locale}){l.published===false?(it?" · Non pubblicata":" · Unpublished"):""}</option>)}</select></label>
      </div>
      {theme&&theme.role!=="MAIN"&&<div className="aca-ts-note warning">{it?"Stai lavorando su un tema non attivo. Le traduzioni riguarderanno questo tema, non quello pubblicato.":"You selected a non-live theme. Translations will target this theme, not the live one."}</div>}
      {theme&&locale&&!props.inventoryError?<Scope key={theme.id+"|"+locale} {...props} theme={theme} locale={locale} initial={cache.current.get(theme.id+"|"+locale)} remember={snapshot=>{
        const key=theme.id+"|"+locale;
        cache.current.delete(key);cache.current.set(key,snapshot);
        if(cache.current.size>6)cache.current.delete(cache.current.keys().next().value!);
      }} invalidate={()=>cache.current.delete(theme.id+"|"+locale)}/>:<div className="aca-ts-note" role="status">{it?"Seleziona un tema e una lingua disponibile in Shopify per iniziare.":"Select a theme and a locale available in Shopify to begin."}</div>}
    </div>
  </section>;
}

function Scope({language,theme,locale,read,onOpenDraft,initial,remember,invalidate}:Props&{theme:Theme;locale:string;initial?:ScopeSnapshot;remember:(s:ScopeSnapshot)=>void;invalidate:()=>void}) {
  const it=language==="it";
  const [rows,setRows]=useState<Resource[]>(initial?.rows??[]);
  const [report,setReport]=useState<{categories:CategoryReport[];parentFields:number|null}|null>(initial?.report??null);
  const [scanProgress,setScanProgress]=useState("");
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
  useEffect(()=>{if(report&&!busy)rememberRef.current({report,rows,category,filter,page,selected,search});},[report,rows,category,filter,page,selected,search,busy]);
  const url=(extra:Record<string,string>={})=>"/api/shopify/theme-studio?"+new URLSearchParams({themeId:theme.id,locale,...extra});
  async function scan() {
    if(scanController.current)return;
    const controller=new AbortController();scanController.current=controller;
    const signal=controller.signal;
    invalidate();setBusy(true);setError("");setReport(null);setRows([]);setSelected("");setPage(0);
    const resources=new Map<string,Resource>();
    const reports:CategoryReport[]=[];
    try {
      for(const [index,c] of THEME_CATEGORIES.entries()){
        const state:CategoryReport={type:c.type,complete:false,unknown:0,otherThemes:0,scanned:0,pages:0};
        const seen=new Set<string>();let next:string|null=null;
        setScanProgress((index+1)+"/"+THEME_CATEGORIES.length+" · "+(it?c.it:c.en));
        try{
          for(let i=0;i<MAX_PAGES_PER_CATEGORY;i++){
            const result:Page=await read(url({category:c.type,...(next?{after:next}:{})}),{signal},false);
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
            state.pages++;state.unknown+=result.unknown;state.otherThemes+=result.otherThemes;state.scanned+=result.scanned;
            next=result.nextCursor;
            setRows([...resources.values()]);
            if(!next){state.complete=true;break;}
            if(seen.has(next))throw new Error(it?"Cursore Shopify ripetuto":"Repeated Shopify cursor");
            seen.add(next);
          }
          if(!state.complete)state.error=it?"Limite di pagine raggiunto":"Page limit reached";
        }catch(e){if(signal.aborted)return;state.error=e instanceof Error?e.message:String(e);}
        reports.push(state);
      }
      let parentFields:number|null=null;
      setScanProgress(it?"Diagnostica del tema":"Theme diagnostics");
      try{
        const data=await read(url({diagnostic:"parent"}),{signal},false);
        if(data.themeId===theme.id&&data.locale===locale&&Number.isInteger(data.parentFields)&&data.parentFields>=0)parentFields=data.parentFields;
      }catch{ /* Parent diagnostics cannot invalidate the selected category catalog. */ }
      if(!signal.aborted)setReport({categories:reports,parentFields});
    }catch(e){if(!signal.aborted)setError(e instanceof Error?e.message:String(e));}
    finally{if(scanController.current===controller){scanController.current=null;if(!signal.aborted)setBusy(false);}}
  }
  const totals=sum(rows);
  const denominator=totals.translated+totals.missing+totals.outdated;
  const complete=!!report&&report.categories.every(c=>c.complete&&c.unknown===0);
  const verified=!!report&&complete&&rows.length>0;
  const kpiValue=(v:number)=>rows.length||verified?v:"—";
  const list=rows.filter(r=>(category==="ALL"||r.category===category)&&
    (filter==="ALL"||filter==="AVAILABLE"&&r.counts.available>0||filter==="ASSIGNED"&&r.counts.assigned>0||filter==="EXCLUDED"&&r.counts.excluded>0||filter==="TRANSLATED"&&r.counts.translated>0)&&
    (!search.trim()||[r.resourceId,themeResourceName(r.resourceId,it)].join(" ").toLowerCase().includes(search.trim().toLowerCase())));
  const selectedRow=rows.find(r=>r.resourceId===selected);
  return <>
    <div className="aca-ts-scan-results">
      <header className="aca-ts-head aca-ts-scan-action"><div><div className="aca-ts-theme-context"><span className="aca-ts-theme-state" data-live={theme.role==="MAIN"}>{theme.role==="MAIN"?(it?"Tema pubblicato":"Live theme"):(it?"Tema non pubblicato":"Unpublished theme")}</span><strong>IT → {locale.toUpperCase()}</strong></div><p>{it?"La scansione legge Shopify e le bozze esistenti. Non traduce e non pubblica.":"Scanning reads Shopify and existing drafts. It does not translate or publish."}</p></div><button className="aca-btn aca-btn-primary" type="button" disabled={busy} onClick={()=>void scan()}>{busy?(it?"Scansione in corso…":"Scanning…"):report?(it?"Aggiorna scansione":"Refresh scan"):(it?"Scansiona tema":"Scan theme")}</button></header>
      {error&&<div role="alert" className="aca-ts-note warning">{error}</div>}
      {busy&&<ScanLoading it={it} title={it?"Scansione tema in corso…":"Scanning theme…"} detail={scanProgress+" · "+rows.length+" "+(it?"risorse del tema rilevate":"selected-theme resources found")}/>}
      {!report&&<section className="aca-ts-before-scan" aria-label={it?"Contenuti del tema":"Theme content"}>
        <header className="aca-ts-head"><h3>{it?"Contenuti del tema":"Theme content"}</h3><span role="status">{busy?(it?"Analisi in corso":"Analyzing"):(it?"Non ancora analizzato":"Not analyzed yet")}</span></header>
        <div className="aca-ts-categories aca-ts-category-preview">{THEME_CATEGORIES.map(c=><div key={c.type} className="aca-ts-category-info"><div className="aca-ts-category-top"><span className="aca-ts-symbol">{c.icon}</span><span>{it?c.it:c.en}</span></div><small>{it?c.descIt:c.descEn}</small></div>)}</div>
      </section>}
      {report&&<>
        {!verified&&<div role="alert" className="aca-ts-note warning"><strong>{it?"Copertura del tema da verificare":"Theme coverage needs verification"}</strong><p>{!rows.length?(it?"Nessuna risorsa riconosciuta nelle categorie lette. Non significa che il tema non abbia testi da tradurre.":"No recognized resources in the categories read. This does not mean the theme has no text to translate."):(it?"Alcune categorie sono incomplete o contengono identificativi non riconosciuti. I valori sono parziali.":"Some categories are incomplete or contain unrecognized IDs. Counts are partial.")}</p></div>}
        <div className="aca-ts-kpis">{[[it?"Risorse rilevate":"Detected resources",kpiValue(rows.length)],[it?"Testi tradotti":"Translated texts",kpiValue(totals.translated)],[it?"Da tradurre ora":"Available now",kpiValue(totals.available)],[it?"In lavori esistenti":"Already assigned",kpiValue(totals.assigned)],[it?"Esclusi":"Excluded",kpiValue(totals.excluded)]].map(([label,n])=><div key={label}><span>{label}</span><strong>{n}</strong></div>)}</div>
        {totals.blocked>0&&<div className="aca-ts-note warning">{totals.blocked} {it?"campi nuovi temporaneamente non disponibili: bozza archiviata, in elaborazione o limite raggiunto.":"new fields temporarily unavailable: archived, busy or draft limit reached."}</div>}
        <div className="aca-ts-cover"><span>{it?"Copertura dei testi riconosciuti":"Recognized text coverage"}{verified&&denominator>0?" · "+totals.translated+"/"+denominator:""}</span><strong>{verified&&denominator?Math.round(totals.translated*100/denominator)+"%":"—"}</strong></div>{verified&&denominator>0&&<progress max={denominator} value={totals.translated}/>}
        {!!report.parentFields&&<p className="aca-ts-note">{it?"Copertura limitata alle sei categorie riconosciute. I campi diretti del tema non sono sommati: potrebbero sovrapporsi ai risultati.":"Coverage is limited to the six recognized categories. Direct theme fields are not added: they may overlap the results."}</p>}
        <details className="aca-ts-diagnostics"><summary>{it?"Diagnostica della scansione":"Scan diagnostics"}</summary>
          <p>{it?"Campi diretti del parent (possono sovrapporsi ai testi delle categorie; non sommati ai conteggi):":"Direct parent fields (may overlap category text; not added to totals):"} {report.parentFields??"—"}</p>
          {report.categories.map(c=><p key={c.type}><strong>{THEME_CATEGORIES.find(d=>d.type===c.type)?.[it?"it":"en"]}</strong> · {c.pages} {it?"pagine":"pages"} · {c.otherThemes} {it?"risorse di altri temi ignorate":"other-theme resources ignored"} · {c.unknown} {it?"ID non riconosciuti":"unrecognized IDs"} · {c.complete?(it?"Letta":"Read"):(c.error??(it?"Incompleta":"Incomplete"))}</p>)}
        </details>
      </>}
    </div>
    {report&&<div className="aca-ts-workspace">
      <section className="aca-ts-category-panel"><header className="aca-ts-head"><div><h3>{it?"Categorie del tema":"Theme categories"}</h3><small>{rows.length} {it?"risorse rilevate":"resources found"}</small></div><button type="button" aria-pressed={category==="ALL"} className="aca-btn aca-ts-all-categories" onClick={()=>{setCategory("ALL");setPage(0);setSelected("")}}>{it?"Tutte le categorie":"All categories"}</button></header>
        <div className="aca-ts-categories">
          {THEME_CATEGORIES.map(c=>{const group=rows.filter(r=>r.category===c.type);const n=sum(group);const result=report.categories.find(r=>r.type===c.type);const ok=!!result?.complete&&!result.unknown;return <button key={c.type} type="button" aria-pressed={category===c.type} className={category===c.type?"active":""} onClick={()=>{setCategory(c.type);setPage(0);setSelected("")}}><div className="aca-ts-category-top"><span className="aca-ts-symbol">{c.icon}</span><span>{it?c.it:c.en}</span></div><small>{it?c.descIt:c.descEn}</small><div className="aca-ts-category-metrics"><b>{ok||group.length?n.available:"—"} {it?"disponibili":"available"}</b><span>{ok||group.length?group.length:"—"} {it?"risorse":"resources"}</span><span>{ok?(it?"Categoria letta":"Category read"):(it?"Da verificare":"Needs verification")}</span></div></button>})}
        </div>
      </section>
      <section className="aca-ts-content-panel"><header className="aca-ts-head"><h3>{category==="ALL"?(it?"Contenuti del tema":"Theme content"):THEME_CATEGORIES.find(c=>c.type===category)?.[it?"it":"en"]}</h3><span>{list.length} {it?"risorse rilevate":"resources found"}</span></header>
        <div className="aca-ts-controls"><input aria-label={it?"Cerca contenuto":"Search content"} placeholder={it?"Cerca pagina, sezione…":"Search page, section…"} value={search} onChange={e=>{setSearch(e.target.value);setPage(0);setSelected("")}}/><select aria-label={it?"Filtra campi":"Filter fields"} value={filter} onChange={e=>{setFilter(e.target.value);setPage(0);setSelected("")}}>{[["ALL","Tutti","All"],["AVAILABLE","Da tradurre","Available"],["ASSIGNED","Già assegnati","Assigned"],["TRANSLATED","Tradotti","Translated"],["EXCLUDED","Esclusi","Excluded"]].map(([v,a,b])=><option key={v} value={v}>{it?a:b}</option>)}</select></div>
        <div className="aca-ts-list">{list.slice(page*PAGE_SIZE,(page+1)*PAGE_SIZE).map(r=><button type="button" key={r.resourceId} aria-pressed={selected===r.resourceId} className={selected===r.resourceId?"active":""} onClick={()=>setSelected(r.resourceId)}><strong>{themeResourceName(r.resourceId,it)}</strong><small>{r.counts.available} {it?"da tradurre":"available"} · {r.counts.assigned} {it?"assegnati":"assigned"} · {r.counts.translated}/{r.counts.fields-r.counts.excluded} {it?"tradotti":"translated"}</small></button>)}</div>
        {!list.length&&<p>{verified?(it?"Nessun contenuto nei filtri.":"No content matches the filters."):(it?"Nessun contenuto rilevato nei filtri. Controlla la diagnostica prima di concludere che non ci siano testi da tradurre.":"No content found in these filters. Check diagnostics before concluding no text needs translation.")}</p>}
        {list.length>PAGE_SIZE&&<div className="aca-ts-pagination"><button type="button" className="aca-btn" disabled={page===0} onClick={()=>{setPage(p=>p-1);setSelected("")}}>{it?"Precedente":"Previous"}</button><span>{page+1}/{Math.max(1,Math.ceil(list.length/PAGE_SIZE))}</span><button type="button" className="aca-btn" disabled={(page+1)*PAGE_SIZE>=list.length} onClick={()=>{setPage(p=>p+1);setSelected("")}}>{it?"Successiva":"Next"}</button></div>}
        {selectedRow&&<div className="aca-ts-detail"><Detail key={selectedRow.resourceId} row={selectedRow} it={it} themeId={theme.id} locale={locale} read={read} onOpenDraft={onOpenDraft} url={url({resourceId:selectedRow.resourceId})}/></div>}
      </section>
    </div>}
  </>;
}

function Detail({row,it,themeId,locale,read,onOpenDraft,url}:{row:Resource;it:boolean;themeId:string;locale:string;read:Read;onOpenDraft:(id:string)=>void;url:string}) {
  const [live,setLive]=useState<Resource|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [picked,setPicked]=useState<string[]>([]);
  const [status,setStatus]=useState("AVAILABLE");
  const [page,setPage]=useState(0);
  async function load(){
    if(busy)return;
    setBusy(true);setError("");setPicked([]);setLive(null);setPage(0);
    try{const result:Page=await read(url,{},false);const data=result.resources.find(r=>r.resourceId===row.resourceId);if(result.themeId!==themeId||result.locale!==locale||!data||!Array.isArray(data.fields))throw new Error(it?"Campi non disponibili":"Fields unavailable");setLive(data);}
    catch(e){setError(e instanceof Error?e.message:String(e));}finally{setBusy(false);}
  }
  const eligible=(f:StudioField)=>!f.assigned&&!f.blocked&&(f.status==="MISSING"||f.status==="OUTDATED");
  const fields=live?.fields??[];
  const available=fields.filter(eligible);
  const list=fields.filter(f=>status==="ALL"||status==="AVAILABLE"&&eligible(f)||status==="ASSIGNED"&&f.assigned||status===f.status);
  const archived=live?.draft?.archived??row.draft?.archived;
  const locked=!!live?.draft&&["TRANSLATING","PUBLISHING"].includes(live.draft.status);
  async function create(){
    if(busy||!picked.length||!live||archived||locked)return;
    setBusy(true);setError("");
    try{const draft=await read("/api/shopify/theme-drafts",{method:"POST",body:JSON.stringify({resourceId:row.resourceId,themeId:themeId.split("/").pop(),locale,keys:picked})});if(typeof draft.id!=="string")throw new Error(it?"Bozza non confermata":"Draft not confirmed");onOpenDraft(draft.id);}
    catch(e){setError(e instanceof Error?e.message:String(e));setPicked([]);setLive(null);}finally{setBusy(false);}
  }
  return <>
    <header className="aca-ts-head"><div><h3>{themeResourceName(row.resourceId,it)}</h3><p>{it?"Campi del contenuto selezionato":"Fields for selected content"}</p></div><button className="aca-btn" type="button" disabled={busy} onClick={()=>void load()}>{live?(it?"Aggiorna campi":"Refresh fields"):(it?"Carica campi":"Load fields")}</button></header>
    {(live?.draft??row.draft)&&<button type="button" className="aca-btn" onClick={()=>onOpenDraft((live?.draft??row.draft)!.id)}>{it?"Apri lavoro esistente":"Open existing draft"}</button>}
    {archived&&<div className="aca-ts-note warning">{it?"Bozza archiviata: ripristinala in Lavori per aggiungere campi.":"Archived draft: restore it in Jobs to add fields."}</div>}
    {locked&&<div className="aca-ts-note warning">{it?"Bozza in elaborazione. Aggiorna dopo il completamento.":"Draft is processing. Refresh after completion."}</div>}
    {busy&&<ScanLoading it={it}/>}{error&&<div className="aca-ts-note warning" role="alert">{error}</div>}
    {live&&<>
      <div className="aca-ts-selection"><strong>{picked.length}/50 {it?"selezionati":"selected"}</strong><button type="button" className="aca-btn" disabled={busy||archived||locked||!available.length} onClick={()=>setPicked(available.slice(0,50).map(f=>f.key))}>{it?"Seleziona fino a 50":"Select up to 50"}</button><button type="button" className="aca-btn" disabled={busy||!picked.length} onClick={()=>setPicked([])}>{it?"Deseleziona":"Clear"}</button></div>
      <select aria-label={it?"Stato dei campi":"Field status"} value={status} onChange={e=>{setStatus(e.target.value);setPage(0)}}>{[["AVAILABLE","Da tradurre","Available"],["ALL","Tutti","All"],["ASSIGNED","Già in un lavoro","Assigned"],["TRANSLATED","Tradotti","Translated"],["EXCLUDED","Esclusi","Excluded"]].map(([v,a,b])=><option key={v} value={v}>{it?a:b}</option>)}</select>
      <div className="aca-ts-field-list">{list.slice(page*PAGE_SIZE,(page+1)*PAGE_SIZE).map(f=><div className="aca-ts-field" key={f.key}><label><input type="checkbox" checked={picked.includes(f.key)} disabled={busy||archived||locked||!eligible(f)||(!picked.includes(f.key)&&picked.length>=50)} onChange={e=>setPicked(old=>e.target.checked?[...old,f.key]:old.filter(k=>k!==f.key))}/><strong>{themeFieldName(f.key)}</strong></label><span className="aca-ts-field-state">{f.assigned?(it?"Già assegnato":"Assigned")+" · "+f.proposalStatus:f.blocked&&(f.status==="MISSING"||f.status==="OUTDATED")?(it?"Temporaneamente non disponibile":"Temporarily unavailable"):f.status==="MISSING"?(it?"Mancante":"Missing"):f.status==="OUTDATED"?(it?"Da aggiornare":"Outdated"):f.status==="TRANSLATED"?(it?"Tradotto":"Translated"):(it?"Escluso":"Excluded")+" · "+({URI:"URL",TYPE:it?"Tipo tecnico":"Technical type",EMPTY:it?"Sorgente vuota":"Empty source",SOURCE_LOCALE:it?"Sorgente non italiana":"Non-Italian source",LIMIT:it?"Limite o digest":"Limit or digest",TECHNICAL:it?"Contenuto tecnico":"Technical content",AMBIGUOUS:it?"Traduzioni ambigue":"Ambiguous translations"} as Record<string,string>)[f.reason??""]}</span><div className="aca-ts-preview">{f.sourcePreview}{f.sourceTruncated?"…":""}</div>{f.translatedPreview&&<div className="aca-ts-preview target">{f.translatedPreview}{f.translatedTruncated?"…":""}</div>}<details><summary>{it?"Chiave tecnica":"Technical key"}</summary><small>{f.key}</small></details></div>)}</div>
      {!list.length&&<p>{it?"Nessun campo in questo filtro.":"No matching fields."}</p>}
      <div className="aca-ts-pagination"><button type="button" className="aca-btn" disabled={page===0} onClick={()=>setPage(p=>p-1)}>{it?"Precedente":"Previous"}</button><span>{page+1}/{Math.max(1,Math.ceil(list.length/PAGE_SIZE))}</span><button type="button" className="aca-btn" disabled={(page+1)*PAGE_SIZE>=list.length} onClick={()=>setPage(p=>p+1)}>{it?"Successiva":"Next"}</button></div>
      <div className="aca-ts-note">{it?"La bozza non usa DeepL. Traduci esplicitamente in Lavori, poi approva e pubblica separatamente.":"Draft creation does not use DeepL. Translate explicitly in Jobs, then approve and publish separately."}</div>
      <button type="button" className="aca-btn aca-btn-primary" disabled={busy||archived||locked||!picked.length} onClick={()=>void create()}>{live.draft?(it?"Aggiungi alla bozza":"Add to draft"):(it?"Crea bozza di traduzione":"Create translation draft")} ({picked.length})</button>
    </>}
  </>;
}
