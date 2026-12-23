import { isRichTextJson, richTextStructureMatches } from './shopify-rich-text.js';
import { Injectable } from '@nestjs/common';

import { analyzeGlossaryText, glossaryTermSpans, glossaryRuleMode, glossaryAllowedTargets, glossaryTermMatches, glossaryVisibleText, decodeGlossaryEntity, glossaryRequirementKey } from '../glossary/glossary-rule.utils.js';
import { inspectShopifyHtml } from './html-safety.js';

import type {
  TranslationValidationInput,
  TranslationValidationIssue,
  TranslationValidationResult,
} from './translation-validation.types.js';

@Injectable()
export class TranslationValidatorService {
  private readonly version = 'deterministic-v7-guided-review';

  validate(input: TranslationValidationInput): TranslationValidationResult {
    const issues: TranslationValidationIssue[] = [];

    const source = input.sourceValue ?? '';

    const translated = input.translatedValue ?? '';

    /*
     * Empty translation is always
     * blocking.
     *
     * We return immediately to avoid
     * generating a cascade of secondary
     * missing-token errors.
     */
    if (translated.trim().length === 0) {
      issues.push({
        code: 'EMPTY_TRANSLATION',

        severity: 'ERROR',

        message: 'The translated value is empty.',
      });

      return this.result(issues);
    }

    if (isRichTextJson(source,input.contentType) && !richTextStructureMatches(source,translated)) {
      issues.push({code:'RICH_TEXT_STRUCTURE_MISMATCH',severity:'ERROR',message:'Shopify rich text JSON structure was changed during translation.'});
    }
    this.validateLiquid(source, translated, issues);

    this.validatePlaceholders(source, translated, issues);

    this.validateUrls(source, translated, issues);

    this.validateEmails(source, translated, issues);

    if (input.contentType?.toUpperCase() === 'HTML' || (input.resourceType==='METAOBJECT' && input.contentType?.toUpperCase()==='RICH_TEXT_FIELD' && /^\s*</.test(source))) {
      for (const problem of inspectShopifyHtml(source, { source: true })) {
        issues.push({ code: problem.code, severity: 'ERROR', message: `Source: ${problem.message}` });
      }
      for (const problem of inspectShopifyHtml(translated)) {
        issues.push({ code: problem.code, severity: 'ERROR', message: `Translation: ${problem.message}` });
      }
    }

    this.validateHtml(source, translated, issues);

    this.validateNumbers(source, translated, issues);

    this.validateGlossary(input, source, translated, issues);

    this.validateSameAsSource(source, translated, issues);

    this.validateLengthRatio(source, translated, issues);

    return this.result(issues);
  }


  getVersion() {
    return this.version;
  }

