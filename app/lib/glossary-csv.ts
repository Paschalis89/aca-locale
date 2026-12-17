// BEGIN LANGUAGE PROFILE (mirrored in app/lib/glossary-csv.ts)
export const GLOSSARY_CATEGORIES = ['TERM','PROPER_NAME','BRAND','ADJECTIVE','COMPOUND_ADJECTIVE','COMPOUND_NOUN','VERB','IDIOM','TECHNICAL'] as const;
export const GLOSSARY_MODES = ['EXACT','VARIANTS','CONTEXTUAL'] as const;
export const LANGUAGE_FEATURES = {
  en: ['HYPHENATED_COMPOUND','DIALECT','INFLECTION'],
  de: ['COMPOUND_WORD','NOUN_CAPITALIZATION','INFLECTION'],
  fr: ['AGREEMENT','ELISION','INFLECTION'],
  es: ['AGREEMENT','INFLECTION'],
  it: ['AGREEMENT','ELISION','INFLECTION'],
  pt: ['AGREEMENT','DIALECT','INFLECTION'],
  ja: ['SCRIPT','TRANSLITERATION','SEGMENTATION'],
  zh: ['SCRIPT','SEGMENTATION','TRANSLITERATION'],
} as const;
export type GlossaryCategory = typeof GLOSSARY_CATEGORIES[number];
export type GlossaryMode = typeof GLOSSARY_MODES[number];
export type GlossaryFeature = 'DEFAULT' | typeof LANGUAGE_FEATURES[keyof typeof LANGUAGE_FEATURES][number];
export type GlossaryLinguisticProfile = {
  category: GlossaryCategory;
  mode: GlossaryMode;
  feature: GlossaryFeature;
  sourceVariants: string[];
  targetVariants: string[];
};
export function glossaryFeatures(locale: string): GlossaryFeature[] {
  const language = locale.trim().toLowerCase().replace(/_/g,'-').split('-')[0];
  return ['DEFAULT', ...(Object.hasOwn(LANGUAGE_FEATURES,language) ? LANGUAGE_FEATURES[language as keyof typeof LANGUAGE_FEATURES] : [])];
}
export const defaultLinguisticProfile = (): GlossaryLinguisticProfile => ({
  category:'TERM',mode:'EXACT',feature:'DEFAULT',sourceVariants:[],targetVariants:[],
});
export function normalizeLinguisticProfile(value: unknown, ruleType: string, locale: string): GlossaryLinguisticProfile {
  if (value === undefined) return defaultLinguisticProfile();
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid linguistic profile');
  const obj = value as Record<string,unknown>;
  if (Object.keys(obj).some(k=>!['category','mode','feature','sourceVariants','targetVariants'].includes(k))) throw new Error('Invalid linguistic profile');
  const category = obj.category ?? 'TERM', mode = obj.mode ?? 'EXACT', feature = obj.feature ?? 'DEFAULT';
  if (!GLOSSARY_CATEGORIES.some(v=>v===category) || !GLOSSARY_MODES.some(v=>v===mode) || !glossaryFeatures(locale).some(v=>v===feature)) throw new Error('Invalid linguistic profile for selected language');
  const variants = (raw: unknown, max: number): string[] => {
    if (raw === undefined) return [];
    if (!Array.isArray(raw) || raw.length>20 || raw.some(v=>typeof v!=='string'||!v.trim()||v.trim().length>max||/[\r\n\u0000]/u.test(v))) throw new Error('Invalid glossary variants (max 20)');
    return [...new Set((raw as string[]).map(v=>v.trim()))];
  };
  const sourceVariants = variants(obj.sourceVariants,500), targetVariants = variants(obj.targetVariants,1000);
  if ((mode!=='EXACT'||feature!=='DEFAULT'||targetVariants.length>0) && (ruleType!=='PREFERRED_TRANSLATION'||locale==='*')) throw new Error('Linguistic adaptations require a mandatory translation and a specific language');
  if (mode==='EXACT' && targetVariants.length) throw new Error('Exact mode cannot have target variants');
  if (mode==='VARIANTS' && !targetVariants.length) throw new Error('Add at least one allowed target variant');
  return {category:category as GlossaryCategory,mode:mode as GlossaryMode,feature:feature as GlossaryFeature,sourceVariants,targetVariants};
}
// END LANGUAGE PROFILE

