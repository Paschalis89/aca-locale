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

import type { GlossaryProtection, ResolvedGlossaryRule } from './glossary.types.js';

export function normalizeGlossaryLocale(value: string) {
  return value.trim().replace(/_/g, '-').toLowerCase();
}

export function glossaryLocaleCandidates(locale: string) {
  const normalized = normalizeGlossaryLocale(locale);
  const root = normalized.split('-')[0];
  return normalized === root ? [normalized] : [normalized, root];
}

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function termRegex(term: string, caseSensitive: boolean) {
  const trimmed = term.trim();
  const pattern = trimmed.split(/\s+/u).map(escapeRegex).join('\\s+');
  // Unspaced CJK text uses explicit dictionary phrases. Other scripts use
  // Unicode letter/number/mark boundaries (including accents).
  const start = /^[\p{L}\p{M}\p{N}_]/u.test(trimmed) && !/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(trimmed);
  const end = /[\p{L}\p{M}\p{N}_]$/u.test(trimmed) && !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]$/u.test(trimmed);
  return new RegExp(`${start ? '(?<![\\p{L}\\p{M}\\p{N}_])' : ''}${pattern}${end ? '(?![\\p{L}\\p{M}\\p{N}_])' : ''}`, caseSensitive ? 'gu' : 'giu');
}

