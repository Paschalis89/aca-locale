export type SeoInput = {
  key: string;
  locale: string;
  value: string;
  resourceType?: string;
};

export type SeoFinding = {
  code: string;
  severity: 'INFO' | 'WARNING' | 'ERROR';
  message: string;
};

export type SeoAudit = {
  field: 'TITLE' | 'DESCRIPTION' | 'HANDLE' | 'ALT' | 'OTHER';
  length: number;
  status: 'PASS' | 'REVIEW' | 'ERROR' | 'NOT_APPLICABLE';
  findings: SeoFinding[];
};

export const seoFieldType = (key: string): SeoAudit['field'] => {
  const normalized = key.trim().toLowerCase();
  if (/(^|[._-])(meta[_-]?title|seo[_-]?title|title[_-]?tag)([._-]|$)/.test(normalized)) return 'TITLE';
  if (/(^|[._-])(meta[_-]?description|seo[_-]?description)([._-]|$)/.test(normalized)) return 'DESCRIPTION';
  if (/(^|[._-])(handle|slug)([._-]|$)/.test(normalized)) return 'HANDLE';
  if (/(^|[._-])(alt|alt[_-]?text|image[_-]?alt)([._-]|$)/.test(normalized)) return 'ALT';
  return 'OTHER';
};

const stripMarkup = (text: string) => text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