  private validateGlossary(
    input: TranslationValidationInput,

    source: string,

    translated: string,

    issues: TranslationValidationIssue[],
  ) {
    const visibleTarget = glossaryVisibleText(translated);
    const analysis = analyzeGlossaryText(input.glossaryRules ?? [], glossaryVisibleText(source), input.targetLocale);
    for (const hit of analysis.conflicts) {
      issues.push({
        code: 'GLOSSARY_RULE_CONFLICT', severity: 'ERROR',
        message: `Conflicting glossary rules for "${hit.text}".`,
        glossaryEntryId: hit.rule.id, sourceTerm: hit.rule.sourceTerm, targetTerm: hit.rule.targetTerm,
      });
    }
    const requirements = new Map<string, { terms: string[]; count: number; rule: (typeof analysis.selected)[number]['rule']; flexible: boolean; compoundBoundary:boolean; reviewable:boolean }>();
    const reviewed = new Set<string>();
    for (const hit of analysis.selected) {
      const rule = hit.rule;
      if (rule.ruleType === 'FORBIDDEN_TRANSLATION') {
        if (rule.targetTerm && glossaryTermMatches(visibleTarget, rule.targetTerm, rule.caseSensitive) &&
            !issues.some(i => i.code === 'GLOSSARY_FORBIDDEN_TERM_USED' && i.glossaryEntryId === rule.id)) {
          issues.push({ code: 'GLOSSARY_FORBIDDEN_TERM_USED', severity: 'ERROR',
            message: `Glossary forbids "${rule.targetTerm}" for source term "${rule.sourceTerm}".`,
            expected: [], actual: [rule.targetTerm], glossaryEntryId: rule.id, sourceTerm: rule.sourceTerm, targetTerm: rule.targetTerm });
        }
        continue;
      }
      const mode = glossaryRuleMode(rule);
      // A context-sensitive lexical match cannot demonstrate grammatical correctness.
      // Even if all approved variants are present, never grant strict auto-approval.
      if (mode === 'CONTEXTUAL' && !reviewed.has(rule.id)) {
        reviewed.add(rule.id);
        issues.push({code:'GLOSSARY_CONTEXT_REVIEW_REQUIRED',severity:'WARNING',
          message:`Contextual glossary rule "${rule.sourceTerm}" requires human review.`,
          glossaryEntryId:rule.id,sourceTerm:rule.sourceTerm,targetTerm:rule.targetTerm});
      }
      const terms = glossaryAllowedTargets(rule,hit.text);
      if (!terms.length) continue;
      const compoundBoundary = rule.linguisticProfile?.feature==='HYPHENATED_COMPOUND';
      const key = glossaryRequirementKey(rule,terms);
      const current = requirements.get(key);
      if (current) { current.count++; current.flexible ||= mode!=='EXACT'; current.reviewable &&= rule.ruleType === 'PREFERRED_TRANSLATION'; }
      else requirements.set(key, {terms,count:1,rule,flexible:mode!=='EXACT',compoundBoundary,reviewable:rule.ruleType==='PREFERRED_TRANSLATION'});
    }
    const used: {start:number;end:number}[] = [];
    // Preserve legacy exact counting, but an occurrence already required by
    // an exact rule cannot also satisfy a distinct flexible rule.
    const groups = [...requirements.entries()].sort(([,a],[,b])=>Number(a.flexible)-Number(b.flexible)||a.terms.length-b.terms.length);
    for (const [key,{terms,count,rule,flexible,compoundBoundary,reviewable}] of groups) {
      const spans = glossaryTermSpans(visibleTarget,terms,rule.caseSensitive,compoundBoundary);
      const available = flexible ? spans.filter(s=>!used.some(u=>u.start<s.end&&s.start<u.end)) : spans;
      used.push(...available.slice(0,count));
      if (available.length < count) {
        issues.push({
          code: reviewable ? 'GLOSSARY_REQUIRED_TERM_MISSING' : 'GLOSSARY_PROTECTED_TERM_CHANGED',
          ...(input.includeGuidance && reviewable ? {guidedKey:key} : {}),
          severity: 'ERROR', message: `Glossary requires ${count} occurrence(s) of ${terms.map(t=>JSON.stringify(t)).join(' or ')}; found ${available.length}, missing ${count-available.length}.`,
          expected: terms, actual: available.map(span=>visibleTarget.slice(span.start,span.end)),
          expectedCount:count, actualCount:available.length, missingCount:count-available.length, glossaryEntryId: rule.id, sourceTerm: rule.sourceTerm, targetTerm: rule.targetTerm,
        });
      }
    }
    if ([...translated.matchAll(/__ACA_GLOSSARY_\d+(?:_\d+)?__/g)].some(hit => !source.includes(hit[0]))) {
      issues.push({ code: 'GLOSSARY_TOKEN_UNRESOLVED', severity: 'ERROR', message: 'A glossary protection token was not restored.' });
    }
  }

  private validateLiquid(
    source: string,

    translated: string,

    issues: TranslationValidationIssue[],
  ) {
    const expected = this.extractLiquidTokens(source);

    const actual = this.extractLiquidTokens(translated);

    if (!this.sameMultiset(expected, actual)) {
      issues.push({
        code: 'LIQUID_TOKEN_MISMATCH',

        severity: 'ERROR',

        message:
          'Liquid tokens were changed, removed, or added during translation.',

        expected,
        actual,
      });
    }
  }

  private validatePlaceholders(
    source: string,

    translated: string,

    issues: TranslationValidationIssue[],
  ) {
    const expected = this.extractPlaceholders(source);

    const actual = this.extractPlaceholders(translated);

    if (!this.sameMultiset(expected, actual)) {
      issues.push({
        code: 'PLACEHOLDER_MISMATCH',

        severity: 'ERROR',

        message:
          'One or more placeholders were changed, removed, or added during translation.',

        expected,
        actual,
      });
    }
  }