// Raw substitution retains its original spans; the validation projection
// is read-only and deliberately has no offsets into the original HTML.
const glossaryStructural = () => /<!--[\s\S]*?-->|<(?:script|style|code|pre)\b[^>]*>[\s\S]*?<\/(?:script|style|code|pre)\s*>|<(?:[^<>"']|"[^"]*"|'[^']*')*>|\{\{[\s\S]*?\}\}|\{%[\s\S]*?%\}|\{[\w.-]+\}|%\{[\w.-]+\}|%[0-9$]*[sdif]|https?:\/\/[^\s<>"']+|(?<!\S)\/(?:products|collections|pages|blogs|policies|cart|account)\/[^\s<>"\x27]+|\bwww\.[^\s<>"']+|\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b|&(?:#[0-9]+|#x[0-9a-f]+|[a-z][a-z0-9]+);/giu;

const entityCharacters: Record<string,string> = {
  nbsp:'\u00a0', ensp:'\u2002', emsp:'\u2003', thinsp:'\u2009',
  apos:"'", quot:'"', amp:'&', rsquo:'’', lsquo:'‘', ldquo:'“', rdquo:'”',
  ndash:'–', mdash:'—', hyphen:'‐', egrave:'è', eacute:'é', agrave:'à',
  igrave:'ì', ograve:'ò', ugrave:'ù', Egrave:'È', Eacute:'É', Agrave:'À',
};
export function decodeGlossaryEntity(entity: string): string | undefined {
  const name=entity.slice(1,-1);
  if (name.startsWith('#')) {
    const code=/^#x[0-9a-f]+$/i.test(name) ? Number.parseInt(name.slice(2),16) :
      /^#[0-9]+$/.test(name) ? Number(name.slice(1)) : 0;
    if (code>0 && code<=0x10ffff && !(code>=0xd800 && code<=0xdfff)) return String.fromCodePoint(code);
    return undefined;
  }
  return Object.hasOwn(entityCharacters,name) ? entityCharacters[name] : undefined;
}

// Only known inline formatting disappears; block boundaries and excluded
// technical tokens remain hard boundaries (never join unrelated phrases).
function glossaryVisibleToken(token:string):string {
  if (/^<\/?(?:a|abbr|b|bdi|bdo|cite|del|em|i|ins|mark|q|s|small|span|strong|sub|sup|time|u|wbr)(?=[\s/>])/i.test(token)) return '';
  if (token.startsWith('&')) {
    const decoded=decodeGlossaryEntity(token);
    return decoded && !/[<>{}\u0000]/u.test(decoded) ? decoded : '\u0000';
  }
  return '\u0000';
}
export function glossaryVisibleText(value: string): string {
  let out='', cursor=0;
  for (const match of value.matchAll(glossaryStructural())) {
    const index=match.index??0, token=match[0];
    out+=value.slice(cursor,index)+glossaryVisibleToken(token);
    cursor=index+token.length;
  }
  return out+value.slice(cursor);
}

/** Read-only structural hints for review. The visible offsets use exactly the
 * same projection as validation; raw offsets never cross editable text runs.
 * Matching block sequences are a positional clue, not semantic alignment. */
export function glossaryReviewBlocks(value:string) {
  const signature:string[]=[];
  const blocks:{rawStart:number;rawEnd:number;visibleStart:number;visibleEnd:number}[]=[];
  let cursor=0, visible=0, rawStart=0, visibleStart=0;
  for(const match of value.matchAll(glossaryStructural())){
    const index=match.index??0,token=match[0];
    visible+=index-cursor;
    const block=token.match(/^<(\/?)(p|h[1-6]|li|div|section|article|blockquote|td|th|dt|dd|br|hr)(?=[\s/>])/i);
    if(block){
      blocks.push({rawStart,rawEnd:index,visibleStart,visibleEnd:visible});
      signature.push(block[1]+block[2].toLowerCase());
    }
    visible+=glossaryVisibleToken(token).length;
    cursor=index+token.length;
    if(block){rawStart=cursor;visibleStart=visible;}
  }
  visible+=value.length-cursor;
  blocks.push({rawStart,rawEnd:value.length,visibleStart,visibleEnd:visible});
  return {signature,blocks};
}

function structuralSegments(value: string) {
  const structural = glossaryStructural();
  const segments: { text: string; start: number }[] = [];
  let cursor = 0;
  for (const match of value.matchAll(structural)) {
    const index = match.index ?? 0;
    if (index > cursor) segments.push({ text: value.slice(cursor, index), start: cursor });
    cursor = index + match[0].length;
  }
  if (cursor < value.length) segments.push({ text: value.slice(cursor), start: cursor });
  return segments;
}
/** Raw text slices suitable for a literal editor. Tags, entities, links and
 * template variables are not editable passages. Offsets are UTF-16. */
export function glossaryTextRuns(value: string) { return structuralSegments(value); }

export function glossaryRequirementKey(rule: ResolvedGlossaryRule, terms:string[]) {
  return JSON.stringify([rule.caseSensitive, rule.linguisticProfile?.feature==='HYPHENATED_COMPOUND',
    [...new Set(terms.map(term=>rule.caseSensitive?term:term.toLowerCase()))].sort()]);
}
type TermSpan = { start:number; end:number };
export function glossaryTermSpans(value: string, terms: string[], caseSensitive: boolean, compoundBoundary = false): TermSpan[] {
  const hits: TermSpan[] = [];
  for (const segment of structuralSegments(value)) {
    for (const term of new Set(terms.filter(t=>t.trim()))) {
      for (const hit of segment.text.matchAll(termRegex(term,caseSensitive))) {
        const offset=hit.index??0;
        const start = segment.start + offset;
        // A selected compound is a complete form, not a component of a
        // larger hyphen-linked word. Never rewrite hyphens globally.
        if (compoundBoundary && (/[\p{L}\p{M}\p{N}][-‐‑]$/u.test(segment.text.slice(0,offset)) ||
            /^[-‐‑][\p{L}\p{M}\p{N}]/u.test(segment.text.slice(offset+hit[0].length)))) continue;
        hits.push({start,end:start+hit[0].length});
      }
    }
  }
  // Match complete, non-overlapping occurrences; longest form owns a span.
  const selected: TermSpan[] = [];
  for (const hit of hits.sort((a,b)=>(b.end-b.start)-(a.end-a.start)||a.start-b.start)) {
    if (!selected.some(s=>s.start<hit.end&&hit.start<s.end)) selected.push(hit);
  }
  return selected.sort((a,b)=>a.start-b.start);
}
export function countGlossaryTerms(value: string, term: string, caseSensitive: boolean) {
  return glossaryTermSpans(value,[term],caseSensitive).length;
}
export function glossaryRuleMode(rule: ResolvedGlossaryRule) {
  return rule.ruleType === 'PREFERRED_TRANSLATION' ? rule.linguisticProfile?.mode ?? 'EXACT' : 'EXACT';
}
export function glossaryAllowedTargets(rule: ResolvedGlossaryRule, sourceMatch: string) {
  if (rule.ruleType === 'DO_NOT_TRANSLATE') return [sourceMatch];
  return [...new Set([rule.targetTerm ?? '', ...(glossaryRuleMode(rule)==='EXACT' ? [] : rule.linguisticProfile?.targetVariants ?? [])].filter(Boolean))];
}
export function glossaryTermMatches(value: string, term: string, caseSensitive: boolean) {
  return countGlossaryTerms(value, term, caseSensitive) > 0;
}

type Match = { start: number; end: number; text: string; rule: ResolvedGlossaryRule; localeRank: number };
const overlaps = (a: Match, b: Match) => a.start < b.end && b.start < a.end;
const isForbidden = (rule: ResolvedGlossaryRule) => rule.ruleType === 'FORBIDDEN_TRANSLATION';
function replacement(match: Match) {
  return match.rule.ruleType === 'DO_NOT_TRANSLATE' ? match.text : match.rule.targetTerm ?? match.text;
}
function localeRank(locale: string, candidates: string[]) {
  const normalized = normalizeGlossaryLocale(locale);
  const rank = candidates.indexOf(normalized);
  return rank >= 0 ? rank : normalized === '*' ? candidates.length : -1;
}

export function analyzeGlossaryText(rules: ResolvedGlossaryRule[], source: string, targetLocale?: string) {
  const locales = targetLocale ? glossaryLocaleCandidates(targetLocale) : [];
  const matches: Match[] = [];
  const segments = structuralSegments(source);
  for (const rule of rules) {
    if (rule.enabled === false || !rule.sourceTerm.trim()) continue;
    const rank = targetLocale ? localeRank(rule.targetLocale, locales) : 0;
    if (rank < 0) continue;
    const variants = [...new Set([rule.sourceTerm, ...(rule.linguisticProfile?.sourceVariants ?? [])])];
    for (const segment of segments) {
      const seen = new Set<string>();
      for (const term of variants) {
        if (!term.trim()) continue;
        for (const hit of segment.text.matchAll(termRegex(term, rule.caseSensitive))) {
          const start = segment.start + (hit.index ?? 0);
          const end = start + hit[0].length;
          const key = `${start}:${end}`;
          if (seen.has(key)) continue;
          seen.add(key);
          matches.push({ start, end, text: hit[0], rule, localeRank: rank });
        }
      }
    }
  }
  matches.sort((a,b) => (b.end-b.start)-(a.end-a.start) || a.start-b.start || a.localeRank-b.localeRank || Number(b.rule.caseSensitive)-Number(a.rule.caseSensitive) || a.rule.id.localeCompare(b.rule.id));
  const selected: Match[] = [];
  const suppressed: Match[] = [];
  const conflicts: Match[] = [];
  const positives = matches.filter(m => !isForbidden(m.rule));
  for (const hit of positives) {
    const owner = selected.find(m => overlaps(m, hit));
    if (!owner) { selected.push(hit); continue; }
    suppressed.push(hit);
    if (owner.start === hit.start && owner.end === hit.end && owner.localeRank === hit.localeRank &&
        (replacement(owner) !== replacement(hit) ||
         glossaryRuleMode(owner.rule) !== glossaryRuleMode(hit.rule) ||
         JSON.stringify(glossaryAllowedTargets(owner.rule,owner.text).sort()) !== JSON.stringify(glossaryAllowedTargets(hit.rule,hit.text).sort()))) {
      conflicts.push(owner, hit);
    }
  }
  // Forbidding a target is a safety constraint, not a replacement. Preserve
  // independent forbidden rules even when a longer positive phrase wins.
  const forbidden: Match[] = [];
  for (const hit of matches.filter(m => isForbidden(m.rule))) {
    const equivalent = forbidden.find(m => m.start === hit.start && m.end === hit.end &&
      m.rule.targetTerm === hit.rule.targetTerm && m.rule.caseSensitive === hit.rule.caseSensitive);
    if (equivalent) suppressed.push(hit); else forbidden.push(hit);
  }
  for (const hit of selected) {
    if (forbidden.some(f => f.rule.targetTerm && glossaryAllowedTargets(hit.rule,hit.text).some(target=>glossaryTermMatches(target, f.rule.targetTerm!, f.rule.caseSensitive)))) {
      conflicts.push(hit);
    }
  }
  return { selected: [...selected, ...forbidden].sort((a,b) => a.start-b.start || a.end-b.end),
    suppressed, conflicts: [...new Set(conflicts)] };
}

export function selectGlossaryRulesForText(rules: ResolvedGlossaryRule[], sourceValue: string, targetLocale: string) {
  const result = analyzeGlossaryText(rules, sourceValue, targetLocale);
  const visible = analyzeGlossaryText(rules, glossaryVisibleText(sourceValue), targetLocale);
  // Keep conflicts and rules needed by the visible-text validator.
  // Provider protection continues to operate on original spans.
  return [...new Set([...result.selected, ...result.conflicts, ...visible.selected, ...visible.conflicts].map(m => m.rule))];
}

export function protectGlossaryTerms(sourceValue: string, rules: ResolvedGlossaryRule[], targetLocale?: string, simulationOnly = false) {
  const analysis = analyzeGlossaryText(rules, sourceValue, targetLocale);
  const selected = analysis.selected.filter(m => !isForbidden(m.rule) &&
    (simulationOnly || glossaryRuleMode(m.rule) === 'EXACT') &&
    !analysis.conflicts.some(c => overlaps(c,m)));
  const protections: GlossaryProtection[] = [];
  let text = '', cursor = 0;
  for (const hit of selected) {
    const index = protections.length;
    let token = `__ACA_GLOSSARY_${index}__`;
    let suffix = 0;
    while (sourceValue.includes(token) || rules.some(r => [r.targetTerm, ...(r.linguisticProfile?.targetVariants ?? [])].some(v=>v?.includes(token)))) {
      token = `__ACA_GLOSSARY_${index}_${++suffix}__`;
    }
    text += sourceValue.slice(cursor, hit.start) + token;
    cursor = hit.end;
    protections.push({ token, replacement: replacement(hit), rule: hit.rule });
  }
  return { text: text + sourceValue.slice(cursor), protections };
}

export function restoreGlossaryTerms(translatedValue: string, protections: GlossaryProtection[]) {
  const replacements = new Map(protections.map(p => [p.token,p.replacement]));
  // One pass over visible provider text only. If a token was duplicated,
  // keep the extra token unresolved so validation prevents approval.
  const seen = new Set<string>();
  let restored = '', cursor = 0;
  for (const segment of structuralSegments(translatedValue)) {
    restored += translatedValue.slice(cursor, segment.start);
    restored += segment.text.replace(/__ACA_GLOSSARY_\d+(?:_\d+)?__/g, token => {
      const replacement = replacements.get(token);
      if (replacement === undefined || seen.has(token)) return token;
      seen.add(token);
      return replacement;
    });
    cursor = segment.start + segment.text.length;
  }
  return restored + translatedValue.slice(cursor);
}

export function formatGlossaryRulesForPrompt(rules: ResolvedGlossaryRule[]) {
  if (!rules.length) return [];
  return [
    'Mandatory glossary rules:',
    ...rules.map(rule => {
      const source = JSON.stringify(rule.sourceTerm);
      const aliases = rule.linguisticProfile?.sourceVariants.length ? ` Source aliases: ${JSON.stringify(rule.linguisticProfile.sourceVariants)}.` : '';
      if (rule.ruleType === 'DO_NOT_TRANSLATE') return `- DO_NOT_TRANSLATE: keep ${source} unchanged${rule.caseSensitive ? ' with exact case' : ''}.${aliases}`;
      if (rule.ruleType === 'PREFERRED_TRANSLATION' && glossaryRuleMode(rule)!=='EXACT') {
        return `- PREFERRED_TRANSLATION: translate ${source} using one of these merchant-approved forms: ${JSON.stringify(glossaryAllowedTargets(rule,rule.sourceTerm))}. Choose the form suited to the grammatical context, without adding unlisted variants. Category: ${rule.linguisticProfile?.category}; language guidance: ${rule.linguisticProfile?.feature}.${aliases}`;
      }
      if (rule.ruleType === 'PREFERRED_TRANSLATION') return `- PREFERRED_TRANSLATION: when translating ${source}, use ${JSON.stringify(rule.targetTerm ?? '')}${rule.caseSensitive ? ' with exact case' : ''}.${aliases}`;
      return `- FORBIDDEN_TRANSLATION: when translating ${source}, never use ${JSON.stringify(rule.targetTerm ?? '')}.${aliases}`;
    }),
    'Apply longest matching complete source phrases first, once per occurrence; never append parts already present in the canonical target. Do not modify markup or technical tokens.',
    'These glossary rules are merchant-approved and override your default terminology choices.',
  ];
}
