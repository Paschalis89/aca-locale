import {useEffect,useRef,useState} from "react";
import {changeDecision,exceptionCount,replaceGuidedPassage,type GuidedPlan,type GuidedDecision} from "./guided-glossary-review";

type Props={plan:GuidedPlan;value:string;html:boolean;it:boolean;busy:boolean;decisions:GuidedDecision[];
  confirmed:boolean;initialOpen:boolean;initialMissing?:number;onOpen:(open:boolean)=>void;onDraftDirty:(dirty:boolean)=>void;onDecisions:(decisions:GuidedDecision[])=>void;onEdit:(value:string)=>void;onLocate:(start:number,end:number)=>void;onCheck:()=>void};
export function GuidedGlossaryReviewPanel({plan,value,html,it,busy,decisions,confirmed,initialOpen,initialMissing,onOpen,onDraftDirty,onDecisions,onEdit,onLocate,onCheck}:Props){
  const [open,setOpen]=useState(initialOpen);
  const [index,setIndex]=useState(0);
  const [passageId,setPassageId]=useState("");
  const [edit,setEdit]=useState<string|null>(null);
  const [reason,setReason]=useState("");
  const [decisionMode,setDecisionMode]=useState<"one"|"all"|null>(null);
  const [acceptedAll,setAcceptedAll]=useState(false);
  const [search,setSearch]=useState("");
  const [localError,setLocalError]=useState("");
  const editor=useRef<HTMLTextAreaElement>(null);
  const panel=useRef<HTMLDivElement>(null);
  const entries=plan.groups.flatMap(group=>group.occurrences.map(occurrence=>({group,occurrence})));
  const current=entries[Math.min(index,entries.length-1)];
  const passage=plan.passages.find(p=>p.id===(passageId||current?.occurrence.suggestedPassageId))??plan.passages[0];
  const passageIndex=plan.passages.findIndex(p=>p.id===passage?.id);
  const totalMissing=plan.groups.reduce((n,g)=>n+g.missingCount,0);
  const accepted=plan.groups.reduce((n,g)=>n+exceptionCount(g,decisions),0);
  const selected=decisions.find(d=>d.groupId===current?.group.id&&(d.all||d.occurrenceId===current?.occurrence.id));
  const pendingEdit=edit!==null&&edit!==passage?.text;
  const tr=(a:string,b:string)=>it?a:b;
  useEffect(()=>{if(open) panel.current?.scrollIntoView({block:"nearest",behavior:"smooth"});},[open,index]);
  useEffect(()=>{onDraftDirty(pendingEdit);},[pendingEdit]);
  useEffect(()=>()=>onDraftDirty(false),[]);
  if(!current||!passage) return null;
  const navigate=(n:number)=>{
    if(pendingEdit)return;
    setIndex(n);setPassageId("");setEdit(null);setReason("");setDecisionMode(null);setAcceptedAll(false);setSearch("");setLocalError("");
  };
  const choosePassage=(id:string)=>{if(!pendingEdit){setPassageId(id);setEdit(null);setLocalError("");}};
  const nextSearch=()=>{
    if(!search.trim()||pendingEdit)return;
    const q=search.toLocaleLowerCase();
    for(let i=1;i<=plan.passages.length;i++){
      const p=plan.passages[(passageIndex+i)%plan.passages.length];
      if(p.text.toLocaleLowerCase().includes(q)){choosePassage(p.id);setLocalError("");return;}
    }
    setLocalError(tr("Nessun passaggio trovato.","No passage found."));
  };
  const saveReplacement=(text:string)=>{
    const replacement=replaceGuidedPassage(value,passage,text,html);
    if(replacement===null){setLocalError(tr("Il testo è cambiato: ricontrollalo.","Text changed: check again."));return;}
    if(replacement===value){setEdit(null);return;}
    // New text invalidates all exceptions. Server rechecks the new candidate.
    setEdit(null);onEdit(replacement);
  };
  const applyTerm=()=>{
    if(!editor.current||edit===null)return;
    const start=editor.current.selectionStart,end=editor.current.selectionEnd;
    if(start===end){setLocalError(tr("Seleziona prima le parole da sostituire.","Select the words to replace first."));return;}
    setEdit(edit.slice(0,start)+current.group.terms[0]+edit.slice(end));
    setLocalError("");
  };
  const storeDecision=()=>{
    if(pendingEdit||!reason.trim()||!decisionMode||decisionMode==="all"&&!acceptedAll)return;
    const next=changeDecision(current.group,decisions,decisionMode==="all"?{groupId:current.group.id,reason:reason.trim(),all:true}:
      {groupId:current.group.id,reason:reason.trim(),occurrenceId:current.occurrence.id,targetPassageId:passage.id});
    onDecisions(next);
    navigate(Math.min(index+1,entries.length-1));
  };
  const undo=()=>onDecisions(decisions.filter(d=>!(d.groupId===current.group.id&&(d.all||d.occurrenceId===current.occurrence.id))));
  return <section className="aca-guided-review" ref={panel}>
    <div className="aca-actions" style={{justifyContent:"space-between"}}>
      <h3>{tr("Revisione guidata glossario","Guided glossary review")}</h3>
      <button type="button" className="aca-btn aca-btn-primary" disabled={busy||pendingEdit} onClick={()=>{setOpen(!open);onOpen(!open);}}>{open?tr("Chiudi revisione guidata","Close guided review"):tr("Avvia revisione guidata","Start guided review")}</button>
    </div>
    <div className="aca-stat-grid-3">
      <div><small>{tr("Occorrenze mancanti","Missing occurrences")}</small><strong>{totalMissing}</strong></div>
      <div><small>{tr("Eccezioni selezionate","Selected exceptions")}</small><strong>{accepted}</strong></div>
      <div><small>{tr("Ancora da risolvere","Still unresolved")}</small><strong>{totalMissing-accepted}</strong></div>
    </div>
    {initialMissing!==undefined&&initialMissing>totalMissing&&<small>{tr("Mancanze risolte nel testo rispetto al primo controllo","Deficits resolved in text since first check")}: {initialMissing-totalMissing}</small>}
    {(decisions.length>0||!confirmed)&&<div className="aca-guided-notice">{confirmed?tr("Eccezioni ricontrollate dal backend. L’approvazione resta manuale.","Exceptions checked by the backend. Approval remains manual."):tr("Decisioni non ancora verificate. Ricontrolla con le eccezioni prima di approvare.","Decisions not checked yet. Check with exceptions before approving.")}</div>}
    {open&&<>
      <div className="aca-guided-progress"><span style={{width:((index+1)/entries.length*100)+"%"}}/></div>
      <div className="aca-actions" style={{justifyContent:"space-between"}}>
        <button type="button" className="aca-btn" disabled={busy||pendingEdit||index===0} onClick={()=>navigate(index-1)}>← {tr("Precedente","Previous")}</button>
        <span>{tr("Occorrenza sorgente","Source occurrence")} {index+1}/{entries.length}</span>
        <button type="button" className="aca-btn" disabled={busy||pendingEdit||index===entries.length-1} onClick={()=>navigate(index+1)}>{tr("Successivo","Next")} →</button>
      </div>
      <div className="aca-guided-rule">
        <strong>{current.occurrence.sourceTerm} → {current.group.terms.join(" / ")}</strong>
        <small>{tr("Richieste","Required")}: {current.group.expectedCount} · {tr("Trovate","Found")}: {current.group.actualCount} · {tr("Mancanti","Missing")}: {current.group.missingCount} · {tr("Eccezioni","Exceptions")}: {exceptionCount(current.group,decisions)}</small>
        {new Set(current.group.occurrences.map(o=>o.sourceTerm)).size>1&&<small>{tr("Regole con la stessa traduzione richiesta","Rules sharing the same required translation")}: {[...new Set(current.group.occurrences.map(o=>o.sourceTerm))].join(" · ")}</small>}
        <p>{tr("Il conteggio riguarda l'intero testo: scorri le occorrenze per individuare quelle realmente da correggere. I passaggi tradotti sono indicativi, non un allineamento certo.","The count is document-wide: review occurrences to identify actual corrections. Target passages are cues, not verified alignments.")}</p>
      </div>
      <div className="aca-guided-columns">
        <div><strong>{tr("Originale: occorrenza evidenziata","Source: highlighted occurrence")}</strong><div className="aca-guided-passage">{current.occurrence.before}<mark>{current.occurrence.match}</mark>{current.occurrence.after}</div></div>
        <div><strong>{tr("Traduzione: passaggio da verificare","Translation: passage to verify")}</strong>
          <div className="aca-actions">
            <button type="button" className="aca-btn" disabled={busy||pendingEdit||passageIndex===0} onClick={()=>choosePassage(plan.passages[passageIndex-1].id)}>←</button>
            <span>{tr("Passaggio","Passage")} {passageIndex+1}/{plan.passages.length}</span>
            <button type="button" className="aca-btn" disabled={busy||pendingEdit||passageIndex===plan.passages.length-1} onClick={()=>choosePassage(plan.passages[passageIndex+1].id)}>→</button>
            <button type="button" className="aca-btn" disabled={busy||pendingEdit} onClick={()=>onLocate(passage.start,passage.end)}>{tr("Mostra nel testo","Locate in text")}</button>
          </div>
          <div className="aca-actions"><input className="aca-guided-input" aria-label={tr("Cerca nella traduzione","Search target")} placeholder={tr("Cerca nella traduzione","Search translation")} value={search} onChange={e=>setSearch(e.target.value)} disabled={busy||pendingEdit}/><button type="button" className="aca-btn" disabled={busy||pendingEdit||!search.trim()} onClick={nextSearch}>{tr("Trova","Find")}</button></div>
          {edit===null?<div className="aca-guided-passage">{passage.text}</div>:<textarea ref={editor} className="aca-guided-input" aria-label={tr("Modifica passaggio","Edit passage")} rows={5} value={edit} maxLength={4000} disabled={busy} onChange={e=>setEdit(e.target.value)}/>}
          <div className="aca-actions">
            {edit===null?<button type="button" className="aca-btn" disabled={busy} onClick={()=>{setEdit(passage.text);setDecisionMode(null);}}>{tr("Modifica passaggio","Edit passage")}</button>:<>
              <button type="button" className="aca-btn" disabled={busy} onClick={applyTerm}>{tr("Applica termine alla selezione","Apply term to selection")}</button>
              <button type="button" className="aca-btn aca-btn-primary" disabled={busy||!pendingEdit} onClick={()=>saveReplacement(edit)}>{tr("Salva e ricontrolla","Save and recheck")}</button>
              <button type="button" className="aca-btn" disabled={busy} onClick={()=>setEdit(null)}>{tr("Annulla modifica","Cancel edit")}</button>
            </>}
          </div>
          {edit!==null&&<small>{tr("Modifica solo il testo visibile. Seleziona le parole da sostituire per applicare il termine. Dopo una modifica, le eccezioni precedenti devono essere riconfermate.","Edit visible text only. Select the words to replace to apply the term. Text changes require exceptions to be confirmed again.")}</small>}
        </div>
      </div>
      {localError&&<div role="alert" className="aca-guided-notice">{localError}</div>}
      {selected?<div className="aca-actions"><span>{tr("Eccezione selezionata","Exception selected")}: {selected.reason}</span><button type="button" className="aca-btn" disabled={busy||pendingEdit} onClick={undo}>{tr("Annulla decisione","Undo decision")}</button></div>:
        <div className="aca-actions">
          <button type="button" className="aca-btn" disabled={busy||pendingEdit||exceptionCount(current.group,decisions)>=current.group.missingCount} onClick={()=>{setDecisionMode("one");setReason("");}}>{tr("Mantieni traduzione (ignora una)","Keep translation (ignore one)")}</button>
          <button type="button" className="aca-btn" disabled={busy||pendingEdit||exceptionCount(current.group,decisions)>=current.group.missingCount} onClick={()=>{setDecisionMode("all");setReason("");setAcceptedAll(false);}}>{tr("Ignora tutte per questo gruppo","Ignore all for this group")}</button>
        </div>}
      {decisionMode&&<div className="aca-guided-rule">
        <strong>{decisionMode==="all"?tr("Conferma tutte le mancanze del gruppo in questo documento","Confirm all missing occurrences of this group in this document"):tr("Motivo dell’eccezione per l’occorrenza selezionata","Reason for the selected occurrence exception")}</strong>
        <textarea className="aca-guided-input" aria-label={tr("Motivo dell’eccezione","Exception reason")} rows={2} maxLength={500} placeholder={tr("Es. denominazione artistica, plurale, contesto geografico","E.g. artistic denomination, plural, geographical context")} value={reason} onChange={e=>setReason(e.target.value)} disabled={busy}/>
        {decisionMode==="all"&&<label><input type="checkbox" checked={acceptedAll} onChange={e=>setAcceptedAll(e.target.checked)} disabled={busy}/> {tr("Ho verificato tutte le occorrenze mancanti del gruppo.","I verified all missing occurrences of this group.")}</label>}
        <div className="aca-actions"><button type="button" className="aca-btn aca-btn-primary" disabled={busy||pendingEdit||!reason.trim()||decisionMode==="all"&&!acceptedAll} onClick={storeDecision}>{tr("Conferma eccezione","Confirm exception")}</button><button type="button" className="aca-btn" disabled={busy} onClick={()=>setDecisionMode(null)}>{tr("Annulla","Cancel")}</button></div>
      </div>}
    </>}
    <div className="aca-guided-actions">
      <button type="button" className="aca-btn aca-btn-primary" disabled={busy||pendingEdit||(!decisions.length&&confirmed)} onClick={onCheck}>{tr("Ricontrolla con eccezioni","Check with exceptions")}</button>
      {decisions.length>0&&<button type="button" className="aca-btn" disabled={busy||pendingEdit} onClick={()=>onDecisions([])}>{tr("Annulla tutte le eccezioni","Clear all exceptions")}</button>}
      <small>{tr("Le eccezioni valgono solo per questo testo; non cambiano il glossario globale e non pubblicano nulla.","Exceptions apply only to this text; they do not change the global glossary or publish anything.")}</small>
    </div>
  </section>;
}