  private validateUrls(
    source: string,

    translated: string,

    issues: TranslationValidationIssue[],
  ) {
    const expected = this.extractUrls(source);

    const actual = this.extractUrls(translated);

    if (!this.sameMultiset(expected, actual)) {
      issues.push({
        code: 'URL_MISMATCH',

        severity: 'ERROR',

        message:
          'One or more URLs were changed, removed, or added during translation.',

        expected,
        actual,
      });
    }
  }

  private validateEmails(
    source: string,

    translated: string,

    issues: TranslationValidationIssue[],
  ) {
    const expected = this.extractEmails(source);

    const actual = this.extractEmails(translated);

    if (!this.sameMultiset(expected, actual)) {
      issues.push({
        code: 'EMAIL_MISMATCH',

        severity: 'ERROR',

        message:
          'One or more email addresses were changed, removed, or added during translation.',

        expected,
        actual,
      });
    }
  }

  private validateHtml(
    source: string,

    translated: string,

    issues: TranslationValidationIssue[],
  ) {
    const expected = this.extractHtmlStructure(source);

    const actual = this.extractHtmlStructure(translated);

    if (!this.sameSequence(expected, actual)) {
      issues.push({
        code: 'HTML_STRUCTURE_MISMATCH',

        severity: 'ERROR',

        message: 'HTML structure was changed during translation.',

        expected,
        actual,
      });
    }
  }

