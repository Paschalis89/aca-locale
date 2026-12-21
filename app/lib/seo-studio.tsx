import {useEffect,useMemo,useRef,useState} from "react";
import {auditSeoField,displayCounts,fieldNames,filterStudioRows,findingText,seoFieldType,stateNames,studioRows,suggestedRange,type SeoSnapshot,type StudioRow} from "./international-seo";
import {ResourceLinks} from "./scan-availability";
import type {UiLanguage} from "./ui-language";
type Read=(url:string,options?:RequestInit,debug?:boolean)=>Promise<any>;
type Props={language:UiLanguage;read:Read;onScan:()=>void;onReview:(jobId:string,itemId:string,status:string)=>void};
const PAGE=10;
const fmt=(locale:string,language:UiLanguage)=>{
  try{return new Intl.DisplayNames([language],{type:"language"}).of(locale)??locale;}catch{return locale;}
};
const date=(v:string,lang:UiLanguage)=>new Date(v).toLocaleString(lang==="it"?"it-IT":"en-GB");
const input={width:"100%",padding:"10px 12px",border:"1px solid #dfe3e9",borderRadius:9,background:"#fff",color:"#20334a",font:"inherit"} as const;
const types:Record<string,[string,string]>={PRODUCT:["Prodotto","Product"],COLLECTION:["Collezione","Collection"],PAGE:["Pagina","Page"],ARTICLE:["Articolo","Article"],BLOG:["Blog","Blog"],MEDIA_IMAGE:["Immagine","Image"],METAFIELD:["Metafield","Metafield"]};
const itemStates:Record<string,[string,string]>={VALIDATED:["Validata","Validated"],NEEDS_REVIEW:["Da revisionare","Needs review"],APPROVED:["Approvata","Approved"],PUBLISHED:["Pubblicata (storico)","Published (history)"]};

