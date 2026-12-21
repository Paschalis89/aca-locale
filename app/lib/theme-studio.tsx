import { useState } from "react";
import { THEME_CATEGORIES, emptyCounts, themeResourceName, themeFieldName, type Counts, type StudioField, type ThemeCategory } from "./theme-studio-domain";
import "./theme-studio.css";

type Theme = {id:string;name:string;role:string};
type Locale = {locale:string;name?:string;primary?:boolean;published?:boolean};
type Resource = {resourceId:string;category:ThemeCategory;counts:Counts;draft:{id:string;status:string;archived:boolean}|null;fields?:StudioField[]};
type Page = {resources:Resource[];nextCursor:string|null;unknown:number;unknownFields:number;parentFields:number;themeId:string;locale:string};
type Read = (url:string,options?:RequestInit,debug?:boolean)=>Promise<any>;
type Props = {language:"it"|"en";themes:Theme[];locales:Locale[];read:Read;inventoryBusy:boolean;inventoryError:string|null;onReload:()=>void;onOpenDraft:(id:string)=>void};
const MAX_PAGES=20;
const PAGE_SIZE=12;
function sum(rows:Resource[]):Counts {
  return rows.reduce((acc,r)=>{for(const key of Object.keys(acc) as (keyof Counts)[])acc[key]+=r.counts[key];return acc;},emptyCounts());
}

export function ThemeTranslationStudio(props:Props) {
  const {language,themes,locales}=props;
  const it=language==="it";
  const [pickedTheme,setTheme]=useState("");
  const [pickedLocale,setLocale]=useState("");
  const availableLocales=locales.filter(l=>!l.primary&&l.locale!=="it");
  const theme=themes.find(t=>t.id===pickedTheme)??(!pickedTheme?themes.find(t=>t.role==="MAIN"):undefined);
  const locale=availableLocales.find(l=>l.locale===pickedLocale)?.locale??(!pickedLocale?(availableLocales.find(l=>l.locale==="en")??availableLocales[0])?.locale:"")??"";
  return <section className="aca-ts">
    <div className="aca-ts-card">
      <header className="aca-ts-head"><div><h2>{it?"Theme Translation Studio":"Theme Translation Studio"}</h2><p>{it?"Analizza e traduci i testi del tema, separatamente dai contenuti del negozio.":"Inspect and translate theme text separately from store content."}</p></div><button type="button" className="aca-btn" disabled={props.inventoryBusy} onClick={props.onReload}>{it?"Aggiorna temi e lingue":"Refresh themes and languages"}</button></header>
      {props.inventoryError&&<div role="alert" className="aca-ts-note warning">{props.inventoryError}</div>}
      <div className="aca-ts-controls">
        <label>{it?"Tema Shopify":"Shopify theme"}<select value={theme?.id??""} onChange={e=>setTheme(e.target.value)}><option value="">{it?"Seleziona un tema":"Select a theme"}</option>{themes.map(t=><option key={t.id} value={t.id}>{t.name} · {t.role==="MAIN"?(it?"Pubblicato":"Live"):t.role}</option>)}</select></label>
        <label>{it?"Lingua di destinazione":"Target language"}<select value={locale} onChange={e=>setLocale(e.target.value)}><option value="">{it?"Seleziona una lingua":"Select a language"}</option>{availableLocales.map(l=><option key={l.locale} value={l.locale}>{l.name??l.locale} ({l.locale}){l.published===false?(it?" · Non pubblicata":" · Unpublished"):""}</option>)}</select></label>
      </div>
      {theme&&theme.role!=="MAIN"&&<div className="aca-ts-note warning">{it?"Stai lavorando su un tema non attivo. Le traduzioni riguarderanno questo tema, non quello pubblicato.":"You selected a non-live theme. Translations will target this theme, not the live one."}</div>}
    </div>
    {theme&&locale&&!props.inventoryError?<Scope key={theme.id+"|"+locale} {...props} theme={theme} locale={locale}/>:<div className="aca-ts-card">{it?"Seleziona un tema e una lingua disponibile in Shopify per iniziare.":"Select a theme and a locale available in Shopify to begin."}</div>}
  </section>;
}

