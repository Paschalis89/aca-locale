import {useRef,useState} from "react";
import {applyHtmlRepair,htmlRepairPlan,initialRepairRanges,captureRepairRange,findRepairPhrase,assignRepairRange,type RepairRange} from "./html-format-repair";
export function HtmlFormatRepairPanel({source,value,it,disabled,onApply}:{source:string;value:string;it:boolean;disabled:boolean;onApply:(v:string)=>void}){
  const plan=htmlRepairPlan(source,value);
  const [ranges,setRanges]=useState(()=>plan?initialRepairRanges(plan,value):[]);
  const ref=useRef<HTMLTextAreaElement>(null);
  const savedSelection=useRef<RepairRange|null>(null);
  const [phrase,setPhrase]=useState("");
  const [candidate,setCandidate]=useState<RepairRange|null>(null);
  const [feedback,setFeedback]=useState<{error:boolean;text:string}|null>(null);
  const t=(a:string,b:string)=>it?a:b;
  function rememberSelection(el:HTMLTextAreaElement){
    const range=captureRepairRange(value,el.selectionStart,el.selectionEnd);
    // Browser may collapse the selection on blur. Keep the last explicit
    // nonempty selection until assignment, reset, or replacement by the user.
    if(!range)return;
    savedSelection.current=range;
    setCandidate(range);setPhrase(value.slice(range.start,range.end));setFeedback(null);
  }
  function changePhrase(next:string){
    const range=findRepairPhrase(value,next);
    savedSelection.current=range;setCandidate(range);setPhrase(next);setFeedback(null);
  }
  function assign(index:number){
    const selected=savedSelection.current;
    if(!selected){
      setFeedback({error:true,text:t("Seleziona un brano nel riquadro superiore oppure incolla il testo inglese esatto nel campo di ricerca.","Select a phrase in the text above or paste the exact English text in the search field.")});
      return;
    }
    const next=assignRepairRange(value,ranges,index,selected);
    if(!next){
      setFeedback({error:true,text:t("Il brano si sovrappone a un’altra associazione oppure è fuori ordine. Seleziona un brano diverso.","The phrase overlaps another assignment or is out of order. Select a different phrase.")});
      return;
    }
    setRanges(next);savedSelection.current=null;setCandidate(null);setPhrase("");
    ref.current?.setSelectionRange(selected.end,selected.end);
    setFeedback({error:false,text:t("Brano associato: ","Phrase assigned: ")+value.slice(selected.start,selected.end)});
  }
  if(!/<[a-z][^>]*>/i.test(source)||/<[a-z][^>]*>/i.test(value))return null;
  const result=plan?applyHtmlRepair(plan,value,ranges):null;
  return <section className="aca-html-repair aca-13d22-html-repair aca-13d23-selection" aria-label={t("Ripristino formattazione HTML","Restore HTML formatting")}>
    <strong>{t("La sorgente contiene formattazione HTML","Source contains HTML formatting")}</strong>
    <p>{t("La traduzione non contiene i tag richiesti. Il controllo tecnico deve essere superato prima di approvare.","The translation is missing required tags. Technical validation must pass before approval.")}</p>
    {!plan?<small>{t("Formattazione complessa: passa a Codice nel confronto, ripristina i tag e gli attributi originali nell’editor e controlla il testo.","Complex formatting: switch the comparison to Code, restore source tags and attributes in the editor, and check the text.")}</small>:<>
      <details>
        <summary>{t("Ripristina formattazione senza usare IA","Restore formatting without AI")}</summary>
        <p>{t("Seleziona un brano inglese e associalo alla frase italiana corrispondente. Oppure incolla il brano esatto nel campo sottostante.","Select an English phrase and assign it to the corresponding Italian phrase. Or paste the exact phrase in the field below.")}</p>
        {!!plan.spans.length&&<>
          <textarea readOnly ref={ref} value={value} aria-label={t("Seleziona il brano tradotto","Select translated phrase")} rows={4}
            onSelect={event=>rememberSelection(event.currentTarget)} onPointerUp={event=>rememberSelection(event.currentTarget)} onKeyUp={event=>rememberSelection(event.currentTarget)}/>
          <div className="aca-repair-selection-box">
            <label><b>{t("Brano da associare","Phrase to assign")}</b>
              <input value={phrase} disabled={disabled} onChange={event=>changePhrase(event.target.value)} placeholder={t("Seleziona o incolla il testo inglese esatto","Select or paste the exact English text")}/></label>
            <button type="button" className="aca-btn" disabled={disabled||!phrase} onClick={()=>changePhrase("")}>{t("Azzera","Clear")}</button>
            <small role="status" data-valid={!!candidate}>{candidate?t("Selezione acquisita. Ora premi Associa selezione sulla riga corretta.","Selection captured. Now press Assign selection on the matching row."):phrase?t("Il brano non è presente una sola volta. Selezionalo direttamente nel testo sopra.","The phrase is not present exactly once. Select it directly in the text above."):t("Nessuna selezione da associare.","No selection to assign.")}</small>
          </div>
        </>}
        {plan.spans.map((span,i)=><div className="aca-html-repair-row" key={i}>
          <div><small>{span.open}{span.close}</small><b>{span.phrase}</b><small className={ranges[i]?"aca-repair-assigned":undefined}>{ranges[i]?t("Associato: ","Assigned: ")+value.slice(ranges[i]!.start,ranges[i]!.end):t("Selezione necessaria","Selection needed")}</small></div>
          <button type="button" className="aca-btn" disabled={disabled} onMouseDown={event=>{if(event.button===0)event.preventDefault();}} onClick={()=>assign(i)}>{ranges[i]?t("Cambia associazione","Change assignment"):t("Associa selezione","Assign selection")}</button>
        </div>)}
        {feedback&&<div className="aca-repair-feedback" data-error={feedback.error} role={feedback.error?"alert":"status"}>{feedback.text}</div>}
        <div className="aca-repair-footer">
          {!result&&<small role="status">{t("Associa tutti i brani, nello stesso ordine della sorgente e senza sovrapposizioni.","Assign all phrases in source order without overlaps.")}</small>}
          {result&&<pre className="aca-html-repair-code">{result}</pre>}
          <button type="button" className="aca-btn aca-btn-primary" disabled={disabled||!result} onClick={()=>result&&onApply(result)}>{t("Applica nell’editor e controlla","Apply to editor and check")}</button>
        </div>
      </details>
    </>}
    <small>{t("Non salva, non approva e non pubblica. Nessun consumo IA.","Does not save, approve or publish. No AI usage.")}</small>
  </section>;
}