export const GLOSSARY_CSV_COLUMNS = ['source_term','target_locale','target_term','rule_type','case_sensitive','enabled','notes','linguistic_profile'] as const;
export type GlossaryCsvRuleType = 'DO_NOT_TRANSLATE' | 'PREFERRED_TRANSLATION' | 'FORBIDDEN_TRANSLATION';
export type GlossaryCsvEntry = { sourceTerm:string; targetLocale:string; targetTerm:string|null; ruleType:GlossaryCsvRuleType; caseSensitive:boolean; enabled:boolean; notes:string|null; linguisticProfile?:GlossaryLinguisticProfile };
export type GlossaryCsvRow = { row:number; payload?:GlossaryCsvEntry; existingId?:string; problem?:string };
type Existing = Omit<GlossaryCsvEntry,'targetTerm'|'notes'> & { id:string; targetTerm?:string|null; notes?:string|null };

export function parseGlossaryCsv(text:string) {
  const rows:string[][]=[];
  let row:string[]=[], cell='', quoted=false, closed=false;
  const input=text.replace(/^\uFEFF/,'');
  const endCell=()=>{row.push(cell);cell='';closed=false;};
  const endRow=()=>{endCell();if(row.some(v=>v.trim())) rows.push(row);row=[];};
  for(let i=0;i<input.length;i++){
    const c=input[i];
    if(quoted){
      if(c==='"' && input[i+1]==='"'){cell+='"';i++;}
      else if(c==='"'){quoted=false;closed=true;}
      else cell+=c;
    }else if(c===','){endCell();}
    else if(c==='\n'||c==='\r'){if(c==='\r'&&input[i+1]==='\n')i++;endRow();}
    else if(c==='"'&&!cell&&!closed){quoted=true;}
    else if(c==='"'||closed){throw new Error('Invalid CSV quoting');}
    else cell+=c;
  }
  if(quoted)throw new Error('Invalid CSV quoting');
  endRow();
  return rows;
}
const normalize = (s:string) => s.trim().normalize('NFC').replace(/\s+/gu,' ').toLowerCase();
const ruleKey=(entry:Pick<GlossaryCsvEntry,'sourceTerm'|'targetLocale'|'ruleType'>)=>JSON.stringify([normalize(entry.sourceTerm),entry.targetLocale.toLowerCase(),entry.ruleType]);
const bool=(value:string,fallback:boolean)=>{
  if(!value.trim()) return fallback;
  if(['true','1','yes','y'].includes(value.toLowerCase()))return true;
  if(['false','0','no','n'].includes(value.toLowerCase()))return false;
  throw new Error('Invalid CSV boolean');
};
type DiagnosticEntry = Omit<GlossaryCsvEntry,'targetTerm'|'notes'> & {targetTerm?:string|null; notes?:string|null};
const sameScope = (a:DiagnosticEntry,b:DiagnosticEntry) => a.targetLocale.toLowerCase()===b.targetLocale.toLowerCase();
const intersectScope = (a:DiagnosticEntry,b:DiagnosticEntry) => {
  const x=a.targetLocale.toLowerCase(),y=b.targetLocale.toLowerCase();
  return x==='*'||y==='*'||x===y||x.startsWith(y+'-')||y.startsWith(x+'-');
};
const sourceForms = (e:DiagnosticEntry) => [e.sourceTerm,...(e.linguisticProfile?.sourceVariants??[])];
const targetForms = (e:DiagnosticEntry) => e.ruleType==='DO_NOT_TRANSLATE'?sourceForms(e):[e.targetTerm??'',...(e.linguisticProfile?.targetVariants??[])];
const conflict = (a:DiagnosticEntry,b:DiagnosticEntry) => {
  if(!a.enabled||!b.enabled||!sameScope(a,b)||!sourceForms(a).some(x=>sourceForms(b).some(y=>normalize(x)===normalize(y)&&(!a.caseSensitive||!b.caseSensitive||x===y)))) return false;
  const af=a.ruleType==='FORBIDDEN_TRANSLATION',bf=b.ruleType==='FORBIDDEN_TRANSLATION';
  if(af&&bf)return false;
  if(af||bf)return targetForms(a).some(x=>targetForms(b).some(y=>normalize(x)===normalize(y)));
  return JSON.stringify(targetForms(a).sort())!==JSON.stringify(targetForms(b).sort()) ||
    (a.linguisticProfile?.mode??'EXACT')!==(b.linguisticProfile?.mode??'EXACT');
};
export function glossaryConfigurationWarnings<T extends DiagnosticEntry & {id:string}>(rules:T[]){
  const result:Record<string,'conflict'|'overlap'>={};
  const mark=(id:string,kind:'conflict'|'overlap')=>{if(result[id]!=='conflict')result[id]=kind;};
  for(let i=0;i<rules.length;i++)for(let j=i+1;j<rules.length;j++){
    const a=rules[i],b=rules[j];
    if(!a.enabled||!b.enabled||!intersectScope(a,b))continue;
    if(conflict(a,b)){mark(a.id,'conflict');mark(b.id,'conflict');continue;}
    if(sourceForms(a).some(aTerm=>sourceForms(b).some(bTerm=>{
      const x=normalize(aTerm),y=normalize(bTerm);return x&&y&&(x.includes(y)||y.includes(x));
    }))){mark(a.id,'overlap');mark(b.id,'overlap');}
  }
  return result;
}
export function planGlossaryCsv(text:string,existing:Existing[]):GlossaryCsvRow[]{
  const rows=parseGlossaryCsv(text);
  if(rows.length<2)throw new Error('CSV contains no glossary rows.');
  if(rows.length>1001)throw new Error('CSV limit: 1000 rules');
  const header=rows[0].map(v=>v.trim().toLowerCase());
  if(new Set(header).size!==header.length||!header.includes('source_term')||!header.includes('rule_type')||
    header.some(h=>!GLOSSARY_CSV_COLUMNS.some(c=>c===h)))throw new Error('Invalid glossary CSV columns');
  const known=new Map<string,Existing[]>();
  for(const entry of existing){const key=ruleKey(entry);known.set(key,[...(known.get(key)??[]),entry]);}
  const seen=new Set<string>();
  const planned: GlossaryCsvEntry[]=[];
  return rows.slice(1).map((cells,i)=>{
    const row=i+2;
    try{
      if(cells.length!==header.length)throw new Error('Invalid CSV column count');
      const read=(name:string)=>cells[header.indexOf(name)]?.trim()??'';
      const sourceTerm=read('source_term'),targetLocale=(read('target_locale')||'*').toLowerCase(),raw=read('rule_type').toUpperCase();
      const aliases:Record<string,GlossaryCsvRuleType>={PROTECTED:'DO_NOT_TRANSLATE',REQUIRED:'PREFERRED_TRANSLATION',FORBIDDEN:'FORBIDDEN_TRANSLATION'};
      const ruleType=(aliases[raw]??raw) as GlossaryCsvRuleType;
      if(!['DO_NOT_TRANSLATE','PREFERRED_TRANSLATION','FORBIDDEN_TRANSLATION'].includes(ruleType))throw new Error('Invalid glossary rule type');
      const targetTerm=ruleType==='DO_NOT_TRANSLATE'?null:read('target_term')||null;
      const notes=read('notes')||null;
      if(!sourceTerm||sourceTerm.length>500||(!targetTerm&&ruleType!=='DO_NOT_TRANSLATE')||(targetTerm?.length??0)>1000||(notes?.length??0)>2000||
        targetLocale.length>35||!(/^(?:\*|[a-z]{2,3}(?:-[a-z0-9]{2,8})*)$/.test(targetLocale)))throw new Error('Invalid glossary term or locale');
      const payload:GlossaryCsvEntry={sourceTerm,targetLocale,targetTerm,ruleType,notes,caseSensitive:bool(read('case_sensitive'),false),enabled:bool(read('enabled'),true)};
      // Legacy CSV has no profile column: leave it unspecified so an update
      // does not silently erase the existing linguistic settings.
      if(header.includes('linguistic_profile') && read('linguistic_profile')) {
        let parsed:unknown;
        try { parsed=JSON.parse(read('linguistic_profile')); }
        catch { throw new Error('Invalid linguistic profile JSON'); }
        payload.linguisticProfile=normalizeLinguisticProfile(parsed,ruleType,targetLocale);
      }
      const key=ruleKey(payload);
      if(seen.has(key))throw new Error('Duplicate CSV rule');
      seen.add(key);
      const old=known.get(key)??[];
      if(old.length>1 || (old.length===1 && old[0].sourceTerm!==payload.sourceTerm && (old[0].caseSensitive||payload.caseSensitive))) throw new Error('Ambiguous existing glossary rule');
      const effective={...payload,linguisticProfile:payload.linguisticProfile??old[0]?.linguisticProfile};
      if(existing.some(e=>e.id!==old[0]?.id&&conflict(effective,e))||planned.some(e=>conflict(effective,e))) throw new Error('Conflicting CSV rule');
      planned.push(effective);
      return {row,payload,existingId:old[0]?.id};
    }catch(error){return {row,problem:error instanceof Error?error.message:'Invalid glossary CSV row'};}
  });
}
export function encodeGlossaryCsv(rows:string[][]){
  return rows.map(row=>row.map(cell=>/[",\r\n]/.test(cell)?'"'+cell.replace(/"/g,'""')+'"':cell).join(',')).join('\r\n');
}