export function auditSeoField(input: SeoInput): SeoAudit {
  const field = seoFieldType(input.key);
  const value = input.value.trim();
  const visible = stripMarkup(value);
  const length = [...visible].length;
  const findings: SeoFinding[] = [];
  const warn = (code: string, message: string) => findings.push({ code, severity: 'WARNING', message });
  const error = (code: string, message: string) => findings.push({ code, severity: 'ERROR', message });
  if (field === 'OTHER') return { field, length, status: 'NOT_APPLICABLE', findings };
  if (!value) error('EMPTY_VALUE', 'No translated value available for this SEO field.');
  if (field === 'TITLE' && value) {
    if (length > 60) warn('TITLE_LENGTH', 'Long SEO title (over 60 characters); search results may truncate it.');
    if (length < 25) warn('SHORT_TITLE', 'Very short SEO title (under 25 characters); review relevance.');
  }
  if (field === 'DESCRIPTION' && value) {
    if (length > 160) warn('DESCRIPTION_LENGTH', 'Meta description exceeds 160 characters; search results may truncate it.');
    if (length < 70) warn('SHORT_DESCRIPTION', 'Short meta description (under 70 characters); review relevance.');
  }
  if (field === 'HANDLE' && value) {
    if (/\s/.test(value) || /[?#]/.test(value)) error('INVALID_SLUG', 'Slug contains whitespace or URL query/fragment characters.');
    if (/[A-Z]/.test(value)) warn('SLUG_CASE', 'Consider lowercase characters for a consistent URL.');
    if (value.length > 90) warn('LONG_SLUG', 'Long slug; consider a shorter, descriptive handle.');
  }
  if (field === 'ALT' && value) {
    if (length > 125) warn('LONG_ALT', 'ALT text exceeds 125 characters; consider a concise description.');
    if (/^(image|photo|picture) of\b/i.test(visible)) warn('REDUNDANT_ALT', 'ALT text starts with a redundant image label.');
  }
  return { field, length, status: findings.some(f => f.severity === 'ERROR') ? 'ERROR' : findings.length ? 'REVIEW' : 'PASS', findings };
}

export function summarizeSeoAudit(rows: Array<{ key: string; locale: string; value: string; resourceType?: string }>) {
  const relevant = rows.map(row => ({ ...row, audit: auditSeoField(row) })).filter(row => row.audit.field !== 'OTHER');
  return {
    evaluated: relevant.length,
    passing: relevant.filter(row => row.audit.status === 'PASS').length,
    review: relevant.filter(row => row.audit.status === 'REVIEW').length,
    errors: relevant.filter(row => row.audit.status === 'ERROR').length,
    rows: relevant,
  };
}
export type SeoRow = {
  id:string; key:string; sourceValue:string; sourceLocale:string; resourceType:string; gid:string; title:string|null;
  status:"EMPTY_SOURCE"|"MISSING"|"TRANSLATED"|"OUTDATED";
  translatedValue:string|null; scannedAt:string; translationUpdatedAt:string|null;
  candidate:{id:string;jobId:string;status:"VALIDATED"|"NEEDS_REVIEW"|"APPROVED"|"PUBLISHED";value:string|null}|null;
};
export type SeoSnapshot = {locale:string|null;locales:string[];sourceLocale:string|null;rows:SeoRow[];limit:number;truncated:boolean};
export type StudioStatus="MISSING"|"OUTDATED"|"REVIEW"|"ERROR"|"PASS"|"EMPTY_SOURCE";
export const fieldNames={TITLE:["Titolo SEO","SEO title"],DESCRIPTION:["Descrizione SEO","Meta description"],HANDLE:["URL / handle","URL / handle"],ALT:["Testo alternativo","ALT text"],OTHER:["Altro","Other"]};
export const stateNames:Record<StudioStatus,[string,string]>={MISSING:["Da tradurre","Missing"],OUTDATED:["Da aggiornare","Outdated"],REVIEW:["Da migliorare","Needs improvement"],ERROR:["Da controllare","Needs checking"],PASS:["Nessun avviso","No warnings"],EMPTY_SOURCE:["Sorgente vuota","Empty source"]};
const issueIt:Record<string,string>={
 EMPTY_VALUE:"Non è disponibile un testo tradotto.",TITLE_LENGTH:"Titolo oltre 60 caratteri: potrebbe essere troncato nei risultati.",SHORT_TITLE:"Titolo sotto 25 caratteri: verifica che descriva bene il contenuto.",
 DESCRIPTION_LENGTH:"Descrizione oltre 160 caratteri: potrebbe essere troncata.",SHORT_DESCRIPTION:"Descrizione sotto 70 caratteri: valuta se aggiungere informazioni utili.",
 INVALID_SLUG:"L’URL contiene spazi o caratteri di query/frammento.",SLUG_CASE:"Valuta le minuscole per uniformare l’URL.",LONG_SLUG:"URL lungo: valuta un indirizzo più breve e descrittivo.",
 LONG_ALT:"Testo alternativo oltre 125 caratteri: valuta una descrizione più sintetica.",REDUNDANT_ALT:"Il testo alternativo inizia con una formula ridondante come “photo of”.",
};
export const findingText=(finding:{code:string;message:string},it:boolean)=>it?(issueIt[finding.code]??finding.message):finding.message;
export const suggestedRange=(field:SeoAudit["field"],it:boolean)=>field==="TITLE"?"25–60":field==="DESCRIPTION"?"70–160":field==="ALT"?(it?"Fino a 125":"Up to 125"):field==="HANDLE"?(it?"Breve, senza spazi":"Short, no spaces"):"—";
export function studioRows(rows:SeoRow[],locale:string) {
  return rows.filter(r=>seoFieldType(r.key)!=="OTHER").map(row=>{
    const audit=auditSeoField({key:row.key,locale,value:row.translatedValue??"",resourceType:row.resourceType});
    const result:StudioStatus=row.status==="EMPTY_SOURCE"||!row.sourceValue.trim()?"EMPTY_SOURCE":row.status==="MISSING"?"MISSING":row.status==="OUTDATED"?"OUTDATED":audit.status==="NOT_APPLICABLE"?"PASS":audit.status;
    return {...row,audit,result};
  });
}
export type StudioRow=ReturnType<typeof studioRows>[number];
export const priority:Record<StudioStatus,number>={MISSING:0,OUTDATED:1,ERROR:2,REVIEW:3,PASS:4,EMPTY_SOURCE:5};
export function filterStudioRows(rows:StudioRow[],filters:{status:string;type:string;field:string;search:string}){
 const term=filters.search.trim().toLocaleLowerCase();
 return rows.filter(r=>(filters.status==="ALL"||filters.status===r.result||(filters.status==="ATTENTION"&&priority[r.result]<4)||(filters.status==="TRANSLATION"&&["MISSING","OUTDATED"].includes(r.result))||(filters.status==="QUALITY"&&["REVIEW","ERROR"].includes(r.result)))&&(filters.type==="ALL"||r.resourceType===filters.type)&&(filters.field==="ALL"||r.audit.field===filters.field)&&(!term||[r.title,r.key,r.sourceValue,r.translatedValue,r.gid].some(v=>v?.toLocaleLowerCase().includes(term)))).sort((a,b)=>priority[a.result]-priority[b.result]||(a.title??a.gid).localeCompare(b.title??b.gid)||a.key.localeCompare(b.key)||a.id.localeCompare(b.id));
}
export function displayCounts(rows:StudioRow[]){
 return {total:rows.length,missing:rows.filter(r=>r.result==="MISSING"||r.result==="OUTDATED").length,attention:rows.filter(r=>r.result==="REVIEW"||r.result==="ERROR").length,pass:rows.filter(r=>r.result==="PASS").length,empty:rows.filter(r=>r.result==="EMPTY_SOURCE").length};
}
