import {useEffect,useRef,useState} from "react";
import {allGroupDecisions,changeDecision,guideSummary,nextOpenGroup,replaceGuidedPassage,guidedStatusText,type guideApprovalStatus,type GuidedPlan,type GuidedDecision} from "./guided-glossary-review";

type Props={plan:GuidedPlan;value:string;html:boolean;it:boolean;busy:boolean;decisions:GuidedDecision[];
  status:ReturnType<typeof guideApprovalStatus>;initialMissing?:number;onDraftDirty:(dirty:boolean)=>void;onDecisions:(decisions:GuidedDecision[])=>void;onEdit:(value:string)=>void;onLocate:(start:number,end:number)=>void;onCheck:()=>void;onReset:()=>void};
type Confirmation={mode:"one"|"group"|"document";groupId?:string;occurrenceId?:string;passageId?:string;count:number};

function highlighted(value:string,terms:string[]){
  const escaped=[...new Set(terms.filter(t=>t.trim()))].sort((a,b)=>b.length-a.length).map(s=>s.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"));
  if(!escaped.length)return value;
  const regex=new RegExp(escaped.join("|"),"giu");
  const parts:React.ReactNode[]=[];
  let cursor=0;
  for(const match of value.matchAll(regex)){
    const index=match.index??0;
    parts.push(value.slice(cursor,index),<mark key={index}>{match[0]}</mark>);
    cursor=index+match[0].length;
  }
  parts.push(value.slice(cursor));return parts;
}

export function GuidedGlossaryReviewPanel({plan,value,html,it,busy,decisions,status,initialMissing,onDraftDirty,onDecisions,onEdit,onLocate,onCheck,onReset}:Props){
  const [groupId,setGroupId]=useState<string|null>(null);
  const [index,setIndex]=useState(0);
  const [passageId,setPassageId]=useState<string|null>(null);
  const [edit,setEdit]=useState<string|null>(null);
  const [search,setSearch]=useState("");
  const [filter,setFilter]=useState<"related"|"matches"|"all">("related");
  const [confirmation,setConfirmation]=useState<Confirmation|null>(null);
  const [reason,setReason]=useState("");
  const [confirmedAll,setConfirmedAll]=useState(false);
  const [localError,setLocalError]=useState("");
  const editor=useRef<HTMLTextAreaElement>(null);
  const activeCard=useRef<HTMLDivElement>(null);
  const confirmCard=useRef<HTMLDivElement>(null);
  const advanceFrom=useRef<string|null>(null);
  const [resultLimit,setResultLimit]=useState(40);
  const summary=guideSummary(plan,decisions);
  const current=summary.groups.find(g=>g.group.id===groupId);
  const group=current?.group;
  const occurrence=group?.occurrences[Math.min(index,group.occurrences.length-1)];
  const related=new Set(occurrence?.relatedPassageIds??[]);
  const matches=new Set(group?.matchingPassageIds??[]);
  const filtered=plan.passages.filter(p=>(filter==="all"||filter==="related"&&related.has(p.id)||filter==="matches"&&matches.has(p.id))&&(!search.trim()||p.text.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())));
  const passage=filtered.find(p=>p.id===passageId);
  const passageIndex=filtered.findIndex(p=>p.id===passage?.id);
  const pendingEdit=edit!==null&&edit!==passage?.text;
  const tr=(a:string,b:string)=>it?a:b;
  const disabled=busy||pendingEdit||confirmation!==null;
  const verified=status.kind==="ready"||status.kind==="remaining"||status.kind==="technical";
  const displayedResults=filtered.slice(0,resultLimit);
  useEffect(()=>{onDraftDirty(pendingEdit);},[pendingEdit]);
  useEffect(()=>()=>onDraftDirty(false),[]);
  // Keep the summary mounted during server checks. Move to the next unresolved
  // group only after the backend has verified the submitted decision set.
  useEffect(()=>{
    if(busy||!verified||!advanceFrom.current)return;
    const previous=advanceFrom.current;
    advanceFrom.current=null;
    const row=summary.groups.find(g=>g.group.id===previous);
    if(row?.remaining===0){
      const next=nextOpenGroup(plan,decisions,previous);
      openGroup(next);
    }
  },[busy,verified,decisions]);
  useEffect(()=>{if(groupId)activeCard.current?.scrollIntoView({block:"nearest",behavior:"smooth"});},[groupId]);
  useEffect(()=>{if(confirmation)confirmCard.current?.scrollIntoView({block:"nearest",behavior:"smooth"});},[confirmation]);
  function openGroup(id:string|null){
    setGroupId(id);setIndex(0);setEdit(null);setSearch("");setResultLimit(40);setConfirmation(null);setLocalError("");
    const first=plan.groups.find(g=>g.id===id)?.occurrences[0];
    setFilter(first?.relatedPassageIds?.length?"related":"all");
    setPassageId(first?.suggestedPassageId??null);
  }
  function navigate(n:number){
    if(disabled||!group)return;
    const hit=group.occurrences[n];
    setIndex(n);setEdit(null);setSearch("");setResultLimit(40);setLocalError("");
    setFilter(hit.relatedPassageIds?.length?"related":"all");setPassageId(hit.suggestedPassageId??null);
  }
  function chooseFilter(next:typeof filter){
    setFilter(next);setPassageId(null);setSearch("");setResultLimit(40);setEdit(null);setLocalError("");
  }
  function searchText(next:string){
    setSearch(next);setFilter("all");setPassageId(null);setResultLimit(40);setEdit(null);setLocalError("");
  }
  function begin(mode:Confirmation["mode"],id?:string){
    const row=summary.groups.find(g=>g.group.id===id);
    const count=mode==="document"?summary.remaining:mode==="group"?row?.remaining??0:1;
    if(!count||disabled||mode==="one"&&(!occurrence||!passage))return;
    setReason("");setConfirmedAll(false);
    setConfirmation({mode,groupId:id,count,occurrenceId:mode==="one"?occurrence?.id:undefined,passageId:mode==="one"?passage?.id:undefined});
  }
  function submitDecision(){
    if(!confirmation||!reason.trim()||busy||pendingEdit||confirmation.mode!=="one"&&!confirmedAll)return;
    const row=summary.groups.find(g=>g.group.id===confirmation.groupId);
    let next=decisions;
    if(confirmation.mode==="document")next=allGroupDecisions(plan,decisions,reason);
    else if(row)next=changeDecision(row.group,decisions,confirmation.mode==="group"?
      {groupId:row.group.id,all:true,reason:reason.trim()}:
      {groupId:row.group.id,occurrenceId:confirmation.occurrenceId,targetPassageId:confirmation.passageId,reason:reason.trim()});
    advanceFrom.current=confirmation.groupId??groupId??guideSummary(plan,next).groups.find(g=>g.remaining===0)?.group.id??null;
    setConfirmation(null);setReason("");setConfirmedAll(false);
    onDecisions(next);
  }
  function saveReplacement(){
    if(edit===null||!passage)return;
    const replacement=replaceGuidedPassage(value,passage,edit,html);
    if(replacement===null){setLocalError(tr("Il testo è cambiato: ricontrollalo.","Text changed: check again."));return;}
    setEdit(null);if(replacement!==value)onEdit(replacement);
  }
  function applyTerm(){
    if(!editor.current||edit===null||!group)return;
    const start=editor.current.selectionStart,end=editor.current.selectionEnd;
    if(start===end){setLocalError(tr("Seleziona prima le parole da sostituire.","Select the words to replace first."));return;}
    setEdit(edit.slice(0,start)+group.terms[0]+edit.slice(end));setLocalError("");
  }

  return <section className="aca-guided-review" aria-label={tr("Controllo glossario","Glossary review")}>
    <h3>{tr("Controllo glossario","Glossary review")}</h3>
    <div className="aca-stat-grid-3">
      <div><small>{tr("Regole da verificare","Rules to review")}</small><strong>{summary.openGroups}</strong></div>
      <div><small>{tr("Mancanze da gestire","Deficits remaining")}</small><strong>{summary.remaining}</strong></div>
      <div><small>{verified?tr("Eccezioni accettate","Accepted exceptions"):tr("Eccezioni selezionate","Selected exceptions")}</small><strong>{summary.accepted}</strong></div>
    </div>
    {initialMissing!==undefined&&initialMissing>summary.missing&&<small>{tr("Mancanze risolte correggendo il testo","Deficits resolved by editing the text")}: {initialMissing-summary.missing}</small>}
    <div className={status.kind==="ready"?"aca-guided-ready":"aca-guided-notice"} role="status" aria-live="polite">
      <strong>{guidedStatusText(status,summary.remaining,it)}</strong>
      {status.kind==="checking"||status.kind==="unverified"?<small>{tr("Non puoi approvare finché il controllo non termina.","Approval waits for the server check.")}</small>:null}
    </div>
    {summary.groups.map(row=>{
      const g=row.group;
      const sourceTerms=[...new Set(g.occurrences.map(o=>o.sourceTerm))].join(" / ");
      const expanded=groupId===g.id;
      const groupDecisions=decisions.filter(d=>d.groupId===g.id);
      return <div key={g.id} className={"aca-smart-group"+(expanded?" is-expanded":"")} ref={expanded?activeCard:undefined}>
        <div className="aca-actions" style={{justifyContent:"space-between"}}>
          <strong>{sourceTerms} → {g.terms.join(" / ")}</strong>
          <span className={row.remaining||!verified?"aca-smart-badge":"aca-smart-badge is-resolved"}>{row.remaining?tr(row.remaining+" mancanti",row.remaining+" missing"):verified?tr("Gestita","Handled"):tr("Da verificare","Pending check")}</span>
        </div>
        <div className="aca-guided-progress" aria-label={tr("Occorrenze trovate o accettate","Found or accepted occurrences")}><span style={{width:Math.min(100,100*(g.actualCount+row.accepted)/Math.max(1,g.expectedCount))+"%"}}/></div>
        <small>{g.actualCount}/{g.expectedCount} {tr("trovate","found")}{row.accepted?(" · "+row.accepted+" "+tr("eccezioni","exceptions")):""}</small>
        <div className="aca-actions">
          <button type="button" className="aca-btn" disabled={disabled} onClick={()=>openGroup(expanded?null:g.id)}>{expanded?tr("Chiudi analisi","Close analysis"):tr("Analizza occorrenze","Review occurrences")}</button>
          {row.remaining>0?<button type="button" className="aca-btn" disabled={disabled} onClick={()=>begin("group",g.id)}>{tr("Accetta tutte le "+row.remaining+" mancanze","Accept all "+row.remaining+" deficits")}</button>:null}
          {groupDecisions.length>0?<button type="button" className="aca-btn" disabled={disabled} onClick={()=>onDecisions(decisions.filter(d=>d.groupId!==g.id))}>{tr("Annulla eccezioni","Undo exceptions")}</button>:null}
        </div>
        {groupDecisions.length>0&&<details><summary>{tr("Motivazioni delle eccezioni","Exception reasons")}</summary>{groupDecisions.map((d,i)=><div key={i} className="aca-smart-reason"><small>{d.all?tr("Tutte le mancanze del gruppo","All group deficits"):tr("Singola occorrenza","Individual occurrence")}: {d.reason}</small>{!d.all&&<button type="button" className="aca-btn" disabled={disabled} onClick={()=>onDecisions(decisions.filter(x=>x!==d))}>{tr("Annulla","Undo")}</button>}</div>)}</details>}
        {expanded&&occurrence&&group&&<div className="aca-smart-detail">
          <div className="aca-actions" style={{justifyContent:"space-between"}}>
            <button type="button" className="aca-btn" disabled={disabled||index===0} onClick={()=>navigate(index-1)}>← {tr("Precedente","Previous")}</button>
            <strong>{tr("Occorrenza della regola","Rule occurrence")} {index+1}/{g.occurrences.length}</strong>
            <button type="button" className="aca-btn" disabled={disabled||index===g.occurrences.length-1} onClick={()=>navigate(index+1)}>{tr("Successiva","Next")} →</button>
          </div>
          <small>{tr("Queste sono tutte le occorrenze originali della regola. Il conteggio delle mancanze è globale: non indica quali singole frasi siano errate.","These are all source occurrences of this rule. The deficit is document-wide, not a list of individually wrong sentences.")}</small>
          <div className="aca-guided-columns">
            <div>
              <strong>{tr("Originale","Original")}</strong>
              <div className="aca-guided-passage">{occurrence.before}<mark>{occurrence.match}</mark>{occurrence.after}</div>
            </div>
            <div>
              <strong>{tr("Traduzione da verificare","Translation to verify")}</strong>
              {related.size>0?<small>{tr("Suggerimenti ricavati dalla stessa struttura del documento. Verifica che il significato corrisponda.","Suggestions based on the same document structure. Verify the meaning matches.")}</small>:<small>{tr("Nessuna corrispondenza strutturale affidabile. Cerca o scegli un passaggio nella traduzione.","No reliable structural match. Search or choose a passage in the translation.")}</small>}
              <div className="aca-smart-filters">
                {related.size>0&&<button type="button" aria-pressed={filter==="related"} className="aca-btn" disabled={disabled} onClick={()=>chooseFilter("related")}>{tr("Stessa struttura","Same structure")}</button>}
                <button type="button" aria-pressed={filter==="matches"} className="aca-btn" disabled={disabled} onClick={()=>chooseFilter("matches")}>{tr("Passaggi con termine intero","Passages with exact term")} ({matches.size})</button>
                <button type="button" aria-pressed={filter==="all"} className="aca-btn" disabled={disabled} onClick={()=>chooseFilter("all")}>{tr("Tutto il testo","Entire text")}</button>
              </div>
              <input className="aca-guided-input" aria-label={tr("Cerca nella traduzione","Search target")} placeholder={tr("Cerca un termine o una frase…","Search for a word or phrase…")} value={search} disabled={disabled} onChange={e=>searchText(e.target.value)}/>
              <div className="aca-smart-results" aria-label={tr("Passaggi disponibili","Available passages")}>
                {filtered.length===0?<small>{tr("Nessun passaggio in questa ricerca. Prova con un altro termine o con Tutto il testo.","No passages in this search. Try another term or Entire text.")}</small>:displayedResults.map(p=><button type="button" className={"aca-smart-result"+(p.id===passage?.id?" is-selected":"")} disabled={disabled} aria-pressed={p.id===passage?.id} key={p.id} onClick={()=>{setPassageId(p.id);setEdit(null);setLocalError("");}}>{highlighted(p.text.length>170?p.text.slice(0,170)+"…":p.text,[...g.terms,search])}</button>)}
              </div>
              {filtered.length>displayedResults.length&&<button type="button" className="aca-btn" disabled={disabled} onClick={()=>setResultLimit(n=>n+40)}>{tr("Mostra altri risultati","Show more results")} ({filtered.length-displayedResults.length})</button>}
              {passage?<><div className="aca-guided-passage">
                {edit===null?highlighted(passage.text,[...g.terms,search]):<textarea ref={editor} className="aca-guided-input" aria-label={tr("Modifica passaggio","Edit passage")} rows={5} value={edit} maxLength={4000} disabled={busy} onChange={e=>setEdit(e.target.value)}/>}
              </div><div className="aca-actions">
                {edit===null?<><button type="button" className="aca-btn" disabled={disabled} onClick={()=>onLocate(passage.start,passage.end)}>{tr("Mostra nel testo","Locate in text")}</button>
                <button type="button" className="aca-btn" disabled={disabled} onClick={()=>setEdit(passage.text)}>{tr("Modifica passaggio","Edit passage")}</button></>:<>
                  <button type="button" className="aca-btn" disabled={busy} onClick={applyTerm}>{tr("Applica il termine alla selezione","Apply term to selection")}</button>
                  <button type="button" className="aca-btn aca-btn-primary" disabled={busy||!pendingEdit} onClick={saveReplacement}>{tr("Salva e ricontrolla","Save and recheck")}</button>
                  <button type="button" className="aca-btn" disabled={busy} onClick={()=>setEdit(null)}>{tr("Annulla modifica","Cancel edit")}</button>
                </>}
              </div>{edit!==null&&<small>{tr("Modifica solo il testo visibile. Le eccezioni già selezionate dovranno essere confermate di nuovo dopo la modifica.","Edit visible text only. Existing exceptions must be confirmed again after changes.")}</small>}</>:<small>{tr("Seleziona il passaggio che corrisponde all’originale.","Select the passage that corresponds to the original.")}</small>}
              {passageIndex>=0&&filtered.length>1&&edit===null&&<div className="aca-actions">
                <button type="button" className="aca-btn" disabled={disabled||passageIndex===0} onClick={()=>setPassageId(filtered[passageIndex-1].id)}>← {tr("Risultato precedente","Previous result")}</button>
                <button type="button" className="aca-btn" disabled={disabled||passageIndex===filtered.length-1} onClick={()=>setPassageId(filtered[passageIndex+1].id)}>{tr("Risultato successivo","Next result")} →</button>
              </div>}
            </div>
          </div>
          {localError&&<div role="alert" className="aca-guided-notice">{localError}</div>}
          {row.remaining>0&&<div className="aca-actions">
            <button type="button" className="aca-btn" disabled={disabled||!passage||groupDecisions.some(d=>d.occurrenceId===occurrence.id)} onClick={()=>begin("one",g.id)}>{tr("Mantieni questa traduzione","Keep this translation")}</button>
            <small>{tr("Se confermi, sarà conteggiata una mancanza accettata: non verrà modificato il testo.","If confirmed, one deficit is accepted; the text is not changed.")}</small>
          </div>}
        </div>}
      </div>;
    })}
    {confirmation&&<div className="aca-smart-confirm" ref={confirmCard} role="group" aria-label={tr("Conferma eccezioni","Confirm exceptions")}>
      <strong>{tr("Accetta "+confirmation.count+" "+(confirmation.count===1?"mancanza":"mancanze")+" in questa traduzione","Accept "+confirmation.count+" "+(confirmation.count===1?"deficit":"deficits")+" in this translation")}</strong>
      <small>{confirmation.mode==="document"?tr("Gestirai tutte le mancanze terminologiche ammissibili. Per i gruppi incompleti questa motivazione sostituisce le decisioni parziali; gli altri errori restano bloccanti.","All eligible deficits will be handled. This reason replaces partial decisions in incomplete groups; other errors remain blocking."):confirmation.mode==="group"?tr("La motivazione riguarda l’intero gruppo e sostituisce le eventuali decisioni parziali già inserite per lo stesso gruppo.","The reason covers the entire group and replaces any earlier partial decisions for that group."):tr("Conferma di aver verificato il passaggio della traduzione selezionato.","Confirm that you reviewed the selected target passage.")}</small>
      <label>{tr("Motivo dell’eccezione","Exception reason")}<textarea className="aca-guided-input" rows={2} maxLength={500} value={reason} onChange={e=>setReason(e.target.value)} disabled={busy} placeholder={tr("Es. denominazione artistica corretta nel contesto","E.g. artistic denomination is correct in context")}/></label>
      {confirmation.mode!=="one"&&<label><input type="checkbox" checked={confirmedAll} onChange={e=>setConfirmedAll(e.target.checked)} disabled={busy}/> {tr("Ho verificato le mancanze interessate e accetto il testo attuale.","I reviewed the affected deficits and accept the current text.")}</label>}
      <div className="aca-actions"><button type="button" className="aca-btn aca-btn-primary" disabled={busy||!reason.trim()||confirmation.mode!=="one"&&!confirmedAll} onClick={submitDecision}>{tr("Conferma e verifica","Confirm and check")}</button><button type="button" disabled={busy} className="aca-btn" onClick={()=>setConfirmation(null)}>{tr("Annulla","Cancel")}</button></div>
    </div>}
    <div className="aca-guided-actions">
      {summary.remaining>0&&<button type="button" className="aca-btn" disabled={disabled} onClick={()=>begin("document")}>{tr("Accetta tutte le eccezioni terminologiche","Accept all glossary exceptions")}</button>}
      {status.kind==="failed"||status.kind==="unverified"?<><button type="button" className="aca-btn aca-btn-primary" disabled={disabled} onClick={onCheck}>{tr("Riprova controllo","Retry check")}</button><button type="button" className="aca-btn" disabled={disabled} onClick={onReset}>{tr("Ricarica regole e azzera eccezioni","Reload rules and clear exceptions")}</button></>:null}
      {decisions.length>0&&<button type="button" className="aca-btn" disabled={disabled} onClick={()=>onDecisions([])}>{tr("Annulla tutte le eccezioni","Clear all exceptions")}</button>}
      <small>{tr("Le eccezioni valgono solo per questo testo; non cambiano il glossario globale e non pubblicano nulla.","Exceptions apply only to this text; they do not change the global glossary or publish anything.")}</small>
    </div>
  </section>;
}
