import {useRef,useState} from "react";
import {applyHtmlRepair,htmlRepairPlan,initialRepairRanges} from "./html-format-repair";
export function HtmlFormatRepairPanel({source,value,it,disabled,onApply}:{source:string;value:string;it:boolean;disabled:boolean;onApply:(v:string)=>void}){
  const plan=htmlRepairPlan(source,value);
  const [ranges,setRanges]=useState(()=>plan?initialRepairRanges(plan,value):[]);
  const ref=useRef<HTMLTextAreaElement>(null);
  const t=(a:string,b:string)=>it?a:b;
  if(!/<[a-z][^>]*>/i.test(source)||/<[a-z][^>]*>/i.test(value))return null;
  const result=plan?applyHtmlRepair(plan,value,ranges):null;
  return <section className="aca-html-repair aca-13d22-html-repair" aria-label={t("Ripristino formattazione HTML","Restore HTML formatting")}>
    <strong>{t("La sorgente contiene formattazione HTML","Source contains HTML formatting")}</strong>
    <p>{t("La traduzione non contiene i tag richiesti. Il controllo tecnico deve essere superato prima di approvare.","The translation is missing required tags. Technical validation must pass before approval.")}</p>
    {!plan?<small>{t("Formattazione complessa: passa a Codice nel confronto, ripristina i tag e gli attributi originali nell’editor e controlla il testo.","Complex formatting: switch the comparison to Code, restore source tags and attributes in the editor, and check the text.")}</small>:<>
      <details>
        <summary>{t("Ripristina formattazione senza usare IA","Restore formatting without AI")}</summary>
        <p>{t("Seleziona nella traduzione il brano corrispondente a ciascun testo formattato e associalo. Il testo tradotto non viene riscritto.","Select the translated phrase corresponding to each formatted source phrase and assign it. Translation wording is not rewritten.")}</p>
        {!!plan.spans.length&&<textarea readOnly ref={ref} value={value} aria-label={t("Seleziona il brano tradotto","Select translated phrase")} rows={4}/>}
        {plan.spans.map((span,i)=><div className="aca-html-repair-row" key={i}>
          <div><small>{span.open}{span.close}</small><b>{span.phrase}</b><small>{ranges[i]?value.slice(ranges[i]!.start,ranges[i]!.end):t("Selezione necessaria","Selection needed")}</small></div>
          <button type="button" className="aca-btn" disabled={disabled} onClick={()=>{const el=ref.current;if(el&&el.selectionEnd>el.selectionStart){const start=el.selectionStart,end=el.selectionEnd;setRanges(prev=>prev.map((r,j)=>i===j?{start,end}:r));}}}>{t("Associa selezione","Assign selection")}</button>
        </div>)}
        {!result&&<small role="status">{t("Associa tutti i brani, nello stesso ordine della sorgente e senza sovrapposizioni.","Assign all phrases in source order without overlaps.")}</small>}
        {result&&<pre className="aca-html-repair-code">{result}</pre>}
        <button type="button" className="aca-btn aca-btn-primary" disabled={disabled||!result} onClick={()=>result&&onApply(result)}>{t("Applica nell’editor e controlla","Apply to editor and check")}</button>
      </details>
    </>}
    <small>{t("Non salva, non approva e non pubblica. Nessun consumo IA.","Does not save, approve or publish. No AI usage.")}</small>
  </section>;
}
