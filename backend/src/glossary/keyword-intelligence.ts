// Schema-neutral, deterministic corpus analysis. Counts refer to sampled local
// merchant content, never Google search demand or a provider's SEO estimate.
const stop = new Set(('a ad al allo alla ai agli alle da dal dei del della delle di e ed che il lo la i gli le un uno una in con su per tra fra non si se come ma o oppure più anche solo sono è essere ha hanno nel nella nelle nei sul sulla sulle questo questa questi queste quello quella quelli quelle nostro nostra tuoi tua tuo tue loro noi voi io tu the and of to from for in is with on are an as at by or it this that your you our be not was has have can will all these those').split(' '));
export type KeywordCandidate = {term:string; occurrences:number; fields:number};
export function extractKeywords(values: string[], max = 60): KeywordCandidate[] {
  const counts = new Map<string,{occurrences:number;fields:number}>();
  for (const raw of values) {
    const value = raw.slice(0,2000).normalize('NFC').toLocaleLowerCase('it-IT')
      .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/giu,' ')
      .replace(/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[a-z]{2,}/giu,' ')
      .replace(/<[^>]*>|\{\{[\s\S]*?\}\}|\{%[\s\S]*?%\}|https?:\/\/\S+|&[a-z0-9#]+;/giu,' ');
    const seen=new Set<string>();
    for(const sentence of value.split(/[.!?;:\n,()]/u)){
      const words=sentence.match(/[\p{L}\p{M}]+/gu)??[];
      for(let i=0;i<words.length;i++){
        for(let size=1;size<=3&&i+size<=words.length;size++){
          const group=words.slice(i,i+size);
          if(group.some(w=>w.length>40)||group[0].length<3||group.at(-1)!.length<3||stop.has(group[0])||stop.has(group.at(-1)!))continue;
          const term=group.join(' ');
          const row=counts.get(term)??{occurrences:0,fields:0};
          row.occurrences++;
          if(!seen.has(term)){seen.add(term);row.fields++;}
          counts.set(term,row);
        }
      }
    }
  }
  return [...counts].filter(([,v])=>v.occurrences>=2)
    .map(([term,v])=>({term,...v})).sort((a,b)=>b.occurrences-a.occurrences||b.fields-a.fields||a.term.localeCompare(b.term,'it')).slice(0,max);
}
export function normalizeKeywordRecommendations(value:unknown, candidates:KeywordCandidate[]) {
  if(!Array.isArray(value))return [];
  const seen=new Set<number>();
  return value.flatMap(row=>{
    if(!row||typeof row!=='object'||!Number.isInteger(row.index)||row.index<0||row.index>=candidates.length||
      seen.has(row.index)||typeof row.reason!=='string'||!row.reason.trim())return [];
    seen.add(row.index);
    return [{...candidates[row.index], reason:row.reason.trim().slice(0,350)}];
  }).slice(0,20);
}
