export type WorkKind = "STANDARD" | "THEME";
export type WorkFilter = "CURRENT" | "ARCHIVED" | "ALL";
export type WorkspaceEvent = { id: number; kind: WorkKind; workId: string; action: "ARCHIVE" | "RESTORE" | "DISCARD" | "REVISE"; field?: string | null; note?: string | null; createdAt: string };
export type WorkspaceData = { archived: Array<Pick<WorkspaceEvent,"kind"|"workId"|"action"|"createdAt">>; events: WorkspaceEvent[]; counts: Record<string,Record<string,number>> };
export const workKey = (kind: WorkKind, id: string) => JSON.stringify([kind,id]);
export const matchesArchive = (filter: WorkFilter, archived: boolean) => filter === "ALL" || archived === (filter === "ARCHIVED");
export const canArchive = (kind: WorkKind, status: string) => (kind === "STANDARD" ? ["COMPLETED","PARTIAL","FAILED","CANCELLED"] : ["DRAFT","PARTIAL_REVIEW","NEEDS_REVIEW","APPROVED","PUBLISHED"]).includes(status);
export const canDiscard = (kind: WorkKind, workStatus: string, proposal: {status?:string; itemStatus?:string; approvedAt?:string|null; publishedAt?:string|null; aiReviewErrorMessage?:string|null}) =>
  canArchive(kind,workStatus) && !proposal.approvedAt && !proposal.publishedAt && proposal.aiReviewErrorMessage !== "AI_REVIEW_IN_PROGRESS" &&
  (kind === "STANDARD" ? ["VALIDATED","NEEDS_REVIEW"].includes(proposal.status??"") : ["NEEDS_REVIEW","FAILED","VALIDATION_FAILED"].includes(proposal.itemStatus??""));
export function groupRows<T>(rows: T[], key: (row:T)=>string, enabled: boolean): T[] {
  if (!enabled) return rows;
  const groups = new Map<string,T[]>();
  for (const row of rows) {
    const k=key(row); const group=groups.get(k);
    if (group) group.push(row); else groups.set(k,[row]);
  }
  return [...groups.values()].flat();
}
export function reviewLinks(counts: Record<string,number>, theme=false) {
  return [
    {status:"ALL",count:(counts.NEEDS_REVIEW??0)+(theme?(counts.FAILED??0)+(counts.VALIDATION_FAILED??0):(counts.VALIDATED??0))},
    {status:"APPROVED",count:counts.APPROVED??0},
    {status:"PUBLISHED",count:counts.PUBLISHED??0},
    {status:"REJECTED",count:(counts.REJECTED??0)+(counts.DISCARDED??0)},
  ].filter(row=>row.count>0);
}

export function workspaceErrorMessage(message:string, italian:boolean) {
  if (!italian) return message;
  const translations:Record<string,string> = {
    "Shopify field no longer exists. No proposal was changed.":"La chiave del campo non esiste più su Shopify. Usa Recupero campo tema. Nessuna proposta è stata modificata.",
    "Invalid workspace action.":"Azione non valida.",
    "Work not found.":"Lavoro non trovato.",
    "Proposal not found.":"Proposta non trovata.",
    "Work is still running.":"Il lavoro è ancora in elaborazione.",
    "Only unapproved, unpublished proposals outside active processing can be discarded.":"Puoi scartare solo le proposte non approvate, non pubblicate e non in elaborazione.",
    "Only unapproved, unpublished theme proposals can be discarded.":"Puoi scartare solo le proposte tema non approvate e non pubblicate.",
    "Proposal changed. Refresh and retry.":"La proposta è cambiata. Aggiorna la coda e riprova.",
    "Draft changed. Refresh and retry.":"La bozza è cambiata. Aggiorna la coda e riprova.",
    "Draft is being translated.":"La bozza è in traduzione.",
    "Draft unavailable.":"Bozza non disponibile.",
    "Revision requires an idle approved or published translation.":"La riapertura richiede una traduzione approvata o pubblicata, non in elaborazione.",
    "Disable automation and enable mandatory human review before reopening.":"Disattiva le automazioni e riattiva la revisione umana obbligatoria prima di riaprire.",
    "Source changed or excluded. Rescan before reopening.":"La sorgente è cambiata o è esclusa. Esegui una nuova scansione.",
    "This publication is no longer the recorded current translation. Rescan before reopening.":"Questa pubblicazione non corrisponde al testo attualmente registrato. Esegui una scansione.",
    "Another current proposal exists. Open its review or resolve it first.":"Esiste già una proposta per questo campo e lingua. Aprila in Revisione o risolvila prima.",
    "Only discarded, never-approved proposals with saved text can be reopened.":"Puoi riaprire solo proposte scartate con testo salvato, mai approvate o pubblicate.",
    "Fresh Shopify source verification required.":"Verifica Shopify mancante o scaduta. Ricarica e riprova.",
    "The live translation changed. Rescan before reopening.":"La traduzione su Shopify è cambiata. Esegui una nuova scansione.",
    "Discarded proposal no longer matches Shopify. Rescan before reopening.":"La proposta scartata non corrisponde più a Shopify. Esegui una scansione.",
    "Shopify source is unavailable, excluded or ambiguous. No proposal was changed.":"La sorgente Shopify non è disponibile, è esclusa o ambigua. Nessuna modifica alla proposta.",
    "Shopify source changed. Rescan before reopening.":"La sorgente Shopify è cambiata. Esegui una scansione.",
    "Restore the archived draft first.":"Ripristina prima il lavoro dall’archivio.",
    "Discarded field changed or unavailable.":"Il campo scartato è cambiato o non è più disponibile.",
    "Workspace unavailable.":"Archivio non disponibile. Riprova dopo aver aggiornato.",
  };
  return translations[message]??message;
}