export function SeoStudio({language,read,onScan,onReview}:Props){
  const it=language==="it", t=(a:string,b:string)=>it?a:b, index=it?0:1;
  const [locale,setLocale]=useState("");
  const [snapshot,setSnapshot]=useState<SeoSnapshot|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState(false);
  const [refresh,setRefresh]=useState(0);
  const [filters,setFilters]=useState({status:"ALL",type:"ALL",field:"ALL",search:""});
  const [page,setPage]=useState(1);
  const [selectedId,setSelectedId]=useState("");
  const [draft,setDraft]=useState<{key:string;value:string;locale:string;from:string}|null>(null);
  const readRef=useRef(read);readRef.current=read;
  useEffect(()=>{
    const controller=new AbortController();let cancelled=false;
    setLoading(true);setError(false);setSnapshot(null);
    setSelectedId("");setDraft(null);setPage(1);setFilters({status:"ALL",type:"ALL",field:"ALL",search:""});
    const url="/api/backend/seo-studio"+(locale?"?locale="+encodeURIComponent(locale):"");
    void readRef.current(url,{signal:controller.signal},false).then((data:SeoSnapshot)=>{
      if(cancelled)return;
      if(!data||!Array.isArray(data.rows)||!Array.isArray(data.locales)||typeof data.truncated!=="boolean"||(locale&&data.locale!==locale))throw Error("Invalid SEO snapshot");
      setSnapshot(data);
    }).catch(()=>{if(!cancelled)setError(true);}).finally(()=>{if(!cancelled)setLoading(false);});
    return()=>{cancelled=true;controller.abort();};
  },[locale,refresh]);
  const activeLocale=snapshot?.locale??locale;
  const rows=useMemo(()=>studioRows(snapshot?.rows??[],snapshot?.locale??""),[snapshot]);
  const resultRows=useMemo(()=>filterStudioRows(rows,filters),[rows,filters]);
  const counts=displayCounts(rows);
  const rowTypes=[...new Set(rows.map(r=>r.resourceType))].sort();
  const updateFilter=(key:keyof typeof filters,value:string)=>{setFilters(f=>({...f,[key]:value}));setPage(1);setSelectedId("");setDraft(null);};
  const select=(row:StudioRow)=>{setSelectedId(row.id);setDraft(null);};
  const openDraft=(row:StudioRow)=>setDraft({key:row.key,value:row.candidate?.value??row.translatedValue??"",locale:activeLocale,from:row.id});
  const audit=draft?.value.trim()?auditSeoField({key:draft.key,locale:draft.locale,value:draft.value}):null;
  const labels=[{status:"ALL",label:t("Campi analizzati","Fields inspected"),n:counts.total},
    {status:"TRANSLATION",label:t("Da tradurre / aggiornare","Missing / outdated"),n:counts.missing},
    {status:"QUALITY",label:t("Da migliorare / controllare","Needs improvement / checking"),n:counts.attention},
    {status:"PASS",label:t("Senza avvisi","No warnings"),n:counts.pass}];
  const visible=resultRows;
  const visiblePages=Math.max(1,Math.ceil(visible.length/PAGE)),visiblePage=Math.min(page,visiblePages);
  const focused=visible.find(r=>r.id===selectedId)??null;
  const stateLabel=(r:StudioRow)=>stateNames[r.result][index];
  const resourceName=(r:StudioRow)=>r.title?.trim()||t("Risorsa","Resource")+" "+r.gid.split("/").pop();
  const chip=(r:StudioRow)=><span className={"aca-seo-status aca-seo-status--"+(r.result==="PASS"?"pass":r.result==="ERROR"||r.result==="MISSING"?"error":"review")}>{stateLabel(r)}</span>;
  const titleField=draft&&seoFieldType(draft.key)==="TITLE",descField=draft&&seoFieldType(draft.key)==="DESCRIPTION";
  const companion=(kind:"TITLE"|"DESCRIPTION")=>focused?rows.find(r=>r.gid===focused.gid&&r.resourceType===focused.resourceType&&r.audit.field===kind)?.translatedValue:null;
  return <section className="aca-seo-studio" aria-label="International SEO Studio">
    <style>{studioCss}</style>
    <div className="seo-studio-intro">
      <div><h1>{t("SEO internazionale","International SEO")}</h1><p>{t("Controlla come sono tradotti titoli, descrizioni, URL e testi alternativi nelle lingue del negozio.","Inspect translated titles, descriptions, URLs and alt text across store languages.")}</p></div>
      <button className="aca-btn" onClick={()=>setRefresh(n=>n+1)} disabled={loading}>{loading?t("Aggiornamento…","Refreshing…"):t("↻ Aggiorna dati","↻ Refresh data")}</button>
    </div>
    <div className="seo-studio-scope"><strong>{t("Dati locali dell’ultima scansione registrata","Local data from the latest recorded scans")}</strong><span>{t("Non è una verifica del sito live. Per acquisire nuove risorse o aggiornamenti esegui una scansione Shopify.","This is not a live site audit. Run a Shopify scan to collect new resources or changes.")}</span><button className="aca-btn" onClick={onScan}>{t("Vai a Scansione","Go to Scan")} →</button></div>
    <div className="seo-studio-kpis">
      {labels.map(k=><button type="button" className={"seo-studio-kpi"+(filters.status===k.status?" active":"")} key={k.status} aria-pressed={filters.status===k.status} disabled={!snapshot||loading} onClick={()=>updateFilter("status",k.status)}><span>{k.label}</span><strong>{snapshot?k.n:"—"}</strong></button>)}
    </div>
    <div className="seo-studio-layout">
      <div className="seo-studio-panel">
        <div className="seo-studio-panel-heading"><h2>{t("Contenuti SEO","SEO content")}</h2><span>{snapshot?t(visible.length+" risultati",visible.length+" results"):"—"}</span></div>
        <div className="seo-studio-filters">
          <label>{t("Lingua","Language")}<select style={input} aria-label={t("Lingua di destinazione","Target language")} value={activeLocale} disabled={loading||!snapshot?.locales.length} onChange={e=>setLocale(e.target.value)}>
            {!activeLocale&&<option value="">{t("Nessuna lingua scansionata","No scanned languages")}</option>}
            {[...new Set([...(snapshot?.locales??[]),...(activeLocale?[activeLocale]:[])])].map(l=><option key={l} value={l}>{fmt(l,language)} ({l})</option>)}
          </select></label>
          <label>{t("Filtro risultati","Results filter")}<select style={input} value={filters.status} onChange={e=>updateFilter("status",e.target.value)}>
            <option value="ALL">{t("Tutti","All")}</option><option value="ATTENTION">{t("Richiede attenzione","Needs attention")}</option><option value="TRANSLATION">{t("Da tradurre / aggiornare","Missing / outdated")}</option><option value="QUALITY">{t("Da migliorare / controllare","Needs improvement / checking")}</option>
            {Object.entries(stateNames).map(([v,n])=><option key={v} value={v}>{n[index]}</option>)}
          </select></label>
          <label>{t("Tipo di risorsa","Resource type")}<select style={input} value={filters.type} onChange={e=>updateFilter("type",e.target.value)}><option value="ALL">{t("Tutti","All")}</option>{rowTypes.map(r=><option key={r} value={r}>{types[r]?.[index]??r}</option>)}</select></label>
          <label>{t("Campo SEO","SEO field")}<select style={input} value={filters.field} onChange={e=>updateFilter("field",e.target.value)}><option value="ALL">{t("Tutti","All")}</option>{Object.entries(fieldNames).filter(([v])=>v!=="OTHER").map(([v,n])=><option key={v} value={v}>{n[index]}</option>)}</select></label>
          <label className="seo-search">{t("Cerca contenuto","Search content")}<input style={input} value={filters.search} placeholder={t("Nome, testo o campo…","Name, text or field…")} onChange={e=>updateFilter("search",e.target.value)}/></label>
          <button className="aca-btn" onClick={()=>{setFilters({status:"ALL",type:"ALL",field:"ALL",search:""});setPage(1);setSelectedId("");setDraft(null);}}>{t("Azzera filtri","Reset filters")}</button>
        </div>
        {snapshot?.truncated&&<div className="seo-studio-warning">{t("Risultati parziali: raggiunto il limite di "+snapshot.limit+" campi candidati più recenti per lingua. I contatori si riferiscono soltanto al campione.","Partial results: limit of "+snapshot.limit+" latest candidate fields per language reached. Counts refer only to this sample.")}</div>}
        {loading?<div className="seo-studio-empty" role="status">{t("Caricamento dei dati SEO…","Loading SEO data…")}</div>:error?<div className="seo-studio-warning" role="alert">{t("Impossibile caricare i dati SEO. Premi Aggiorna dati per riprovare.","Could not load SEO data. Press Refresh data to retry.")}</div>:visible.length===0?<div className="seo-studio-empty">{rows.length?t("Nessun risultato corrisponde ai filtri.","No results match the filters."):t("Nessun campo SEO registrato per questa lingua. Esegui una scansione.","No SEO fields recorded for this language. Run a scan.")}</div>:
          <div className="seo-studio-list">{visible.slice((visiblePage-1)*PAGE,visiblePage*PAGE).map(r=><button key={r.id} className={"seo-studio-row"+(focused?.id===r.id?" selected":"")} type="button" aria-pressed={focused?.id===r.id} onClick={()=>select(r)}>
            <div className="seo-row-main"><strong>{resourceName(r)}</strong><small>{types[r.resourceType]?.[index]??r.resourceType} · {fieldNames[r.audit.field][index]}</small><span>{r.translatedValue||t("Traduzione non disponibile","Translation unavailable")}</span></div>
            <div className="seo-row-meta">{chip(r)}<small>{r.translatedValue?r.audit.length+" "+t("car.","chars"):"—"}</small></div>
          </button>)}</div>}
        <div className="seo-studio-pagination"><small>{visible.length?((visiblePage-1)*PAGE+1)+"–"+Math.min(visiblePage*PAGE,visible.length)+" / "+visible.length:"0"}</small><div className="aca-actions"><button className="aca-btn" disabled={visiblePage<=1} onClick={()=>setPage(p=>Math.max(1,p-1))}>{t("Precedente","Previous")}</button><button className="aca-btn" disabled={visiblePage>=visiblePages} onClick={()=>setPage(p=>Math.min(visiblePages,p+1))}>{t("Successiva","Next")}</button></div></div>
        {counts.empty>0&&<small>{t(counts.empty+" campi con sorgente vuota: non richiedono traduzione.",counts.empty+" empty source fields: no translation required.")}</small>}
      </div>
      <div className="seo-studio-right">
        <div className="seo-studio-panel"><div className="seo-studio-panel-heading"><h2>{t("Dettaglio contenuto","Content detail")}</h2>{focused&&chip(focused)}</div>
          {focused?<><h3>{resourceName(focused)}</h3><div className="seo-studio-field-label">{fieldNames[focused.audit.field][index]} · {activeLocale.toUpperCase()}</div>
            <ResourceLinks it={it} read={read} gid={focused.gid} locale={activeLocale}/>
            <div className="seo-studio-compare"><div><strong>{t("Originale","Original")} ({focused.sourceLocale.toUpperCase()})</strong><p>{focused.sourceValue||"—"}</p></div><div><strong>{t("Traduzione registrata","Recorded translation")} ({activeLocale.toUpperCase()})</strong><p>{focused.translatedValue||"—"}</p></div></div>
            <small>{t("Dato rilevato","Recorded at")}: {date(focused.scannedAt,language)} · {focused.audit.length} {t("caratteri","characters")} · {t("Intervallo indicativo","Suggested range")}: {suggestedRange(focused.audit.field,it)}</small>
            <div className="seo-studio-findings">{focused.result==="OUTDATED"&&<p>{t("Il testo sorgente è cambiato: la traduzione registrata potrebbe non corrispondere più.","The source changed: the recorded translation may no longer match.")}</p>}{focused.result==="MISSING"&&<p>{t("La scansione ha registrato un campo senza traduzione.","The scan recorded an untranslated field.")}</p>}
              {focused.result!=="EMPTY_SOURCE"&&focused.audit.findings.map(f=><div key={f.code} className="seo-studio-warning">{findingText(f,it)}</div>)}
              {focused.result==="PASS"&&<p className="seo-studio-good">{t("Nessun avviso nei controlli editoriali.","No warnings in editorial checks.")}</p>}
            </div>
            {focused.candidate&&<div className="seo-studio-proposal"><strong>{t("Proposta nel lavoro","Job proposal")} · {itemStates[focused.candidate.status][index]}</strong><p>{focused.candidate.value??"—"}</p><button className="aca-btn" onClick={()=>onReview(focused.candidate!.jobId,focused.candidate!.id,focused.candidate!.status)}>{focused.candidate.status==="PUBLISHED"?t("Apri storico","Open history"):t("Apri in Revisione","Open in Review")} →</button></div>}
            <div className="aca-actions"><button className="aca-btn aca-btn-primary" onClick={()=>openDraft(focused)}>{t("Prova una modifica","Try an edit")}</button>{!focused.candidate&&<button className="aca-btn" onClick={onScan}>{t("Vai alla scansione","Go to scan")}</button>}</div>
          </>:<div className="seo-studio-empty">{t("Seleziona un contenuto dall’elenco per visualizzare testi, avvisi e collegamenti.","Select content to inspect texts, warnings and links.")}</div>}
        </div>
        <div className="seo-studio-panel"><div className="seo-studio-panel-heading"><h2>{t("Laboratorio SEO","SEO draft checker")}</h2>{draft&&<button className="aca-btn" onClick={()=>setDraft(null)}>{t("Svuota","Clear")}</button>}</div>
          <p className="seo-help">{t("Prova un testo senza salvare, tradurre con IA o pubblicare. Le correzioni definitive si fanno in Revisione o Shopify.","Try text without saving, AI translation or publishing. Make final edits in Review or Shopify.")}</p>
          {!draft?<button className="aca-btn" onClick={()=>setDraft({key:"meta_title",value:"",locale:activeLocale||"en",from:""})}>{t("Nuovo test","New test")}</button>:<>
            <div className="seo-studio-filters"><label>{t("Campo","Field")}<select style={input} value={seoFieldType(draft.key)} onChange={e=>setDraft({...draft,key:({TITLE:"meta_title",DESCRIPTION:"meta_description",HANDLE:"handle",ALT:"image_alt"} as Record<string,string>)[e.target.value],from:""})}>{Object.entries(fieldNames).filter(([k])=>k!=="OTHER").map(([k,n])=><option key={k} value={k}>{n[index]}</option>)}</select></label><label>{t("Lingua del test","Test language")}<select style={input} value={draft.locale} onChange={e=>setDraft({...draft,locale:e.target.value,from:""})}>{[...new Set([...(snapshot?.locales??[]),draft.locale])].map(l=><option key={l} value={l}>{fmt(l,language)} ({l})</option>)}</select></label></div>
            <textarea style={{...input,minHeight:100,resize:"vertical"}} aria-label={t("Testo SEO proposto","Proposed SEO text")} value={draft.value} placeholder={t("Inserisci il testo da controllare…","Enter text to check…")} onChange={e=>setDraft({...draft,value:e.target.value})}/>
            <div className="seo-studio-meter"><span>{audit?.length??0} {t("caratteri","characters")}</span><strong>{t("Obiettivo indicativo","Suggested range")}: {suggestedRange(seoFieldType(draft.key),it)}</strong></div>
            {audit&&<div className="seo-studio-findings">{audit.findings.length?audit.findings.map(f=><div key={f.code} className="seo-studio-warning">{findingText(f,it)}</div>):<p className="seo-studio-good">{t("Nessun avviso editoriale.","No editorial warnings.")}</p>}</div>}
            {(titleField||descField)&&draft.value.trim()&&<div className="seo-studio-snippet"><small>{t("Anteprima indicativa nei motori di ricerca","Illustrative search result preview")}</small><div className="seo-snippet-title">{titleField?draft.value:(draft.from&&draft.locale===activeLocale?companion("TITLE"):null)||t("Titolo non disponibile","Title unavailable")}</div><p>{descField?draft.value:(draft.from&&draft.locale===activeLocale?companion("DESCRIPTION"):null)||t("Descrizione non disponibile","Description unavailable")}</p></div>}
          </>}
        </div>
        <details className="seo-studio-panel"><summary>{t("Cosa controlla la SEO internazionale?","What does international SEO check?")}</summary><ul><li>{t("Titolo: descrive il contenuto nella lingua del cliente. 25–60 caratteri sono una guida editoriale.","Title: describes content in the customer’s language. 25–60 characters is an editorial guide.")}</li><li>{t("Descrizione: riassume il contenuto. Indicativamente 70–160 caratteri.","Description: summarizes content. Around 70–160 characters.")}</li><li>{t("Handle: controlla la forma dell’indirizzo; non lo modifica. ALT: controlla la forma del testo, non l’immagine.","Handle: checks address format, never changes it. ALT: checks text form, not the image.")}</li></ul><small>{t("Non verifica indicizzazione, canonical, hreflang, disponibilità Markets, posizionamento o qualità semantica. Le soglie non sono requisiti di Google.","Does not check indexing, canonical, hreflang, Markets availability, ranking or semantic quality. Thresholds are not Google requirements.")}</small></details>
      </div>
    </div>
  </section>;
}
const studioCss=`
.aca-seo-studio{display:grid;gap:16px;color:#21374e}
.seo-studio-intro,.seo-studio-panel-heading,.seo-studio-pagination,.seo-studio-meter{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.seo-studio-intro h1,.seo-studio-panel h2,.seo-studio-panel h3{margin:0;color:#153b80}
.seo-studio-intro h1{font-size:23px}.seo-studio-intro p,.seo-help{color:#647487;margin:6px 0;font-size:13px}
.seo-studio-scope{padding:13px 15px;border:1px solid #dbe5ed;background:#f2f7fb;border-radius:12px;display:flex;align-items:center;flex-wrap:wrap;gap:10px;font-size:12px}
.seo-studio-scope span{flex:1;min-width:190px;color:#607185}
.seo-studio-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.seo-studio-kpi{background:white;border:1px solid #e4e6ea;border-radius:12px;padding:14px;text-align:left;color:#203a59;cursor:pointer;display:grid;gap:5px;font:inherit}
.seo-studio-kpi.active{border:2px solid #254b91;background:#eef3fc;padding:13px}.seo-studio-kpi strong{font-size:26px;color:#16418a}.seo-studio-kpi span{font-size:12px;font-weight:650}
.seo-studio-layout{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:15px;align-items:start}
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
`;
