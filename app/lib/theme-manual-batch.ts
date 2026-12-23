export type ManualBatchSnapshot = {id:string;state:string;total:number;completed:number;estimatedCharacters:number;billedCharacters:number;
  pauseRequested:boolean;currentKey?:string|null;phase?:string|null;errorCode?:string|null;createdAt:string;updatedAt:string;finishedAt?:string|null};
export type ManualBatchPreview = {total:number;estimatedCharacters:number;allowed:boolean;quota:{used:number;limit:number;remaining:number}};
type Field={key:string;digest:string;itemStatus?:string;manualBatchUncertain?:boolean};
export const batchActive=(batch?:ManualBatchSnapshot|null)=>!!batch&&["QUEUED","RUNNING"].includes(batch.state);
export function planManualBatch(draft:{status:string;selectedFields:Field[]}){
  if(!["DRAFT","PARTIAL_REVIEW"].includes(draft.status)||draft.selectedFields.length>1000)return [];
  const seen=new Set<string>(),plan:{key:string;digest:string}[]=[];
  for(const f of draft.selectedFields){
    if(!f.key||!f.digest||seen.has(f.key))return [];
    seen.add(f.key);
    if(f.manualBatchUncertain||["NEEDS_REVIEW","APPROVED","PUBLISHED","DISCARDED","REJECTED","OBSOLETE","VALIDATION_FAILED"].includes(f.itemStatus??""))continue;
    if(!["PENDING","FAILED"].includes(f.itemStatus??"PENDING"))return [];
    plan.push({key:f.key,digest:f.digest});
  }
  return plan;
}
export function batchErrorText(code:string|undefined|null,it:boolean){
  const messages:Record<string,[string,string]>={
    ESTIMATE_CHANGED:["Il glossario o la stima sono cambiati. Conferma una nuova stima prima di riprendere.","Glossary or estimate changed. Confirm a fresh estimate before resuming."],
    BATCH_CHANGED:["Il lavoro è cambiato o è occupato. Aggiorna i dati prima di riprendere.","The job changed or is busy. Refresh before resuming."],
    DEEPL_QUOTA_EXCEEDED:["Quota DeepL insufficiente. Nessun fallback automatico.","Insufficient DeepL quota. No automatic fallback."],
    DEEPL_RATE_LIMIT:["DeepL ha limitato le richieste (429). Attendi e riprendi manualmente.","DeepL rate limited requests (429). Wait and resume manually."],
    QUOTA_UNAVAILABLE:["Quota DeepL non verificabile: traduzione bloccata in sicurezza.","DeepL quota could not be verified; stopped safely."],
    SOURCE_CHANGED:["La sorgente Shopify è cambiata o non è più idonea. Controlla il campo dalla scansione.","Shopify source changed or is no longer eligible. Inspect the field in Scan."],
    TARGET_CHANGED:["Su Shopify esiste una traduzione diversa o ambigua. Nessuna sovrascrittura.","A different or ambiguous Shopify translation exists. No overwrite."],
    SHOPIFY_UNAVAILABLE:["Connessione al negozio non disponibile. Riprova dopo aver aggiornato il lavoro.","Shopify connection unavailable. Refresh before retrying."],
    DEEPL_TIMEOUT:["DeepL non ha risposto in tempo. Esito del consumo incerto: nessun tentativo automatico.","DeepL timed out. Consumption is uncertain; no automatic retry."],
    PROVIDER_OUTCOME_UNKNOWN:["Esito di una richiesta DeepL incerto. Controlla i consumi prima di autorizzare un nuovo tentativo.","DeepL request outcome uncertain. Check usage before authorizing a new attempt."],
    VALIDATION_FAILED:["Traduzione salvata ma non valida. Correggi il campo in Revisione: non verrà ritradotto dal batch.","Translation saved but not validated. Correct it in Review; batch will not retranslate it."],
    AI_REVIEW_FAILED:["Traduzione salvata. Revisione IA interrotta o non riuscita; nessuna ripetizione automatica.","Translation saved. AI review interrupted or failed; no automatic repeat."],
    WORKER_INTERRUPTED:["Worker interrotto. I risultati salvati restano disponibili; ripresa manuale.","Worker interrupted. Saved results are retained; resume manually."],
    BATCH_UNAVAILABLE:["Stato non confermato. Aggiorna il lavoro prima di inviare altre richieste.","State not confirmed. Refresh the job before sending another request."],
    UNCERTAIN_WAIT:["Attendi almeno 5 minuti e verifica i consumi prima di sbloccare il campo.","Wait at least 5 minutes and check usage before unlocking the field."],
  };
  return messages[code??""]?.[it?0:1]??(it?"Verifica lo stato del lavoro prima di riprendere.":"Check the job state before resuming.");
}
