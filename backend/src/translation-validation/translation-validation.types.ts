import type { ResolvedGlossaryRule } from '../glossary/glossary.types.js';

export type TranslationValidationSeverity = 'ERROR' | 'WARNING';

export type TranslationValidationCode =
  | 'EMPTY_TRANSLATION'
  | 'LIQUID_TOKEN_MISMATCH'
  | 'PLACEHOLDER_MISMATCH'
  | 'URL_MISMATCH'
  | 'EMAIL_MISMATCH'
  | 'RICH_TEXT_STRUCTURE_MISMATCH'
  | 'HTML_STRUCTURE_MISMATCH'
  | 'HTML_ESCAPED_MARKUP'
  | 'HTML_CODE_ONLY'
  | 'HTML_UNBALANCED_TAGS'
  | 'HTML_UNSAFE_TAG'
  | 'NUMBER_TOKEN_MISMATCH'
  | 'SAME_AS_SOURCE'
  | 'LENGTH_RATIO_LOW'
  | 'LENGTH_RATIO_HIGH'
  | 'GLOSSARY_CONTEXT_REVIEW_REQUIRED'
  | 'GLOSSARY_RULE_CONFLICT'
  | 'GLOSSARY_TOKEN_UNRESOLVED'
  | 'GLOSSARY_REQUIRED_TERM_MISSING'
  | 'GLOSSARY_MANUAL_EXCEPTION'
  | 'GLOSSARY_PROTECTED_TERM_CHANGED'
  | 'GLOSSARY_FORBIDDEN_TERM_USED';

export type TranslationValidationIssue = {
  code: TranslationValidationCode;

  severity: TranslationValidationSeverity;

  message: string;

  expected?: string[];

  actual?: string[];

  expectedCount?: number;
  actualCount?: number;
  missingCount?: number;
  guidedKey?: string;
  remainingCount?: number;
  manualException?: {
    snapshot: string;
    groupId: string;
    contentFingerprint: string;
    policyKey: string;
    count: number;
    reviewerId: string | null;
    decisions: Array<{ reason: string; all?: true; occurrenceId?: string; sourceTerm?: string; sourceContext?: string; targetContext?: string }>;
  };

  glossaryEntryId?: string;

  sourceTerm?: string;

  targetTerm?: string | null;
};

export type TranslationValidationInput = {
  sourceValue: string;

  translatedValue: string;

  sourceLocale: string;

  targetLocale: string;

  contentType?: string;

  resourceType?: string;

  fieldKey?: string;

  glossaryRules?: ResolvedGlossaryRule[];
  includeGuidance?: boolean;
};

export type TranslationValidationResult = {
  version: string;

  passed: boolean;

  errorCount: number;

  warningCount: number;

  issues: TranslationValidationIssue[];
};
