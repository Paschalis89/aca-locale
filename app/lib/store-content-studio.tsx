import {ContentIdentity} from "./content-preview";
import {FieldInspector} from "./field-inspector";
import {ScanLoading} from "./scan-loading";
import { useEffect, useRef, useState } from "react";
import { ResourceLinks, useAvailability, type ExistingClaim, type Report } from "./scan-availability";
import { reviewFieldTitle } from "./review-studio";
import { reconcilePage, selectedBatch, toggleContent, STORE_MAX_CONTENTS, type Selection } from "./store-content-domain";
import "./store-content-studio.css";

type Read = (url:string,options?:RequestInit,debug?:boolean)=>Promise<any>;
type State = ReturnType<typeof useAvailability>;
type Resource = Report["resources"][number];
type Props = {it:boolean; scope:string; state:State; read:Read; busy:boolean;
  openClaim:(claim:ExistingClaim)=>void;
  openJob:(claim:ExistingClaim)=>void;
  create:(ids:string[],maxItems:number)=>Promise<{id:string;totalItems:number}>;
  prepare:()=>void;canCreate?:boolean};

const text=(it:boolean,a:string,b:string)=>it?a:b;
function claimLabel(status:string,it:boolean) {
  return status==="APPROVED"?text(it,"Apri approvazione","Open approval"):
    ["VALIDATED","NEEDS_REVIEW"].includes(status)?text(it,"Apri revisione","Open review"):text(it,"Apri lavoro","Open job");
}
function Pager({state,it,busy}:{state:State;it:boolean;busy?:boolean}) {
  const r=state.report;
  if(!r||r.pages<=1)return null;
  return <div className="aca-sc-pagination"><button type="button" className="aca-btn" disabled={busy||r.page<=1} onClick={()=>state.choose(r.group,r.page-1)}>{text(it,"← Precedente","← Previous")}</button>
    <small>{r.page} / {r.pages}</small><button type="button" className="aca-btn" disabled={busy||r.page>=r.pages} onClick={()=>state.choose(r.group,r.page+1)}>{text(it,"Successiva →","Next →")}</button></div>;
}
function ResourceFields({scope,resource,it,read,openClaim,openJob,busy}:{scope:string;resource:Resource;it:boolean;read:Read;openClaim:Props["openClaim"];openJob:Props["openJob"];busy:boolean}){
  const params=new URLSearchParams(scope);params.set("resource",resource.gid);
  const state=useAvailability(params.toString(),read,"resource-fields");
  const r=state.report;
  const [opened,setOpened]=useState<{id:string;view:"compare"|"jobs"}|null>(null);
  const toggleInspector=(id:string,view:"compare"|"jobs")=>setOpened(old=>old?.id===id&&old.view===view?null:{id,view});
  const labels={available:text(it,"Da tradurre","Available"),assigned:text(it,"Già assegnato","Assigned"),uri:text(it,"URL escluso","Excluded URL"),translated:text(it,"Tradotto","Translated"),empty:text(it,"Sorgente vuota","Empty source"),excluded:text(it,"Campo escluso","Excluded field")};
  const technical=(f:Report["fields"][number])=>f.type==="URI"||f.key==="handle"||f.category==="uri"||f.category==="empty"||f.category==="excluded";
  const name=(f:Report["fields"][number])=>f.key==="handle"?"URL":r?.type==="ARTICLE"&&["body","body_html"].includes(f.key)?text(it,"Corpo dell'articolo","Article body"):reviewFieldTitle(f.key,it?"it":"en");
  const tech=r?.fields.filter(technical)??[];
  return <div className="aca-sc-fields">
    <strong>{text(it,"Dettagli delle traduzioni","Translation details")}</strong>
    {!r?<div>{state.error? <>{text(it,"Non è stato possibile leggere i campi.","Could not load fields.")} <button type="button" className="aca-btn" onClick={state.refresh}>{text(it,"Riprova","Retry")}</button></>:<ScanLoading it={it} title={text(it,"Caricamento campi…","Loading fields…")}/>}</div>:
      !r.fields.length?<small>{text(it,"Nessun campo nei dati registrati.","No fields in recorded data.")}</small>:
      <>{r.fields.filter(f=>!technical(f)).map(f=><div className="aca-sc-field aca-sc-field-detail" key={f.id}>
        <div className="aca-sc-field-heading"><b>{name(f)}</b><span className="aca-sc-badge" data-bucket={f.category==="translated"?"complete":f.category==="available"?"needsWork":"assignedOnly"}>{labels[f.category]}</span>
          {f.stage&&<span className="aca-sc-badge" data-bucket="assignedOnly">{f.stage==="review"?text(it,"In revisione","In review"):f.stage==="approved"?text(it,"Approvato","Approved"):text(it,"In elaborazione","Processing")}</span>}
          {f.status==="OUTDATED"&&<small>{text(it,"Da aggiornare","Outdated")}</small>}{f.duplicate&&<small>{text(it,"Più proposte attive","Multiple active proposals")}</small>}</div>
        <div className="aca-sc-field-actions"><button type="button" className="aca-btn" aria-expanded={opened?.id===f.id&&opened.view==="compare"} onClick={()=>toggleInspector(f.id,"compare")}>{opened?.id===f.id&&opened.view==="compare"?text(it,"Chiudi confronto","Close comparison"):text(it,"Confronta testo","Compare text")}</button>
          <button type="button" className="aca-btn" disabled={busy} aria-expanded={opened?.id===f.id&&opened.view==="jobs"} onClick={()=>toggleInspector(f.id,"jobs")}>{opened?.id===f.id&&opened.view==="jobs"?text(it,"Chiudi lavori","Close jobs"):text(it,"Apri lavoro","Open job")} →</button>
          {f.claims.filter(claim=>["APPROVED","VALIDATED","NEEDS_REVIEW"].includes(claim.status)).map((claim,i)=><button type="button" disabled={busy} className="aca-btn" key={claim.id} onClick={()=>openClaim(claim)}>{claimLabel(claim.status,it)}{f.claims.length>1?" #"+(i+1):""} →</button>)}</div>
        {opened?.id===f.id&&<FieldInspector key={f.id+"|"+opened.view} view={opened.view} scope={scope} gid={resource.gid} fieldId={f.id} source={r.source} it={it} read={read} openJob={openJob} busy={busy}/>}
      </div>)}
      {tech.length>0&&<details className="aca-sc-tech"><summary>{text(it,"Campi tecnici o vuoti in questa pagina","Technical or empty fields on this page")} · {tech.length}</summary>{tech.map(f=><div key={f.id} className="aca-sc-field"><b>{name(f)}</b><small>{f.category==="empty"?labels.empty:f.category==="excluded"?text(it,"Campo tecnico o formato non supportato · escluso dai lavori","Technical field or unsupported format · excluded from jobs"):text(it,"URL tecnico · non incluso nei lavori","Technical URL · excluded from jobs")}</small></div>)}</details>}</>}
    <Pager state={state} it={it} busy={busy}/>
  </div>;
}
export function StoreContentResults({it,scope,state,read,busy,openClaim,openJob,create,prepare,canCreate=true}:Props) {
  const [picked,setPicked]=useState<Selection>({});
  const [expanded,setExpanded]=useState<string|null>(()=>{const p=new URLSearchParams(scope);return p.get("resource")??p.get("product");});
  const [confirm,setConfirm]=useState(false);
  const [error,setError]=useState<string|null>(null);
  const [created,setCreated]=useState<{id:string;totalItems:number}|null>(null);
  const [submitting,setSubmitting]=useState(false);
  const lock=useRef(false);
  const r=state.report;
  useEffect(()=>{if(r){setPicked(prev=>reconcilePage(prev,r.resources));setConfirm(false);}},[r]);
  const batch=selectedBatch(picked);
  const locked=busy||submitting;
  const titleOf=(resource:Resource)=>resource.title||"#"+resource.gid.split("/").pop();
  async function submit(){
    if(!canCreate||lock.current||locked||!r||!batch.gids.length||!batch.maxItems||!confirm)return;
    lock.current=true;setSubmitting(true);setError(null);setCreated(null);setConfirm(false);
    try {
      const job=await create(batch.gids,batch.maxItems);
      if(!job?.id||!Number.isInteger(job.totalItems)||job.totalItems<1||job.totalItems>batch.maxItems)throw new Error("Unexpected job response");
      setPicked({});setExpanded(null);setCreated(job);
    }catch{
      // A transport failure can mean the server accepted the request. Do not retry automatically.
      setPicked({});
      setError(text(it,"Creazione non confermata. Controlla Lavori e aggiorna la disponibilità prima di riprovare.","Creation not confirmed. Check Jobs and refresh availability before retrying."));
    }finally{state.refresh();lock.current=false;setSubmitting(false);}
  }
  const choose=(group:string)=>{setExpanded(null);setConfirm(false);state.choose(group)};
  const toggle=(resource:Resource)=>{setConfirm(false);setPicked(prev=>toggleContent(prev,resource.gid,titleOf(resource),resource.available))};
  return <section className={r?.type==="METAOBJECT"&&canCreate?"aca-sc-results aca-13d22-metaobject-job":"aca-sc-results"} aria-label={text(it,"Risultati della scansione","Scan results")}>
    <header className="aca-sc-head"><div><h2>{text(it,"Risultati della scansione","Scan results")}</h2>
      <small>{r? r.source.toUpperCase()+" → "+r.locale.toUpperCase()+" · "+text(it,"Dati registrati e lavori attuali","Recorded scan data and current work"):text(it,"Verifica dei campi registrati","Checking recorded fields")}</small></div>
      <button type="button" className="aca-btn" disabled={locked} onClick={()=>{setPicked({});setConfirm(false);setExpanded(null);state.refresh()}}>{text(it,"Aggiorna disponibilità","Refresh availability")}</button>
    </header>
    {created&&<div className="aca-sc-notice success" role="status"><div><b>{text(it,"Lavoro creato","Job created")} · {created.totalItems} {text(it,"campi accodati","fields queued")}</b><small>{text(it,"Le traduzioni seguono le impostazioni del negozio. Nessuna pubblicazione avviata dalla scansione.","Translations follow shop settings. No publication started by scanning.")}</small></div>
      <button type="button" className="aca-btn" disabled={locked} onClick={()=>openClaim({id:"",jobId:created.id,status:"PENDING"})}>{text(it,"Apri lavoro →","Open job →")}</button></div>}
    {error&&<div role="alert" className="aca-sc-notice warning">{error}</div>}
    {!r?<>{state.error?<p role="alert">{text(it,"Disponibilità non verificata. Premi Aggiorna disponibilità.","Availability not verified. Refresh availability.")}</p>:<ScanLoading it={it} title={text(it,"Caricamento risultati…","Loading results…")}/>}</>:(()=>{
      const c=r.counts,m=r.planner.metrics,t=r.planner.resources;
      const covered=r.textTotal?Math.round(r.translatedText*100/r.textTotal):null;
      const tabs=[
        ["resources",text(it,"Tutti","All"),t.total],
        ["resources-needs-work",text(it,"Da lavorare","Needs work"),t.needsWork],
        ["resources-assigned",text(it,"Solo lavori esistenti","Existing work only"),t.assignedOnly],
        ["resources-complete",text(it,"Completati","Complete"),t.complete],
        ["resources-no-text",text(it,"Senza testi","No text"),t.noText],
      ] as const;
      const fieldsTabs=[
        ["available",text(it,"Nuovi campi","New fields"),c.available],
        ["assigned",text(it,"Mancanti assegnati","Assigned missing"),c.assigned],
        ["processing",text(it,"In elaborazione","Processing"),m.processing],
        ["review",text(it,"In revisione","To review"),m.review],
        ["approved",text(it,"Approvati","Approved"),m.approved],
        ["translated",text(it,"Tradotti (anche URL)","Translated (incl. URLs)"),c.translated],
        ["uri",text(it,"URL mancanti esclusi","Excluded missing URLs"),c.uri],
        ["empty",text(it,"Sorgenti vuote","Empty sources"),c.empty],
        ["duplicates",text(it,"Duplicati attivi","Active duplicates"),m.duplicates],
      ] as const;
      const byContent=r.group.startsWith("resources");
      return <>
        <div className="aca-sc-kpis">{[
          [text(it,"Contenuti censiti","Scanned content"),t.total,"blue"],
          [text(it,"Completati","Complete"),t.complete,"green"],
          [text(it,"Con nuovi testi","With new text"),t.needsWork,"orange"],
          [text(it,"Testi tradotti","Translated text"),r.translatedText,"green"],
          [text(it,"Testi mancanti già assegnati","Missing text assigned"),c.assigned,"blue"],
          [text(it,"Nuovi testi da tradurre","New text to translate"),c.available,"orange"],
        ].map(([label,n,color])=><div key={label} data-color={color}><small>{label}</small><strong>{n}</strong></div>)}</div>
        <div className="aca-sc-coverage"><div className="aca-sc-coverage-title"><strong>{text(it,"Copertura dei testi","Text coverage")}</strong><b>{covered===null?"—":covered+"%"} · {r.translatedText}/{r.textTotal}</b></div>
          {r.textTotal>0&&<div className="aca-sc-track" role="img" aria-label={r.translatedText+"/"+r.textTotal}>
            <span style={{width:100*r.translatedText/r.textTotal+"%"}}/><span style={{width:100*c.assigned/r.textTotal+"%"}}/><span style={{width:100*c.available/r.textTotal+"%"}}/></div>}
          <div className="aca-sc-legend"><span>{r.translatedText} {text(it,"tradotti","translated")}</span><span>{c.assigned} {text(it,"già assegnati","assigned")}</span><span>{c.available} {text(it,"disponibili","available")}</span></div>
        </div>
        <div className="aca-sc-exclusions"><b>{c.uri} {text(it,"URL mancanti esclusi","excluded missing URLs")}</b> · {c.empty} {text(it,"sorgenti vuote","empty sources")}. {!!c.excluded&&<>{c.excluded} {text(it,"campi tecnici o non supportati esclusi","excluded technical or unsupported fields")}. </>}{text(it,"Non entrano nei lavori.","Not included in jobs.")}</div>
        {c.available===0&&<div className="aca-sc-notice success"><div><b>{c.assigned||m.revisionOfTranslated?text(it,"Nessun nuovo lavoro necessario","No new job needed"):r.textTotal?text(it,"Tutti i testi censiti sono tradotti","All recorded texts are translated"):text(it,"Nessun testo traducibile nei dati censiti","No translatable text in recorded data")}</b>
          <small>{c.assigned||m.revisionOfTranslated?text(it,"I campi già assegnati restano nei lavori esistenti.","Assigned fields remain in their existing jobs."):text(it,"Gli URL e le sorgenti vuote non richiedono un lavoro.","URLs and empty sources do not require a job.")}</small></div>
          {!!(c.assigned||m.revisionOfTranslated)&&<button type="button" className="aca-btn" disabled={locked} onClick={()=>choose(c.assigned?"assigned":m.review?"review":m.approved?"approved":"processing")}>{text(it,"Vedi proposte esistenti","View existing proposals")} →</button>}</div>}
        {m.revisionOfTranslated>0&&<small>{m.revisionOfTranslated} {text(it,"testi già tradotti hanno una revisione aperta; non sono nuovi testi.","translated texts have an open revision; they are not new texts.")}</small>}
        {m.duplicates>0&&<div role="alert" className="aca-sc-notice warning">{m.duplicates} {text(it,"campi con più proposte attive. Controlla i duplicati nei dettagli tecnici.","fields with multiple active proposals. Check duplicates in technical details.")}</div>}
        {!canCreate&&<div className="aca-sc-notice">{text(it,"Per questo tipo di risorsa la creazione manuale del lavoro non è abilitata. Puoi controllare i campi e i lavori esistenti.","Manual job creation is not enabled for this resource type. You can inspect fields and existing jobs.")}</div>}
        <header className="aca-sc-head aca-sc-list-heading"><h3>{text(it,"Contenuti analizzati","Scanned content")}</h3>
          {canCreate&&c.available>0&&<button className="aca-btn" type="button" disabled={locked} onClick={prepare}>{r.product||r.resource?text(it,"Crea lavoro per questa risorsa →","Create job for this resource →"):text(it,"Lavoro per tutto il tipo →","Job for the entire type →")}</button>}</header>
        <div className="aca-sc-tabs" role="group" aria-label={text(it,"Filtra contenuti","Filter content")}>{tabs.map(([value,label,n])=><button type="button" key={value} className="aca-btn" aria-pressed={r.group===value} disabled={locked} onClick={()=>choose(value)}>{label} <b>{n}</b></button>)}</div>
        <details className="aca-sc-tech"><summary>{text(it,"Filtra per singolo campo e stato","Filter individual fields and states")}</summary><div className="aca-sc-tabs">{fieldsTabs.map(([value,label,n])=><button type="button" key={value} className="aca-btn" aria-pressed={r.group===value} disabled={locked} onClick={()=>choose(value)}>{label} · {n}</button>)}</div></details>
        {canCreate&&byContent&&r.resources.some(item=>item.available>0)&&<div className="aca-sc-selection-tools"><button type="button" className="aca-btn" disabled={locked||Object.keys(picked).length>=STORE_MAX_CONTENTS} onClick={()=>{setConfirm(false);setPicked(prev=>r.resources.reduce((acc,item)=>acc[item.gid]?acc:toggleContent(acc,item.gid,titleOf(item),item.available),prev))}}>{text(it,"Seleziona disponibili in questa pagina","Select available on this page")}</button><small>{text(it,"La selezione resta attiva tra le pagine (max 100 contenuti).","Selection persists across pages (max 100 contents).")}</small></div>}
        <div className="aca-sc-list">{byContent?r.resources.map(resource=>{
          const selected=!!picked[resource.gid],open=expanded===resource.gid;
          const badge=resource.available>0?text(it,`${resource.available} disponibili`,`${resource.available} available`):resource.bucket==="complete"?text(it,"Completato","Complete"):resource.bucket==="assignedOnly"?text(it,"Già assegnato","Assigned"):text(it,"Senza testi","No text");
          return <article className="aca-sc-row" key={resource.gid}>
            <div className="aca-sc-row-main">
              {canCreate&&<input type="checkbox" checked={selected} disabled={locked||(!selected&&(!resource.available||Object.keys(picked).length>=STORE_MAX_CONTENTS))} onChange={()=>toggle(resource)} aria-label={text(it,"Seleziona ","Select ")+titleOf(resource)}/>}
              <div className="aca-sc-row-text"><ContentIdentity gid={resource.gid} it={it}><strong>{titleOf(resource)}</strong><small>{resource.translatedText}/{resource.textTotal} {text(it,"testi tradotti","texts translated")}{resource.assigned>0?" · "+resource.assigned+" "+text(it,"assegnati","assigned"):""}</small>
                {resource.textTotal>0&&<div className="aca-sc-track mini"><span style={{width:100*resource.translatedText/resource.textTotal+"%"}}/><span style={{width:100*resource.assigned/resource.textTotal+"%"}}/><span style={{width:100*resource.available/resource.textTotal+"%"}}/></div>}
              </ContentIdentity></div>
              <span className="aca-sc-badge" data-bucket={resource.bucket}>{badge}</span>
              <button type="button" className="aca-btn" aria-expanded={open} disabled={locked} onClick={()=>setExpanded(open?null:resource.gid)}>{text(it,open?"Chiudi dettagli":"Dettagli traduzione",open?"Close details":"Translation details")} {open?"⌃":"⌄"}</button>
            </div>
            <div className="aca-sc-row-meta"><span>{resource.review} {text(it,"da revisionare","to review")} · {resource.approved} {text(it,"approvati","approved")} · {resource.processing} {text(it,"in elaborazione","processing")} · {resource.uri} {text(it,"URL esclusi","excluded URLs")}</span>
              <ResourceLinks gid={resource.gid} it={it} locale={r.locale} read={read} compact/></div>
            {open&&<ResourceFields key={resource.gid} scope={scope} resource={resource} it={it} read={read} openClaim={openClaim} openJob={openJob} busy={locked}/>}
          </article>;}):r.fields.map(f=><article className="aca-sc-row" key={f.id}><ContentIdentity gid={f.gid} it={it}><strong>{f.title||"#"+f.gid.split("/").pop()}</strong><small>{f.key==="handle"?"URL":reviewFieldTitle(f.key,it?"it":"en")} · {f.status}</small></ContentIdentity><div className="aca-resource-links">{f.claims.map(claim=><button key={claim.id} disabled={locked} className="aca-btn" type="button" onClick={()=>openClaim(claim)}>{claimLabel(claim.status,it)} →</button>)}</div><ResourceLinks gid={f.gid} it={it} locale={r.locale} read={read} compact/></article>)}
          {!(byContent?r.resources.length:r.fields.length)&&<p className="aca-sc-empty">{text(it,"Nessun risultato per questo filtro.","No results for this filter.")}</p>}</div>
        <Pager state={state} it={it} busy={locked}/>
        {canCreate&&batch.gids.length>0&&<div className="aca-sc-selection">
          <div><b>{batch.gids.length} {text(it,"contenuti selezionati","contents selected")} · {batch.fields} {text(it,"campi rilevati","fields found")}</b><small>{text(it,"Il server ricalcola i campi disponibili al momento della creazione. Nessun campo di altri contenuti verrà aggiunto.","The server recalculates eligibility at creation. No fields from other content are added.")}</small></div>
          <details><summary>{text(it,"Visualizza selezione","View selection")}</summary>{Object.entries(picked).map(([gid,item])=><div key={gid} className="aca-sc-selected-item"><span>{item.title} · {item.available}</span><button type="button" disabled={locked} className="aca-btn" onClick={()=>{setConfirm(false);setPicked(prev=>toggleContent(prev,gid,item.title,item.available))}}>{text(it,"Rimuovi","Remove")}</button></div>)}</details>
          {batch.fields>batch.maxItems&&<small>{text(it,`Limite 500: vengono accodati al massimo ${batch.maxItems} campi. Aggiorna e seleziona il lotto successivo.`,`Limit 500: at most ${batch.maxItems} fields will be queued. Refresh and select the next batch.`)}</small>}
          {confirm?<div className="aca-sc-confirm"><p>{text(it,`Confermi la traduzione a consumo di un massimo di ${batch.maxItems} campi? Verrà creato un lavoro, senza modificare le regole di revisione o pubblicazione.`,`Confirm metered translation of up to ${batch.maxItems} fields? A job will be created, without changing review or publication rules.`)}</p><button className="aca-btn" type="button" disabled={locked} onClick={()=>setConfirm(false)}>{text(it,"Annulla","Cancel")}</button><button className="aca-btn aca-btn-primary" type="button" disabled={locked} onClick={()=>void submit()}>{text(it,"Conferma e crea lavoro","Confirm and create job")}</button></div>:
            <div className="aca-resource-links"><button className="aca-btn" type="button" disabled={locked} onClick={()=>setPicked({})}>{text(it,"Azzera selezione","Clear selection")}</button><button type="button" className="aca-btn aca-btn-primary" disabled={locked} onClick={()=>setConfirm(true)}>{text(it,"Prepara lavoro selezionato","Prepare selected job")} · {batch.maxItems}</button></div>}
        </div>}
      </>;
    })()}
  </section>;
}