function Scope({language,theme,locale,read,onOpenDraft}:Props&{theme:Theme;locale:string}) {
  const it=language==="it";
  const [rows,setRows]=useState<Resource[]>([]);
  const [report,setReport]=useState<{complete:boolean;unknown:number;unknownFields:number;parentFields:number}|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [category,setCategory]=useState<ThemeCategory|"ALL">("ALL");
  const [filter,setFilter]=useState("ALL");
  const [page,setPage]=useState(0);
  const [selected,setSelected]=useState("");
  const [search,setSearch]=useState("");
  const url=(extra:Record<string,string>={})=>"/api/shopify/theme-studio?"+new URLSearchParams({themeId:theme.id,locale,...extra});
  async function scan() {
    if(busy)return;
    setBusy(true);setError("");setReport(null);setRows([]);setSelected("");setPage(0);
    const resources=new Map<string,Resource>();
    const seen=new Set<string>();let next:string|null=null,unknown=0,unknownFields=0,parentFields=0;
    try {
      for(let i=0;i<MAX_PAGES;i++){
        const result:Page=await read(url(next?{after:next}:{}),{},false);
        if(result.themeId!==theme.id||result.locale!==locale||!Array.isArray(result.resources))throw new Error(it?"Risposta non valida":"Invalid response");
        for(const row of result.resources){if(resources.has(row.resourceId))throw new Error(it?"Risorsa duplicata nella scansione":"Duplicate resource in scan");resources.set(row.resourceId,row);}
        unknown+=result.unknown;unknownFields+=result.unknownFields;parentFields+=result.parentFields;
        next=result.nextCursor;
        setRows([...resources.values()]);
        if(!next)break;
        if(seen.has(next))throw new Error(it?"Cursore Shopify ripetuto":"Repeated Shopify cursor");
        seen.add(next);
      }
      setReport({complete:!next,unknown,unknownFields,parentFields});
    }catch(e){setError(e instanceof Error?e.message:String(e));setRows([]);}
    finally{setBusy(false);}
  }
  const totals=sum(rows);
  const denominator=totals.translated+totals.missing+totals.outdated;
  const list=rows.filter(r=>(category==="ALL"||r.category===category)&&
    (filter==="ALL"||filter==="AVAILABLE"&&r.counts.available>0||filter==="ASSIGNED"&&r.counts.assigned>0||filter==="EXCLUDED"&&r.counts.excluded>0||filter==="TRANSLATED"&&r.counts.translated>0)&&
    (!search.trim()||[r.resourceId,themeResourceName(r.resourceId,it)].join(" ").toLowerCase().includes(search.trim().toLowerCase())));
  const selectedRow=rows.find(r=>r.resourceId===selected);
  return <>
    <div className="aca-ts-card">
      <header className="aca-ts-head"><div><h3>{theme.name} · IT → {locale.toUpperCase()}</h3><p>{it?"La scansione legge Shopify e le bozze esistenti. Non traduce e non pubblica.":"Scanning reads Shopify and existing drafts. It does not translate or publish."}</p></div><button className="aca-btn aca-btn-primary" type="button" disabled={busy} onClick={()=>void scan()}>{busy?(it?"Scansione in corso…":"Scanning…"):report?(it?"Aggiorna scansione":"Refresh scan"):(it?"Scansiona tema":"Scan theme")}</button></header>
      {error&&<div role="alert" className="aca-ts-note warning">{error}</div>}
      {busy&&<p role="status">{rows.length} {it?"risorse lette":"resources scanned"}</p>}
      {report&&<>
        {(!report.complete||report.unknown>0||report.parentFields>0)&&<div className="aca-ts-note warning">{it?"Copertura limitata ai tipi di risorsa riconosciuti e alle pagine lette.":"Coverage is limited to recognized resource types and fetched pages."} {!report.complete&&(it?"Limite di 20 pagine raggiunto.":"20-page limit reached.")} {report.unknown} {it?"risorse non riconosciute":"unrecognized resources"} ({report.unknownFields} {it?"campi":"fields"}); {report.parentFields} {it?"campi diretti del tema non gestiti":"direct parent fields not managed"}.</div>}
        <div className="aca-ts-kpis">{[[it?"Risorse":"Resources",rows.length],[it?"Testi tradotti":"Translated texts",totals.translated],[it?"Da tradurre ora":"Available now",totals.available],[it?"In lavori esistenti":"Already assigned",totals.assigned],[it?"Esclusi":"Excluded",totals.excluded]].map(([label,n])=><div key={label}><span>{label}</span><strong>{n}</strong></div>)}</div>
        {totals.blocked>0&&<div className="aca-ts-note warning">{totals.blocked} {it?"campi nuovi temporaneamente non disponibili: bozza archiviata, in elaborazione o limite raggiunto.":"new fields temporarily unavailable: archived, busy or draft limit reached."}</div>}
        <div className="aca-ts-cover"><span>{it?"Copertura testi rilevati":"Detected text coverage"} · {totals.translated}/{denominator}</span><strong>{denominator?Math.round(totals.translated*100/denominator)+"%":"—"}</strong></div><progress max={denominator||1} value={totals.translated}/>
        <div className="aca-ts-categories">{THEME_CATEGORIES.map(c=>{const group=rows.filter(r=>r.category===c.type);const n=sum(group);return <button key={c.type} type="button" aria-pressed={category===c.type} className={category===c.type?"active":""} onClick={()=>{setCategory(category===c.type?"ALL":c.type);setPage(0);setSelected("");}}><div className="aca-ts-category-top"><span className="aca-ts-symbol">{c.icon}</span><span>{it?c.it:c.en}</span></div><small>{it?c.descIt:c.descEn}</small><div className="aca-ts-category-metrics"><b>{n.available} {it?"disponibili":"available"}</b><span>{group.length} {it?"risorse":"resources"}</span><span>{n.translated} {it?"tradotti":"translated"} · {n.assigned} {it?"assegnati":"assigned"} · {n.excluded} {it?"esclusi":"excluded"}</span></div></button>})}</div>
      </>}
    </div>
    {report&&<div className="aca-ts-split">
      <div className="aca-ts-card"><header className="aca-ts-head"><h3>{it?"Contenuti del tema":"Theme content"}</h3><span>{list.length} {it?"risorse":"resources"}</span></header>
        <div className="aca-ts-controls"><input aria-label={it?"Cerca contenuto":"Search content"} placeholder={it?"Cerca pagina, sezione…":"Search page, section…"} value={search} onChange={e=>{setSearch(e.target.value);setPage(0)}}/><select aria-label={it?"Filtra campi":"Filter fields"} value={filter} onChange={e=>{setFilter(e.target.value);setPage(0)}}>{[["ALL","Tutti","All"],["AVAILABLE","Da tradurre","Available"],["ASSIGNED","Già assegnati","Assigned"],["TRANSLATED","Tradotti","Translated"],["EXCLUDED","Esclusi","Excluded"]].map(([v,a,b])=><option key={v} value={v}>{it?a:b}</option>)}</select></div>
        {category!=="ALL"&&<button type="button" className="aca-btn" onClick={()=>{setCategory("ALL");setPage(0);setSelected("")}}>{it?"Tutte le categorie":"All categories"}</button>}
        <div className="aca-ts-list">{list.slice(page*PAGE_SIZE,(page+1)*PAGE_SIZE).map(r=><button type="button" key={r.resourceId} aria-pressed={selected===r.resourceId} className={selected===r.resourceId?"active":""} onClick={()=>setSelected(r.resourceId)}><strong>{themeResourceName(r.resourceId,it)}</strong><small>{r.counts.available} {it?"disponibili":"available"} · {r.counts.assigned} {it?"assegnati":"assigned"} · {r.counts.translated}/{r.counts.fields-r.counts.excluded} {it?"tradotti":"translated"}</small></button>)}</div>
        {!list.length&&<p>{it?"Nessun contenuto nei filtri.":"No content matches the filters."}</p>}
        <div className="aca-ts-pagination"><button type="button" className="aca-btn" disabled={page===0} onClick={()=>setPage(p=>p-1)}>{it?"Precedente":"Previous"}</button><span>{page+1}/{Math.max(1,Math.ceil(list.length/PAGE_SIZE))}</span><button type="button" className="aca-btn" disabled={(page+1)*PAGE_SIZE>=list.length} onClick={()=>setPage(p=>p+1)}>{it?"Successiva":"Next"}</button></div>
      </div>
      <div className="aca-ts-card">{selectedRow?<Detail key={selectedRow.resourceId} row={selectedRow} it={it} themeId={theme.id} locale={locale} read={read} onOpenDraft={onOpenDraft} url={url({resourceId:selectedRow.resourceId})}/>:<p>{it?"Seleziona un contenuto per controllare i campi e creare una bozza.":"Select content to inspect fields and create a draft."}</p>}</div>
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
    try{const result:Page=await read(url,{},false);const data=result.resources.find(r=>r.resourceId===row.resourceId);if(!data||!Array.isArray(data.fields))throw new Error(it?"Campi non disponibili":"Fields unavailable");setLive(data);}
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
    {busy&&<p role="status">{it?"Attendi…":"Please wait…"}</p>}{error&&<div className="aca-ts-note warning" role="alert">{error}</div>}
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
