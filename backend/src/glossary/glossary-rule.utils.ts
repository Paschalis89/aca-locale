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

function structuralSegments(value: string) {
  // Never substitute technical markup, code, Liquid, placeholders, hrefs or
  // addresses. Quoted '>' inside HTML attributes belongs to the tag.
  const structural = /<!--[\s\S]*?-->|<(?:script|style|code|pre)\b[^>]*>[\s\S]*?<\/(?:script|style|code|pre)\s*>|<(?:[^<>"']|"[^"]*"|'[^']*')*>|\{\{[\s\S]*?\}\}|\{%[\s\S]*?%\}|\{[\w.-]+\}|%\{[\w.-]+\}|%[0-9$]*[sdif]|https?:\/\/[^\s<>"']+|(?<!\S)\/(?:products|collections|pages|blogs|policies|cart|account)\/[^\s<>"\x27]+|\bwww\.[^\s<>"']+|\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b|&(?:#[0-9]+|#x[0-9a-f]+|[a-z][a-z0-9]+);/giu;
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
export function countGlossaryTerms(value: string, term: string, caseSensitive: boolean) {
  if (!term.trim()) return 0;
  return structuralSegments(value).reduce((sum, segment) => sum + Array.from(segment.text.matchAll(termRegex(term, caseSensitive))).length, 0);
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
    for (const segment of segments) {
      for (const hit of segment.text.matchAll(termRegex(rule.sourceTerm, rule.caseSensitive))) {
        const start = segment.start + (hit.index ?? 0);
        matches.push({ start, end: start + hit[0].length, text: hit[0], rule, localeRank: rank });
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
        replacement(owner) !== replacement(hit)) {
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
    if (forbidden.some(f => f.rule.targetTerm && glossaryTermMatches(replacement(hit), f.rule.targetTerm, f.rule.caseSensitive))) {
      conflicts.push(hit);
    }
  }
  return { selected: [...selected, ...forbidden].sort((a,b) => a.start-b.start || a.end-b.end),
    suppressed, conflicts: [...new Set(conflicts)] };
}

export function selectGlossaryRulesForText(rules: ResolvedGlossaryRule[], sourceValue: string, targetLocale: string) {
  const result = analyzeGlossaryText(rules, sourceValue, targetLocale);
  // Keep conflicting rules so deterministic validation fails closed rather
  // than silently treating a tie as a valid translation.
  return [...new Set([...result.selected, ...result.conflicts].map(m => m.rule))];
}

export function protectGlossaryTerms(sourceValue: string, rules: ResolvedGlossaryRule[], targetLocale?: string) {
  const analysis = analyzeGlossaryText(rules, sourceValue, targetLocale);
  const selected = analysis.selected.filter(m => !isForbidden(m.rule) &&
    !analysis.conflicts.some(c => overlaps(c,m)));
  const protections: GlossaryProtection[] = [];
  let text = '', cursor = 0;
  for (const hit of selected) {
    const index = protections.length;
    let token = `__ACA_GLOSSARY_${index}__`;
    let suffix = 0;
    while (sourceValue.includes(token) || rules.some(r => r.targetTerm?.includes(token))) {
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
      if (rule.ruleType === 'DO_NOT_TRANSLATE') return `- DO_NOT_TRANSLATE: keep ${source} unchanged${rule.caseSensitive ? ' with exact case' : ''}.`;
      if (rule.ruleType === 'PREFERRED_TRANSLATION') return `- PREFERRED_TRANSLATION: when translating ${source}, use ${JSON.stringify(rule.targetTerm ?? '')}${rule.caseSensitive ? ' with exact case' : ''}.`;
      return `- FORBIDDEN_TRANSLATION: when translating ${source}, never use ${JSON.stringify(rule.targetTerm ?? '')}.`;
    }),
    'Apply longest matching complete source phrases first, once per occurrence; never append parts already present in the canonical target. Do not modify markup or technical tokens.',
    'These glossary rules are merchant-approved and override your default terminology choices.',
  ];
}