  private validateNumbers(
    source: string,

    translated: string,

    issues: TranslationValidationIssue[],
  ) {
    /*
     * Compare digit groups rather than
     * formatted numbers.
     *
     * Example:
     *
     * 1,000.50
     * 1.000,50
     *
     * both produce:
     *
     * ["1", "000", "50"]
     *
     * so normal localization of decimal
     * separators does not trigger an
     * unnecessary warning.
     */
    // HTML character-reference code points are not numeric content.
    // Preserve all other numeric tokens (including technical attributes).
    const numbers = (value:string) => value.replace(/&(?:#[0-9]+|#x[0-9a-f]+);/gi, token=>decodeGlossaryEntity(token) ?? token).match(/\d+/g) ?? [];
    const expected = numbers(source);
    const actual = numbers(translated);

    if (!this.sameMultiset(expected, actual)) {
      issues.push({
        code: 'NUMBER_TOKEN_MISMATCH',

        severity: 'WARNING',

        message: 'Numeric values differ between source and translation.',

        expected,
        actual,
      });
    }
  }

  private validateSameAsSource(
    source: string,

    translated: string,

    issues: TranslationValidationIssue[],
  ) {
    const normalizedSource = this.normalizeText(source);

    const normalizedTranslated = this.normalizeText(translated);

    if (normalizedSource.length < 4 || !/[A-Za-zÀ-ÿ]/u.test(normalizedSource)) {
      return;
    }

    if (
      normalizedSource.toLocaleLowerCase() ===
      normalizedTranslated.toLocaleLowerCase()
    ) {
      issues.push({
        code: 'SAME_AS_SOURCE',

        severity: 'WARNING',

        message: 'Translation is identical to the source text.',
      });
    }
  }

  private validateLengthRatio(
    source: string,

    translated: string,

    issues: TranslationValidationIssue[],
  ) {
    const sourceText = this.visibleText(source);

    const translatedText = this.visibleText(translated);

    /*
     * Very short strings are too noisy
     * for length-ratio validation.
     */
    if (sourceText.length < 12) {
      return;
    }

    if (sourceText.length === 0) {
      return;
    }

    const ratio = translatedText.length / sourceText.length;

    if (ratio < 0.35) {
      issues.push({
        code: 'LENGTH_RATIO_LOW',

        severity: 'WARNING',

        message: `Translation is unusually short compared with the source (ratio ${ratio.toFixed(
          2,
        )}).`,
      });
    }

    if (ratio > 3) {
      issues.push({
        code: 'LENGTH_RATIO_HIGH',

        severity: 'WARNING',

        message: `Translation is unusually long compared with the source (ratio ${ratio.toFixed(
          2,
        )}).`,
      });
    }
  }

  private extractLiquidTokens(value: string) {
    const matches = value.match(/{{[\s\S]*?}}|{%[\s\S]*?%}/g) ?? [];

    return matches.map((token) => this.normalizeLiquidToken(token));
  }

  private normalizeLiquidToken(token: string) {
    if (token.startsWith('{{')) {
      const inner = token.slice(2, -2).trim().replace(/\s+/g, ' ');

      return `{{${inner}}}`;
    }

    const inner = token.slice(2, -2).trim().replace(/\s+/g, ' ');

    return `{%${inner}%}`;
  }

  private extractPlaceholders(value: string) {
    const tokens: string[] = [];

    /*
     * printf style:
     *
     * %s
     * %d
     * %1$s
     * %2$d
     */
    const printf = value.match(/%(?:\d+\$)?[sdifouxXeEgGc]/g) ?? [];

    tokens.push(...printf);
    // Shopify locale interpolation is distinct from a generic brace variable.
    tokens.push(...(value.match(/%\{[A-Za-z_][A-Za-z0-9_.-]*\}/g) ?? []));

    /*
     * JavaScript / template style:
     *
     * ${name}
     */
    const dollarBraces = value.match(/\$\{[A-Za-z_][A-Za-z0-9_.-]*\}/g) ?? [];

    tokens.push(...dollarBraces);

    /*
     * Generic placeholders:
     *
     * {name}
     * {count}
     *
     * Avoid Liquid {{ ... }}.
     */
    const braces =
      value.match(/(?<![$%\{])\{[A-Za-z_][A-Za-z0-9_.-]*\}(?!})/g) ?? [];

    tokens.push(...braces);

    return tokens;
  }

  private extractUrls(value: string) {
    const matches = value.match(/https?:\/\/[^\s<>"']+/gi) ?? [];

    return matches.map((url) => url.replace(/[),.;!?]+$/g, ''));
  }

  private extractEmails(value: string) {
    return (
      value.match(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi) ?? []
    ).map((email) => email.toLocaleLowerCase());
  }

  private extractHtmlStructure(value: string) {
    const tags: string[] = [];

    const regex = /<\/?([A-Za-z][A-Za-z0-9:-]*)\b[^>]*>/g;

    let match: RegExpExecArray | null;

    while ((match = regex.exec(value)) !== null) {
      const raw = match[0];

      const name = match[1].toLocaleLowerCase();

      if (raw.startsWith('</')) {
        tags.push(`</${name}>`);

        continue;
      }

      if (raw.endsWith('/>') || this.isVoidHtmlTag(name)) {
        tags.push(`<${name}/>`);

        continue;
      }

      tags.push(`<${name}>`);
    }

    return tags;
  }

  private isVoidHtmlTag(name: string) {
    return new Set([
      'area',
      'base',
      'br',
      'col',
      'embed',
      'hr',
      'img',
      'input',
      'link',
      'meta',
      'param',
      'source',
      'track',
      'wbr',
    ]).has(name);
  }

  private visibleText(value: string) {
    return value
      .replace(/<[^>]*>/g, ' ')
      .replace(/{{[\s\S]*?}}|{%[\s\S]*?%}/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private normalizeText(value: string) {
    return value.replace(/\s+/g, ' ').trim();
  }

  private sameSequence(
    left: string[],

    right: string[],
  ) {
    if (left.length !== right.length) {
      return false;
    }

    return left.every((value, index) => value === right[index]);
  }

  private sameMultiset(
    left: string[],

    right: string[],
  ) {
    if (left.length !== right.length) {
      return false;
    }

    const leftSorted = [...left].sort();

    const rightSorted = [...right].sort();

    return leftSorted.every((value, index) => value === rightSorted[index]);
  }

  private result(
    issues: TranslationValidationIssue[],
  ): TranslationValidationResult {
    const errorCount = issues.filter(
      (issue) => issue.severity === 'ERROR',
    ).length;

    const warningCount = issues.filter(
      (issue) => issue.severity === 'WARNING',
    ).length;

    return {
      version: this.version,

      passed: errorCount === 0,

      errorCount,

      warningCount,

      issues,
    };
  }
}
