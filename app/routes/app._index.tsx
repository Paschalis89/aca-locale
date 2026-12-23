import { HtmlFormatRepairPanel } from "../lib/html-format-repair-panel";
import {ContentIdentity,ContentContextCard,ContentSnippet,ContentPreviewProvider} from "../lib/content-preview";
import { planManualBatch, batchActive, batchErrorText, type ManualBatchSnapshot, type ManualBatchPreview } from "../lib/theme-manual-batch";
import { MarketActions, MarketsLocalizationStudio } from "../lib/markets-localization-studio";
import { AutomationHistory, OriginBadge } from "../lib/automation-studio";
import { approvalActor, publicationActor, intervalHours, themeFieldOrigin, themeDraftOrigin, type Actor } from "../lib/automation-studio-domain";
import "../lib/publication-studio.css";
import { batchEligible, validPublicationBatch, needsPublicationAttention, PUBLICATION_BATCH_LIMIT, type PublicationTarget, type PublicationCheck } from "../lib/publication-studio-domain";
import { protectedEditAllowed, reviewTextSpans, type ReviewGlossaryMark } from "../lib/review-glossary-display";
import "../lib/jobs-workspace.css";
import {ScanLoading} from "../lib/scan-loading";
import {KeywordStudio,keywordFailureMessage,type KeywordRow,type KeywordReport} from "../lib/keyword-studio";
import { StoreContentResults } from "../lib/store-content-studio";
import { WorkspaceNavigation, WorkspaceHeading, type ContextAction } from "../lib/workspace-navigation";
import { currentWorkspacePage, type WorkspacePage } from "../lib/workspace-navigation-domain";
import {ThemeSourceRecovery} from "../lib/theme-source-recovery";
import { ThemeTranslationStudio } from "../lib/theme-studio";
import { groupJobFields, countJobFields, jobLifecycle, matchesJobLifecycle, jobCreationOrigin, lifecycleLabel, type JobResourceSummary } from "../lib/jobs-workspace-domain";
import { themeFieldPresentation, themeGroupName } from "../lib/theme-workspace-domain";
import { themeResourceName } from "../lib/theme-studio-domain";
import { GuidedGlossaryReviewPanel } from "../lib/guided-glossary-review-panel";
import {guideApprovalStatus, guidePacket, guideSummary, guidedStatusText, type GuidedPlan, type GuidedExceptions, type GuidedDecision} from "../lib/guided-glossary-review";
import { OperationsStudio, type OperationsSnapshot } from "../lib/operations-studio";
import { canArchive, canDiscard, groupRows, matchesArchive, reviewLinks, workKey, workspaceErrorMessage, type WorkFilter, type WorkKind, type WorkspaceData } from "../lib/workspace-lifecycle";
import { plannedJobSize, MAX_JOB_FIELDS, type BatchMode } from "../lib/job-planner";
import { Availability, ResourceLinks, useAvailability, type ExistingClaim } from "../lib/scan-availability";
import { useLoaderData } from "react-router";
import { parseReviewPreview, reviewExcerpt, reviewFieldTitle, isBulkReviewEligible, nextReviewKey, changedSpan, type PreviewNode } from "../lib/review-studio";
import { readContextReview, contextualReviewSummary, legacyReviewIssues } from "../lib/contextual-review";
import { GLOSSARY_CSV_COLUMNS, GLOSSARY_CATEGORIES, GLOSSARY_MODES, glossaryFeatures, defaultLinguisticProfile, normalizeLinguisticProfile, type GlossaryCategory, type GlossaryMode, type GlossaryFeature, type GlossaryLinguisticProfile, encodeGlossaryCsv, planGlossaryCsv, glossaryConfigurationWarnings, type GlossaryCsvRow } from "../lib/glossary-csv";
import { coverageMessage, localizePricingError } from "../lib/provider-quota-ui";
import { createElement, createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent, CSSProperties, ReactNode } from "react";
import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { boundary } from "@shopify/shopify-app-react-router/server";

import { authenticate } from "../shopify.server";
import { formatUsageUsd, formatKnownUsageCost, usageHasUnpricedCosts } from "../lib/usage-analytics";
import { catalogPrice, observedModelCost, type ModelObservation } from "../lib/catalog-pricing";
import { pricingRowsFromRules, rulesFromPricingRows, type PricingEditorRow } from "../lib/usage-pricing-editor";
import { qualitySnapshot } from "../lib/translation-quality";
import {isSeoScanResource,matchesSeoScan,normalizeScanResourceId,scanAvailabilityKey,exactScanSummary,type SeoScanTarget} from "../lib/seo-resource-scope";
import { GscConnectionPanel } from "../lib/gsc-studio";
import { SeoStudio } from "../lib/seo-studio";
import { summarizeLocalization, type ShopifyMarketSnapshot, type ShopifyLocaleSnapshot } from "../lib/market-localization";
import { normalizeProductId } from "../lib/product-scan-scope";
import { createAiCoreReadiness } from "../lib/ai-core-readiness";
import { uiTranslate, type UiLanguage } from "../lib/ui-language";

const UiLanguageContext = createContext<UiLanguage>("it");
function UiText({ value }: { value: string }) {
  const language = useContext(UiLanguageContext);
  return <>{uiTranslate(value, language)}</>;
}


export const loader = async ({ request }: LoaderFunctionArgs) => {
  const {session} = await authenticate.admin(request);
  return {shop: session.shop};
};

type AppTab =
  | "overview"
  | "scanner"
  | "jobs"
  | "review"
  | "seo"
  | "markets"
  | "ai-core"
  | "glossary"
  | "usage"
  | "budget"
  | "settings"
  | "operations"
  | "automations";

type JobStatus =
  | "QUEUED"
  | "RUNNING"
  | "COMPLETED"
  | "PARTIAL"
  | "FAILED"
  | "CANCELLED";

type ItemStatus =
  | "PENDING"
  | "GENERATING"
  | "GENERATED"
  | "VALIDATED"
  | "NEEDS_REVIEW"
  | "APPROVED"
  | "REJECTED"
  | "PUBLISHED"
  | "FAILED";

type JobItem = {
  id: string;
  jobId: string;
  fieldId?: string;
  status: ItemStatus;
  sourceValue: string;
  translatedValue?: string | null;
  approvedValue?: string | null;
  provider?: string | null;
  model?: string | null;
  generatedAt?: string | null;
  approvedAt?: string | null;
  publishedAt?: string | null;
  publicationActor?: string | null;
  aiReviewedAt?: string | null;
  aiReviewScore?: number | null;
  aiReviewProvider?:string|null;
  aiReviewModel?:string|null;
  aiReviewPassed?: boolean | null;
  aiReviewIssues?: unknown;
  aiReviewSuggestedTranslation?: string | null;
  aiReviewErrorMessage?: string | null;
  humanReviewNote?: string | null;
  humanReviewedAt?: string | null;
  approvalDecision?: { decision: string; reason: string; createdAt: string } | null;
  publicationDecision?: { decision: string; reason: string; updatedAt: string } | null;
  validationWarnings?: number;
  validationErrors?: number;
  validationPassed?: boolean | null;
  validationVersion?: string | null;
  validationIssues?: unknown;
  errorMessage?: string | null;
  regeneratedFromItemId?: string | null;
  field?: {
    key?: string;
    type?: string;
    sourceLocale?: string;
    resource?: {
      resourceType?: string;
      shopifyResourceId?: string;
      fields?: Array<{ sourceValue: string }>;
    };
  };
};

type TranslationJob = {
  id: string;
  sourceLocale: string;
  targetLocale: string;
  status: JobStatus;
  origin?: "MANUAL" | "SHOPIFY_CHANGE";
  automationKey?: string | null;
  changeEventId?: string | null;
  provider?: string | null;
  model?: string | null;
  fallbackProvider?: string | null;
  fallbackModel?: string | null;
  reviewProvider?: string | null;
  reviewModel?: string | null;
  totalItems: number;
  completedItems: number;
  failedItems: number;
  createdAt: string;
  updatedAt?: string;
  startedAt?: string | null;
  completedAt?: string | null;
  errorMessage?: string | null;
  resourceSummary?: JobResourceSummary[];
  items?: JobItem[];
  execution?: Record<string, unknown>;
  reviewExecution?: Record<string, unknown>;
};

type AiBudgetSummary = {
  backfilledEvents?: number;
  knownUsageUnpricedEvents?: number;
  month: string;
  version: number;
  monthlyBudgetUsd: number;
  estimatedCostUsd: number;
  percentOfBudget: number | null;
  threshold: "NOT_CONFIGURED" | "OVER_100" | "OVER_80" | "OVER_50" | "BELOW_50";
  incomplete: boolean;
  advisoryOnly: boolean;
  enforcementEnabled: boolean;
  totalEvents: number;
  sampledEvents: number;
  truncated: boolean;
  unpricedEvents: number;
  unknownUsageEvents: number;
  failedEvents: number;
  fallbackEvents?: number;
  alertDelivery?: "IN_APP_ONLY";
  fallbackPolicy?: "UNCHANGED";
  alerts?: Array<{ code: string; severity: "INFO" | "WARNING" | "CRITICAL"; title: string; detail: string }>;
  recentFailures?: Array<{ id: string; createdAt: string; provider: string; model: string | null; stage: string; fallback: boolean; category: string }>;
  failureHistoryTruncated?: boolean;
  byProvider: Array<{ provider: string; events: number; failed: number; unpriced: number; estimatedCostUsd: number }>;
  byModel: Array<{ provider: string; model: string; events: number; failed: number; estimatedCostUsd: number }>;
};

type AutomationMonitor = {
  periodDays: number;
  snapshotAt: string;
  events: { total: number; PROCESSING: number; COMPLETED: number; FAILED: number };
  automaticJobs: { total: number; stages: Record<string, number>; statuses: Record<string, number> };
  pendingRetries: number;
  recentFailures: Array<{ id: string; topic: string; resourceType: string; attempts: number; createdAt: string }>;
  worker?: { state: 'RUNNING' | 'STOPPED' | 'NOT_INITIALIZED'; queueInitialized: boolean; recoveryConfigured: boolean; observedAt: string; scope: string };
  scheduler?: { state: 'ENABLED' | 'DISABLED'; enabled: boolean; purpose: string; lastRunAt: string | null; nextRunAt: string | null; lastError?: string | null };
  note: string;
};

type ProviderQuotaSnapshot = { observedAt: string; providers: Array<{ provider: string; status: string; quota: { used: number; limit: number; period: "UNVERIFIED" } | null }> };

type UsageTotals = {
  knownUsageUnpricedEvents?: number;
  backfilledEvents?: number;
  estimatedCostMicrousd: number;
  billedCharacters: number;
  inputTokens: number;
  outputTokens: number;
  events: number;
  successfulEvents: number;
  failedEvents: number;
  usageUnknownEvents: number;
  costedEvents: number;
  unpricedEvents: number;
};

type UsageProviderRow = UsageTotals & {
  stage?: string;
  provider: string;
  model?: string | null;
};

type UsageSummary = {
  period?: { days: number; from: string; to: string };
  totals: UsageTotals;
  byStage?: Array<UsageTotals & { stage: string }>;
  byProvider?: UsageProviderRow[];
  byProviderStage?: UsageProviderRow[];
  modelObservations?: ModelObservation[];
  daily?: Array<UsageTotals & { date: string }>;
  monthly?: Array<UsageTotals & { month: string }>;
};

type ScannerResult = {
  scannedAt?:string;
  shop?: string;
  resourceType?: string;
  targetLocale?: string;
  summary?: {
    resources?: number;
    fields?: number;
    actionableFields?: number;
    emptySource?: number;
    missing?: number;
    translated?: number;
    outdated?: number;
    coverage?: number;
  };
  resources?: unknown[];
  [key: string]: unknown;
};

type ThemeCoverageResult = {
  resourceType: string;
  locale: string;
  readOnly: boolean;
  scopeNote: string;
  summary: {
    resources: number; fields: number; actionableFields: number;
    translated: number; missing: number; outdated: number;
    emptySource: number; excludedUri: number; coverage: number;
    pagesFetched: number; truncated: boolean;
  };
  resourceSample: Array<{
    resourceId: string; fields: number; translated: number;
    missing: number; outdated: number; emptySource: number; excludedUri: number;
  }>;
  sampleTruncated: boolean;
};

type ThemeLiveFileScan = {
  readOnly: true;
  translationCoverageCalculated: false;
  theme: { id: string; name: string; role: string; updatedAt: string | null };
  totalFiles: number;
  groups: { templates: number; sections: number; locales: number; snippets: number; settings: number };
  files: Array<{ filename: string; size: string | number; updatedAt: string | null }>;
  filesTruncated: boolean;
  truncated: boolean;
};

type ThemeTranslationAudit = {
  readOnly: true;
  theme: { id: string; name: string; role: string; updatedAt: string | null };
  themeId: string;
  locale: string;
  relationship: "SHOPIFY_THEME_PARENT_AND_NESTED";
  resources: Array<{
    resourceId: string; type: string; recognizedType: boolean;
    counts: { fields: number; translated: number; missing: number; outdated: number; emptySource: number; uri: number };
    sample: Array<{ key: string; type: string; status: string; sourceLocale: string; sourcePreview: string; translationPreview: string | null; previewTruncated: boolean }>;
    sampleTruncated: boolean;
  }>;
  pageSummary: { fields: number; translated: number; missing: number; outdated: number; emptySource: number; uri: number };
  resourceCount: number;
  hasNextPage: boolean;
  nextCursor: string | null;
};

type ShopifyThemeInventory = {
  readOnly: true;
  access: "AVAILABLE" | "SCOPE_REQUIRED";
  shopifyAdminThemesUrl: string | null;
  themes: Array<{ id: string; name: string; role: string; updatedAt: string | null }>;
  truncated: boolean;
};

type ThemeResourcePreview = {
  readOnly: boolean; resourceId: string; locale: string;
  resourceType: string; resourceName: string; themeId: string | null;
  totalFields: number; matchingFields: number; page: number; pages: number;
  fields: Array<{
    key: string; type: string; sourceLocale: string; digest: string | null;
    status: "TRANSLATED" | "MISSING" | "OUTDATED" | "EMPTY_SOURCE" | "URI";
    sourcePreview: string; sourceTruncated: boolean;
    translatedPreview: string | null; translatedTruncated: boolean;
  }>;
};

const themeCategoryDetails: Record<string, { it: string; en: string; descriptionIt: string; descriptionEn: string }> = {
  ONLINE_STORE_THEME_JSON_TEMPLATE: { it: "Template JSON", en: "JSON templates", descriptionIt: "Contenuti delle sezioni configurate nei template delle pagine.", descriptionEn: "Sections configured within page templates." },
  ONLINE_STORE_THEME_SECTION_GROUP: { it: "Gruppi di sezioni", en: "Section groups", descriptionIt: "Gruppi riutilizzabili come intestazione e piè di pagina.", descriptionEn: "Reusable groups such as header and footer." },
  ONLINE_STORE_THEME_LOCALE_CONTENT: { it: "Testi e messaggi del tema", en: "Theme text and messages", descriptionIt: "Stringhe di interfaccia, messaggi di carrello, checkout e altre etichette; non sono necessariamente testi di una singola pagina.", descriptionEn: "Interface strings, cart and checkout messages; not necessarily a single page." },
  ONLINE_STORE_THEME_SETTINGS_DATA_SECTIONS: { it: "Sezioni delle impostazioni", en: "Theme settings sections", descriptionIt: "Testi delle sezioni configurate nelle impostazioni del tema.", descriptionEn: "Section content configured in theme settings." },
  ONLINE_STORE_THEME_SETTINGS_CATEGORY: { it: "Categorie delle impostazioni", en: "Theme settings categories", descriptionIt: "Testi associati alle categorie di configurazione del tema.", descriptionEn: "Text associated with theme configuration categories." },
  ONLINE_STORE_THEME_APP_EMBED: { it: "App embed", en: "App embeds", descriptionIt: "Contenuti traducibili dei componenti incorporati dalle app nel tema.", descriptionEn: "Translatable content from app components embedded in the theme." },
};

const themeCoverageTypes = [
  "ONLINE_STORE_THEME_JSON_TEMPLATE",
  "ONLINE_STORE_THEME_SECTION_GROUP",
  "ONLINE_STORE_THEME_LOCALE_CONTENT",
  "ONLINE_STORE_THEME_SETTINGS_DATA_SECTIONS",
  "ONLINE_STORE_THEME_SETTINGS_CATEGORY",
  "ONLINE_STORE_THEME_APP_EMBED",
];

type AiProviderHealthRow = {
  provider: string;
  status: "OK" | "ERROR" | "NOT_CONFIGURED";
  latencyMs: number | null;
  message: string;
  availableModels?: number;
  usage?: { characterCount: number; characterLimit: number };
};

type AiModelCatalogRow = {
  provider: string;
  status: "OK" | "ERROR" | "NOT_CONFIGURED";
  configured: boolean;
  requiresModel: boolean;
  message: string;
  modelCount: number;
  models: Array<{ id: string; name: string; selectable: boolean; createdAt?: string | null }>;
};

type AiModelCatalog = {
  generatedAt: string;
  providers: AiModelCatalogRow[];
};

type AiConfigurationForm = {
  translationProvider: string;
  translationModel: string;
  reviewProvider: string;
  reviewModel: string;
  fallbackProvider: string;
  fallbackModel: string;
};

type GlossaryRuleType =
  | "DO_NOT_TRANSLATE"
  | "PREFERRED_TRANSLATION"
  | "FORBIDDEN_TRANSLATION";

type GlossaryEntry = {
  id: string;
  glossaryId: string;
  sourceTerm: string;
  targetLocale: string;
  targetTerm?: string | null;
  ruleType: GlossaryRuleType;
  caseSensitive: boolean;
  notes?: string | null;
  linguisticProfile?: GlossaryLinguisticProfile;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
};

type GlossaryData = {
  id: string;
  name: string;
  description?: string | null;
  sourceLocale: string;
  enabled: boolean;
  isDefault: boolean;
  entries: GlossaryEntry[];
};

type GlossaryPreviewMatch = { start:number; end:number; text:string; localeRank:number; rule:{ id:string; sourceTerm:string; targetTerm:string|null; targetLocale:string; ruleType:GlossaryRuleType; linguisticProfile?:GlossaryLinguisticProfile } };
type GlossaryPreview = { preview:string; selected:GlossaryPreviewMatch[]; suppressed:GlossaryPreviewMatch[]; conflicts:GlossaryPreviewMatch[] };

type GlossaryRealPreview = {text:string;provider:string;targetLocale:string;billedCharacters:number|null;usageRecorded:boolean;estimatedCostUsd:number|null;validation:{passed:boolean;errorCount:number;warningCount:number;issues:{code:string;severity:string;message:string;expected?:string[];sourceTerm?:string}[]}};
type GlossaryDraft = {
  sourceTerm: string;
  targetLocale: string;
  targetTerm: string;
  ruleType: GlossaryRuleType;
  caseSensitive: boolean;
  notes: string;
  linguisticProfile: GlossaryLinguisticProfile;
  enabled: boolean;
};

const emptyGlossaryDraft = (): GlossaryDraft => ({
  sourceTerm: "",
  targetLocale: "*",
  targetTerm: "",
  ruleType: "DO_NOT_TRANSLATE",
  caseSensitive: true,
  notes: "",
  linguisticProfile: defaultLinguisticProfile(),
  enabled: true,
});

const ACA = {
  blue: "#133C99",
  green: "#28B58D",
  orange: "#F99F46",
  cream: "#F5F3E9",
  white: "#FFFFFF",
  ink: "#20324A",
  textSoft: "#667085",
  line: "#DDD8CC",
  success: "#18845F",
  warning: "#B96A12",
  danger: "#B44242",
  blueSoft: "#EEF3FF",
  greenSoft: "#EAF8F3",
  orangeSoft: "#FFF1E3",
  shadow: "0 10px 28px rgba(19,60,153,0.07)",
};

const resourceTypes = [
  "PRODUCT",
  "COLLECTION",
  "PAGE",
  "ARTICLE",
  "BLOG",
  "METAOBJECT",
];
const standardResourceTypes=resourceTypes.filter(type=>type!=="METAOBJECT");
function scannerContentLabel(type:string,language:UiLanguage){
  const labels:Record<string,[string,string]>={PRODUCT:["Prodotti","Products"],COLLECTION:["Collezioni","Collections"],PAGE:["Pagine","Pages"],ARTICLE:["Articoli del blog","Blog articles"],BLOG:["Blog (contenitori)","Blogs (containers)"],METAOBJECT:["Metaobject","Metaobjects"],METAFIELD:["Metafield","Metafields"],MEDIA_IMAGE:["Immagini","Images"]};
  return labels[type]?.[language==="it"?0:1]??reviewResourceLabel(type,language);
}

// Localize operational errors at the UI boundary; backend safety checks remain authoritative.
function localizeAutomationError(error: unknown, language: UiLanguage): string {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  if (/11G_PUBLICATION_REQUIRES_SELECTED_STRICT_DEEPL/.test(raw)) return language === 'it' ? 'La pubblicazione automatica richiede DeepL, approvazione rigorosa e solo risorse selezionate (temi esclusi).' : 'Automatic publishing requires DeepL, strict approval and selected content types only (themes excluded).';
  if (/11G_PUBLICATION_SAVE_WHILE_STOPPED/.test(raw)) return language === 'it' ? 'Disattiva lo scheduler, salva prima l’approvazione rigorosa e poi il consenso alla pubblicazione. Riattiva lo scheduler con un salvataggio separato.' : 'Disable scheduling, save strict approval first, then publication consent. Re-enable scheduling in a separate save.';
  if (/11G_PUBLICATION_DISARM_BEFORE_SCOPE_CHANGE/.test(raw)) return language === 'it' ? 'Disattiva e salva la pubblicazione automatica prima di modificare le risorse.' : 'Disable and save automatic publishing before changing resource types.';
  if (/11G_PUBLICATION_REVIEW_GUARD/.test(raw)) return language === 'it' ? 'Verifica Sicurezza traduzioni: revisione umana non obbligatoria e automazioni globali disattivate.' : 'Check Translation safety: mandatory human review must be off and global automation switches disabled.';
  if (/11G_PUBLICATION_ACTIVE_WORK/.test(raw)) return language === 'it' ? 'Attendi il completamento delle scansioni e dei lavori prima di attivare la pubblicazione.' : 'Wait for scans and jobs to finish before enabling automatic publishing.';
  if (/\b11[FG]\b|11[FG]_/.test(raw)) return language === 'it' ? 'Operazione non completata. Verifica le regole e consulta la risposta sviluppatore.' : 'Operation not completed. Check the rules and developer response.';
  if (language !== 'it') return raw || 'Automation request failed.';
  if (/Selected theme must be published/i.test(raw)) return 'Il tema deve essere pubblicato, con italiano come lingua principale e inglese pubblicato.';
  if (/Theme automation requires manual publication/i.test(raw)) return 'Per automatizzare il tema, disattiva prima la pubblicazione automatica.';
  if (/Stop scheduler and automatic publication/i.test(raw)) return 'Disattiva scheduler e pubblicazione automatica, attendi le scansioni in corso e salva il tema separatamente.';
  if (/Select a Shopify content type or explicitly opt in/i.test(raw)) return 'Seleziona almeno un contenuto del negozio oppure abilita esplicitamente il tema.';
  if (/Invalid theme identifier|Theme configuration changed|Theme automation unavailable/i.test(raw)) return 'Configurazione del tema non disponibile o modificata. Aggiorna i temi e riprova.';

  if (/Disable the scheduler, save DeepL mode/i.test(raw)) {
    return 'Per salvare la modalità DeepL, disattiva prima lo scheduler dalla scheda Pianificazione e salva. Torna poi in Regole e salva DeepL. Potrai riattivare lo scheduler con un terzo salvataggio, dopo la verifica.';
  }
  if (/Disable the scheduler, save strict auto approval/i.test(raw)) return 'Disattiva lo scheduler, salva l’approvazione automatica rigorosa e riattivalo soltanto con un secondo salvataggio.';
  if (/Approval requires explicit DeepL mode/i.test(raw)) return 'L’approvazione automatica richiede DeepL e i controlli di qualità rigorosi.';
  if (/already running|already queued|concurrent|in progress/i.test(raw)) {
    return 'È già presente una scansione in corso o in coda. Controlla Eventi e log prima di avviarne un’altra.';
  }
  if (/limit|quota|budget|character/i.test(raw)) {
    return 'Il limite di caratteri o il budget configurato impedisce questa operazione. Controlla i limiti DeepL nelle Regole.';
  }
  if (/unauthori[sz]ed|forbidden|session|authentication|401|403/i.test(raw)) {
    return 'La sessione non consente questa operazione. Riapri ACA Locale da Shopify e riprova.';
  }
  if (/resource.types|resourceTypes|selected resource/i.test(raw)) {
    return 'Seleziona almeno un tipo di risorsa Shopify prima di salvare le Regole.';
  }
  return 'Operazione non completata. Ricarica i dati e controlla Eventi e log. Se il problema persiste, consulta la risposta sviluppatore.';
}

function publicationReasonLabel(reason: string, language: UiLanguage): string {
  if (language !== 'it') return reason;
  const labels: Record<string,string> = {
    SHOPIFY_CONFIRMED:'Pubblicazione confermata da Shopify', SHOPIFY_VALUE_CONFIRMED:'Valore confermato su Shopify',
    TARGET_ALREADY_EXISTS:'Traduzione già presente su Shopify', TARGET_NOT_MISSING:'Campo non mancante',
    NOT_STRICTLY_APPROVED:'Approvazione rigorosa assente', SOURCE_DIGEST_MISMATCH:'Sorgente Shopify modificata',
    SOURCE_CHANGED:'Sorgente modificata', QUALITY_GUARD_FAILED:'Controllo qualità non superato',
    APPROVED_VALUE_CHANGED:'Valore approvato modificato', AI_REVIEW_NOT_PASSED:'Revisione IA non superata',
    RESTRICTED_FIELD:'Campo escluso', PUBLICATION_NOT_OPTED_IN:'Consenso non attivo',
    JOB_PREDATES_OPT_IN:'Lavoro precedente al consenso', MERCHANT_GUARD:'Protezione negozio attiva',
    CLAIM_INACTIVE:'Operazione non più autorizzata', SCAN_LINK_MISSING:'Scansione non associata',
    GLOSSARY_REVALIDATION_BLOCKED:'Nuova validazione terminologica non superata', LOCAL_PUBLICATION_GUARD:'Controllo locale non superato', SNAPSHOT_CHANGED:'Versione locale modificata',
    SHOPIFY_READ_FAILED:'Lettura Shopify non riuscita', SHOPIFY_READ_INCOMPLETE:'Risposta Shopify incompleta',
    AUTHORIZATION_UNAVAILABLE:'Autorizzazione non disponibile', SHOPIFY_USER_ERROR:'Shopify ha rifiutato la richiesta',
    UNCERTAIN_NO_CONFIRMATION:'Esito remoto incerto: controllo manuale', REMOTE_CONFIRMED_LOCAL_CONFLICT:'Conferma remota, conflitto locale',
    RESOURCE_NOT_FOUND_OR_MISMATCH:'Risorsa non trovata o diversa', LOCALE_MISMATCH:'Lingua non coerente',
    CLAIMED:'Operazione acquisita', WRITE_PERMIT_DENIED:'Autorizzazione di scrittura non disponibile', REMOTE_CONFIRMED_WITHOUT_PERMIT:'Conferma senza autorizzazione locale: controllo manuale', GATEWAY_UNCONFIRMED:'Esito gateway non confermato',
  };
  return labels[reason] ?? reason;
}

export default function Index() {
  const shopify = useAppBridge();
  const {shop} = useLoaderData<typeof loader>();
  const [language, setLanguage] = useState<UiLanguage>("it");
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem("aca-locale-ui-language");
      if (stored === "it" || stored === "en") setLanguage(stored);
    } catch { /* Storage may be unavailable in some embedded contexts. */ }
  }, []);
  const changeUiLanguage = (next: UiLanguage) => {
    setLanguage(next);
    try { window.localStorage.setItem("aca-locale-ui-language", next); } catch { /* No persistent storage. */ }
  };

  const [activeTab, setActiveTab] = useState<AppTab>("overview");
  const [glossaryView,setGlossaryView]=useState<"rules"|"test"|"keywords">("rules");
  const [keywordReport,setKeywordReport]=useState<KeywordReport|null>(null);
  const [keywordSearch,setKeywordSearch]=useState("");
  const [keywordPage,setKeywordPage]=useState(1);
  const [keywordRecommendationsOnly,setKeywordRecommendationsOnly]=useState(false);
  const [keywordError,setKeywordError]=useState<string|null>(null);
  const [keywordPending,setKeywordPending]=useState<"local"|"ai"|null>(null);
  const keywordRequest=useRef(false);
  const [marketView,setMarketView]=useState<"markets"|"languages">("markets");
  const scanPinnedRef=useRef(false);
  const [scannerMode,setScannerMode]=useState<"STORE"|"THEME">("STORE");
  const [settingsView,setSettingsView]=useState<"general"|"theme-diagnostics">("general");
  const [settingsSection,setSettingsSection]=useState<"general"|"translation"|"safety"|"providers"|"themes"|"integrations">("general");
  const autoReviewAttempts=useRef(new Set<string>());
  const [themeDiagnosticView,setThemeDiagnosticView]=useState<"files"|"advanced">("files");
  const [themeDiagnosticLocale,setThemeDiagnosticLocale]=useState("en");
  const [budgetPricingFocus, setBudgetPricingFocus] = useState(false);
  const [shopReviewSettings, setShopReviewSettings] = useState<{ requireHumanReview: boolean; autoTranslate: boolean; autoPublish: boolean; enableAiReview: boolean; enableThemeAiReview?:boolean; aiReviewOnOpen?:boolean; deeplQuotaFallback?:boolean } | null>(null);
  const [shopReviewRequired, setShopReviewRequired] = useState(true);
  const [shopAutoAiReview, setShopAutoAiReview] = useState(false);
  const [shopTimezone, setShopTimezone] = useState<string | null>(null);
  const [shopReviewBusy, setShopReviewBusy] = useState(false);
  const [shopReviewError, setShopReviewError] = useState<string | null>(null);
  const [operations, setOperations] = useState<OperationsSnapshot | null>(null);
  const [operationsLoading, setOperationsLoading] = useState(false);
  const [operationsError, setOperationsError] = useState<string | null>(null);
  const [jobs, setJobs] = useState<TranslationJob[]>([]);
  const [automationMonitor, setAutomationMonitor] = useState<AutomationMonitor | null>(null);
  const [automationMonitorError, setAutomationMonitorError] = useState<string | null>(null);
  const [automationMonitorLoading, setAutomationMonitorLoading] = useState(false);
  // Saved detection, strict approval and separate publication consent.
  const [automationView, setAutomationView] = useState<"overview" | "rules" | "schedule" | "events">("overview");
  const [automationThemeId,setAutomationThemeId]=useState<string|null>(null);
  const [automationScope, setAutomationScope] = useState<"ALL" | "SELECTED">("SELECTED");
  const [automationTypes, setAutomationTypes] = useState<string[]>(["PRODUCT", "COLLECTION"]);
  const [automationMode, setAutomationMode] = useState<"DETECT" | "DEEPL" | "FULL">("DETECT");
  const [automationAutoApprove, setAutomationAutoApprove] = useState(false);
  const [automationPersistedAutoApprove, setAutomationPersistedAutoApprove] = useState(false);
  const [automationPersistedMode, setAutomationPersistedMode] = useState<"DETECT" | "DEEPL">("DETECT");
  const [automationAutoPublish, setAutomationAutoPublish] = useState(false);
  const [automationPersistedAutoPublish, setAutomationPersistedAutoPublish] = useState(false);
  const [automationPublicationDecisions, setAutomationPublicationDecisions] = useState<Array<{id:string;jobId:string;itemId:string;decision:string;reason:string;attempts:number;updatedAt:string;item?:{field:{key:string;resource:{resourceType:string}}}}>>([]);
  const [automationPublicationError, setAutomationPublicationError] = useState(false);
  const [automationInterval, setAutomationInterval] = useState("6h");
  const [automationCustomInterval,setAutomationCustomInterval]=useState(false);
  const [automationSaved, setAutomationSaved] = useState(false);
  const [automationSchedulerEnabled, setAutomationSchedulerEnabled] = useState(false);
  const [deeplDailyLimit, setDeeplDailyLimit] = useState(10000);
  const [deeplRunLimit, setDeeplRunLimit] = useState(2000);
  const [automationApprovalDecisions, setAutomationApprovalDecisions] = useState<Array<{id:string;jobId:string;itemId:string;decision:string;reason:string;createdAt:string}>>([]);
  const [automationBusy, setAutomationBusy] = useState(false);
  const [automationPolicyError, setAutomationPolicyError] = useState<string | null>(null);
  const [automationPolicyMessage, setAutomationPolicyMessage] = useState<string | null>(null);
  const [automationFeedback, setAutomationFeedback] = useState<"saved" | "queued" | "simulated" | null>(null);
  const [automationQueuedRunId, setAutomationQueuedRunId] = useState<string | null>(null);
  const [automationSavedSnapshot, setAutomationSavedSnapshot] = useState<{mode:"DETECT"|"DEEPL";scope:"ALL"|"SELECTED";types:string[];enabled:boolean;interval:string;themeId:string|null}|null>(null);
  const [automationSimulationHistory, setAutomationSimulationHistory] = useState<Array<{id:string;createdAt:string;matchingEvents:number;inspectedEvents:number;truncated:boolean}>>([]);

  const [selectedJobId, setSelectedJobId] = useState("");
  const selectedJobIdRef=useRef(selectedJobId);selectedJobIdRef.current=selectedJobId;
  const [selectedItemId, setSelectedItemId] = useState("");
  const [inspectorJobFocus,setInspectorJobFocus]=useState<{jobId:string;itemId:string}|null>(null);
  const [providerQuota, setProviderQuota] = useState<ProviderQuotaSnapshot | null>(null);
  const [quotaLoading, setQuotaLoading] = useState(false);
  const [quotaError, setQuotaError] = useState(false);
  const [usageSummary, setUsageSummary] = useState<UsageSummary | null>(null);
  const [aiBudget, setAiBudget] = useState<AiBudgetSummary | null>(null);
  const [aiBudgetInput, setAiBudgetInput] = useState("0");
  const [aiBudgetError, setAiBudgetError] = useState<string | null>(null);
  const [budgetConfirmation, setBudgetConfirmation] = useState<BudgetConfirmation | null>(null);
  const [budgetRefreshing, setBudgetRefreshing] = useState(false);
  useEffect(() => { if (activeTab !== "budget") setBudgetConfirmation(null); }, [activeTab]);

  const [loadingJobs, setLoadingJobs] = useState(false);
  const [loadingUsage, setLoadingUsage] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<unknown>(null);
  const debugPre = useRef<HTMLPreElement>(null);
  const [copyFeedback, setCopyFeedback] = useState("");
  useEffect(()=>setCopyFeedback(""),[lastResult]);
  const [publicationVerification, setPublicationVerification] = useState<{ status: string; reason?: string; verifiedAt?: string; actualValue?: string | null; expectedValue?: string } | null>(null);
  const [publicationVerificationItemId, setPublicationVerificationItemId] = useState<string | null>(null);
  const [showDebug, setShowDebug] = useState(false);

  const [targetLocale, setTargetLocale] = useState("en");
  const [resourceType, setResourceType] = useState("PRODUCT");
  const [maxItems, setMaxItems] = useState(10);
  const [batchMode, setBatchMode] = useState<BatchMode>("all");
  const [jobCreationNotice, setJobCreationNotice] = useState<{ code: string; blocked: number | null; excludedUri: number | null } | null>(null);
  const [standardCheck, setStandardCheck] = useState<{key:string;value:string;source:string;quality:ReturnType<typeof qualitySnapshot>;guidance?:GuidedPlan;exceptionSignature:string}|null>(null);
  const [guideState,setGuideState]=useState<GuidedExceptions|null>(null);
  const [guideCheckAttempt,setGuideCheckAttempt]=useState<{key:string;value:string;phase:"checking"|"failed"}|null>(null);
  const [guideBaseline,setGuideBaseline]=useState<{key:string;total:number}|null>(null);
  const [guideDraftDirty,setGuideDraftDirty]=useState(false);
  const reviewTextArea=useRef<HTMLTextAreaElement>(null);
  const autoReviewCheck=useRef<string|null>(null);
  const [reviewEditor, setReviewEditor] = useState<{ key: string; value: string; note: string } | null>(null);
  const [reviewSelection, setReviewSelection] = useState("");
  const [reviewDetailOpen,setReviewDetailOpen]=useState(false);
  const [reviewMarks,setReviewMarks]=useState<{key:string;marks:ReviewGlossaryMark[]}|null>(null);
  const [protectedWarning,setProtectedWarning]=useState(false);
  const [reviewSort, setReviewSort] = useState("priority");
  const [reviewConfirmation, setReviewConfirmation] = useState<ReviewConfirmation | null>(null);
  const [projectConfirmation,setProjectConfirmation]=useState<ReviewConfirmation|null>(null);
  const projectConfirmResolver=useRef<((value:boolean)=>void)|null>(null);
  const closeProjectConfirmation=(accepted:boolean)=>{
    const resolve=projectConfirmResolver.current;
    projectConfirmResolver.current=null;
    setProjectConfirmation(null);
    resolve?.(accepted);
  };
  const askProjectConfirmation=(title:string,description:string,action:string,destructive=false):Promise<boolean>=>{
    if(projectConfirmResolver.current)return Promise.resolve(false);
    return new Promise(resolve=>{
      projectConfirmResolver.current=resolve;
      setProjectConfirmation({title,text:description,action,destructive,confirm:async()=>closeProjectConfirmation(true)});
    });
  };
  useEffect(()=>()=>{projectConfirmResolver.current?.(false);projectConfirmResolver.current=null;},[]);

  const reviewMutation = useRef(false);
  const [reviewFeedback, setReviewFeedback] = useState<string | null>(null);
  const [reviewActionError, setReviewActionError] = useState<string | null>(null);
  const [reviewPageKey, setReviewPageKey] = useState("");
  const [reviewPendingCount, setReviewPendingCount] = useState<number | null>(null);
  useEffect(() => { if (activeTab !== "review") setReviewConfirmation(null); }, [activeTab]);

  const [workspace, setWorkspace] = useState<WorkspaceData | null>(null);
  const [workspaceError, setWorkspaceError] = useState(false);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const workspaceRequest = useRef(0);
  const [archiveFilter, setArchiveFilter] = useState<WorkFilter>("CURRENT");
  const [jobConfirmation, setJobConfirmation] = useState<ReviewConfirmation|null>(null);
  const [groupReview, setGroupReview] = useState(true);
  useEffect(() => { if (activeTab !== "jobs") setJobConfirmation(null); }, [activeTab]);
  const [jobSearch, setJobSearch] = useState("");
  const [jobStatusFilter, setJobStatusFilter] = useState("ALL");
  const [jobOriginFilter, setJobOriginFilter] = useState("ALL");
  const [showCreateJob, setShowCreateJob] = useState(false);
  const [chooseJobType,setChooseJobType]=useState(false);
  const [jobLocaleFilter,setJobLocaleFilter]=useState("ALL");
  const [jobCreationOriginFilter,setJobCreationOriginFilter]=useState("ALL");
  const [jobFieldFilter,setJobFieldFilter]=useState("ALL");
  const [jobDetailLoading,setJobDetailLoading]=useState(false);
  const [jobDetailError,setJobDetailError]=useState<string|null>(null);
  const jobDetailRequest=useRef(0);
  const jobsRequest=useRef(0);
  const jobListExternalRef=useRef(false);
  const [jobsPage, setJobsPage] = useState(1);
  const [reviewSearch, setReviewSearch] = useState("");
  const [reviewLocale, setReviewLocale] = useState("ALL");
  const [reviewType, setReviewType] = useState("ALL");
  const [publicationChecks,setPublicationChecks]=useState<Record<string,PublicationCheck & {version:string}>>({});
  const [publicationSelected,setPublicationSelected]=useState<string[]>([]);
  const [publicationProgress,setPublicationProgress]=useState("");
  const standardAttentionIds=Object.entries(publicationChecks).filter(([id,c])=>id.startsWith('["standard",')&&needsPublicationAttention(c)).map(([id])=>JSON.parse(id)[1] as string).slice(-100).join(",");
  const [reviewStatus, setReviewStatus] = useState("ALL");
  const [reviewOrigin, setReviewOrigin] = useState<"ALL" | "STANDARD" | "THEME">("ALL");
  const [reviewCreationOrigin,setReviewCreationOrigin]=useState("ALL");
  const [selectedReviewIds, setSelectedReviewIds] = useState<string[]>([]);
  const [reviewPageNumber, setReviewPageNumber] = useState(1);
  const [reviewPageData, setReviewPageData] = useState<{ items: Array<JobItem & { job: TranslationJob }>; total: number; pages: number; page: number; counts: Record<string, number> } | null>(null);
  const [reviewPageLoading, setReviewPageLoading] = useState(false);
  const [reviewPageError, setReviewPageError] = useState<string | null>(null);
  const [reviewRefreshKey, setReviewRefreshKey] = useState(0);


  // R4.5C: select a real Shopify theme ID, not a GitHub branch.
  // Selection is read-only. Never use it as a filter for existing shop-wide write APIs.
  const [scannerEnvironment, setScannerEnvironment] = useState<"SHOP" | "THEME">("SHOP");
  const [scannerSelectedThemeId, setScannerSelectedThemeId] = useState("");
  const [scannerLocale, setScannerLocale] = useState("en");
  const [targetedProductScan, setTargetedProductScan] = useState(true);
  const [scannerProductId, setScannerProductId] = useState("");
  const [scannerResourceType, setScannerResourceType] = useState("PRODUCT");
  const [scannerResult, setScannerResult] = useState<ScannerResult | null>(null);
  const [scanSnapshotReady,setScanSnapshotReady]=useState(false);
  const [scanSnapshotError,setScanSnapshotError]=useState(false);
  const [storeScanError,setStoreScanError]=useState<string|null>(null);
  const storeMutation=useRef(false);
  const [themeLiveScan, setThemeLiveScan] = useState<ThemeLiveFileScan | null>(null);
  const [themeLiveScanError, setThemeLiveScanError] = useState<string | null>(null);
  const [themeLiveScanLoading, setThemeLiveScanLoading] = useState(false);
  const [themeTranslationAudit, setThemeTranslationAudit] = useState<ThemeTranslationAudit | null>(null);
  const [themeTranslationAuditError, setThemeTranslationAuditError] = useState<string | null>(null);
  const [themeTranslationAuditLoading, setThemeTranslationAuditLoading] = useState(false);
  const [themeCoverageType, setThemeCoverageType] = useState("ONLINE_STORE_THEME_JSON_TEMPLATE");
  const [themeCoverage, setThemeCoverage] = useState<ThemeCoverageResult | null>(null);
  const [themeCoverageError, setThemeCoverageError] = useState<string | null>(null);
  const [themeCoverageLoading, setThemeCoverageLoading] = useState(false);
  const [themeResourceId, setThemeResourceId] = useState<string | null>(null);
  const [themeResourcePreview, setThemeResourcePreview] = useState<ThemeResourcePreview | null>(null);
  const [themeResourceLoading, setThemeResourceLoading] = useState(false);
  const [themeResourceError, setThemeResourceError] = useState<string | null>(null);
  const [themeFieldSearch, setThemeFieldSearch] = useState("");
  const [themeFieldStatus, setThemeFieldStatus] = useState("ALL");
  type ThemeAiReport = {automatic?:boolean;revision:string|null;reviewedAt:string;provider:string;model:string;score:number;rulesChanged:boolean;
    issues:{code:string;severity:string;message:string}[];suggestedTranslation:string|null;
    correction:{state:string;score:number|null};context:{totalOccurrences:number;complete:boolean;requiresHumanReview:boolean;
      rows:{id:string;sourceMatch:string;sourceRole:string;targetRole:string;targetForm:string|null;verdict:string;explanation:string}[]}};
  type ThemeDraftProposal = { aiAutoAttemptRevision?:string|null; aiAutoError?:string; aiReviewEligibleRevision?:string; creationOrigin?:string; automationRunId?:string; aiReview?:ThemeAiReport; key: string; digest: string; contentType?:string; sourceValue?: string; translatedValue?: string;
    itemStatus?: string; manualBatchUncertain?:boolean; uncertainAt?:string; sourceChangedOnReopen?:boolean; validationPassed?: boolean; validationIssues?: unknown; errorMessage?: string; publishedAt?: string; reviewedAt?: string; discardNote?: string; reviewNote?:string; discardHistory?:Array<{value:string;status:string;note?:string;reviewedAt?:string;reopenedAt:string;aiReview?:ThemeAiReport}>; provider?: string; reviewRevision?: string;
    expectedTargetDigest?: string; publicationClaim?: { token: string };
    archivedFieldAt?:string;archivedFieldStatus?:string;revisionHistory?: Array<{ sourceKey?:string; aiReview?:ThemeAiReport;value: string; status: string; reviewedAt?: string; publishedAt?: string; reopenedAt: string; reviewNote?:string; sourceValue?:string; sourceChanged?:boolean }> };
  type ThemeGlossaryCheck = { glossaryMarks?:ReviewGlossaryMark[]; validation: { passed: boolean; guidance?:GuidedPlan; issues: Array<{ code: string; severity: string; message: string }> };
    rules: Array<{ sourceTerm: string; targetTerm: string|null; ruleType: string; targetLocale: string }> };
  const [themeGlossaryCheck, setThemeGlossaryCheck] = useState<{ key: string; value: string; revision: string|null; result: ThemeGlossaryCheck;exceptionSignature:string } | null>(null);
  type ThemeDraftRecord = { id: string; themeId: string; resourceGid: string; resourceType: string; targetLocale: string; sourceLocale?:string;
    status: string; selectedFields: ThemeDraftProposal[]; createdAt: string; manualBatch?:ManualBatchSnapshot|null };
  const [themeDrafts, setThemeDrafts] = useState<ThemeDraftRecord[]>([]);
  const themeBatchLock=useRef(false);
  const [batchRefreshNeeded,setBatchRefreshNeeded]=useState(false);
  const [batchRefreshDraftId,setBatchRefreshDraftId]=useState<string|null>(null);

  const [selectedThemeDraftId, setSelectedThemeDraftId] = useState<string | null>(null);
  const [themeJobFocus,setThemeJobFocus]=useState<{draftId:string;key:string}|null>(null);
  const selectedThemeDraftRef=useRef<string|null>(null);selectedThemeDraftRef.current=selectedThemeDraftId;
  const themeDraftRequest=useRef(0);
  useEffect(()=>{setThemeJobFocus(current=>current&&current.draftId!==selectedThemeDraftId?null:current);},[selectedThemeDraftId]);
  const [themeDraftsLoading, setThemeDraftsLoading] = useState(false);
  const [themeDraftsError, setThemeDraftsError] = useState<string | null>(null);
  const [shopifyThemes, setShopifyThemes] = useState<ShopifyThemeInventory | null>(null);
  const [shopifyThemesLoading, setShopifyThemesLoading] = useState(false);
  const [shopifyThemesError, setShopifyThemesError] = useState<string | null>(null);

  const [marketSyncError, setMarketSyncError] = useState<string | null>(null);
  const marketSyncRef = useRef(false);
  const marketReadRequest = useRef(0);
  const [shopifySyncAt, setShopifySyncAt] = useState<string | null>(null);
  const [liveMarkets, setLiveMarkets] = useState<ShopifyMarketSnapshot[] | null>(null);
  const [liveLocales, setLiveLocales] = useState<ShopifyLocaleSnapshot[] | null>(null);
  const [scannerLocales, setScannerLocales] = useState<ShopifyLocaleSnapshot[] | null>(null);
  const [scannerLocalesLoading, setScannerLocalesLoading] = useState(false);
  const [scannerLocalesError, setScannerLocalesError] = useState<string | null>(null);
  const [marketSnapshotAt, setMarketSnapshotAt] = useState<string | null>(null);
  const [marketsLoading, setMarketsLoading] = useState(false);
  const [marketsError, setMarketsError] = useState<string | null>(null);

  const [glossary, setGlossary] = useState<GlossaryData | null>(null);
  const [loadingGlossary, setLoadingGlossary] = useState(false);
  const [glossaryError, setGlossaryError] = useState<string | null>(null);
  const [glossarySearch, setGlossarySearch] = useState("");
  const [glossaryLocaleFilter, setGlossaryLocaleFilter] = useState("ALL");
  const [editingGlossaryEntryId, setEditingGlossaryEntryId] = useState<string | null>(null);
  const [glossaryDraft, setGlossaryDraft] = useState<GlossaryDraft>(emptyGlossaryDraft);
  const [glossaryRuleFilter, setGlossaryRuleFilter] = useState("ALL");
  const [glossaryStatusFilter, setGlossaryStatusFilter] = useState("ALL");
  const [glossaryWarningFilter, setGlossaryWarningFilter] = useState("ALL");
  const [glossaryTestSource, setGlossaryTestSource] = useState("");
  const [glossaryTestLocale, setGlossaryTestLocale] = useState("en");
  const [glossaryConfirmation, setGlossaryConfirmation] = useState<GlossaryConfirmation | null>(null);
  useEffect(() => { if (activeTab !== "glossary") setGlossaryConfirmation(null); }, [activeTab]);
  const [glossaryRealPreview, setGlossaryRealPreview] = useState<GlossaryRealPreview | null>(null);
  const [glossaryPreview, setGlossaryPreview] = useState<GlossaryPreview | null>(null);
  const [glossaryCsvPreview, setGlossaryCsvPreview] = useState<GlossaryCsvRow[] | null>(null);
  const [glossaryCsvUpdate, setGlossaryCsvUpdate] = useState(false);
  const [glossaryCsvReport, setGlossaryCsvReport] = useState<string[]>([]);

  const [aiConfiguration, setAiConfiguration] = useState<AiConfigurationForm>({
    translationProvider: "DEEPL",
    translationModel: "",
    reviewProvider: "ANTHROPIC",
    reviewModel: "claude-sonnet-5-5",
    fallbackProvider: "OPENAI",
    fallbackModel: "gpt-6-luna",
  });

  const [aiConfigurationLoaded, setAiConfigurationLoaded] = useState(false);
  const [aiConfigurationLoading, setAiConfigurationLoading] = useState(false);
  const [aiConfigurationError, setAiConfigurationError] = useState<string | null>(null);

  const [aiProviderHealth, setAiProviderHealth] = useState<AiProviderHealthRow[] | null>(null);
  const [aiProviderHealthError, setAiProviderHealthError] = useState<string | null>(null);
  const [aiProviderHealthCheckedAt, setAiProviderHealthCheckedAt] = useState<string | null>(null);
  const [aiModelCatalog, setAiModelCatalog] = useState<AiModelCatalog | null>(null);
  const [catalogPricing, setCatalogPricing] = useState<{rules:unknown;version:number;source:string}|null>(null);
  const [aiModelCatalogError, setAiModelCatalogError] = useState<string | null>(null);
  const [aiCatalogProviderFilter, setAiCatalogProviderFilter] = useState("ALL");
  const [aiCatalogSearch, setAiCatalogSearch] = useState("");

  const [pricingLoaded, setPricingLoaded] = useState(false);
  const [pricingLoading, setPricingLoading] = useState(false);
  const [pricingVersion, setPricingVersion] = useState(0);
  const [pricingSource, setPricingSource] = useState("ENVIRONMENT");
  const [pricingRulesText, setPricingRulesText] = useState("{}");
  const [pricingRows, setPricingRows] = useState<PricingEditorRow[]>([]);
  const [pricingAdvanced, setPricingAdvanced] = useState(false);
  const [pricingDirty, setPricingDirty] = useState(false);
  const [pricingHistory, setPricingHistory] = useState<Array<{version: number; createdAt: string}>>([]);
  const [pricingError, setPricingError] = useState<string | null>(null);
  const [pricingPreview, setPricingPreview] = useState<null | {
    dryRun: boolean; totalEvents: number; sampledEvents: number; truncated: boolean; costedEvents: number;
    unpricedEvents: number; unknownUsageEvents: number; estimatedCostUsd: number; complete: boolean;
    costCoveragePercent?: number; projected30DayUsd?: number | null; projectedMonthUsd?: number | null; lowerBound30DayUsd?: number;
    missingRateKeys?: string[]; missingRateKeysTruncated?: boolean;
    byProviderModel?: Array<{ provider: string; model: string | null; stage: string; events: number; priced: number; unpriced: number; unknownUsage: number; estimatedCostUsd: number }>;
    groupsTruncated?: boolean;
  }>(null);
  const [usageError, setUsageError] = useState<string | null>(null);
  const [jobsError, setJobsError] = useState<string | null>(null);

  const apiCall = async (
    url: string,
    options: RequestInit = {},
    updateDebug = true,
  ) => {
    const token = await shopify.idToken();

    const response = await fetch(url, {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...options.headers,
      },
    });

    const responseText = await response.text();
    let data: any = {};

    try {
      data = responseText ? JSON.parse(responseText) : {};
    } catch {
      data = { result: responseText };
    }

    if (updateDebug) {
      setLastResult(data);
    }

    if (!response.ok) {
      const failure = new Error(typeof data?.message === "string" ? data.message : `HTTP ${response.status}`) as Error & { responseData?: any };
      failure.responseData = data;
      throw failure;
    }

    return data;
  };

  const openSeoScan = async (target?:SeoScanTarget) => {
    if(storeMutation.current||busyAction)return;
    if(!target){scanPinnedRef.current=false;setScannerMode("STORE");setActiveTab("scanner");return;}
    if(!isSeoScanResource(target.resourceType,target.gid))return;
    // Prefill the same scanner form; the explicit target prevents stale React state
    // or restored history from changing the request.
    scanPinnedRef.current=true;
    setScannerResourceType(target.resourceType);setScannerLocale(target.locale);
    setTargetedProductScan(true);setScannerProductId(target.gid);
    setScanSnapshotReady(true);setScanSnapshotError(false);setScannerResult(null);setStoreScanError(null);
    setScannerMode("STORE");setActiveTab("scanner");
    await scanStore(target);
  };

  const copyDebugJson = async () => {
    if(lastResult===null) return;
    const json=JSON.stringify(lastResult,null,2);
    try {
      await navigator.clipboard.writeText(json);
    } catch {
      const previous=document.activeElement as HTMLElement|null;
      const area=document.createElement("textarea");
      area.value=json; area.readOnly=true;
      area.style.cssText="position:fixed;left:-9999px;top:0;opacity:0";
      document.body.appendChild(area);
      let copied=false;
      try { area.select(); copied=document.execCommand("copy"); } catch { /* iframe clipboard restrictions */ }
      finally { area.remove(); previous?.focus(); }
      if (!copied) {
        const pre=debugPre.current;
        if(pre){const range=document.createRange();range.selectNodeContents(pre);const selection=window.getSelection();selection?.removeAllRanges();selection?.addRange(range);}
        setCopyFeedback(language==="it"?"Copia automatica non disponibile. Testo selezionato: premi Ctrl+C o Cmd+C.":"Automatic copy unavailable. Text selected: press Ctrl+C or Cmd+C.");
        return;
      }
    }
    setCopyFeedback(language==="it"?"JSON copiato negli appunti.":"JSON copied to clipboard.");
  };

  const singleGid = targetedProductScan ? normalizeScanResourceId(scannerResourceType,scannerProductId,shop) : null;
  const availabilityKey = (type:string, locale:string) => scanAvailabilityKey(type,locale,singleGid);
  const scanKey = availabilityKey(scannerResourceType,scannerLocale);
  useEffect(()=>{
    if(activeTab!=="scanner"||scannerMode!=="STORE")return;
    if(scanPinnedRef.current){setScanSnapshotReady(true);return;}
    setScanSnapshotReady(false);setScanSnapshotError(false);
    let cancelled=false;
    void apiCall("/api/shopify/scan-snapshot?kind=STORE",{},false).then(data=>{
      if(cancelled||scanPinnedRef.current)return;
      const snap=data?.snapshot;
      if(snap&&standardResourceTypes.includes(snap.resourceType)){
        setScannerResourceType(snap.resourceType);setScannerLocale(snap.locale);
        setTargetedProductScan(!!snap.productId);setScannerProductId(snap.productId??"");
        setScannerResult({summary:snap.summary,scannedAt:snap.scannedAt,scopeKey:scanAvailabilityKey(snap.resourceType,snap.locale,snap.productId??null)});
      }
    }).catch(()=>{if(!cancelled&&!scanPinnedRef.current)setScanSnapshotError(true)}).finally(()=>{if(!cancelled)setScanSnapshotReady(true)});
    return ()=>{cancelled=true};
  },[activeTab,scannerMode]);
  const showingScan = (!targetedProductScan||!!singleGid)&&scannerResult?.scopeKey===scanKey;
  const scopedMetaobject = scannerResourceType==="METAOBJECT"&&targetedProductScan&&!!singleGid;
  const canCreateScannerJob=standardResourceTypes.includes(scannerResourceType)||scopedMetaobject;
  const canCreateJobType=standardResourceTypes.includes(resourceType)||(resourceType==="METAOBJECT"&&scopedMetaobject);
  const jobKey = !canCreateJobType || !targetLocale || (targetedProductScan && (!singleGid || resourceType!==scannerResourceType || targetLocale!==scannerLocale))
    ? null : availabilityKey(resourceType,targetLocale);
  const scanAvailability = useAvailability(activeTab==="scanner" && scannerMode==="STORE" && showingScan ? scanKey : null,apiCall);
  const jobAvailability = useAvailability(activeTab==="jobs" && showCreateJob ? jobKey : null,apiCall);
  const availableForJob = jobAvailability.report?.counts.available;
  const nextJobSize = plannedJobSize(availableForJob, batchMode, maxItems);
  const canCreateNow = nextJobSize > 0;
  useEffect(()=>{setBatchMode("all");setMaxItems(10);},[jobKey]);
  useEffect(()=>{setJobCreationNotice(null);},[jobKey,showCreateJob]);
  const prepareScannedJob = () => {
    if(!canCreateScannerJob||!showingScan)return;
    clearJobDetail();setChooseJobType(false);
    setResourceType(scannerResourceType);
    setTargetLocale(scannerLocale);
    setBatchMode("all");
    setShowCreateJob(true);
    setActiveTab("jobs");
  };

  const runAction = async (
    actionKey: string,
    handler: () => Promise<void>,
    successMessage?: string,
  ) => {
    try {
      setBusyAction(actionKey);
      await handler();
      if (successMessage) {
        shopify.toast.show(successMessage);
      }
    } catch (error) {
      console.error(error);
      const message =
        error instanceof Error ? error.message : "Operation failed";
      shopify.toast.show(actionKey.includes("glossary") ? uiTranslate(message,language) : ["workspace-archive","reject-item","reopen-theme-field","reopen-review"].includes(actionKey) ? workspaceErrorMessage(message,language==="it") : message, { isError: true });
    } finally {
      setBusyAction(null);
    }
  };

  // Shopify locales are a shop-wide catalogue, including unpublished languages.
  // Read only: scanner selection must not publish, activate or create a locale.
  const loadScannerLocales = async () => {
    setScannerLocalesLoading(true);
    setScannerLocalesError(null);
    try {
      const data = await apiCall("/api/shopify/locales", {}, false);
      if (!Array.isArray(data?.locales)) throw new Error("Invalid Shopify locales response.");
      const locales = (data.locales as ShopifyLocaleSnapshot[])
        .filter((entry) => typeof entry?.locale === "string" && entry.locale.trim().length > 0)
        .sort((a, b) => a.locale.localeCompare(b.locale));
      setScannerLocales(locales);
    } catch (error) {
      setScannerLocales(null);
      setScannerLocalesError(error instanceof Error ? error.message : "Unable to read Shopify locales.");
    } finally {
      setScannerLocalesLoading(false);
    }
  };

  const loadMarketSnapshot = async () => {
    const request = ++marketReadRequest.current;
    setMarketsLoading(true);
    setMarketsError(null);
    try {
      // GET-only Shopify Admin queries. No backend sync, writes, or translation jobs.
      const [marketData, localeData] = await Promise.all([
        apiCall("/api/shopify/markets", {}, false),
        apiCall("/api/shopify/locales", {}, false),
      ]);
      if (!Array.isArray(marketData?.markets) || !Array.isArray(localeData?.locales)) {
        throw new Error("Unexpected Shopify Markets/Locales API response.");
      }
      if (request !== marketReadRequest.current) return;
      setLiveMarkets(marketData.markets);
      setLiveLocales(localeData.locales);
      setMarketSnapshotAt(new Date().toISOString());
    } catch (error) {
      if (request !== marketReadRequest.current) return;
      setMarketsError(error instanceof Error ? error.message : "Unable to load Shopify market snapshot.");
      // Never keep presenting stale market data as a successful fresh snapshot.
      setLiveMarkets(null);
      setLiveLocales(null);
      setMarketSnapshotAt(null);
    } finally {
      if (request === marketReadRequest.current) setMarketsLoading(false);
    }
  };

  const loadOperations = async () => {
    setOperationsLoading(true);
    setOperationsError(null);
    try {
      const result = await apiCall('/api/backend/operations', {}, false);
      setOperations(result as OperationsSnapshot);
    } catch (error) {
      setOperations(null);
      setOperationsError(error instanceof Error ? error.message : 'Operations unavailable.');
    } finally {
      setOperationsLoading(false);
    }
  };

  const loadAutomationPolicy = async () => {
    try {
      const [policy, history] = await Promise.all([
        apiCall('/api/backend/automation-policy', {}, false),
        apiCall('/api/backend/automation-simulations', {}, false),
      ]);
      setAutomationSchedulerEnabled(policy.enabled === true);
      try {
        const decisions = await apiCall('/api/backend/automation-approvals', {}, false);
        setAutomationApprovalDecisions(Array.isArray(decisions) ? decisions : []);
      } catch { setAutomationApprovalDecisions([]); }
      try {
        const publications = await apiCall('/api/backend/automation-publications', {}, false);
        setAutomationPublicationDecisions(Array.isArray(publications) ? publications : []);
        setAutomationPublicationError(false);
      } catch { setAutomationPublicationError(true); }
      setAutomationThemeId(policy.themeAutomationThemeId??null);
      setAutomationScope(policy.scope === 'ALL' ? 'ALL' : 'SELECTED');
      setAutomationTypes(Array.isArray(policy.resourceTypes) ? policy.resourceTypes : ['PRODUCT','COLLECTION']);
      setAutomationMode(policy.mode === 'DEEPL' ? 'DEEPL' : 'DETECT');
      setDeeplDailyLimit(policy.deeplDailyCharacterLimit ?? 10000);
      setDeeplRunLimit(policy.deeplPerRunCharacterLimit ?? 2000);
      setAutomationAutoApprove(policy.autoApprove === true);
      setAutomationPersistedAutoApprove(policy.autoApprove === true);
      setAutomationPersistedMode(policy.mode === "DEEPL" ? "DEEPL" : "DETECT");
      setAutomationAutoPublish(policy.autoPublish === true);
      setAutomationPersistedAutoPublish(policy.autoPublish === true);
      setAutomationInterval(`${policy.intervalHours}h`);
      setAutomationCustomInterval(![6,12,24].includes(policy.intervalHours));
      setAutomationSavedSnapshot({mode:policy.mode==='DEEPL'?'DEEPL':'DETECT',scope:policy.scope==='ALL'?'ALL':'SELECTED',types:policy.resourceTypes??[],enabled:policy.enabled===true,interval:String(policy.intervalHours)+'h',themeId:policy.themeAutomationThemeId??null});
      setAutomationSaved(true);
      setAutomationSimulationHistory(Array.isArray(history) ? history : []);
      setAutomationPolicyError(null);
    } catch (error) {
      setAutomationSaved(false);
      setAutomationPolicyError(localizeAutomationError(error, language));
    }
  };

  const saveAutomationPolicy = async () => {
    if(!automationSaved || intervalHours(automationInterval)===null)return;
    if(automationThemeId!==automationSavedSnapshot?.themeId&&(automationSavedSnapshot?.enabled||automationSchedulerEnabled||automationPersistedAutoPublish)){
      setAutomationPolicyError(text("Disattiva e salva prima scheduler e pubblicazione automatica; poi salva il tema.","Disable and save scheduler and automatic publishing first, then save the theme."));return;
    }
    if(automationSchedulerEnabled&&!automationSavedSnapshot?.enabled&&!await askProjectConfirmation(text("Attiva scheduler","Enable scheduler"),text("La prima scansione può partire subito, con i consensi e i limiti impostati.","The first scan may start immediately using the configured consents and limits."),text("Attiva scheduler","Enable scheduler")))return;
    setAutomationBusy(true);
    setAutomationPolicyError(null);
    setAutomationPolicyMessage(null);
    setAutomationFeedback(null);
    try {
      const saved = await apiCall('/api/backend/automation-policy', {
        method:'PUT', body:JSON.stringify({ scope:automationScope, resourceTypes:automationTypes,themeAutomationThemeId:automationThemeId,
          mode:automationMode === 'DEEPL' ? 'DEEPL' : 'DETECT', deeplDailyCharacterLimit:deeplDailyLimit, deeplPerRunCharacterLimit:deeplRunLimit, intervalHours:intervalHours(automationInterval),
          enabled:automationSchedulerEnabled, autoApprove:automationAutoApprove, autoApproveStrict:true, autoPublish:automationAutoPublish, targetLocale:'en' }),
      },false);
      setAutomationSaved(true);
      setAutomationThemeId(saved.themeAutomationThemeId??null);
      setAutomationPersistedAutoApprove(saved.autoApprove === true);
      setAutomationAutoApprove(saved.autoApprove === true);
      setAutomationAutoPublish(saved.autoPublish === true);
      setAutomationPersistedAutoPublish(saved.autoPublish === true);
      setAutomationSchedulerEnabled(saved.enabled === true);
      setDeeplDailyLimit(saved.deeplDailyCharacterLimit);
      setDeeplRunLimit(saved.deeplPerRunCharacterLimit);
      setAutomationPersistedMode(automationMode === 'DEEPL' ? 'DEEPL' : 'DETECT');
      setAutomationFeedback('saved');
      setAutomationSavedSnapshot({mode:saved.mode==='DEEPL'?'DEEPL':'DETECT',scope:saved.scope==='ALL'?'ALL':'SELECTED',types:saved.resourceTypes ?? [],enabled:saved.enabled===true,interval:String(saved.intervalHours)+'h',themeId:saved.themeAutomationThemeId??null});
      setAutomationQueuedRunId(null);
      void loadAutomationMonitor();
      setAutomationPolicyMessage(language === 'it'
        ? `Regole salvate. Approvazione rigorosa ${saved.autoApprove ? 'abilitata' : 'disattivata'}. Pubblicazione automatica ${saved.autoPublish ? 'abilitata per i nuovi lavori idonei' : 'disattivata'}.`
        : `Rules saved. Strict approval ${saved.autoApprove ? 'enabled' : 'disabled'}. Automatic publishing ${saved.autoPublish ? 'enabled for new eligible jobs' : 'disabled'}.`);
    } catch (error) { setAutomationPolicyError(localizeAutomationError(error, language)); }
    finally { setAutomationBusy(false); }
  };

  const stopStrictPublication = async () => {
    if(!await askProjectConfirmation(text("Disattiva automazioni","Disable automations"),text("Scheduler e pubblicazione automatica verranno disattivati. Una richiesta già inviata può concludersi.","Scheduling and automatic publishing will be disabled. A submitted request may finish."),text("Disattiva","Disable"),true))return;
    setAutomationBusy(true);setAutomationPolicyError(null);setAutomationFeedback(null);
    try {
      const stopped = await apiCall('/api/backend/automation-publication-stop',{method:'POST'},false);
      setAutomationAutoPublish(false);setAutomationPersistedAutoPublish(false);setAutomationSchedulerEnabled(false);
      await loadAutomationPolicy();
      void loadAutomationMonitor();
      setAutomationSavedSnapshot({mode:stopped.mode==='DEEPL'?'DEEPL':'DETECT',scope:stopped.scope==='ALL'?'ALL':'SELECTED',types:stopped.resourceTypes ?? [],enabled:false,interval:String(stopped.intervalHours)+'h',themeId:stopped.themeAutomationThemeId??null});
      setAutomationFeedback('saved');
      setAutomationPolicyMessage(language==='it'?'Scheduler e pubblicazione automatica disattivati. Una richiesta Shopify già inviata può concludersi: verifica il registro.':'Scheduler and automatic publishing disabled. An already submitted Shopify request may finish; check the audit.');
    } catch (error) { setAutomationPolicyError(localizeAutomationError(error,language)); }
    finally { setAutomationBusy(false); }
  };

  const runShopifyAutomation = async () => {
    if(!automationSaved||!automationSavedSnapshot)return;
    const mayCharge=automationSavedSnapshot.mode==='DEEPL'&&automationSavedSnapshot.enabled;
    if(!await askProjectConfirmation(text("Esegui scansione","Run scan"),mayCharge?text("DeepL può generare consumi e i consensi automatici salvati restano validi.","DeepL may incur costs and saved automatic consents remain valid."):text("Verrà avviata una scansione con la configurazione salvata.","A scan will start with the saved configuration."),text("Esegui ora","Run now")))return;
    setAutomationBusy(true);setAutomationPolicyError(null);setAutomationFeedback(null);setAutomationQueuedRunId(null);setAutomationPolicyMessage(null);
    try {
      const r=await apiCall('/api/backend/automation-run',{method:'POST'},false);
      setAutomationFeedback('queued');
      setAutomationQueuedRunId(String(r.id ?? ''));
      setAutomationPolicyMessage(language === 'it' ? 'Scansione Shopify accodata. Puoi seguirla in Eventi e log.' : 'Shopify scan queued. Track it in Events & logs.');
      await loadAutomationPolicy();
      void loadAutomationMonitor();
    } catch(e) {setAutomationPolicyError(localizeAutomationError(e, language));}
    finally {setAutomationBusy(false);}
  };

  const simulateAutomation = async () => {
    setAutomationBusy(true);
    setAutomationPolicyError(null);
    setAutomationFeedback(null);
    setAutomationPolicyMessage(null);
    try {
      const result = await apiCall('/api/backend/automation-simulate',{method:'POST'},false);
      setAutomationFeedback('simulated');
      setAutomationQueuedRunId(null);
      setAutomationPolicyMessage(language === 'it'
        ? `Simulazione registrata: ${result.matchingEvents} eventi corrispondenti su ${result.inspectedEvents} webhook storici esaminati. Nessun lavoro creato.`
        : `Simulation recorded: ${result.matchingEvents} matching events among ${result.inspectedEvents} stored webhooks. No jobs created.`);
      await loadAutomationPolicy();
    } catch (error) { setAutomationPolicyError(localizeAutomationError(error, language)); }
    finally { setAutomationBusy(false); }
  };

  const loadAutomationMonitor = async () => {
    setAutomationMonitorLoading(true);
    setAutomationMonitorError(null);
    try {
      const result = await apiCall('/api/backend/translation-automation-monitor', {}, false);
      setAutomationMonitor(result as AutomationMonitor);
    } catch (error) {
      setAutomationMonitorError(error instanceof Error ? error.message : 'Unable to load automation monitor.');
    } finally {
      setAutomationMonitorLoading(false);
    }
  };

  const loadWorkspace = async () => {
    const request = ++workspaceRequest.current;
    setWorkspaceLoading(true); setWorkspaceError(false);
    try {
      const data = await apiCall("/api/backend/translation-workspace", {}, false) as WorkspaceData;
      if (!Array.isArray(data.archived) || !Array.isArray(data.events) || !data.counts) throw new Error("Invalid workspace response.");
      if (request === workspaceRequest.current) setWorkspace(data);
    } catch { if (request === workspaceRequest.current) setWorkspaceError(true); }
    finally { if (request === workspaceRequest.current) setWorkspaceLoading(false); }
  };
  const loadJobs = async (_preserveSelection = true) => {
    void loadWorkspace();
    const request=++jobsRequest.current;
    const detailVersion=jobDetailRequest.current;
    setLoadingJobs(true);setJobsError(null);
    try {
      const data = await apiCall("/api/backend/translation-jobs", {}, false);
      if(!Array.isArray(data))throw new Error("Invalid job list.");
      const summaries:TranslationJob[]=data;
      // Preserve the overview's recent details; list names come from every summary.
      const detailTargets=summaries.slice(0,15);
      const selected=summaries.find(job=>job.id===selectedJobIdRef.current);
      if(selected&&!detailTargets.some(job=>job.id===selected.id))detailTargets.push(selected);
      const details=await Promise.all(detailTargets.map(async job=>{
        try { const detail=await apiCall(`/api/backend/translation-jobs/${job.id}`,{},false) as TranslationJob;
          return detail.id===job.id?{...job,...detail}:job;
        }catch{return job;}
      }));
      if(request!==jobsRequest.current)return;
      const byId=new Map(details.map(job=>[job.id,job]));
      setJobs(current=>{const next=summaries.map(summary=>{
        const job=byId.get(summary.id)??summary;
        const previous=current.find(row=>row.id===job.id);
        // Never overwrite the explicit field detail with a superseded list response.
        if(job.id===selectedJobIdRef.current&&previous?.items&&(detailVersion!==jobDetailRequest.current||!job.items))return {...job,...previous,resourceSummary:job.resourceSummary};
        return job;
      });
      const opened=current.find(row=>row.id===selectedJobIdRef.current&&row.items);
      if(detailVersion!==jobDetailRequest.current&&opened&&!next.some(row=>row.id===opened.id))next.unshift(opened);
      return next;});
    }catch(error){
      if(request===jobsRequest.current)setJobsError(error instanceof Error?error.message:"Unable to load jobs.");
    }finally{if(request===jobsRequest.current)setLoadingJobs(false);}
  };
  const clearJobDetail=()=>{
    ++jobDetailRequest.current;
    selectedJobIdRef.current="";selectedThemeDraftRef.current=null;
    setSelectedJobId("");setSelectedThemeDraftId(null);setInspectorJobFocus(null);setThemeJobFocus(null);
    setJobDetailLoading(false);setJobDetailError(null);setJobFieldFilter("ALL");
  };
  const loadJobDetail = async (jobId: string) => {
    const request=++jobDetailRequest.current;
    if(selectedJobIdRef.current!==jobId){setInspectorJobFocus(null);setJobFieldFilter("ALL");}
    selectedJobIdRef.current=jobId;selectedThemeDraftRef.current=null;
    setSelectedThemeDraftId(null);setSelectedJobId(jobId);setShowCreateJob(false);setChooseJobType(false);
    setJobDetailLoading(true);setJobDetailError(null);
    try{
      const data=await apiCall(`/api/backend/translation-jobs/${jobId}`,{},false) as TranslationJob;
      if(data.id!==jobId||!Array.isArray(data.items))throw new Error("Invalid job detail.");
      if(request!==jobDetailRequest.current||selectedJobIdRef.current!==jobId)throw new Error(language==="it"?"Selezione cambiata.":"Selection changed.");
      setJobs(current=>current.some(job=>job.id===jobId)?current.map(job=>job.id===jobId?{...job,...data}:job):[data,...current]);
      const nextItemId=data.items?.[0]?.id??"";
      setSelectedItemId(current=>current&&data.items?.some(item=>item.id===current)?current:nextItemId);
      return data;
    }catch(error){
      if(request===jobDetailRequest.current)setJobDetailError(error instanceof Error?error.message:"Unable to read job.");
      throw error;
    }finally{if(request===jobDetailRequest.current)setJobDetailLoading(false);}
  };
  const loadGlossary = async () => {
    setLoadingGlossary(true);
    setGlossaryError(null);

    try {
      const data = (await apiCall(
        "/api/backend/glossary",
        {},
        false,
      )) as GlossaryData;
      setGlossary(data);
      setGlossaryConfirmation(null);
      setGlossaryRealPreview(null);
      setGlossaryPreview(null);
      setGlossaryCsvPreview(null);
    } catch (error) {
      console.error(error);
      setGlossaryError(
        error instanceof Error ? error.message : "Unable to load glossary.",
      );
    } finally {
      setLoadingGlossary(false);
    }
  };

  // Both lookups require a deliberate operator click. Neither creates an AI inference,
  // modifies credentials, runs translations, or changes the saved shop configuration.
  const checkAiProviderConnections = async () => {
    setAiProviderHealthError(null);
    await runAction("ai-provider-health", async () => {
      try {
        const data = await apiCall("/api/backend/ai-providers-health", {}, false);
        if (!Array.isArray(data?.providers)) throw new Error("Invalid provider status response.");
        setAiProviderHealth(data.providers as AiProviderHealthRow[]);
        setAiProviderHealthCheckedAt(new Date().toISOString());
      } catch (error) {
        setAiProviderHealthError(error instanceof Error ? error.message : "Unable to check provider connections.");
        throw error;
      }
    });
  };

  const browseAiModels = async () => {
    setAiModelCatalogError(null);
    setCatalogPricing(null);
    await runAction("ai-model-catalog", async () => {
      try {
        const [data, pricing, observations] = await Promise.all([apiCall("/api/backend/ai-models", {}, false), apiCall("/api/backend/usage-pricing", {}, false).catch(()=>null),apiCall("/api/backend/translation-jobs/usage/summary?days=30",{},false).catch(()=>null)]);
        if(observations)setUsageSummary(observations);
        if(pricing) setCatalogPricing({rules:pricing.rules,version:pricing.version??0,source:pricing.source??"ENVIRONMENT"});
        if (!Array.isArray(data?.providers)) throw new Error("Invalid model catalog response.");
        setAiModelCatalog(data as AiModelCatalog);
      } catch (error) {
        setAiModelCatalogError(error instanceof Error ? error.message : "Unable to load models.");
        throw error;
      }
    });
  };

  const chooseAiCatalogModel = (provider: string, modelId: string, target: "translation" | "fallback" | "review") => {
    const upper = provider.toUpperCase();
    setAiConfiguration((current) => target === "translation"
      ? { ...current, translationProvider: upper, translationModel: modelId }
      : target === "fallback"
        ? { ...current, fallbackProvider: upper, fallbackModel: modelId }
        : { ...current, reviewProvider: upper, reviewModel: modelId });
    setSettingsSection("translation");
    shopify.toast.show(`Selected ${modelId} for ${target}. Save Configuration to apply to future jobs.`);
  };

  const loadAiConfiguration = async () => {
    setAiConfigurationLoading(true);
    setAiConfigurationError(null);
    try {
      const data = await apiCall("/api/backend/ai-configuration", {}, false);
      if (typeof data.translationProvider !== "string" || typeof data.reviewProvider !== "string") throw new Error(language === "it" ? "Configurazione provider non disponibile." : "Provider configuration unavailable.");
      setAiConfiguration({ translationProvider: data.translationProvider, translationModel: data.translationModel ?? "", reviewProvider: data.reviewProvider, reviewModel: data.reviewModel ?? "", fallbackProvider: data.fallbackProvider ?? "", fallbackModel: data.fallbackModel ?? "" });
      setAiConfigurationLoaded(true);
    } catch (error) {
      setAiConfigurationLoaded(false);
      setAiConfigurationError(error instanceof Error ? error.message : String(error));
    } finally { setAiConfigurationLoading(false); }
  };

  const openBudgetPricing = () => { setBudgetPricingFocus(true); setActiveTab("budget"); };
  useEffect(() => {
    if (activeTab === "budget" && budgetPricingFocus) {
      document.getElementById("aca-budget-pricing")?.scrollIntoView({ block: "start" });
      setBudgetPricingFocus(false);
    }
  }, [activeTab, budgetPricingFocus]);

  const loadShopReviewSettings = async () => {
    setShopReviewBusy(true);
    setShopReviewError(null);
    try {
      const data = await apiCall("/api/backend/shops/current", {}, false);
      if (typeof data.settings?.requireHumanReview !== "boolean") throw new Error(language === "it" ? "Impostazioni negozio non disponibili." : "Shop settings unavailable.");
      setShopReviewSettings(data.settings);
      setShopReviewRequired(data.settings.requireHumanReview);
      setShopAutoAiReview(data.settings.enableAiReview === true);
      setShopTimezone(typeof data.ianaTimezone === "string" ? data.ianaTimezone : null);
    } catch (error) {
      setShopReviewSettings(null);
      setShopTimezone(null);
      setShopReviewError(error instanceof Error ? error.message : String(error));
    } finally { setShopReviewBusy(false); }
  };
  const saveShopReviewSettings = async () => {
    if (!shopReviewSettings || shopReviewBusy) return;
    if (!shopReviewRequired && !await askProjectConfirmation(text("Consenti approvazione automatica","Allow automatic approval"),text("Solo nuovi lavori idonei possono essere approvati automaticamente. La pubblicazione resta manuale.","Only eligible new jobs may be approved automatically. Publishing remains manual."),text("Conferma","Confirm"))) return;
    setShopReviewBusy(true);
    setShopReviewError(null);
    try {
      const data = await apiCall("/api/backend/shops/current", { method: "PATCH", body: JSON.stringify({ requireHumanReview: shopReviewRequired }) }, false);
      setShopReviewSettings(data.settings);
      setShopReviewRequired(data.settings.requireHumanReview);
      setShopAutoAiReview(data.settings.enableAiReview === true);
    } catch (error) { setShopReviewError(error instanceof Error ? error.message : String(error)); }
    finally { setShopReviewBusy(false); }
  };

  const saveShopAutoAiReview = async () => {
    if (!shopReviewSettings || shopReviewBusy) return;
    if(shopAutoAiReview&&!await askProjectConfirmation(text("Analisi IA automatica · Contenuti negozio","Automatic AI review · Store content"),text("Ogni campo idoneo può usare token del provider configurato. Nessuna pubblicazione automatica viene autorizzata.","Each eligible field may use configured provider tokens. No automatic publication is authorized."),text("Abilita analisi IA","Enable AI review")))return;
    setShopReviewBusy(true);
    setShopReviewError(null);
    try {
      const data = await apiCall("/api/backend/shops/current", { method: "PATCH", body: JSON.stringify({ enableAiReview: shopAutoAiReview }) }, false);
      setShopReviewSettings(data.settings);
      setShopAutoAiReview(data.settings.enableAiReview === true);
      setShopReviewRequired(data.settings.requireHumanReview);
    } catch (error) { setShopReviewError(error instanceof Error ? error.message : String(error)); }
    finally { setShopReviewBusy(false); }
  };

  const saveReviewStudioSwitch = async (key:"enableThemeAiReview"|"aiReviewOnOpen"|"deeplQuotaFallback", value:boolean) => {
    if (!shopReviewSettings || shopReviewBusy) return;
    if(value && !await askProjectConfirmation(
      key==="enableThemeAiReview"?text("Analisi IA automatica · Temi Shopify","Automatic AI review · Shopify themes"):key==="aiReviewOnOpen"?text("Analizza lavori precedenti","Review older jobs"):text("Fallback al limite DeepL","Fallback at DeepL quota limit"),
      key==="deeplQuotaFallback"?text("Esaurita la quota DeepL, i lavori standard manuali potranno usare il provider alternativo configurato, a consumo. Temi e automazioni restano esclusi.","At the DeepL quota limit, manual standard jobs may use the configured metered fallback. Themes and automations remain excluded."):text("Questa funzione può generare consumi IA. Nessuna pubblicazione automatica viene autorizzata.","This feature may incur AI costs. No automatic publication is authorized."),
      text("Abilita funzione","Enable feature"))) return;
    setShopReviewBusy(true);setShopReviewError(null);
    try {
      const data=await apiCall("/api/backend/shops/current",{method:"PATCH",body:JSON.stringify({[key]:value})},false);
      setShopReviewSettings(data.settings);
      setShopAutoAiReview(data.settings.enableAiReview===true);
      setShopReviewRequired(data.settings.requireHumanReview);
    } catch(error){setShopReviewError(error instanceof Error?error.message:String(error));}
    finally{setShopReviewBusy(false);}
  };
  const loadPricing = async () => {
    setPricingLoading(true);
    setPricingLoaded(false);
    try {
      const data = await apiCall("/api/backend/usage-pricing", {}, false);
      setPricingVersion(data.version ?? 0);
      setPricingSource(data.source ?? "ENVIRONMENT");
      setPricingRulesText(JSON.stringify(data.rules ?? {}, null, 2));
      setPricingRows(pricingRowsFromRules(data.rules ?? {}));
      setPricingDirty(false);
      setPricingHistory(data.history ?? []);
      setPricingError(null);
      setPricingPreview(null);
      setPricingLoaded(true);
    } catch (error) {
      setPricingError(error instanceof Error ? error.message : "Unable to load pricing.");
    } finally { setPricingLoading(false); }
  };

  const previewPricing = async () => {
    if (!pricingLoaded || pricingLoading) return;
    let rules: unknown;
    try {
      rules = pricingAdvanced ? JSON.parse(pricingRulesText) : rulesFromPricingRows(pricingRows);
      if (!rules || typeof rules !== "object" || Array.isArray(rules)) throw new Error("Invalid rules object.");
      setPricingError(null);
    } catch (error) {
      setPricingError(error instanceof Error ? error.message : "Invalid rules.");
      return;
    }
    await runAction("preview-usage-pricing", async () => {
      const data = await apiCall("/api/backend/usage-pricing-preview", {
        method: "POST", body: JSON.stringify({ rules }),
      });
      setPricingPreview(data);
    }, language === "it" ? "Simulazione completata. Nessuna tariffa salvata." : "Pricing simulation finished. No rates saved.");
  };

  const savePricing = async () => {
    if (!pricingLoaded || pricingLoading || busyAction || budgetConfirmation) return;
    let rules: unknown;
    try {
      rules = pricingAdvanced ? JSON.parse(pricingRulesText) : rulesFromPricingRows(pricingRows);
      if (typeof rules !== "object" || rules === null || Array.isArray(rules)) throw new Error("Pricing rules must be an object.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Invalid pricing rules.";
      setPricingError(message);
      shopify.toast.show(message, { isError: true });
      return;
    }
    setBudgetConfirmation({ kind: "pricing", confirm: async () => {
      await runAction("save-usage-pricing", async () => {
        await apiCall("/api/backend/usage-pricing", {
          method: "PATCH", body: JSON.stringify({ rules, expectedVersion: pricingVersion }),
        });
        await loadPricing();
      }, language === "it" ? "Nuova versione tariffe salvata per i futuri eventi." : "Usage pricing updated for future events.");
    }});
  };

  const editPricingRow = (index: number, patch: Partial<PricingEditorRow>) => {
    setPricingRows((current) => current.map((row, i) => i === index ? { ...row, ...patch } : row));
    setPricingDirty(true);
    setPricingError(null);
    setPricingPreview(null);
  };

  const switchPricingEditor = () => {
    setPricingPreview(null);
    try {
      if (pricingAdvanced) {
        setPricingRows(pricingRowsFromRules(JSON.parse(pricingRulesText)));
      } else {
        setPricingRulesText(JSON.stringify(rulesFromPricingRows(pricingRows), null, 2));
      }
      setPricingAdvanced((current) => !current);
      setPricingError(null);
    } catch (error) {
      setPricingError(error instanceof Error ? error.message : "Invalid pricing configuration.");
    }
  };

  const loadAiBudget = async () => {
    try {
      const data = await apiCall("/api/backend/ai-budget", {}, false) as AiBudgetSummary;
      setAiBudget(data);
      setAiBudgetInput(data.monthlyBudgetUsd.toFixed(2));
      setAiBudgetError(null);
    } catch (error) {
      setAiBudgetError(error instanceof Error ? error.message : "Unable to load AI budget.");
    }
  };

  const saveAiBudget = async () => {
    if (!aiBudget || busyAction || budgetConfirmation || budgetRefreshing) return;
    const value = Number(aiBudgetInput);
    if (!aiBudgetInput.trim() || !/^\d+(?:\.\d{1,2})?$/.test(aiBudgetInput.trim()) || !Number.isFinite(value) || value > 1000000) {
      setAiBudgetError(language === "it" ? "Inserisci un budget valido in USD, con al massimo due decimali. Usa 0 per disattivare gli avvisi di budget." : "Enter a valid monthly USD budget with up to two decimals. Use 0 to disable alerts.");
      return;
    }
    setBudgetConfirmation({ kind: "budget", amount: value, confirm: async () => {
      await runAction("save-ai-budget", async () => {
        await apiCall("/api/backend/ai-budget", { method: "PATCH", body: JSON.stringify({ monthlyBudgetUsd: value, expectedVersion: aiBudget?.version ?? 0 }) });
        await loadAiBudget();
      }, language === "it" ? "Budget indicativo salvato. Nessun blocco automatico." : "Advisory AI budget saved.");
    }});
  };

  const loadProviderQuota = async () => {
    setQuotaLoading(true); setQuotaError(false); setProviderQuota(null);
    try {
      const data = await apiCall("/api/backend/ai-providers-quota", {}, false);
      if (!Array.isArray(data.providers) || typeof data.observedAt !== "string") throw new Error("Invalid quota response");
      setProviderQuota(data);
    } catch { setQuotaError(true); }
    finally { setQuotaLoading(false); }
  };

  const loadCostObservations=async()=>{
    setCatalogPricing(null);
    try{
      const [data,pricing]=await Promise.all([apiCall("/api/backend/translation-jobs/usage/summary?days=30",{},false),apiCall("/api/backend/usage-pricing",{},false).catch(()=>null)]);
      setUsageSummary(data);
      if(pricing)setCatalogPricing({rules:pricing.rules,version:pricing.version??0,source:pricing.source??"ENVIRONMENT"});
    }catch{setUsageSummary(null);}
  };
  const loadUsage = async () => {
    setLoadingUsage(true);
    setUsageError(null);

    try {
      const data = await apiCall(
        "/api/backend/translation-jobs/usage/summary?days=30",
        {},
        false,
      );
      setUsageSummary(data);
      const pricing=await apiCall("/api/backend/usage-pricing",{},false).catch(()=>null);
      setCatalogPricing(pricing?{rules:pricing.rules,version:pricing.version??0,source:pricing.source??"ENVIRONMENT"}:null);
    } catch (error) {
      console.error(error);
      setUsageError(
        error instanceof Error
          ? error.message
          : "Unable to load usage summary.",
      );
    } finally {
      setLoadingUsage(false);
    }
  };

  useEffect(() => {
    void loadJobs(false);
    void loadUsage();
    void loadAiBudget();
    void loadAiConfiguration();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if ((activeTab === "settings" || activeTab === "scanner" || activeTab === "automations") && !shopifyThemes && !shopifyThemesLoading && !shopifyThemesError) {
      void loadShopifyThemeInventory();
    }
    if ((activeTab === "scanner" || activeTab === "settings") && !scannerLocales && !scannerLocalesLoading && !scannerLocalesError) {
      void loadScannerLocales();
    }
    if (activeTab === "jobs" && !scannerLocales && !scannerLocalesLoading && !scannerLocalesError) {
      void loadScannerLocales();
    }
    if (activeTab === "glossary" && !scannerLocales && !scannerLocalesLoading && !scannerLocalesError) {
      void loadScannerLocales();
    }
    if (activeTab === "overview") { void loadThemeDrafts(); }
    if (activeTab === "jobs") { void loadThemeDrafts(); }
    if (activeTab === "automations") { void loadAutomationMonitor(); void loadAutomationPolicy(); }
    if (activeTab === "review") { void loadThemeDrafts(); void loadShopReviewSettings(); void loadWorkspace(); setReviewRefreshKey(n=>n+1); }
    if (activeTab === "operations") {void loadOperations();void loadAutomationMonitor();void loadAutomationPolicy();}
    if (activeTab === "markets") void loadMarketSnapshot();
    if (activeTab === "settings") {
      void loadShopReviewSettings();
      if (!aiConfigurationLoaded && !aiConfigurationLoading) void loadAiConfiguration();
    }
    if (activeTab === "budget") { if (!pricingDirty) void loadPricing(); void loadAiBudget(); void loadUsage(); }
    if (activeTab === "usage") { void loadUsage(); void loadProviderQuota(); }
    if (activeTab === "glossary" && !glossary && !loadingGlossary) {
      void loadGlossary();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  const reviewRequestKey = JSON.stringify([reviewPageNumber, reviewSearch, reviewLocale, reviewType, reviewStatus, reviewSort, reviewRefreshKey, standardAttentionIds,reviewCreationOrigin]);
  // The dedicated review API searches every job, not just the 15 details
  // initially loaded for the Jobs screen. Each response is tenant-scoped.
  useEffect(() => {
    if (activeTab !== "review") return;
    let cancelled = false;
    setReviewPageLoading(true);
    setReviewPageError(null);
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({ page: String(reviewPageNumber), limit: "30", sort: reviewSort });
        if (reviewSearch.trim()) params.set("search", reviewSearch.trim());
        if(reviewCreationOrigin!=="ALL")params.set("creationOrigin",reviewCreationOrigin);
        if (standardAttentionIds) params.set("attentionIds",standardAttentionIds);
        if (reviewLocale !== "ALL") params.set("locale", reviewLocale);
        if (reviewType !== "ALL") params.set("resourceType", reviewType);
        if (reviewStatus === "VALIDATION_FAILED" || reviewStatus === "FAILED" || reviewStatus === "OBSOLETE") params.set("status", "ALL");
        else if (reviewStatus !== "ALL") params.set("status", reviewStatus);
        const data = await apiCall(`/api/backend/translation-review-queue?${params.toString()}`, {}, false);
        if (!cancelled) {
          if (reviewPageNumber > data.pages) { setReviewPageNumber(data.pages); return; }
          setReviewPageData(data);
          setReviewPageKey(reviewRequestKey);
          if (data.counts && !reviewSearch.trim() && reviewLocale === "ALL" && reviewType === "ALL" && reviewCreationOrigin==="ALL") setReviewPendingCount((data.counts?.VALIDATED ?? 0) + (data.counts?.NEEDS_REVIEW ?? 0));
        }
      } catch (error) {
        if (!cancelled) setReviewPageError(error instanceof Error ? error.message : "Unable to load review queue.");
      } finally {
        if (!cancelled) setReviewPageLoading(false);
      }
    }, reviewSearch ? 300 : 0);
    return () => { cancelled = true; window.clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, reviewPageNumber, reviewSearch, reviewLocale, reviewType, reviewStatus, reviewSort, reviewRefreshKey, standardAttentionIds,reviewCreationOrigin]);

  const activeJobKey = jobs
    .filter((job) => job.status === "QUEUED" || job.status === "RUNNING")
    .map((job) => `${job.id}:${job.status}`)
    .join("|");

  useEffect(() => {
    if (!activeJobKey) {
      return;
    }

    const timer = window.setInterval(() => {
      void loadJobs(true);
    }, 5000);

    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeJobKey]);

  useEffect(() => {
    const job = jobs.find((entry) => entry.id === selectedJobId);
    const firstItemId = job?.items?.[0]?.id ?? "";

    setSelectedItemId((current) => {
      if (!job) return "";
      if (current && job.items?.some((item) => item.id === current)) {
        return current;
      }
      return firstItemId;
    });
  }, [jobs, selectedJobId]);


  const dashboardStats = useMemo(() => {
    const totalJobs = jobs.length;
    const activeJobs = jobs.filter(
      (job) => job.status === "QUEUED" || job.status === "RUNNING",
    ).length;
    const reviewItems = jobs
      .flatMap((job) => job.items ?? [])
      .filter(
        (item) =>
          item.status === "VALIDATED" || item.status === "NEEDS_REVIEW",
      ).length;
    const publishedItems = jobs
      .flatMap((job) => job.items ?? [])
      .filter((item) => item.status === "PUBLISHED").length;

    return { totalJobs, activeJobs, reviewItems, publishedItems };
  }, [jobs]);

  const reviewQueue = useMemo(
    () =>
      jobs.flatMap((job) =>
        (job.items ?? [])
          .filter(
            (item) =>
              item.status === "VALIDATED" || item.status === "NEEDS_REVIEW",
          )
          .map((item) => ({ job, item })),
      ),
    [jobs],
  );

  const reviewLocales = useMemo(
    () => Array.from(new Set(reviewQueue.map(({ job }) => job.targetLocale))).sort(),
    [reviewQueue],
  );
  const reviewTypes = useMemo(
    () => Array.from(new Set(reviewQueue.map(({ item }) => item.field?.resource?.resourceType ?? "UNKNOWN"))).sort(),
    [reviewQueue],
  );
  const reviewPageReady = reviewPageKey === reviewRequestKey && !reviewPageLoading && !reviewPageError;
  const filteredReviewQueue = useMemo(() =>
    reviewPageReady && !["VALIDATION_FAILED", "FAILED", "OBSOLETE"].includes(reviewStatus)
      ? (reviewPageData?.items ?? []).map((item) => ({ job: item.job, item })) : [],
    [reviewPageData, reviewPageReady, reviewStatus],
  );
  // Theme proposals use a separate manually reviewed editorial workflow.
  const scopedThemeReviews = useMemo(() => themeDrafts.flatMap(draft =>
    draft.selectedFields.filter(field => field.itemStatus && field.itemStatus !== "PENDING")
      .map(field => ({ draft, field })),
  ).filter(({ draft, field }) => {
    if (reviewOrigin === "STANDARD" || (reviewCreationOrigin!=="ALL"&&reviewCreationOrigin!==themeFieldOrigin(field))) return false;
    if (reviewLocale !== "ALL" && draft.targetLocale !== reviewLocale) return false;
    if (reviewType !== "ALL" && reviewType !== draft.resourceType) return false;
    const query = reviewSearch.trim().toLowerCase();
    return !query || [draft.id, draft.resourceGid, draft.themeId, field.key, field.sourceValue, field.translatedValue]
      .some(value => (value ?? "").toLowerCase().includes(query));
  }), [themeDrafts, reviewOrigin, reviewLocale, reviewType, reviewSearch,reviewCreationOrigin]);
  const themeGroup = (row: {draft: ThemeDraftRecord}) => JSON.stringify([row.draft.themeId,row.draft.resourceGid,row.draft.targetLocale]);
  const standardGroup = (row: {job: TranslationJob; item: JobItem}) => JSON.stringify([row.item.field?.resource?.shopifyResourceId ?? row.item.id,row.job.targetLocale]);
  const themeAttention = (draft:ThemeDraftRecord,field:ThemeDraftProposal) => {
    const checked=publicationChecks[JSON.stringify(["theme",draft.id,field.key])];
    return ["APPROVED","PUBLISHED"].includes(field.itemStatus??"") && (
      (field.itemStatus==="APPROVED" && (["PUBLISHING","TRANSLATING"].includes(draft.status)||field.validationPassed!==true)) ||
      (checked?.version===JSON.stringify([field.reviewRevision??null,field.digest,field.translatedValue??""])&&needsPublicationAttention(checked)));
  };
  const themeReviewEntries = useMemo(() => groupRows(scopedThemeReviews.filter(({ draft,field }) =>
    reviewStatus === "PUBLICATION_ATTENTION" ? themeAttention(draft,field) :
    reviewStatus === "ALL" ? ["NEEDS_REVIEW", "VALIDATION_FAILED", "FAILED"].includes(field.itemStatus ?? "") : field.itemStatus === reviewStatus || (reviewStatus === "REJECTED" && field.itemStatus === "DISCARDED"),
  ), themeGroup, groupReview),[scopedThemeReviews,reviewStatus,groupReview,publicationChecks]);
  const standardReviewEntries = groupRows(reviewOrigin === "THEME" ? [] : filteredReviewQueue, standardGroup, groupReview);
  const themeKey = (draftId: string, fieldKey: string) => JSON.stringify(["theme", draftId, fieldKey]);
  const standardKey = (itemId: string) => JSON.stringify(["standard", itemId]);
  const reviewKeys = [...themeReviewEntries.map(({draft,field}) => themeKey(draft.id,field.key)), ...standardReviewEntries.map(({item}) => standardKey(item.id))];
  const reviewReady = (reviewOrigin === "THEME" || reviewPageReady) && (reviewOrigin === "STANDARD" || (!themeDraftsLoading && !themeDraftsError));
  useEffect(()=>{setPublicationSelected([]);},[activeTab,reviewStatus,reviewPageNumber,reviewSearch,reviewOrigin,reviewLocale,reviewType,reviewSort,reviewCreationOrigin]);
  const selectedThemeReview = reviewReady ? themeReviewEntries.find(({draft,field}) => themeKey(draft.id,field.key) === reviewSelection) : undefined;
  const selectedStandardReview = reviewReady ? standardReviewEntries.find(({item}) => standardKey(item.id) === reviewSelection) : undefined;
  const savedThemeReport=selectedThemeReview?.field.aiReview ?? selectedThemeReview?.field.discardHistory?.slice().reverse().find(entry=>entry.aiReview)?.aiReview;
  const themeReportCurrent=!!selectedThemeReview?.field.aiReview && savedThemeReport?.revision===(selectedThemeReview.field.reviewRevision??null);
  const reviewItem = selectedStandardReview?.item;
  const focusedReviewJob = selectedStandardReview?.job;
  const initialReviewValue = reviewItem?.approvedValue ?? reviewItem?.translatedValue ?? selectedThemeReview?.field.translatedValue ?? "";
  const editor = reviewEditor?.key === reviewSelection ? reviewEditor : { key: reviewSelection, value: initialReviewValue, note: "" };
  const currentStandardCheck = reviewItem && standardCheck?.key===reviewSelection &&
    standardCheck.source===reviewItem.sourceValue && standardCheck.value===editor.value ? standardCheck.quality : null;
  const displayedQuality = currentStandardCheck ?? (reviewItem ? qualitySnapshot(reviewItem) : null);
  const editingUnchecked = !!reviewItem && editor.value!==initialReviewValue && !currentStandardCheck;
  const themeEditable = !!selectedThemeReview && ["NEEDS_REVIEW","VALIDATION_FAILED"].includes(selectedThemeReview.field.itemStatus ?? "") &&
    !!selectedThemeReview.field.sourceValue && !!selectedThemeReview.field.translatedValue && !["PUBLISHING","TRANSLATING"].includes(selectedThemeReview.draft.status);
  const activeThemeCheck = selectedThemeReview && themeGlossaryCheck?.key === reviewSelection &&
    themeGlossaryCheck.value === editor.value && themeGlossaryCheck.revision === (selectedThemeReview.field.reviewRevision ?? null) ? themeGlossaryCheck.result : null;
  const activeGuide=currentStandardCheck?standardCheck?.guidance:activeThemeCheck?.validation.guidance;
  const guideDecisions=activeGuide&&guideState?.snapshot===activeGuide.snapshot?guideState.decisions:[];
  const exceptionPacket=activeGuide?guidePacket(activeGuide.snapshot,guideDecisions):undefined;
  const exceptionSignature=exceptionPacket?JSON.stringify(exceptionPacket):"";
  const guideConfirmed=!activeGuide||exceptionSignature===(currentStandardCheck?standardCheck?.exceptionSignature:themeGlossaryCheck?.exceptionSignature);
  const reviewCheckPhase=guideCheckAttempt?.key===reviewSelection&&guideCheckAttempt.value===editor.value?guideCheckAttempt.phase:null;
  const activeGuideSummary=guideSummary(activeGuide,guideDecisions);
  const reviewErrorCount=currentStandardCheck?.errors??(activeThemeCheck?Math.max(activeThemeCheck.validation.passed?0:1,activeThemeCheck.validation.issues.filter(i=>i.severity==="ERROR").length):null);
  const guideStatus=guideApprovalStatus({dirty:guideDraftDirty,checkState:reviewCheckPhase,confirmed:guideConfirmed,errors:reviewErrorCount,remaining:activeGuideSummary.remaining,openGroups:activeGuideSummary.openGroups});
  const guideBlocksApproval=!["ready","unchecked"].includes(guideStatus.kind);
  const approvalStatusMessage=guidedStatusText(guideStatus,activeGuideSummary.remaining,language==="it");
  const editorDirty = !!(reviewItem || selectedThemeReview) && (editor.value !== initialReviewValue || Boolean(editor.note)||guideDecisions.length>0||guideDraftDirty);
  const activeMarks=reviewMarks?.key===reviewSelection?reviewMarks.marks:[];
  const reviewSource=reviewItem?.sourceValue??selectedThemeReview?.field.sourceValue??"";
  const updateReviewValue=(value:string)=>{
    if(!protectedEditAllowed(reviewSource,editor.value,value,activeMarks)){setProtectedWarning(true);return false;}
    setProtectedWarning(false);
    if(value!==editor.value){setGuideState(null);setStandardCheck(null);setThemeGlossaryCheck(null);setGuideCheckAttempt(null);setGuideDraftDirty(false);}
    setReviewEditor({...editor,value});return true;
  };
  const discardReviewEdits=()=>{autoReviewCheck.current=null;setReviewEditor(null);setGuideBaseline(null);setGuideState(null);setGuideCheckAttempt(null);setGuideDraftDirty(false);setStandardCheck(null);setThemeGlossaryCheck(null);};
  // Reapplying a saved choice only edits the local draft; it never spends
  // tokens or saves/approves the field. Keep the operator's note.
  const restoreReviewChoice=(value:string)=>{
    if(busyAction||reviewMutation.current)return;
    const restore=()=>{
      if(!updateReviewValue(value))return;
      autoReviewCheck.current=null;setGuideBaseline(null);setGuideState(null);setGuideCheckAttempt(null);
      setGuideDraftDirty(false);setStandardCheck(null);setThemeGlossaryCheck(null);
      setReviewFeedback(language==="it"?"Testo ripristinato nell’editor. Controlla prima di approvare.":"Text restored in editor. Check before approving.");
      focusReviewEditor();
    };
    if(guideDraftDirty||guideDecisions.length){
      setReviewConfirmation({title:language==="it"?"Ripristinare il testo?":"Restore text?",
        text:language==="it"?"Le scelte guidate non salvate verranno azzerate. La nota resta invariata.":"Unsaved guided choices will be reset. Your note is retained.",
        action:language==="it"?"Ripristina testo":"Restore text",confirm:async()=>restore()});
    }else restore();
  };
  const confirmReviewExit=(action:()=>void)=>{
    if(busyAction||reviewMutation.current)return;
    if(activeTab==="review"&&editorDirty){
      setReviewConfirmation({title:language==="it"?"Modifiche non salvate":"Unsaved changes",
        text:language==="it"?"Il testo, la nota e le scelte guidate non salvati verranno persi. Vuoi cambiare pagina o campo?":"Unsaved text, notes and guided choices will be lost. Leave this page or field?",
        action:language==="it"?"Scarta modifiche e continua":"Discard edits and continue",destructive:true,
        confirm:async()=>{discardReviewEdits();action();}});
    }else action();
  };
  const locateReviewPassage=(start:number,end:number)=>{const area=reviewTextArea.current;if(area){area.focus();area.setSelectionRange(start,end);area.scrollIntoView({block:"center",behavior:"smooth"});}};
  const selectReview = (key: string) => {
    setReviewDetailOpen(Boolean(key));setReviewMarks(null);setProtectedWarning(false);autoReviewCheck.current=null;
    setReviewSelection(key); setGuideState(null);setGuideBaseline(null);setGuideCheckAttempt(null);setGuideDraftDirty(false);setReviewEditor(null); setStandardCheck(null); setThemeGlossaryCheck(null); setReviewFeedback(null); setReviewActionError(null);
    setPublicationVerification(null); setPublicationVerificationItemId(null);
  };
  useEffect(() => {
    if (activeTab !== "review" || !reviewReady || busyAction) return;
    if (!reviewKeys.includes(reviewSelection)) {
      setReviewSelection(reviewKeys[0] ?? "");
      if(!reviewKeys.length)setReviewDetailOpen(false);
      setReviewEditor(null);
    }
    // Only reconcile a selection after a fresh filtered response, never from the Jobs cache.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, reviewReady, reviewKeys.join("|"), reviewSelection, busyAction]);

  const resetReviewFilters = () => {
    setReviewSearch(""); setReviewCreationOrigin("ALL"); setReviewLocale("ALL"); setReviewType("ALL"); setReviewPageNumber(1);
    setSelectedReviewIds([]); selectReview("");
  };
  const openStandardReview = (jobId: string, itemId?: string, status = "ALL") => {
    resetReviewFilters(); setReviewOrigin("STANDARD");
    setReviewStatus(["APPROVED","PUBLISHED","REJECTED"].includes(status) ? status : "ALL");
    setReviewSearch(itemId ?? jobId);
    selectReview(itemId ? standardKey(itemId) : ""); setActiveTab("review");
  };
  const openPlannerClaim = (claim: ExistingClaim) => {
    if (["APPROVED","VALIDATED","NEEDS_REVIEW"].includes(claim.status)) {
      openStandardReview(claim.jobId,claim.id,claim.status);
      return;
    }
    setShowCreateJob(false); setArchiveFilter("ALL"); jobListExternalRef.current=true;setJobSearch(claim.jobId);setJobLocaleFilter("ALL");setJobCreationOriginFilter("ALL");
    setJobStatusFilter("ALL"); setJobOriginFilter("ALL"); setJobsPage(1); setSelectedThemeDraftId(null);
    setSelectedJobId(claim.jobId); setActiveTab("jobs");
    void runAction("open-planner-job",async()=>{await loadJobDetail(claim.jobId);});
  };
  const openInspectorJob=(claim:ExistingClaim)=>{
    setShowCreateJob(false);setArchiveFilter("ALL");jobListExternalRef.current=true;setJobSearch(claim.jobId);setJobLocaleFilter("ALL");setJobCreationOriginFilter("ALL");
    setJobStatusFilter("ALL");setJobOriginFilter("ALL");setJobsPage(1);setSelectedThemeDraftId(null);
    setSelectedJobId(claim.jobId);setActiveTab("jobs");
    void runAction("open-inspector-job",async()=>{
      const job=await loadJobDetail(claim.jobId);
      if(job.id!==claim.jobId||!job.items?.some(item=>item.id===claim.id)){
        setJobDetailError(language==="it"?"Campo non più disponibile nel lavoro.":"Field no longer available in the job.");
        throw new Error(language==="it"?"Campo non più disponibile nel lavoro.":"Field no longer available in the job.");
      }
      setJobFieldFilter("ALL");setSelectedItemId(claim.id);setInspectorJobFocus({jobId:job.id,itemId:claim.id});
    });
  };
  const openThemeReview = (draftId: string, status = "ALL", key?:string) => {
    resetReviewFilters(); setReviewOrigin("THEME"); setReviewStatus(status);
    setReviewSearch(draftId); if(key!==undefined)selectReview(themeKey(draftId,key)); setActiveTab("review");
  };
  const refreshReview = () => { autoReviewCheck.current=null;setGuideState(null);setGuideBaseline(null);setGuideCheckAttempt(null);setGuideDraftDirty(false);setStandardCheck(null);setThemeGlossaryCheck(null); setSelectedReviewIds([]); setReviewRefreshKey(n => n + 1); void loadThemeDrafts(); void loadWorkspace(); };
  const bulkEligible = (item: JobItem) => !item.aiReviewSuggestedTranslation && isBulkReviewEligible(item, qualitySnapshot(item).state, readContextReview(item.aiReviewIssues));
  const bulkTargets = standardReviewEntries.filter(({item}) => selectedReviewIds.includes(item.id) && bulkEligible(item));
  const runReviewAction = async (key: string, handler: () => Promise<void>, message?: string) => {
    if (reviewMutation.current || busyAction) return;
    reviewMutation.current = true;
    setReviewActionError(null); setReviewFeedback(null);
    try {
      await runAction(key, async () => {
        try { await handler(); }
        catch (error) {
          const message = error instanceof Error ? error.message : "Operation failed";
          const response = (error as {responseData?: {validation?: {issues?: Array<{message?:string;code?:string}>}}})?.responseData;
          if (key==="approve-item" && response?.validation) captureStandardCheck(response.validation);
          else if(key==="approve-item"||key==="review-theme-draft")setGuideCheckAttempt({key:reviewSelection,value:editor.value,phase:"failed"});
          const issues = Array.isArray(response?.validation?.issues) ? response.validation.issues.slice(0,8).map(issue => issue.message ?? issue.code ?? "").filter(Boolean) : [];
          const translated = language === "it" && message === "The approved translation failed deterministic validation." ? "Il testo modificato non ha superato la validazione tecnica." : language==="it"&&message.startsWith("Glossary review changed.")?"Il testo o le regole del glossario sono cambiati. Ricarica il controllo e riconferma le eccezioni.":message;
          setReviewActionError([["reject-item","reopen-review","reopen-theme-field"].includes(key)?workspaceErrorMessage(translated,language==="it"):translated,...issues].join(" · "));
          throw error;
        }
      }, message);
    } finally { reviewMutation.current = false; }
  };
  const bulkApproveSelected = async () => {
    if (!reviewReady || !bulkTargets.length || busyAction) return;
    const targets = [...bulkTargets];
    setReviewConfirmation({
      title: language === "it" ? "Approva traduzioni selezionate" : "Approve selected translations",
      text: language === "it" ? `Approverai ${targets.length} traduzioni originali del provider, senza pubblicarle. Verifica ogni testo prima di confermare. Le correzioni nell'editor non vengono usate.` : `Approve ${targets.length} generated translations without publishing. Review each text first. Editor changes are not used.`,
      action: language === "it" ? "Approva selezionate" : "Approve selected",
      confirm: () => runReviewAction("bulk-approve", async () => {
        let success = 0, failures = 0;
        for (const {job,item} of targets) {
          try {
            await apiCall(`/api/backend/translation-jobs/${job.id}/items/${item.id}/approve`, {
              method:"POST", body:JSON.stringify({ approvedValue:item.translatedValue, note:"Batch approval from ACA Locale review queue." }),
            }, false); success++;
          } catch { failures++; }
        }
        setReviewEditor(null); refreshReview(); void loadJobs();
        const message = language === "it" ? `${success} approvate, ${failures} non riuscite. Nessuna pubblicazione.` : `${success} approved, ${failures} failed. Nothing published.`;
        setReviewFeedback(message); shopify.toast.show(message, {isError: failures > 0});
      }),
    });
  };

  const archivedKeys = useMemo(() => new Set((workspace?.archived??[]).map(row=>workKey(row.kind,row.workId))),[workspace]);
  const isArchived = (kind:WorkKind,id:string) => archivedKeys.has(workKey(kind,id));
  const workspaceReady = !!workspace && !workspaceError && !workspaceLoading;
  const jobReviewActions = (kind:WorkKind,id:string,counts:Record<string,number>|undefined) => {
    if (!counts || !workspaceReady) return null;
    return reviewLinks(counts,kind==="THEME").map(({status,count})=><button key={status} type="button" className="aca-btn" disabled={!!busyAction} onClick={()=>kind==="STANDARD"?openStandardReview(id,undefined,status):openThemeReview(id,status)}>{
      (status==="ALL"?(language==="it"?"Revisiona":"Review"):status==="APPROVED"?(language==="it"?"Da pubblicare":"To publish"):status==="PUBLISHED"?(language==="it"?"Pubblicate":"Published"):(language==="it"?"Scartate / rifiutate":"Discarded / rejected"))+" ("+count+")"
    }</button>);
  };
  const themeCounts = (draft:ThemeDraftRecord) => draft.selectedFields.reduce<Record<string,number>>((counts,field)=>{const status=field.itemStatus??"PENDING"; counts[status]=(counts[status]??0)+1;return counts;},{});
  const archiveButton = (kind:WorkKind,id:string,status:string) => {
    const archived = isArchived(kind,id);
    if (!workspaceReady || (!archived && !canArchive(kind,status))) return null;
    const label = archived ? (language==="it"?"Ripristina":"Restore") : (language==="it"?"Archivia":"Archive");
    return <button type="button" className="aca-btn aca-workspace-secondary" disabled={!!busyAction} onClick={()=>setJobConfirmation({
      title:label,
      text:archived?(language==="it"?"Il lavoro tornerà nell’elenco corrente. Nessuna modifica alle traduzioni.":"Return this work to the current list. Translations are unchanged."):(language==="it"?"Nascondi il lavoro dall’elenco corrente. Le proposte restano in Revisione e le regole di automazione non cambiano. Potrai ripristinarlo dall’archivio.":"Hide this work from the current list. Proposals stay in Review and automation rules do not change. You can restore it later."),
      action:label,confirm:()=>runAction("workspace-archive",async()=>{
        await apiCall("/api/backend/translation-workspace",{method:"POST",body:JSON.stringify({kind,workId:id,action:archived?"RESTORE":"ARCHIVE"})},false);
        if (!archived && archiveFilter==="CURRENT" || archived && archiveFilter==="ARCHIVED") {
          if((kind==="STANDARD"&&selectedJobIdRef.current===id)||(kind==="THEME"&&selectedThemeDraftRef.current===id))clearJobDetail();
        }
        await loadWorkspace();
      },label),
    })}>{label}</button>;
  };
  const standardCounts=(job:TranslationJob,detail=false)=>detail&&job.items?.length===job.totalItems?countJobFields(job.items.map(item=>item.status)):workspaceReady?workspace.counts[job.id]:undefined;
  const standardResources=(job:TranslationJob)=>job.resourceSummary??groupJobFields(job.items??[]).map(g=>({resourceId:g.resourceId??g.key,resourceType:g.resourceType??"UNKNOWN",title:g.title??null}));
  const standardTitle=(job:TranslationJob)=>{
    const resources=standardResources(job);
    if(resources.length===1)return resources[0].title?reviewExcerpt(resources[0].title,130):reviewResourceLabel(resources[0].resourceType,language);
    if(resources.length>1){
      const types=[...new Set(resources.map(r=>reviewResourceLabel(r.resourceType,language)))];
      return `${types.length===1?types[0]:language==="it"?"Contenuti negozio":"Store content"} · ${resources.length} ${language==="it"?"contenuti":"resources"}`;
    }
    return language==="it"?"Contenuti negozio":"Store content";
  };
  const allUnifiedJobs=useMemo(()=>[
    ...jobs.map(job=>({kind:"STANDARD" as const,id:job.id,createdAt:job.createdAt,job,title:standardTitle(job),locale:job.targetLocale,source:job.sourceLocale,origin:jobCreationOrigin(job.origin,job.automationKey),rawStatus:job.status,summary:jobLifecycle(job.status,job.totalItems,standardCounts(job)),search:[job.id,job.provider,job.model,job.sourceLocale,job.targetLocale,...standardResources(job).flatMap(r=>[r.title,r.resourceId,reviewResourceLabel(r.resourceType,language)])]})),
    ...themeDrafts.map(draft=>({kind:"THEME" as const,id:draft.id,createdAt:draft.createdAt,draft,title:themeResourceName(draft.resourceGid,language==="it")===draft.resourceGid?(language==="it"?"Contenuto tema":"Theme content"):themeResourceName(draft.resourceGid,language==="it"),locale:draft.targetLocale,source:draft.sourceLocale??"it",origin:themeDraftOrigin(draft.selectedFields),rawStatus:draft.status,summary:jobLifecycle(draft.status,draft.selectedFields.length,themeCounts(draft)),search:[draft.id,draft.resourceGid,draft.themeId,draft.targetLocale,"DeepL",...draft.selectedFields.flatMap(f=>[f.key,f.sourceValue?.slice(0,300)])]})),
  ].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)),[jobs,themeDrafts,workspaceReady,workspace,language]);
  const unifiedJobs = allUnifiedJobs.filter(entry=>
    (jobOriginFilter==="ALL"||jobOriginFilter===entry.kind)&&
    (jobLocaleFilter==="ALL"||jobLocaleFilter===entry.locale)&&
    (jobCreationOriginFilter==="ALL"||jobCreationOriginFilter===entry.origin||(entry.origin==="MIXED"&&["MANUAL","AUTOMATIC"].includes(jobCreationOriginFilter)))&&
    (archiveFilter==="ALL"||!!workspace&&!workspaceError&&matchesArchive(archiveFilter,archivedKeys.has(workKey(entry.kind,entry.id))))&&
    matchesJobLifecycle(entry.rawStatus,entry.summary,jobStatusFilter)&&
    (!jobSearch.trim()||[entry.title,...entry.search].some(value=>(value??"").toLowerCase().includes(jobSearch.trim().toLowerCase())))
  );
  const currentJobs=allUnifiedJobs.filter(entry=>!isArchived(entry.kind,entry.id));
  const jobMetrics=[
    {label:language==="it"?"Lavori in corso":"Active jobs",filter:"ACTIVE",value:currentJobs.filter(e=>e.summary.state==="ACTIVE").length},
    {label:language==="it"?"Campi da revisionare":"Fields to review",filter:"REVIEW",value:currentJobs.reduce((n,e)=>n+(e.summary.review??0),0)},
    {label:language==="it"?"Campi da pubblicare":"Fields to publish",filter:"PUBLISH",value:currentJobs.reduce((n,e)=>n+(e.summary.approved??0),0)},
    {label:language==="it"?"Lavori conclusi":"Closed jobs",filter:"DONE",value:currentJobs.filter(e=>e.summary.state==="DONE").length},
  ];
  const jobsMetricsReady=workspaceReady&&!jobsError&&!themeDraftsError&&!loadingJobs&&!themeDraftsLoading&&currentJobs.every(e=>e.summary.verified);
  const selectedThemeJob = useMemo(()=>themeDrafts.find(draft=>draft.id===selectedThemeDraftId)??null,[themeDrafts,selectedThemeDraftId]);
  const selectedJob = selectedThemeDraftId ? null : jobs.find(job=>job.id===selectedJobId)??null;
  const jobsPageSize=10;
  const jobsTotalPages=Math.max(1,Math.ceil(unifiedJobs.length/jobsPageSize));
  const jobsCurrentPage=Math.min(jobsPage,jobsTotalPages);
  const visibleUnifiedJobs = unifiedJobs.slice((jobsCurrentPage-1)*jobsPageSize,jobsCurrentPage*jobsPageSize);
  const selectedWork=selectedJob?allUnifiedJobs.find(e=>e.kind==="STANDARD"&&e.id===selectedJob.id):selectedThemeJob?allUnifiedJobs.find(e=>e.kind==="THEME"&&e.id===selectedThemeJob.id):undefined;
  const jobDetailVisible=Boolean(selectedJobId||selectedThemeDraftId)&&!showCreateJob&&!chooseJobType;
  useEffect(()=>{
    if(activeTab==="jobs"&&(jobDetailVisible||showCreateJob||chooseJobType))document.getElementById("aca-jx-workspace")?.scrollIntoView({block:"start"});
  },[activeTab,jobDetailVisible,showCreateJob,chooseJobType,selectedJobId,selectedThemeDraftId]);
  const resetJobListFilters=()=>{setJobSearch("");setJobOriginFilter("ALL");setJobLocaleFilter("ALL");setJobCreationOriginFilter("ALL");setJobsPage(1);};
  const goJobList=()=>{if(busyAction)return;clearJobDetail();setShowCreateJob(false);setChooseJobType(false);if(jobListExternalRef.current&&(jobSearch===selectedJobId||jobSearch===selectedThemeDraftId))setJobSearch("");jobListExternalRef.current=false;};
  const changeJobContext=(filter:string,archive:WorkFilter)=>{goJobList();resetJobListFilters();setJobStatusFilter(filter);setArchiveFilter(archive);};

  const glossaryLocales = useMemo(() => {
    const values = new Set<string>(["en", ...(scannerLocales ?? []).filter(l => !l.primary).map(l => l.locale.toLowerCase())]);
    for (const entry of glossary?.entries ?? []) {
      values.add(entry.targetLocale);
    }
    return Array.from(values).sort();
  }, [glossary, scannerLocales]);
  const glossaryLocaleName = (locale:string) => {
    if(locale==="*") return uiTranslate("All locales",language);
    try { return new Intl.DisplayNames([language],{type:"language"}).of(locale) ?? locale; }
    catch { return locale; }
  };

  const glossaryWarnings = useMemo<Record<string,"conflict"|"overlap">>(()=>glossary?.enabled ? glossaryConfigurationWarnings(glossary.entries) : {},[glossary]);
  const filteredGlossaryEntries = useMemo(() => {
    const search = glossarySearch.trim().toLowerCase();

    return (glossary?.entries ?? []).filter((entry) => {
      if (
        glossaryLocaleFilter !== "ALL" &&
        entry.targetLocale !== glossaryLocaleFilter
      ) {
        return false;
      }

      if(glossaryWarningFilter==="WARNING"&&!glossaryWarnings[entry.id])return false;
      if(glossaryWarningFilter==="NONE"&&glossaryWarnings[entry.id])return false;
      if (glossaryRuleFilter !== "ALL" && entry.ruleType !== glossaryRuleFilter) return false;
      if (glossaryStatusFilter !== "ALL" && entry.enabled !== (glossaryStatusFilter === "ENABLED")) return false;
      if (!search) return true;

      return [
        entry.sourceTerm,
        entry.targetTerm ?? "",
        entry.targetLocale,
        entry.ruleType,
        entry.notes ?? "",
        ...(entry.linguisticProfile?.sourceVariants??[]),
        ...(entry.linguisticProfile?.targetVariants??[]),
      ]
        .join(" ")
        .toLowerCase()
        .includes(search);
    });
  }, [glossary, glossaryLocaleFilter, glossarySearch, glossaryRuleFilter, glossaryStatusFilter, glossaryWarningFilter, glossaryWarnings]);

  const formatDateTime = (value?: string | null) => {
    if (!value) return "—";
    return new Date(value).toLocaleString(language === "it" ? "it-IT" : "en-US");
  };

  const formatUsd = (microusd?: number | null) => formatUsageUsd(microusd);

  const toneForStatus = (status?: string) => {
    switch (status) {
      case "COMPLETED":
      case "VALIDATED":
      case "APPROVED":
      case "PUBLISHED":
        return { bg: "#ECF7F1", fg: ACA.success };
      case "NEEDS_REVIEW":
      case "PARTIAL":
      case "REJECTED":
        return { bg: "#FFF4DF", fg: ACA.warning };
      case "FAILED":
      case "CANCELLED":
        return { bg: "#FDEAEA", fg: ACA.danger };
      case "RUNNING":
      case "GENERATING":
        return { bg: ACA.blueSoft, fg: ACA.blue };
      default:
        return { bg: ACA.cream, fg: ACA.ink };
    }
  };

  const statusBadge = (status?: string) => {
    if(status==="OBSOLETE")return <span className="aca-pz-badge">{language==="it"?"Campo obsoleto":"Obsolete field"}</span>;
    const tone = toneForStatus(status);
    return (
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          padding: "4px 10px",
          borderRadius: 999,
          background: tone.bg,
          color: tone.fg,
          fontWeight: 800,
          fontSize: 11,
          letterSpacing: 0.3,
        }}
      >
        {status==="DISCARDED"?(language==="it"?"SCARTATO":"DISCARDED"):uiTranslate(status ?? "UNKNOWN", language)}
      </span>
    );
  };

  const requireJob = () => {
    if (!selectedJobId) {
      shopify.toast.show("Select a job first.", { isError: true });
      return false;
    }
    return true;
  };

  const createJob = async () => {
    if(!canCreateJobType)return;
    const resourceId = targetedProductScan ? singleGid : null;
    if (targetedProductScan && (!resourceId||resourceType!==scannerResourceType||targetLocale!==scannerLocale)) {
      shopify.toast.show(text("Verifica la risorsa e la lingua della scansione singola.","Check the resource and language of the single scan."), { isError: true });
      return;
    }
    if (!canCreateNow) return;
    setJobCreationNotice(null);
    await runAction(
      "create-job",
      async () => {
        let data: any;
        try {
          data = await apiCall("/api/backend/translation-jobs", {
            method: "POST",
            body: JSON.stringify({
              targetLocale,
              resourceTypes: [resourceType],
              maxItems: nextJobSize,
              ...(resourceId ? {shopifyResourceIds:[resourceId],...(resourceType==="PRODUCT"?{shopifyProductId:resourceId}:{})} : {}),
            }),
          });
        } catch (error) {
          // NestJS can nest structured BadRequestException details inside `message`.
          // Preserve developer JSON in apiCall(), but show a localized informational
          // notice instead of a black error toast for this expected no-work case.
          const response = (error as Error & { responseData?: any }).responseData;
          const candidates = [response, response?.message, response?.error, response?.response, response?.response?.message];
          const diagnostic = candidates.find((value) =>
            value && typeof value === "object" &&
            (value.code === "NO_ELIGIBLE_TRANSLATION_FIELDS" || value.code === "TRANSLATION_FIELDS_ALREADY_ASSIGNED")
          );
          const rawMessage = candidates.filter((value) => typeof value === "string").join(" ") +
            " " + (error instanceof Error ? error.message : "");
          const fallbackCode = /Eligible translation fields are already assigned to existing jobs/i.test(rawMessage)
            ? "TRANSLATION_FIELDS_ALREADY_ASSIGNED"
            : /No eligible MISSING or OUTDATED translatable text fields are available/i.test(rawMessage)
              ? "NO_ELIGIBLE_TRANSLATION_FIELDS"
              : null;
          if (diagnostic || fallbackCode) {
            jobAvailability.refresh();
            const numericCount = (value: unknown): number | null =>
              typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
            setJobCreationNotice({
              code: diagnostic?.code ?? fallbackCode!,
              blocked: numericCount(diagnostic?.blockedCount),
              excludedUri: numericCount(diagnostic?.excludedUriCount),
            });
            return;
          }
          throw error;
        }
        jobAvailability.refresh();
        scanAvailability.refresh();
        await loadJobs(false);
        await loadJobDetail(data.id);
        setArchiveFilter("CURRENT"); setJobStatusFilter("ALL"); setJobOriginFilter("ALL"); setJobSearch(""); setJobsPage(1);
        setActiveTab("jobs");
        shopify.toast.show(language==="it"?`Lavoro creato: ${data.totalItems} campi accodati.`:`Job created: ${data.totalItems} fields queued.`);
      },
    );
  };

  const createSelectedScanJob = async (ids:string[],maxItems:number):Promise<{id:string;totalItems:number}> => {
    if(!canCreateScannerJob||storeMutation.current||busyAction||!showingScan||!ids.length||ids.length>100||!Number.isInteger(maxItems)||maxItems<1||maxItems>500||
      (targetedProductScan&&(!singleGid||ids.length!==1||ids[0]!==singleGid)))throw new Error("Invalid scan job scope.");
    storeMutation.current=true;setBusyAction("create-scoped-store-job");
    try {
      const data=await apiCall("/api/backend/translation-jobs",{
        method:"POST",body:JSON.stringify({targetLocale:scannerLocale,resourceTypes:[scannerResourceType],shopifyResourceIds:ids,maxItems,
          ...(targetedProductScan&&scannerResourceType==="PRODUCT"?{shopifyProductId:singleGid}:{}),
        }),
      });
      if(typeof data?.id!=="string"||!Number.isInteger(data.totalItems)||data.totalItems<1||data.totalItems>maxItems)throw new Error("Unexpected job response.");
      jobAvailability.refresh();
      // The confirmed job is shown inline; refreshing the list cannot erase its receipt.
      void loadJobs(false).catch(()=>{});
      return {id:data.id,totalItems:data.totalItems};
    }finally{storeMutation.current=false;setBusyAction(null);}
  };

  const executeJob = async () => {
    if (!requireJob()) return;

    await runAction(
      "execute-job",
      async () => {
        await apiCall(`/api/backend/translation-jobs/${selectedJobId}/execute`, {
          method: "POST",
        });
        await loadJobDetail(selectedJobId);
        await loadJobs();
        await loadUsage();
      },
      "Job executed.",
    );
  };

  const reviewJob = async () => {
    if (!requireJob()) return;

    await runAction(
      "review-job",
      async () => {
        const result = await apiCall(`/api/backend/translation-jobs/${selectedJobId}/review`, {
          method: "POST",
        });
        await loadJobDetail(selectedJobId);
        await loadJobs();
        await loadUsage();
        const execution = result.reviewExecution;
        if (execution) {
          shopify.toast.show(language === "it"
            ? `Revisione IA: ${execution.reviewedItems ?? 0} analizzati, ${execution.needsReviewItems ?? 0} da verificare, ${execution.skippedUnsafe ?? 0} esclusi per sicurezza, ${execution.failedReviews ?? 0} errori.`
            : `AI review: ${execution.reviewedItems ?? 0} reviewed, ${execution.needsReviewItems ?? 0} need review, ${execution.skippedUnsafe ?? 0} unsafe, ${execution.failedReviews ?? 0} errors.`,
            { isError: Number(execution.failedReviews ?? 0) > 0 });
        }
      },
    );
  };

  const cancelJob = async () => {
    if (!requireJob()) return;

    await runAction(
      "cancel-job",
      async () => {
        await apiCall(`/api/backend/translation-jobs/${selectedJobId}/cancel`, {
          method: "POST",
        });
        await loadJobDetail(selectedJobId);
        await loadJobs();
      },
      "Job cancelled.",
    );
  };

  const resumeJob = async () => {
    if (!requireJob()) return;

    await runAction(
      "resume-job",
      async () => {
        await apiCall(`/api/backend/translation-jobs/${selectedJobId}/resume`, {
          method: "POST",
        });
        await loadJobDetail(selectedJobId);
        await loadJobs();
      },
      "Job resumed.",
    );
  };

  const retryFailedJob = async () => {
    if (!requireJob()) return;

    await runAction(
      "retry-failed-job",
      async () => {
        await apiCall(
          `/api/backend/translation-jobs/${selectedJobId}/retry-failed`,
          { method: "POST" },
        );
        await loadJobDetail(selectedJobId);
        await loadJobs();
      },
      "Failed items requeued.",
    );
  };

  // Keep the actual request packet explicit, never reconstruct it from a
  // React render that has not yet committed the newly selected decisions.
  const captureStandardCheck = (result:any,value=editor.value,signature=exceptionSignature):boolean => {
    if (!reviewItem || !result || typeof result.version!=="string") return false;
    const errors=result.errorCount??result.errors, warnings=result.warningCount??result.warnings;
    if (!Number.isInteger(errors)||errors<0||!Number.isInteger(warnings)||warnings<0||!Array.isArray(result.issues)) return false;
    if(Array.isArray(result.glossaryMarks))setReviewMarks({key:reviewSelection,marks:result.glossaryMarks});
    if(!["VALIDATED","NEEDS_REVIEW"].includes(reviewItem.status))return true;
    if(result.guidance) setGuideBaseline(prev=>prev?.key===reviewSelection?prev:{key:reviewSelection,total:result.guidance.groups.reduce((n:number,g:{missingCount:number})=>n+g.missingCount,0)});
    setStandardCheck({key:reviewSelection,value,source:reviewItem.sourceValue,guidance:result.guidance,exceptionSignature:signature,
      quality:qualitySnapshot({validationPassed:errors===0,validationErrors:errors,validationWarnings:warnings,validationIssues:result.issues,validationVersion:result.version})});
    return true;
  };

  const checkReviewValue = (override?:string,nextPacket?:GuidedExceptions|null) => {
    if (busyAction||reviewMutation.current||!reviewReady || !reviewItem || !focusedReviewJob || !["VALIDATED","NEEDS_REVIEW","REJECTED","APPROVED","PUBLISHED"].includes(reviewItem.status) || !(override??editor.value).trim()) return;
    const value=override??editor.value, packet=nextPacket===null?undefined:nextPacket??(override===undefined?exceptionPacket:undefined), signature=packet?JSON.stringify(packet):"";
    const key=reviewSelection;
    const url="/api/backend/translation-jobs/"+encodeURIComponent(focusedReviewJob.id)+"/items/"+encodeURIComponent(reviewItem.id)+"/check";
    setGuideCheckAttempt({key,value,phase:"checking"});
    void runReviewAction("check-review-value",async()=>{
      try{
        const result=await apiCall(url,{method:"POST",body:JSON.stringify({approvedValue:value,glossaryExceptions:packet})});
        if(packet&&result?.guidance?.snapshot!==packet.snapshot)throw new Error(language==="it"?"Le regole sono cambiate. Ricarica il controllo.":"Rules changed. Reload the check.");
        if(!captureStandardCheck(result,value,signature))throw new Error(language==="it"?"Risposta di validazione non valida.":"Invalid validation response.");
        setGuideState(packet??null);
        setGuideCheckAttempt(null);
      }catch(error){setGuideCheckAttempt({key,value,phase:"failed"});throw error;}
    });
  };
  const approveReview = async (advance: boolean) => {
    if (!reviewReady || !reviewItem || !focusedReviewJob || !["VALIDATED","NEEDS_REVIEW"].includes(reviewItem.status) || !editor.value.trim()||guideBlocksApproval) return;
    const item = reviewItem, job = focusedReviewJob;
    const next = advance ? nextReviewKey(reviewKeys, reviewSelection) : null;
    await runReviewAction("approve-item", async () => {
      await apiCall(`/api/backend/translation-jobs/${job.id}/items/${item.id}/approve`, {
        method:"POST", body:JSON.stringify({ approvedValue:editor.value, note:editor.note.trim() || undefined, glossaryExceptions:exceptionPacket }),
      });
      setReviewEditor(null);
      if (advance) {setReviewSelection(next ?? "");setReviewDetailOpen(Boolean(next));}
      else { setReviewStatus("APPROVED"); setReviewSearch(item.id); setReviewPageNumber(1); }
      refreshReview(); void loadJobs();
      setReviewFeedback(language === "it" ? "Traduzione approvata. Nessuna pubblicazione." : "Translation approved. Nothing published.");
    }, language === "it" ? "Traduzione approvata." : "Translation approved.");
  };
  const approveItem = () => void approveReview(false);
  const discardProposal = (kind:WorkKind,workId:string,field:string,note?:string) => {
    if (!reviewReady || !workspaceReady || busyAction) return;
    const next = nextReviewKey(reviewKeys,reviewSelection);
    setReviewConfirmation({ title:language==="it"?"Scarta proposta":"Discard proposal",
      text:language==="it"?"Rimuove la proposta dalla coda, conservando testo e storico. Nessuna pubblicazione o cancellazione su Shopify. Puoi riaprire una proposta scartata con sorgente ancora valida.":"Remove the proposal from the queue, preserving text and history. No Shopify publication or deletion. Discarded proposals can be reopened if the source remains valid.",
      action:language==="it"?"Scarta":"Discard", destructive:true,
      confirm:()=>runReviewAction("reject-item",async()=>{
        await apiCall("/api/backend/translation-workspace",{method:"POST",body:JSON.stringify({kind,workId,action:"DISCARD",field,note})},false);
        setReviewEditor(null); setReviewSelection(next??"");setReviewDetailOpen(Boolean(next)); refreshReview(); void loadJobs();
        setReviewFeedback(language==="it"?"Proposta scartata. Storico conservato.":"Proposal discarded. History retained.");
      }),
    });
  };
  const reopenReview = () => {
    if (!reviewReady || !workspaceReady || busyAction || !reviewItem || !focusedReviewJob || !["APPROVED","PUBLISHED","REJECTED"].includes(reviewItem.status)) return;
    const item=reviewItem, job=focusedReviewJob;
    setReviewConfirmation({
      title:language==="it"?"Riapri in revisione":"Reopen for review",
      text:item.status==="REJECTED"?(language==="it"?"Verifica Shopify e recupera il testo scartato in un nuovo lavoro. Lo storico resta disponibile. Nessun costo di traduzione.":"Verify Shopify and recover the discarded text in a new job. History is retained. No translation charge."):item.status==="PUBLISHED"?(language==="it"?"Verrà creata una nuova proposta modificabile con l’originale aggiornato da Shopify. Il testo pubblicato resta online finché non approvi e pubblichi la nuova versione.":"A new editable proposal will be created. The published text stays live until you approve and publish its replacement."):(language==="it"?"L’approvazione precedente verrà conservata nello storico. Verifichiamo il campo su Shopify e aggiorniamo solo questo originale se cambiato. Potrai rivedere e approvare nuovamente. Nessuna pubblicazione.":"The previous approval is retained in history. Verify its live source and refresh only that field if changed. Review and approve it again. Nothing published."),
      action:language==="it"?"Riapri":"Reopen",
      confirm:()=>runReviewAction("reopen-review",async()=>{
        const result=await apiCall("/api/backend/translation-workspace",{method:"POST",body:JSON.stringify({kind:"STANDARD",workId:job.id,field:item.id,action:item.status==="REJECTED"?"REOPEN_DISCARDED":"REVISE"})},false);
        if (!result?.jobId || !result?.itemId) throw new Error("Revision unavailable.");
        openStandardReview(result.jobId,result.itemId); refreshReview(); void loadJobs();
        setReviewFeedback(result.sourceChanged?text("Originale Shopify aggiornato: confronta la traduzione conservata con il nuovo testo.","Shopify source refreshed: compare the retained translation against the new source."):result.sourceVerifiedAt?text("Campo verificato su Shopify e assegnato alla nuova revisione. Nessuna scansione globale.","Field verified on Shopify and assigned to the new review. No full scan."):text("Nuova proposta pronta. Modifica e approva il testo.","New proposal ready. Edit and approve the text."));
      }),
    });
  };
  const rejectItem = () => {
    if (!reviewItem || !focusedReviewJob || !canDiscard("STANDARD",focusedReviewJob.status,reviewItem)) return;
    discardProposal("STANDARD",focusedReviewJob.id,reviewItem.id,editor.note.trim()||undefined);
  };
  const regenerateItem = () => {
    if (!reviewReady || !reviewItem || !focusedReviewJob || !["VALIDATED","NEEDS_REVIEW","REJECTED"].includes(reviewItem.status)) return;
    const item = reviewItem, job = focusedReviewJob;
    setReviewConfirmation({ title:language === "it" ? "Rigenera traduzione" : "Regenerate translation",
      text:language === "it" ? "Verrà creato un nuovo lavoro; la chiamata al provider può avere un costo. Il campo sorgente e lo storico non vengono sovrascritti." : "A new job will be created; provider usage may incur a cost. Source and history are not overwritten.",
      action:language === "it" ? "Rigenera" : "Regenerate",
      confirm: () => runReviewAction("regenerate-item", async () => {
        const data = await apiCall(`/api/backend/translation-jobs/${job.id}/items/${item.id}/regenerate`, { method:"POST" });
        refreshReview(); await loadJobs(false); await loadJobDetail(data.id); setArchiveFilter("CURRENT"); setJobStatusFilter("ALL"); setJobOriginFilter("ALL"); setJobSearch(""); setJobsPage(1); setActiveTab("jobs");
      }, language === "it" ? "Nuovo lavoro creato." : "Regeneration job created."),
    });
  };
  const verifyPublishedItem = async () => {
    if (!reviewReady || reviewItem?.status !== "PUBLISHED" || !focusedReviewJob) return;
    const itemId = reviewItem.id, jobId = focusedReviewJob.id;
    setPublicationVerification(null); setPublicationVerificationItemId(null);
    await runReviewAction("verify-publication", async () => {
      const result = await apiCall(`/api/shopify/translation-jobs/${encodeURIComponent(jobId)}/items/${encodeURIComponent(itemId)}/verify`);
      setPublicationVerification(result.verification); setPublicationVerificationItemId(itemId);
    });
  };
  const publishItem = () => {
    if (!reviewReady || reviewItem?.status !== "APPROVED" || !focusedReviewJob) return;
    const item = reviewItem, job = focusedReviewJob;
    const resourceId = item.field?.resource?.shopifyResourceId;
    if (!resourceId) { shopify.toast.show(language === "it" ? "Risorsa Shopify mancante. Aggiorna la coda." : "Missing Shopify resource. Refresh the queue.", {isError:true}); return; }
    // The existing server endpoint remains the sole authority for publication.
    setReviewConfirmation({
      title: language === "it" ? "Pubblica su Shopify" : "Publish to Shopify",
      text: `${reviewFieldTitle(item.field?.key,language)} · ${job.targetLocale.toUpperCase()} · ${resourceId}\n${language === "it" ? "La traduzione approvata verrà scritta su Shopify e potrà essere visibile ai clienti." : "The approved translation will be written to Shopify and may be visible to customers."}`,
      action:language === "it" ? "Conferma pubblicazione" : "Confirm publication",
      confirm: () => runReviewAction("publish-item", async () => {
        const url=`/api/shopify/translation-jobs/${job.id}/items/${item.id}/publish`;
        const checked=await apiCall(url,{method:"POST",body:JSON.stringify({intent:"preflight",expectedValue:item.approvedValue,expectedSourceValue:item.sourceValue})});
        await apiCall(url,{method:"POST",body:JSON.stringify({intent:"publish",confirm:true,snapshot:checked.snapshot})});
        try {
          const check = await apiCall(`/api/shopify/translation-jobs/${encodeURIComponent(job.id)}/items/${encodeURIComponent(item.id)}/verify`);
          setPublicationVerification(check.verification);
        } catch { setPublicationVerification({status:"VERIFICATION_FAILED", reason:language === "it" ? "Pubblicata, ma rilettura Shopify non completata." : "Published, but Shopify read-back could not be completed."}); }
        setPublicationVerificationItemId(item.id);
        setReviewStatus("PUBLISHED"); setReviewPageNumber(1); setReviewSearch(item.id);
        refreshReview(); void loadJobs();
        setReviewFeedback(language === "it" ? "Pubblicazione completata. Controlla la verifica Shopify." : "Publication completed. Check Shopify verification.");
      }),
    });
  };

  const loadThemeResourcePreview = async (
    resourceId: string, page = 1, search = themeFieldSearch, status = themeFieldStatus,
  ) => {
    if(themeResourceLoading)return;
    setThemeResourceId(resourceId);
    setThemeResourcePreview(null);
    setThemeResourceLoading(true);
    setThemeResourceError(null);
    try {
      const params = new URLSearchParams({ resourceId, locale: themeDiagnosticLocale, page: String(page), search, status });
      const result = await apiCall(`/api/shopify/theme-translation-resource?${params}`, {}, false) as ThemeResourcePreview;
      if (!result?.readOnly || result.resourceId!==resourceId || result.locale!==themeDiagnosticLocale || !Array.isArray(result.fields)) throw new Error("Invalid resource preview response.");
      setThemeResourcePreview(result);
    } catch (error) {
      setThemeResourcePreview(null);
      setThemeResourceError(error instanceof Error ? error.message : "Resource preview unavailable.");
    } finally {
      setThemeResourceLoading(false);
    }
  };

  const loadThemeDrafts = async () => {
    const requestId=++themeDraftRequest.current;
    setThemeDraftsLoading(true);
    setThemeDraftsError(null);
    try {
      const records = await apiCall("/api/shopify/theme-drafts", {}, false) as ThemeDraftRecord[];
      if (!Array.isArray(records)) throw new Error("Invalid theme draft list.");
      if(requestId!==themeDraftRequest.current)return;
      const requested=selectedThemeDraftRef.current;
      if(requested&&!records.some(d=>d.id===requested)){
        const exact=await apiCall("/api/shopify/theme-drafts?"+new URLSearchParams({id:requested}),{},false) as ThemeDraftRecord;
        if(!exact||exact.id!==requested||!Array.isArray(exact.selectedFields))throw new Error(language==="it"?"Lavoro tema non disponibile.":"Theme job unavailable.");
        if(requestId!==themeDraftRequest.current)return;
        if(selectedThemeDraftRef.current===requested)records.push(exact);
      }
      setThemeDrafts(records);
      setBatchRefreshNeeded(false);setBatchRefreshDraftId(null);
    } catch (error) {
      if(requestId===themeDraftRequest.current)setThemeDraftsError(error instanceof Error ? error.message : "Unable to read theme drafts.");
    } finally {
      if(requestId===themeDraftRequest.current)setThemeDraftsLoading(false);
    }
  };
  const hasActiveThemeBatch=themeDrafts.some(d=>batchActive(d.manualBatch));
  useEffect(()=>{
    if(!hasActiveThemeBatch&&!batchRefreshNeeded)return;
    let cancelled=false;
    let timer:ReturnType<typeof setTimeout>;
    const refresh=async()=>{
      if(cancelled)return;
      await loadThemeDrafts();
      if(!cancelled)timer=setTimeout(refresh,4000);
    };
    timer=setTimeout(refresh,1500);
    return()=>{cancelled=true;clearTimeout(timer);};
    // Read-only polling. Closing/navigating away cannot cancel a backend batch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[hasActiveThemeBatch,batchRefreshNeeded]);
  const batchRequest=async(draftId:string,intent:string,extra:Record<string,unknown>={})=>{
    try{return await apiCall("/api/shopify/theme-drafts",{method:"POST",body:JSON.stringify({intent,draftId,...extra})},false);}
    catch(e){const code=(e as {responseData?:{code?:string}})?.responseData?.code;
      throw new Error(batchErrorText(code??"BATCH_UNAVAILABLE",language==="it"));}
  };
  const pauseManualBatch=(draft:ThemeDraftRecord)=>{
    if(!draft.manualBatch||!batchActive(draft.manualBatch)||busyAction)return;
    void runAction("pause-theme-batch",async()=>{
      try{await batchRequest(draft.id,"batch-pause",{batchId:draft.manualBatch!.id});}
      finally{await loadThemeDrafts();}
    });
  };
  const resetUncertainThemeField=(draft:ThemeDraftRecord,field:ThemeDraftProposal)=>{
    setJobConfirmation({title:text("Esito DeepL incerto","Uncertain DeepL outcome"),
      text:text("Verifica prima i consumi DeepL. Sbloccare il campo non invia richieste; un nuovo tentativo potrebbe generare un secondo addebito. Attendi almeno 5 minuti dall'interruzione.","Check DeepL usage first. Unlocking sends no request; a new attempt could incur a duplicate charge. Wait at least 5 minutes after the interruption."),
      action:text("Sblocca campo","Unlock field"),confirm:()=>runAction("reset-theme-batch",async()=>{
        await batchRequest(draft.id,"batch-reset-uncertain",{key:field.key,digest:field.digest,confirm:true});await loadThemeDrafts();
      })});
  };
  const openThemeWork=(id:string,key?:string)=>{
    clearJobDetail();setShowCreateJob(false);setChooseJobType(false);setJobLocaleFilter("ALL");setJobCreationOriginFilter("ALL");
    setArchiveFilter("ALL");jobListExternalRef.current=true;setJobSearch(id);setJobStatusFilter("ALL");setJobOriginFilter("THEME");setJobsPage(1);setSelectedJobId("");
    setThemeJobFocus(key===undefined?null:{draftId:id,key});
    selectedThemeDraftRef.current=id;setSelectedThemeDraftId(id);setActiveTab("jobs");void loadThemeDrafts();
  };

  const translateThemeDraftNext = async (id: string) => {
    if(busyAction||themeBatchLock.current||batchRefreshNeeded)return;
    await runAction("translate-theme-draft", async () => {
      try {
        const result = await apiCall("/api/shopify/theme-drafts", {
          method: "POST", body: JSON.stringify({ intent: "translate-next", draftId: id }),
        }) as { status: string; selectedFields: ThemeDraftProposal[] };
        await loadThemeDrafts();
        if (result.selectedFields.some(f => f.itemStatus === "FAILED" || f.itemStatus === "VALIDATION_FAILED")) {
          shopify.toast.show(language === "it" ? "Traduzione fallita o non validata: controlla il campo." : "Translation failed validation: inspect the field.", { isError: true });
        } else {
          shopify.toast.show(language === "it" ? "Campo tradotto; revisione obbligatoria." : "Field translated; human review required.");
        }
      } catch (error) {
        setThemeDraftsError(error instanceof Error ? error.message : "Theme translation unavailable.");
        throw error;
      }
    });
  };

  const translateThemeDraftAll = (draft:ThemeDraftRecord) => {
    const plan=planManualBatch(draft);
    if(busyAction||themeBatchLock.current||batchRefreshNeeded||!plan.length||!workspaceReady||isArchived("THEME",draft.id))return;
    void runAction("preview-theme-batch",async()=>{
      const quote=await batchRequest(draft.id,"batch-preview",{plan}) as ManualBatchPreview;
      if(!quote.allowed)throw new Error(batchErrorText("DEEPL_QUOTA_EXCEEDED",language==="it"));
      const n=(v:number)=>v.toLocaleString(language==="it"?"it-IT":"en-US");
      setJobConfirmation({
        title:text("Traduci tutti i campi con DeepL","Translate all fields with DeepL"),
        text:language==="it"?`Tradurre ${quote.total} campi in background? Stima: ${n(quote.estimatedCharacters)} caratteri · Quota residua rilevata: ${n(quote.quota.remaining)}. La stima include la protezione del glossario; i consumi effettivi possono variare. DeepL e l'eventuale revisione IA sono a consumo. I campi già tradotti o con esito incerto sono esclusi; i campi falliti non bloccati possono essere ritentati a consumo. Puoi chiudere la pagina. Nessuna approvazione o pubblicazione automatica.`:
          `Translate ${quote.total} fields in the background? Estimated ${n(quote.estimatedCharacters)} characters; observed remaining quota ${n(quote.quota.remaining)}. Actual usage may differ. DeepL and configured AI review are metered. Existing translations and uncertain fields are excluded; nonblocked failed fields can be retried at cost. You may close the page. No automatic approval or publication.`,
        action:text("Avvia traduzione","Start translation"),
        confirm:async()=>{
          if(themeBatchLock.current)return;
          themeBatchLock.current=true;
          await runAction("translate-theme-batch",async()=>{
            try{
              await batchRequest(draft.id,"batch-start",{plan,confirm:true,maxEstimatedCharacters:quote.estimatedCharacters});
            }catch(e){
              // A missing HTTP response does not imply the backend failed to start.
              setBatchRefreshNeeded(true);setBatchRefreshDraftId(draft.id);throw e;
            }finally{
              await loadThemeDrafts();
              themeBatchLock.current=false;
            }
          });
        }
      });
    });
  };

  const reviewThemeDraftField = async (id: string, key: string, decision: "APPROVE" | "REJECT", advance = false) => {
    if (!reviewReady || selectedThemeReview?.draft.id !== id || selectedThemeReview.field.key !== key ||
      !themeEditable || (decision === "APPROVE" && (!editor.value.trim()||guideBlocksApproval))) return;
    const next = advance ? nextReviewKey(reviewKeys, reviewSelection) : null;
    await runReviewAction("review-theme-draft", async () => {
      await apiCall("/api/shopify/theme-drafts", { method:"POST", body:JSON.stringify({intent:"review",draftId:id,key,decision,
        revision:selectedThemeReview.field.reviewRevision??null,note:editor.note.trim()||undefined,...(decision==="APPROVE"?{value:editor.value,glossaryExceptions:exceptionPacket}:{})}) });
      setReviewEditor(null); setThemeGlossaryCheck(null);setGuideState(null);setGuideBaseline(null);setGuideCheckAttempt(null);setGuideDraftDirty(false);
      if (advance) {setReviewSelection(next ?? "");setReviewDetailOpen(Boolean(next));}
      else if (decision === "APPROVE") { setReviewStatus("APPROVED"); setReviewSearch(id); setReviewPageNumber(1); }
      await loadThemeDrafts();
      setReviewFeedback(language === "it" ? "Decisione salvata. Nessuna pubblicazione." : "Decision saved. Nothing published.");
    });
  };
  const reviewStandardWithAi=()=>{
    if(!reviewItem||!focusedReviewJob||!["VALIDATED","NEEDS_REVIEW"].includes(reviewItem.status)||editor.value!==initialReviewValue||guideDraftDirty||guideDecisions.length||busyAction)return;
    const job=focusedReviewJob,item=reviewItem;
    setReviewConfirmation({title:language==="it"?"Revisione IA del campo":"Field AI review",
      text:language==="it"?"Analizza solo il testo salvato di questo campo con il modello configurato. La richiesta è a consumo. Nessuna approvazione o pubblicazione.":"Analyze only the saved text of this field using the configured model. Metered request. No approval or publication.",
      action:language==="it"?"Avvia revisione IA":"Run AI review",
      confirm:()=>runReviewAction("standard-ai-review",async()=>{
        const result=await apiCall(`/api/backend/translation-jobs/${job.id}/items/${item.id}/ai-review`,{method:"POST",body:JSON.stringify({confirm:true,force:!!item.aiReviewedAt})});
        refreshReview();void loadJobs();
        setReviewFeedback(result.reviewExecution?.reviewedItems>0?(language==="it"?"Revisione IA salvata.":"AI review saved."):(language==="it"?"Nessuna nuova revisione IA: controlla validazione e stato del campo.":"No new AI review: check validation and field status."));
      })
    });
  };
  const focusReviewEditor=()=>{reviewTextArea.current?.scrollIntoView({block:"center",behavior:"smooth"});reviewTextArea.current?.focus();};
  const reviewThemeWithAi=()=>{
    if(!selectedThemeReview||!themeEditable||editor.value!==initialReviewValue||guideDecisions.length||guideDraftDirty||busyAction)return;
    const {draft,field}=selectedThemeReview;
    setReviewConfirmation({
      title:language==="it"?"Revisione IA contestuale":"Context-aware AI review",
      text:language==="it"?"Analizza questo campo con il modello IA configurato, usando il glossario attuale. La richiesta è a consumo. Nessuna approvazione o pubblicazione automatica.":"Review this field with the configured AI model and current glossary. This is a metered request. No automatic approval or publication.",
      action:language==="it"?"Avvia revisione IA":"Run AI review",
      confirm:async()=>{await runReviewAction("theme-ai-review",async()=>{
        await apiCall("/api/shopify/theme-drafts",{method:"POST",body:JSON.stringify({intent:"ai-review",draftId:draft.id,key:field.key,revision:field.reviewRevision??null,confirm:true})});
        await loadThemeDrafts();
      },language==="it"?"Revisione IA salvata. Controlla il risultato.":"AI review saved. Check the result.");}
    });
  };
  const checkThemeGlossary = (override?:string,nextPacket?:GuidedExceptions|null) => {
    if (busyAction||reviewMutation.current||!selectedThemeReview || !(override??editor.value).trim()) return;
    const {draft,field}=selectedThemeReview;
    const value=override??editor.value, selection=reviewSelection, revision=field.reviewRevision??null;
    const packet=nextPacket===null?undefined:nextPacket??(override===undefined?exceptionPacket:undefined),signature=packet?JSON.stringify(packet):"";
    setGuideCheckAttempt({key:selection,value,phase:"checking"});
    void runReviewAction("check-theme-glossary",async()=>{
      try{
        const result=await apiCall("/api/shopify/theme-drafts",{method:"POST",body:JSON.stringify({
          intent:"review",draftId:draft.id,key:field.key,decision:"CHECK",value,revision,glossaryExceptions:packet
        })}) as ThemeGlossaryCheck;
        if(!result?.validation||typeof result.validation.passed!=="boolean"||!Array.isArray(result.validation.issues)||packet&&result.validation.guidance?.snapshot!==packet.snapshot)
          throw new Error(language==="it"?"Risposta di validazione non valida o regole cambiate. Ricarica il controllo.":"Invalid validation response or changed rules. Reload the check.");
        if(Array.isArray(result.glossaryMarks))setReviewMarks({key:selection,marks:result.glossaryMarks});
        if(!themeEditable){setGuideCheckAttempt(null);return;}
        if(result.validation.guidance) setGuideBaseline(prev=>prev?.key===selection?prev:{key:selection,total:result.validation.guidance!.groups.reduce((n,g)=>n+g.missingCount,0)});
        setThemeGlossaryCheck({key:selection,value,revision,result,exceptionSignature:signature});
        setGuideState(packet??null);
        setGuideCheckAttempt(null);
      }catch(error){setGuideCheckAttempt({key:selection,value,phase:"failed"});throw error;}
    });
  };
  const submitGuideDecisions=(decisions:GuidedDecision[])=>{
    if(!activeGuide||busyAction||reviewMutation.current||guideDraftDirty)return;
    const packet=guidePacket(activeGuide.snapshot,decisions);
    setGuideState(packet??null);
    // Always use the new packet, including explicit null on undo. Never send
    // the previous render's decisions; keep the existing plan visible.
    if(selectedThemeReview)checkThemeGlossary(undefined,packet??null);else checkReviewValue(undefined,packet??null);
  };
  // One read-only initial check on opening an editable item. No provider,
  // approval or publication is invoked, and a failed check is never retried in a loop.
  useEffect(()=>{
    if(activeTab!=="review"||!reviewDetailOpen||!reviewReady||busyAction||reviewMutation.current||!reviewSelection||!editor.value.trim())return;
    if(!themeEditable&&!selectedThemeReview&&(!reviewItem||!["VALIDATED","NEEDS_REVIEW","REJECTED","APPROVED","PUBLISHED"].includes(reviewItem.status)))return;
    if(selectedThemeReview&&(!selectedThemeReview.field.sourceValue||!selectedThemeReview.field.contentType))return;
    const token=JSON.stringify([reviewSelection,initialReviewValue]);
    if(autoReviewCheck.current===token||editor.value!==initialReviewValue||currentStandardCheck||activeThemeCheck||reviewCheckPhase)return;
    autoReviewCheck.current=token;
    if(selectedThemeReview)checkThemeGlossary(undefined,null);else checkReviewValue(undefined,null);
    // The full check functions use the current render and a synchronous mutation guard.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[activeTab,reviewDetailOpen,reviewReady,reviewSelection,initialReviewValue,busyAction,themeEditable,reviewItem?.status,editor.value,reviewCheckPhase]);
  const resetGuideCheck=()=>{
    if(busyAction||reviewMutation.current||guideDraftDirty)return;
    setGuideState(null);
    if(selectedThemeReview)checkThemeGlossary(undefined,null);else checkReviewValue(undefined,null);
  };
  const guidedPanel=activeGuide&&(themeEditable||!!reviewItem&&["VALIDATED","NEEDS_REVIEW"].includes(reviewItem.status))?<GuidedGlossaryReviewPanel
    key={activeGuide.snapshot} plan={activeGuide} value={editor.value} html={(reviewItem?.field?.type??selectedThemeReview?.field.contentType)==="HTML"||/<(?:p|div|h[1-6]|span|strong|a|br|ul|ol|li)\b/i.test(editor.value)}
    it={language==="it"} busy={Boolean(busyAction)||reviewCheckPhase==="checking"} decisions={guideDecisions} status={guideStatus} initialMissing={guideBaseline?.key===reviewSelection?guideBaseline.total:undefined}
    onDraftDirty={setGuideDraftDirty}
    onDecisions={submitGuideDecisions}
    onLocate={locateReviewPassage}
    onEdit={value=>{if(!updateReviewValue(value))return;if(selectedThemeReview)checkThemeGlossary(value,null);else checkReviewValue(value,null);}}
    onCheck={()=>{if(selectedThemeReview)checkThemeGlossary();else checkReviewValue();}}
    onReset={resetGuideCheck}
  />:null;
  const reopenThemeField = (cancel = false) => {
    if (!selectedThemeReview || ["PUBLISHING","TRANSLATING"].includes(selectedThemeReview.draft.status)) return;
    const {draft,field}=selectedThemeReview;
    setReviewConfirmation({
      title:cancel?(language==="it"?"Annulla nuova revisione":"Cancel revision"):(language==="it"?"Riapri campo tema":"Reopen theme field"),
      text:cancel?(language==="it"?"Ripristinare la versione precedente in ACA Locale? Nessuna modifica su Shopify.":"Restore the previous local version? Shopify remains unchanged."):
        (language==="it"?"Verifica il campo su Shopify e conserva la versione precedente. Se l’originale è cambiato, aggiorna solo questo campo e rimetti la traduzione in revisione. Nessuna scrittura su Shopify.":"Verify the Shopify field and keep the previous version. If the source changed, refresh only this field and reopen its translation for review. Shopify remains unchanged."),
      action:cancel?(language==="it"?"Ripristina versione":"Restore version"):(language==="it"?"Riapri campo tema":"Reopen theme field"),
      confirm:()=>runReviewAction("reopen-theme-field",async()=>{
        const result=await apiCall("/api/shopify/theme-drafts",{method:"POST",body:JSON.stringify({
          intent:"review",draftId:draft.id,key:field.key,decision:cancel?"CANCEL_REVISION":["DISCARDED","REJECTED"].includes(field.itemStatus??"")?"REOPEN_DISCARDED":"REOPEN",revision:field.reviewRevision??null
        })});
        setReviewEditor(null);setThemeGlossaryCheck(null);setReviewOrigin("THEME");setReviewSearch(draft.id);
        setReviewStatus(cancel?(field.revisionHistory?.at(-1)?.status==="PUBLISHED"?"PUBLISHED":"APPROVED"):"ALL");
        setActiveTab("review");setReviewSelection(themeKey(draft.id,field.key));setReviewDetailOpen(true);setReviewMarks(null);autoReviewCheck.current=null;setReviewPageNumber(1);
        await loadThemeDrafts();
        setReviewFeedback(result?.sourceChanged?text("Sorgente Shopify aggiornata: verifica la traduzione precedente rispetto al nuovo originale. Nessuna traduzione o pubblicazione automatica.","Shopify source refreshed: check the previous translation against the new source. No automatic translation or publication."):cancel?text("Revisione aggiornata. Nessuna modifica su Shopify.","Review updated. Shopify unchanged."):text("Campo Shopify verificato e riaperto in revisione. Nessuna modifica online.","Shopify field verified and reopened for review. No online changes."));
      })
    });
  };
  const publishApprovedThemeField = (id: string, key: string) => {
    if (!reviewReady || selectedThemeReview?.draft.id !== id || selectedThemeReview.field.key !== key ||
      selectedThemeReview.field.itemStatus !== "APPROVED" || selectedThemeReview.field.validationPassed !== true) return;
    const verifyOnly=selectedThemeReview.draft.status==="PUBLISHING";
    setReviewConfirmation({ title:verifyOnly?(language==="it"?"Verifica pubblicazione tema":"Verify theme publication"):(language === "it" ? "Pubblica campo tema" : "Publish theme field"),
      text: verifyOnly?(language==="it"?"Controlla se la versione approvata è già online. Non verrà effettuata una nuova scrittura.":"Check whether the approved version is already live. No new write will be performed."):
        (language === "it" ? `Pubblicare soltanto il campo approvato "${key}"? La modifica potrebbe essere visibile ai clienti.` : `Publish only approved field "${key}"? This may be visible to customers.`),
      action:verifyOnly?(language==="it"?"Verifica":"Verify"):(language === "it" ? "Conferma pubblicazione" : "Confirm publication"),
      confirm: () => runReviewAction("publish-theme-field", async () => {
        let result: {status:string;verified:boolean};
        try {
          const checked=verifyOnly?null:await apiCall("/api/shopify/theme-drafts",{method:"POST",body:JSON.stringify({intent:"publication-preflight",draftId:id,key,revision:selectedThemeReview.field.reviewRevision??null})});
          result = await apiCall("/api/shopify/theme-drafts", {method:"POST",body:JSON.stringify({intent:"publish-approved",draftId:id,key,revision:selectedThemeReview.field.reviewRevision??null,verifyOnly,confirm:true,snapshot:checked?.snapshot})}) as {status:string;verified:boolean};
        } finally { await loadThemeDrafts(); }
        if (result.status !== "PUBLISHED" || result.verified !== true) throw new Error("Shopify publication was not verified.");
        setReviewStatus("PUBLISHED"); setReviewPageNumber(1);
        await loadThemeDrafts();
        setReviewFeedback(language === "it" ? "Traduzione pubblicata e verificata." : "Translation published and verified.");
      }),
    });
  };

  const loadShopifyThemeInventory = async () => {
    setShopifyThemesLoading(true);
    setShopifyThemesError(null);
    try {
      const result = await apiCall("/api/shopify/theme-inventory", {}, false) as ShopifyThemeInventory;
      if (!result?.readOnly || !Array.isArray(result.themes)) {
        throw new Error(language === "it" ? "Risposta inventario temi non valida." : "Invalid theme inventory response.");
      }
      setShopifyThemes(result);
      // If a theme has been deleted or permissions changed, revert to the safe shop-wide view.
      if (scannerSelectedThemeId && !result.themes.some(theme => theme.id === scannerSelectedThemeId)) {
        setScannerEnvironment("SHOP");
        setScannerSelectedThemeId("");
        setThemeLiveScan(null);setThemeTranslationAudit(null);
        setThemeCoverage(null);
        setThemeResourceId(null);
        setThemeResourcePreview(null);
      }
    } catch (error) {
      setShopifyThemes(null);
      setShopifyThemesError(error instanceof Error ? error.message : "Theme inventory unavailable.");
    } finally {
      setShopifyThemesLoading(false);
    }
  };

  const auditThemeCoverage = async () => {
    // The existing coverage endpoint aggregates all themes, not a selected theme.
    if(themeCoverageLoading||themeResourceLoading)return;
    setThemeCoverageLoading(true);
    setThemeCoverageError(null);
    setThemeCoverage(null);
    setThemeResourceId(null);
    setThemeResourcePreview(null);
    try {
      const data = await apiCall(
        `/api/shopify/theme-translation-coverage?resourceType=${encodeURIComponent(themeCoverageType)}&locale=${encodeURIComponent(themeDiagnosticLocale)}`,
        {}, false,
      ) as ThemeCoverageResult;
      if (!data?.readOnly || data.resourceType!==themeCoverageType || data.locale!==themeDiagnosticLocale || !data?.summary) throw new Error("Unexpected theme coverage response.");
      setThemeCoverage(data);
    } catch (error) {
      setThemeCoverageError(error instanceof Error ? error.message : "Theme coverage audit unavailable.");
    } finally {
      setThemeCoverageLoading(false);
    }
  };

  const scanSelectedTheme = async () => {
    const selectedTheme = shopifyThemes?.access === "AVAILABLE"
      ? shopifyThemes.themes.find(t => t.id === scannerSelectedThemeId)
      : null;
    if (!selectedTheme || scannerEnvironment !== "THEME") {
      shopify.toast.show(language === "it" ? "Seleziona un tema Shopify valido." : "Select a valid Shopify theme.", { isError: true });
      return;
    }
    setThemeLiveScanLoading(true);
    setThemeLiveScanError(null);
    setThemeLiveScan(null);
    try {
      const result = await apiCall(`/api/shopify/theme-file-scan?themeId=${encodeURIComponent(selectedTheme.id)}`, {}, false) as ThemeLiveFileScan;
      if (!result?.readOnly || !result?.theme || result.theme.id !== selectedTheme.id || !result.groups || !Array.isArray(result.files) || result.translationCoverageCalculated !== false) {
        throw new Error("Unexpected theme file scan response.");
      }
      setThemeLiveScan(result);
      shopify.toast.show(language === "it" ? "Inventario del tema aggiornato da Shopify." : "Theme inventory refreshed from Shopify.");
    } catch (error) {
      setThemeLiveScanError(error instanceof Error ? error.message : "Theme inventory unavailable.");
    } finally {
      setThemeLiveScanLoading(false);
    }
  };

  const auditSelectedThemeTranslations = async (loadMore = false) => {
    const selected = shopifyThemes?.access === "AVAILABLE"
      ? shopifyThemes.themes.find(theme => theme.id === scannerSelectedThemeId)
      : null;
    if (scannerEnvironment !== "THEME" || !selected) return;
    const locale = themeDiagnosticLocale.trim();
    if (!/^[a-z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/.test(locale)) {
      setThemeTranslationAuditError(language === "it" ? "Lingua non valida." : "Invalid locale.");
      return;
    }
    if (loadMore && (!themeTranslationAudit?.hasNextPage || !themeTranslationAudit.nextCursor ||
      themeTranslationAudit.themeId !== selected.id || themeTranslationAudit.locale !== locale)) return;
    setThemeTranslationAuditLoading(true);
    setThemeTranslationAuditError(null);
    if (!loadMore) setThemeTranslationAudit(null);
    try {
      const cursor = loadMore ? `&after=${encodeURIComponent(themeTranslationAudit!.nextCursor!)}` : "";
      const result = await apiCall(`/api/shopify/theme-translation-audit?themeId=${encodeURIComponent(selected.id)}&locale=${encodeURIComponent(locale)}${cursor}`, {}, false) as ThemeTranslationAudit;
      if (!result?.readOnly || result.themeId !== selected.id || result.locale !== locale ||
        result.relationship !== "SHOPIFY_THEME_PARENT_AND_NESTED" || !Array.isArray(result.resources) || !result.pageSummary) {
        throw new Error("Invalid theme-specific translation response.");
      }
      setThemeTranslationAudit(previous => {
        if (!loadMore || !previous || previous.themeId !== result.themeId || previous.locale !== result.locale) return result;
        return {
          ...result,
          resources: [...previous.resources, ...result.resources],
          resourceCount: previous.resourceCount + result.resourceCount,
          pageSummary: {
            fields: previous.pageSummary.fields + result.pageSummary.fields,
            translated: previous.pageSummary.translated + result.pageSummary.translated,
            missing: previous.pageSummary.missing + result.pageSummary.missing,
            outdated: previous.pageSummary.outdated + result.pageSummary.outdated,
            emptySource: previous.pageSummary.emptySource + result.pageSummary.emptySource,
            uri: previous.pageSummary.uri + result.pageSummary.uri,
          },
        };
      });
    } catch (error) {
      setThemeTranslationAuditError(error instanceof Error ? error.message : "Theme translation audit failed.");
    } finally {
      setThemeTranslationAuditLoading(false);
    }
  };

  const scanStore = async (target?:SeoScanTarget) => {
    if(busyAction||storeMutation.current)return;
    if(!target&&(!scanSnapshotReady||!scannerLocales?.some(item=>!item.primary&&item.locale===scannerLocale)||(targetedProductScan&&!singleGid)))return;
    const exact=target??(targetedProductScan&&singleGid&&scannerResourceType!=="PRODUCT"?{gid:singleGid,resourceType:scannerResourceType,locale:scannerLocale,title:""}:null);
    if(exact){
      if(!isSeoScanResource(exact.resourceType,exact.gid))return;
      scanPinnedRef.current=true;setStoreScanError(null);setScannerResult(null);storeMutation.current=true;
      try{await runAction("scan-store",async()=>{
        try{
          const data=await apiCall("/api/shopify/seo-resource-scan",{method:"POST",body:JSON.stringify(exact)},false);
          if(!matchesSeoScan(exact,data))throw Error("Invalid exact resource result");
          setScannerResult({summary:exactScanSummary(data),scannedAt:data.scannedAt,scopeKey:scanAvailabilityKey(exact.resourceType,exact.locale,exact.gid)});
          scanAvailability.refresh();
          if(standardResourceTypes.includes(exact.resourceType)||exact.resourceType==="METAOBJECT"){setResourceType(exact.resourceType);setTargetLocale(exact.locale);}
        }catch(error){setStoreScanError(text("Scansione singola non riuscita. Controlla identificativo e lingua; nessuna scansione generale è stata avviata.","Single scan failed. Check ID and language; no full scan was started."));throw error;}
      },uiTranslate("Shopify scan completed.",language));}finally{storeMutation.current=false;}
      return;
    }
    if(!standardResourceTypes.includes(scannerResourceType))return;
    const productId = targetedProductScan ? normalizeProductId(scannerProductId, shop) : null;
    if (targetedProductScan && (!productId || scannerResourceType !== "PRODUCT")) {
      shopify.toast.show(uiTranslate("Enter a valid Product ID and select PRODUCT.", language), { isError: true });
      return;
    }
    scanPinnedRef.current=false;
    setStoreScanError(null);storeMutation.current=true;
    try { await runAction(
      "scan-store",
      async () => {
        try {
        const data = await apiCall(
          `/api/shopify/translatable-resources?resourceType=${encodeURIComponent(
            scannerResourceType,
          )}&locale=${encodeURIComponent(scannerLocale)}${productId ? `&productId=${encodeURIComponent(scannerProductId.trim())}` : ""}`,
          { method: "POST" },
        );

        if(data?.persisted!==true||data.resourceType!==scannerResourceType||data.targetLocale!==scannerLocale||data?.scanScope!==(productId?"PRODUCT":"RESOURCE_TYPE")||(productId&&data.productId!==productId))throw new Error("Unexpected scan scope.");
        const summary =
          data?.summary ??
          {
            resources: data?.resources,
            fields: data?.fields,
            actionableFields: data?.actionableFields,
            emptySource: data?.emptySource,
            missing: data?.missing,
            translated: data?.translated,
            outdated: data?.outdated,
            coverage: data?.coverage,
          };

        let scannedAt=new Date().toISOString();
        try{
          const saved=await apiCall("/api/shopify/scan-snapshot",{method:"POST",body:JSON.stringify({kind:"STORE",snapshot:{locale:scannerLocale,resourceType:scannerResourceType,productId,summary}})},false);
          scannedAt=saved.scannedAt;setScanSnapshotError(false);
        }catch{setScanSnapshotError(true)}
        setScannerResult({...data,summary,scopeKey:scanKey,scannedAt});
        scanAvailability.refresh();
        setResourceType(scannerResourceType);
        setTargetLocale(scannerLocale);
        }catch(error){setStoreScanError(error instanceof Error?error.message:"Scan failed.");throw error;}
      },
      uiTranslate("Shopify scan completed.", language),
    ); }finally{storeMutation.current=false;}
  };

  const syncShopifyConfiguration = async () => {
    if (busyAction || marketsLoading || marketSyncRef.current) return;
    if (!await askProjectConfirmation(text("Sincronizza ACA","Sync ACA"),text("Sincronizza configurazione e sottoscrizioni webhook Shopify. Non saranno modificate lingue, mercati o traduzioni.","Sync configuration and Shopify webhook subscriptions. Languages, markets and translations will not change."),text("Sincronizza","Sync"))) return;
    marketSyncRef.current = true;
    setMarketSyncError(null);
    try {
      await runAction("sync-shopify", async () => {
        try {
          await apiCall("/api/shopify/sync", { method: "POST" });
          setShopifySyncAt(new Date().toISOString());
          await loadMarketSnapshot();
        } catch (error) {
          setMarketSyncError("SYNC_FAILED");
          console.error(error);
          throw new Error(language === "it" ? "Sincronizzazione non completata. Riprova o consulta la risposta sviluppatore." : "Sync not completed. Retry or inspect the developer response.");
        }
      }, language === "it" ? "Configurazione ACA sincronizzata." : "ACA configuration synchronized.");
    } finally { marketSyncRef.current = false; }
  };

  const saveAiConfiguration = async () => {
    if (!aiConfigurationLoaded || aiConfigurationLoading) return;
    await runAction(
      "save-ai-config",
      async () => {
        const payload = {
          translationProvider: aiConfiguration.translationProvider,
          translationModel:
            aiConfiguration.translationProvider === "DEEPL"
              ? null
              : aiConfiguration.translationModel.trim() || null,
          reviewProvider: aiConfiguration.reviewProvider,
          reviewModel: aiConfiguration.reviewModel.trim() || null,
          fallbackProvider: aiConfiguration.fallbackProvider || null,
          fallbackModel:
            aiConfiguration.fallbackProvider === "DEEPL"
              ? null
              : aiConfiguration.fallbackModel.trim() || null,
        };

        await apiCall("/api/backend/ai-configuration", {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
      },
      "AI configuration saved.",
    );
  };

  const loadKeywordReport=async (withAi=false)=>{
    if(keywordRequest.current||busyAction||(withAi&&!keywordReport?.candidates.length))return;
    keywordRequest.current=true;
    try{
      if(withAi&&!(await askProjectConfirmation(text("Analizza keyword con IA","Analyze keywords with AI"),
        text("Una richiesta al modello di revisione configurato può avere un costo. Verranno inviati solo termini e frequenze del campione locale. Nessuna regola verrà salvata automaticamente.","One request to the configured review model can incur costs. Only terms and counts from the local sample are sent. No rule is saved automatically."),
        text("Analizza con IA","Analyze with AI"))))return;
      setKeywordError(null);
      setKeywordPending(withAi?"ai":"local");
      await runAction(withAi?"keyword-ai":"keyword-intelligence",async()=>{
        try{
          const data=await apiCall("/api/backend/glossary/keywords",withAi?{method:"POST",body:JSON.stringify({confirmProviderUsage:true})}:{},false);
          if(!Array.isArray(data?.candidates))throw new Error("Invalid keyword report.");
          setKeywordReport(data);setKeywordPage(1);setKeywordRecommendationsOnly(withAi&&Array.isArray(data.recommendations));
        }catch(error){
          // Keep the previous report; display a localized inline error without a second toast.
          setKeywordError(keywordFailureMessage(error,language==="it"));
        }
      });
    }finally{
      keywordRequest.current=false;
      setKeywordPending(null);
    }
  };
  const draftKeyword=async(row:KeywordRow)=>{
    if(glossaryDraft.sourceTerm.trim()&&!(await askProjectConfirmation(text("Nuova regola","New rule"),text("Sostituire la bozza non salvata dell’editor?","Replace the unsaved editor draft?"),text("Continua","Continue"))))return;
    setEditingGlossaryEntryId(null);
    setGlossaryDraft({...emptyGlossaryDraft(),sourceTerm:row.term,ruleType:"PREFERRED_TRANSLATION",targetLocale:glossaryTestLocale,caseSensitive:false});
    setGlossaryView("rules");
  };
  const resetGlossaryForm = () => {
    setEditingGlossaryEntryId(null);
    setGlossaryDraft(emptyGlossaryDraft());
  };

  const editGlossaryEntry = (entry: GlossaryEntry) => {
    setEditingGlossaryEntryId(entry.id);
    setGlossaryDraft({
      linguisticProfile: normalizeLinguisticProfile(entry.linguisticProfile,entry.ruleType,entry.targetLocale),
      sourceTerm: entry.sourceTerm,
      targetLocale: entry.targetLocale,
      targetTerm: entry.targetTerm ?? "",
      ruleType: entry.ruleType,
      caseSensitive: entry.caseSensitive,
      notes: entry.notes ?? "",
      enabled: entry.enabled,
    });
  };

  const saveGlossaryEntry = async () => {
    await runAction(
      "save-glossary-entry",
      async () => {
        if (!glossaryDraft.sourceTerm.trim()) {
          throw new Error(uiTranslate("Source term is required.",language));
        }

        if (glossaryDraft.ruleType !== "DO_NOT_TRANSLATE" && !glossaryDraft.targetTerm.trim()) {
          throw new Error(uiTranslate("Target term is required.",language));
        }
        const profile = glossaryDraft.linguisticProfile;
        const linguisticProfile = normalizeLinguisticProfile({...profile,
          sourceVariants:profile.sourceVariants.map(v=>v.trim()).filter(Boolean),
          targetVariants:profile.targetVariants.map(v=>v.trim()).filter(Boolean),
        },glossaryDraft.ruleType,glossaryDraft.targetLocale);
        const payload = {
          linguisticProfile,
          sourceTerm: glossaryDraft.sourceTerm.trim(),
          targetLocale: glossaryDraft.targetLocale.trim() || "*",
          targetTerm:
            glossaryDraft.ruleType === "DO_NOT_TRANSLATE"
              ? null
              : glossaryDraft.targetTerm.trim() || null,
          ruleType: glossaryDraft.ruleType,
          caseSensitive: glossaryDraft.caseSensitive,
          notes: glossaryDraft.notes.trim() || null,
          enabled: glossaryDraft.enabled,
        };

        await apiCall(
          editingGlossaryEntryId
            ? `/api/backend/glossary/entries/${editingGlossaryEntryId}`
            : "/api/backend/glossary/entries",
          {
            method: editingGlossaryEntryId ? "PATCH" : "POST",
            body: JSON.stringify(payload),
          },
        );

        resetGlossaryForm();
        await loadGlossary();
      },
      uiTranslate(editingGlossaryEntryId ? "Glossary term updated." : "Glossary term added.",language),
    );
  };

  const toggleGlossaryEntry = async (entry: GlossaryEntry) => {
    await runAction(
      `toggle-glossary-${entry.id}`,
      async () => {
        await apiCall(`/api/backend/glossary/entries/${entry.id}`, {
          method: "PATCH",
          body: JSON.stringify({ enabled: !entry.enabled }),
        });
        await loadGlossary();
      },
      uiTranslate(entry.enabled ? "Glossary term disabled." : "Glossary term enabled.",language),
    );
  };

  const deleteGlossaryEntry = async (entry: GlossaryEntry) => {
    if (busyAction || glossaryConfirmation) return;
    setGlossaryConfirmation({
      kind: "delete",
      sourceTerm: entry.sourceTerm,
      confirm: async () => {
        await runAction(
          `delete-glossary-${entry.id}`,
          async () => {
            await apiCall(`/api/backend/glossary/entries/${entry.id}`, {
              method: "DELETE",
            });
            if (editingGlossaryEntryId === entry.id) {
              resetGlossaryForm();
            }
            await loadGlossary();
          },
          uiTranslate("Glossary term deleted.",language),
        );
      },
    });
  };

  const exportGlossaryCsv = (template = false) => {
    const rows = [
      [...GLOSSARY_CSV_COLUMNS],
      ...(template ? [] : (glossary?.entries ?? []).map(entry => [
        entry.sourceTerm,entry.targetLocale,entry.targetTerm ?? "",entry.ruleType,
        String(entry.caseSensitive),String(entry.enabled),entry.notes ?? "",JSON.stringify(entry.linguisticProfile ?? {}),
      ])),
    ];
    const blob = new Blob(["\uFEFF",encodeGlossaryCsv(rows)], {type:"text/csv;charset=utf-8"});
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href=url;anchor.download=template?"aca-locale-glossary-template.csv":"aca-locale-glossary.csv";
    document.body.appendChild(anchor);anchor.click();anchor.remove();URL.revokeObjectURL(url);
  };

  const importGlossaryCsv = async (event: ChangeEvent<HTMLInputElement>) => {
    const file=event.target.files?.[0];event.target.value="";
    if(!file || !glossary)return;
    setGlossaryCsvPreview(null);setGlossaryCsvReport([]);setGlossaryCsvUpdate(false);
    await runAction("preview-glossary-csv",async()=>{
      if(file.size>2_000_000)throw new Error(uiTranslate("CSV limit: 2 MB",language));
      try{setGlossaryCsvPreview(planGlossaryCsv(await file.text(),glossary.entries));}
      catch(error){throw new Error(uiTranslate(error instanceof Error?error.message:"Invalid glossary CSV row",language));}
    });
  };
  const applyGlossaryCsv = async () => {
    if(!glossaryCsvPreview)return;
    await runAction("import-glossary",async()=>{
      const report:string[]=[];
      let imported=0,skipped=0;
      for(const row of glossaryCsvPreview){
        if(!row.payload||row.problem||(row.existingId&&!glossaryCsvUpdate)){skipped++;continue;}
        try{
          await apiCall(row.existingId?`/api/backend/glossary/entries/${row.existingId}`:"/api/backend/glossary/entries",
            {method:row.existingId?"PATCH":"POST", body:JSON.stringify(row.payload)},false);
          imported++;
        }catch(error){report.push(`#${row.row}: ${error instanceof Error?error.message:uiTranslate("Operation failed",language)}`);}
      }
      setGlossaryCsvPreview(null);setGlossaryCsvReport(report);await loadGlossary();
      shopify.toast.show(`${uiTranslate("CSV import completed",language)}: ${imported} ${uiTranslate("saved",language)}, ${skipped} ${uiTranslate("skipped",language)}, ${report.length} ${uiTranslate("errors",language)}`);
    });
  };

  const testGlossary = async () => {
    setGlossaryPreview(null);
    setGlossaryRealPreview(null);
    await runAction("test-glossary",async()=>{
      const result=await apiCall("/api/backend/glossary/preview",{method:"POST",
        body:JSON.stringify({sourceValue:glossaryTestSource,targetLocale:glossaryTestLocale})},false) as GlossaryPreview;
      setGlossaryPreview(result);
    });
  };

  const testGlossaryTranslation = async () => {
    if (busyAction || glossaryConfirmation || !glossaryPreview || glossaryPreview.conflicts.length || glossaryTestSource.trim().length===0 || glossaryTestSource.length>2000) return;
    // Capture the exact source and locale the merchant is confirming.
    const sourceValue = glossaryTestSource;
    const targetLocale = glossaryTestLocale;
    setGlossaryConfirmation({
      kind: "translate",
      characters: sourceValue.length,
      localeLabel: glossaryLocaleName(targetLocale),
      confirm: async () => {
        setGlossaryRealPreview(null);
        await runAction("translate-glossary-preview",async()=>{
          const result=await apiCall("/api/backend/glossary/translate-preview",{method:"POST",
            body:JSON.stringify({sourceValue,targetLocale,confirmProviderUsage:true})},false) as GlossaryRealPreview;
          setGlossaryRealPreview(result);
        });
      },
    });
  };

  const canReviewJob =
    (selectedJob?.status === "COMPLETED" || selectedJob?.status === "PARTIAL") &&
    Boolean(selectedJob?.reviewProvider && selectedJob?.reviewModel) &&
    (selectedJob?.items ?? []).some(item => ["VALIDATED", "NEEDS_REVIEW"].includes(item.status) && !item.aiReviewedAt && Boolean(item.translatedValue?.trim()));
  const canCancelJob =
    selectedJob?.status === "QUEUED" || selectedJob?.status === "RUNNING";
  const canResumeJob = selectedJob?.status === "CANCELLED";
  const canRetryJob =
    selectedJob?.status === "FAILED" || selectedJob?.status === "PARTIAL";
  const canApproveItem =
    reviewItem?.status === "VALIDATED" ||
    reviewItem?.status === "NEEDS_REVIEW";
  useEffect(()=>{
    if(activeTab!=="review"||!reviewDetailOpen||!reviewReady||shopReviewBusy||!shopReviewSettings||
      busyAction||reviewMutation.current||editorDirty||!reviewSelection||!initialReviewValue.trim())return;
    if(selectedThemeReview&&themeEditable&&shopReviewSettings.enableThemeAiReview &&
      (shopReviewSettings.aiReviewOnOpen||(!!selectedThemeReview.field.reviewRevision&&selectedThemeReview.field.aiReviewEligibleRevision===selectedThemeReview.field.reviewRevision))){
      const {draft,field}=selectedThemeReview;
      const revision=field.reviewRevision??null;
      if(savedThemeReport||field.aiAutoAttemptRevision===revision||!field.sourceValue?.trim())return;
      const key=JSON.stringify(["theme",draft.id,field.key,revision]);
      if(autoReviewAttempts.current.has(key))return;
      autoReviewAttempts.current.add(key);
      void runReviewAction("theme-ai-review",async()=>{
        await apiCall("/api/shopify/theme-drafts",{method:"POST",body:JSON.stringify({intent:"ai-review",draftId:draft.id,key:field.key,revision,automatic:true})});
        await loadThemeDrafts();
      });
    }else if(reviewItem&&focusedReviewJob&&canApproveItem&&shopReviewSettings.enableAiReview&&shopReviewSettings.aiReviewOnOpen&&
      !reviewItem.aiReviewedAt&&!reviewItem.aiReviewErrorMessage&&["COMPLETED","PARTIAL"].includes(focusedReviewJob.status)){
      const key=JSON.stringify(["standard",focusedReviewJob.id,reviewItem.id,reviewItem.sourceValue,initialReviewValue]);
      if(autoReviewAttempts.current.has(key))return;
      autoReviewAttempts.current.add(key);
      void runReviewAction("standard-ai-review",async()=>{
        await apiCall(`/api/backend/translation-jobs/${focusedReviewJob.id}/items/${reviewItem.id}/ai-review`,{method:"POST",body:JSON.stringify({automatic:true})});
        refreshReview();void loadJobs();
      });
    }
  // Existing authenticated backend claims deduplicate across tabs and sessions.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[activeTab,reviewDetailOpen,reviewReady,shopReviewBusy,shopReviewSettings,busyAction,reviewSelection,editorDirty,initialReviewValue,savedThemeReport,reviewItem?.aiReviewedAt]);
  const manualRevision = !!reviewItem?.regeneratedFromItemId && !reviewItem.provider;
  const canRegenerateItem = !manualRevision && (
    reviewItem?.status === "VALIDATED" ||
    reviewItem?.status === "NEEDS_REVIEW" ||
    (reviewItem?.status === "REJECTED" && !reviewItem.approvedAt && !reviewItem.publishedAt));
  const canPublishItem = reviewItem?.status === "APPROVED";

  const aiCoreReadiness = useMemo(() => createAiCoreReadiness({ config: aiConfiguration, providerHealth: aiProviderHealth, budget: aiBudget }), [aiConfiguration, aiProviderHealth, aiBudget]);
  const marketLocalization = useMemo(
    () => liveMarkets !== null && liveLocales !== null
      ? summarizeLocalization(liveMarkets, liveLocales, jobs)
      : null,
    [liveMarkets, liveLocales, jobs],
  );

  const workspacePage=currentWorkspacePage(activeTab,reviewStatus);
  const navigationLocked=Boolean(busyAction);
  const chooseReviewStatusNow=(status:string, reset=false)=>{
    if(navigationLocked)return;
    if(reset){resetReviewFilters();setReviewOrigin("ALL");}
    else{setReviewSearch("");setReviewPageNumber(1);setSelectedReviewIds([]);selectReview("");}
    if(status==="OBSOLETE")setReviewOrigin("THEME");else if(reviewStatus==="OBSOLETE")setReviewOrigin("ALL");
    setReviewStatus(status);setActiveTab("review");
  };
  const chooseReviewStatus=(status:string, reset=false)=>confirmReviewExit(()=>chooseReviewStatusNow(status,reset));
  const navigateWorkspace=(page:WorkspacePage)=>confirmReviewExit(()=>{
    if(page==="publish"){chooseReviewStatusNow("APPROVED",true);return;}
    if(page==="review"){chooseReviewStatusNow("ALL",true);return;}
    if(page==="jobs")goJobList();
    setActiveTab(page);
  });
  const text=(it:string,en:string)=>language==="it"?it:en;
  type StudioRow = PublicationTarget & { title:string; fieldTitle:string; sourceLocale:string; source:string; value:string; proposal?:string|null;
    date?:string|null; themeId?:string; version:string; note?:string|null; approvedAt?:string|null;
    audit?:string; historical?:boolean; claim?:boolean; actor:Actor; approval:Actor|null; publication:Actor|null };
  const publicationRows: StudioRow[] = workspacePage==="publish" ? [
    ...themeReviewEntries.map(({draft,field}):StudioRow=>({
      id:themeKey(draft.id,field.key),kind:"THEME",workId:draft.id,field:field.key,resourceId:draft.resourceGid,
      locale:draft.targetLocale,sourceLocale:draft.sourceLocale??"it",revision:field.reviewRevision??null,
      title:themeResourceName(draft.resourceGid,language==="it"),fieldTitle:themeFieldPresentation({key:field.key,type:field.contentType??"",sourceLocale:"it",digest:field.digest,status:"MISSING",reason:null,sourcePreview:(field.sourceValue??"").slice(0,800),translatedPreview:null,sourceTruncated:(field.sourceValue??"").length>800,translatedTruncated:false,assigned:true,blocked:false},language==="it").title,
      actor:themeFieldOrigin(field),approval:field.reviewedAt?"MANUAL":null,publication:field.publishedAt?"UNKNOWN":null,themeId:draft.themeId,status:field.itemStatus??"PENDING",source:field.sourceValue??"",value:field.translatedValue??"",
      version:JSON.stringify([field.reviewRevision??null,field.digest,field.translatedValue??""]),
      date:field.publishedAt??field.reviewedAt,approvedAt:field.reviewedAt,note:field.reviewNote,
      blocked:field.itemStatus==="APPROVED"&&(["PUBLISHING","TRANSLATING"].includes(draft.status)||field.validationPassed!==true),claim:!!field.publicationClaim,
      audit:draft.status==="PUBLISHING"?text("Pubblicazione tema da riconciliare","Theme publication needs reconciliation"):undefined,
    })),
    ...standardReviewEntries.map(({job,item}):StudioRow=>({
      id:standardKey(item.id),kind:"STANDARD",workId:job.id,field:item.field?.key??"",resourceId:item.field?.resource?.shopifyResourceId??"",
      locale:job.targetLocale,sourceLocale:job.sourceLocale,title:reviewResourceTitle(item,language),fieldTitle:reviewFieldTitle(item.field?.key,language),
      actor:jobCreationOrigin(job.origin,job.automationKey) as Actor,approval:approvalActor(item),publication:publicationActor(item),status:item.status,source:item.sourceValue,value:item.approvedValue??"",proposal:item.translatedValue,
      version:JSON.stringify([item.id,item.approvedAt??null,item.approvedValue??""]),date:item.publishedAt??item.approvedAt,approvedAt:item.approvedAt,
      note:item.humanReviewNote,blocked:item.status==="APPROVED"&&(item.validationPassed===false||item.publicationDecision?.decision==="IN_PROGRESS"),
      audit:["FAILED","IN_PROGRESS"].includes(item.publicationDecision?.decision??"")?publicationReasonLabel(item.publicationDecision?.reason??"",language):undefined,
    })),
  ] : [];
  const pubCheck=(row:StudioRow)=>publicationChecks[row.id]?.version===row.version?publicationChecks[row.id]:undefined;
  const setPubCheck=(row:StudioRow,check:PublicationCheck)=>setPublicationChecks(old=>({...old,[row.id]:{...check,checkedAt:check.checkedAt??new Date().toISOString(),version:row.version}}));
  const pubPicked=publicationRows.filter(row=>publicationSelected.includes(row.id)&&batchEligible(row,pubCheck(row)));
  const pubEligible=publicationRows.filter(row=>batchEligible(row,pubCheck(row)));
  const pubDetail=reviewReady?publicationRows.find(row=>row.id===reviewSelection):undefined;
  const pubLabel=(row:StudioRow)=>{
    if(row.status==="OBSOLETE")return text("Archiviata · campo obsoleto","Archived · obsolete field");
    const check=pubCheck(row);
    if(check?.state==="VERIFIED")return text("Verificata su Shopify","Verified on Shopify");
    if(check?.state==="READY")return text("Controllo superato","Preflight passed");
    if(check?.state==="UNCERTAIN")return text("Esito da verificare","Outcome uncertain");
    if(check?.state==="ATTENTION"||row.audit||row.blocked)return text("Richiede attenzione","Needs attention");
    return row.status==="PUBLISHED"?text("Pubblicata · storico ACA","Published · ACA history"):text("Approvata · da controllare","Approved · check required");
  };
  const pubBadge=(row:StudioRow)=><span className="aca-pz-badge" data-state={pubCheck(row)?.state??(row.audit||row.blocked?"ATTENTION":"RECORDED")}>{pubLabel(row)}</span>;
  const pubApi=async(row:StudioRow,intent:"preflight"|"publish"|"verify"|"reconcile",snapshot?:string)=>{
    const body=JSON.stringify(row.kind==="THEME"?{intent:intent==="preflight"?"publication-preflight":intent==="verify"?"verify-published":"publish-approved",
      draftId:row.workId,key:row.field,revision:row.revision??null,snapshot,expectedValue:row.value,expectedSourceValue:row.source,confirm:intent==="publish"||intent==="reconcile",verifyOnly:intent==="reconcile"}:
      {intent,snapshot,expectedValue:row.value,expectedSourceValue:row.source,confirm:intent==="publish"||intent==="reconcile"});
    if(row.kind==="THEME")return apiCall("/api/shopify/theme-drafts",{method:"POST",body},false);
    const itemId=JSON.parse(row.id)[1] as string;
    const url=`/api/shopify/translation-jobs/${encodeURIComponent(row.workId)}/items/${encodeURIComponent(itemId)}`;
    return intent==="verify"?apiCall(url+"/verify",{},false):apiCall(url+"/publish",{method:"POST",body},false);
  };
  const pubReason=(error:unknown)=>{
    const data=(error as {responseData?:{code?:string;message?:string}})?.responseData;
    const messages:Record<string,string>={FIELD_MISSING:text("La chiave del campo non esiste più su Shopify. Usa Recupero campo tema per verificarla, ricollegarla o archiviarla.","The field key no longer exists on Shopify. Use Theme field recovery to verify, relink or archive it."),GLOSSARY_VALIDATION_CHANGED:text("Glossario o validazione aggiornati. Riapri in revisione e verifica il testo; non serve una scansione globale.","Glossary or validation updated. Reopen for review; no full scan required."),
      SOURCE_DIGEST_REFRESH_REQUIRED:text("Il testo sorgente è invariato, ma Shopify ha aggiornato il digest. Riapri in revisione per una verifica mirata.","Source text is unchanged, but Shopify updated its digest. Reopen for a targeted verification."),SOURCE_DIGEST_MISMATCH:text("Originale Shopify diverso: riapri in revisione per aggiornare solo il campo e verificare la traduzione.","Shopify source differs: reopen for a targeted source refresh and review."),
      SOURCE_CHANGED:text("Originale Shopify diverso: riapri in revisione per aggiornare solo il campo e verificare la traduzione.","Shopify source differs: reopen for a targeted source refresh and review."),
      STALE_SOURCE:text("Originale Shopify diverso: riapri in revisione per aggiornare solo il campo e verificare la traduzione.","Shopify source differs: reopen for a targeted source refresh and review."),
      EXISTING_TRANSLATION:text("Shopify contiene una traduzione diversa. Nessuna sovrascrittura.","Shopify has a different translation. No overwrite."),
      PREFLIGHT_CHANGED:text("Versione o testo online cambiato: ripeti il controllo.","Version or live text changed: repeat preflight."),
      READBACK_FAILED:text("Rilettura non confermata: verifica prima di qualsiasi nuovo invio.","Read-back not confirmed: verify before any new write.")};
    return messages[data?.code??""]??(error instanceof Error?error.message:text("Controllo non disponibile","Check unavailable"));
  };
  const verifyPub=async(row:StudioRow)=>{
    try{
      const data=await pubApi(row,"verify"),v=data?.verification;
      if(!v||!["VERIFIED","MISMATCH","VERIFICATION_FAILED"].includes(v.status))throw new Error(text("Risposta di verifica non valida","Invalid verification response"));
      setPubCheck(row,{state:v.status==="VERIFIED"?"VERIFIED":"ATTENTION",reason:v.reason,verifiedAt:v.verifiedAt,actualValue:v.actualValue});
      return v.status==="VERIFIED";
    }catch(error){setPubCheck(row,{state:"ATTENTION",reason:pubReason(error)});return false;}
  };
  const checkPublications=(rows:StudioRow[])=>{
    if(!reviewReady||busyAction||!rows.length||rows.length>PUBLICATION_BATCH_LIMIT)return;
    if(rows.some(row=>row.status==="APPROVED"&&(!batchEligible(row,pubCheck(row))))||!validPublicationBatch(rows)){
      setReviewActionError(text("Seleziona versioni idonee con destinazioni distinte (massimo 10).","Select eligible versions with distinct destinations (max 10)."));return;
    }
    void runReviewAction("publication-preflight",async()=>{
      let passed=0;
      try{
        for(let i=0;i<rows.length;i++){
          const row=rows[i];setPublicationProgress(text(`Controllo ${i+1}/${rows.length}…`,`Checking ${i+1}/${rows.length}…`));
          if(row.status==="PUBLISHED"){if(await verifyPub(row))passed++;continue;}
          try{
            const checked=await pubApi(row,"preflight");
            if(checked?.ready!==true||typeof checked.snapshot!=="string")throw new Error(text("Controllo non valido","Invalid preflight"));
            setPubCheck(row,{state:"READY",snapshot:checked.snapshot,verifiedAt:checked.checkedAt,actualValue:checked.actualValue});passed++;
          }catch(error){setPubCheck(row,{state:"ATTENTION",reason:pubReason(error)});}
        }
        setReviewFeedback(text(`${passed}/${rows.length} controlli superati. Nessuna scrittura su Shopify.`,`${passed}/${rows.length} checks passed. No Shopify writes.`));
      }finally{setPublicationProgress("");}
    });
  };
  const sendPublications=(rows:StudioRow[])=>{
    if(!reviewReady||busyAction||!validPublicationBatch(rows)||rows.some(r=>!batchEligible(r,pubCheck(r))||pubCheck(r)?.state!=="READY"||!pubCheck(r)?.snapshot))return;
    const frozen=rows.map(row=>({row,snapshot:pubCheck(row)!.snapshot!}));
    setReviewConfirmation({
      title:text("Conferma pubblicazione su Shopify","Confirm publication to Shopify"),
      text:text(`Pubblicare ${rows.length} campi approvati?\n`,`Publish ${rows.length} approved fields?\n`)+
        rows.map(r=>`${r.title} · ${r.fieldTitle} · ${r.locale.toUpperCase()}${r.themeId?` · theme ${r.themeId}`:""}`).join("\n")+
        text("\nOgni campo viene ricontrollato e verificato. Al primo errore l'invio si ferma; i campi già pubblicati non vengono annullati.","\nEach field is rechecked and verified. Sending stops at the first failure; already published fields are not rolled back."),
      action:text("Conferma e pubblica","Confirm and publish"),
      confirm:()=>runReviewAction("publication-studio-publish",async()=>{
        let done=0;let failure="";
        try{
          for(const {row,snapshot} of frozen){
            setPublicationProgress(text(`Pubblicazione ${done+1}/${frozen.length}…`,`Publishing ${done+1}/${frozen.length}…`));
            try{
              const result=await pubApi(row,"publish",snapshot);
              const v=result?.verification;
              if(v?.status!=="VERIFIED"||!(row.kind==="STANDARD"?result.published===true:result.status==="PUBLISHED"&&result.verified===true))throw new Error(text("Esito non verificato","Unverified outcome"));
              setPubCheck(row,{state:"VERIFIED",verifiedAt:v.verifiedAt,actualValue:v.actualValue});done++;
            }catch(error){
              failure=pubReason(error);
              const code=(error as {responseData?:{code?:string}})?.responseData?.code;
              const blockedBeforeWrite=["PREFLIGHT_CHANGED","EXISTING_TRANSLATION","SOURCE_CHANGED","SOURCE_DIGEST_REFRESH_REQUIRED","GLOSSARY_VALIDATION_CHANGED","SOURCE_DIGEST_MISMATCH","STALE_SOURCE","REVISION_TARGET_CHANGED","NOT_APPROVED","APPROVAL_CHANGED","TARGET_UNAVAILABLE","RESOURCE_CHANGED","THEME_MISMATCH","FIELD_MISSING"].includes(code??"");
              setPubCheck(row,{state:blockedBeforeWrite?"ATTENTION":"UNCERTAIN",reason:failure});break;
            }
          }
        }finally{
          setPublicationProgress("");setPublicationSelected([]);setReviewDetailOpen(false);
          refreshReview();void loadJobs();
        }
        setReviewFeedback(text(`${done}/${rows.length} pubblicate e verificate.`,`${done}/${rows.length} published and verified.`));
        if(failure)setReviewActionError(text("Invio interrotto. Nessun tentativo automatico sui campi successivi. ","Sending stopped. No automatic attempt on remaining fields. ")+failure);
      }),
    });
  };
  const reconcilePub=(row:StudioRow)=>{
    if(!reviewReady||busyAction||row.status!=="APPROVED"||(!row.claim&&pubCheck(row)?.state!=="UNCERTAIN"))return;
    setReviewConfirmation({title:text("Verifica e riconcilia","Verify and reconcile"),
      text:text("Rilegge Shopify e registra il risultato in ACA solo se il valore approvato coincide esattamente. Nessuna nuova scrittura su Shopify.","Reads Shopify and records the result in ACA only if the approved value matches exactly. No new Shopify write."),
      action:text("Verifica e riconcilia","Verify and reconcile"),confirm:()=>runReviewAction("publication-reconcile",async()=>{
        try{
          const result=await pubApi(row,"reconcile");
          if(result?.verification?.status!=="VERIFIED")throw new Error(text("Valore non confermato","Value not confirmed"));
          setPubCheck(row,{state:"VERIFIED",verifiedAt:result.verification.verifiedAt,actualValue:result.verification.actualValue});
          setReviewFeedback(text("Pubblicazione riconciliata e verificata.","Publication reconciled and verified."));
          setReviewDetailOpen(false);
        }catch(error){setPubCheck(row,{state:"UNCERTAIN",reason:pubReason(error)});setReviewActionError(pubReason(error));}
        finally{refreshReview();void loadJobs();}
      })});
  };
  const contextualActions:ContextAction[]=[];
  const contextAction=(id:string,label:string,active:boolean,onClick:()=>void,disabled=false)=>{
    contextualActions.push({id,label,active,onClick,disabled:navigationLocked||disabled});
  };
  if(workspacePage==="scanner"){
    contextAction("store",text("Contenuti negozio","Store content"),scannerMode==="STORE",()=>setScannerMode("STORE"));
    contextAction("theme",text("Temi Shopify","Shopify themes"),scannerMode==="THEME",()=>setScannerMode("THEME"));
  }else if(workspacePage==="jobs"){
    const jobContext=changeJobContext;
    contextAction("current",text("Correnti","Current"),archiveFilter==="CURRENT"&&!["ACTIVE","DONE"].includes(jobStatusFilter),()=>jobContext("ALL","CURRENT"),!workspaceReady);
    contextAction("active",text("In corso","In progress"),archiveFilter==="CURRENT"&&jobStatusFilter==="ACTIVE",()=>jobContext("ACTIVE","CURRENT"),!workspaceReady);
    contextAction("done",text("Conclusi","Closed"),archiveFilter==="CURRENT"&&jobStatusFilter==="DONE",()=>jobContext("DONE","CURRENT"),!workspaceReady);
    contextAction("archive",text("Archivio","Archive"),archiveFilter==="ARCHIVED",()=>jobContext("ALL","ARCHIVED"),!workspaceReady);
    contextAction("all",text("Tutto lo storico","All history"),archiveFilter==="ALL",()=>jobContext("ALL","ALL"),!workspaceReady);
  }else if(workspacePage==="review"){
    contextAction("queue",text("Da revisionare","To review"),reviewStatus==="ALL"||reviewStatus==="VALIDATED",()=>chooseReviewStatus("ALL"));
    contextAction("attention",text("Richiede attenzione","Needs attention"),["NEEDS_REVIEW","FAILED","VALIDATION_FAILED"].includes(reviewStatus),()=>chooseReviewStatus("NEEDS_REVIEW"));
    contextAction("rejected",text("Scartate","Discarded"),reviewStatus==="REJECTED",()=>chooseReviewStatus("REJECTED"));
  }else if(workspacePage==="publish"){
    contextAction("approved",text("Da pubblicare","Ready to publish"),reviewStatus==="APPROVED",()=>chooseReviewStatus("APPROVED"));
    contextAction("published",text("Pubblicate","Published"),reviewStatus==="PUBLISHED",()=>chooseReviewStatus("PUBLISHED"));
    contextAction("publication-attention",text("Richiede attenzione","Needs attention"),reviewStatus==="PUBLICATION_ATTENTION",()=>chooseReviewStatus("PUBLICATION_ATTENTION"));
    contextAction("publication-obsolete",text("Campi obsoleti","Obsolete fields"),reviewStatus==="OBSOLETE",()=>chooseReviewStatus("OBSOLETE"));
  }else if(workspacePage==="glossary"){
    contextAction("rules",text("Regole","Rules"),glossaryView==="rules",()=>setGlossaryView("rules"));
    contextAction("test",text("Test traduzione","Translation test"),glossaryView==="test",()=>setGlossaryView("test"));
    contextAction("keywords",text("Ricerca keyword","Keyword research"),glossaryView==="keywords",()=>setGlossaryView("keywords"));
  }else if(workspacePage==="automations"){
    for(const [id,it,en] of [["overview","Panoramica","Overview"],["rules","Regole","Rules"],["schedule","Pianificazione","Scheduling"],["events","Storico","History"]] as const){
      contextAction(id,text(it,en),automationView===id,()=>{setAutomationView(id);},automationBusy);
    }
  }else if(workspacePage==="markets"){
    contextAction("markets",text("Mercati","Markets"),marketView==="markets",()=>setMarketView("markets"));
    contextAction("languages",text("Lingue","Languages"),marketView==="languages",()=>setMarketView("languages"));
  }else if(workspacePage==="usage"){
    contextAction("usage",text("Consumi","Usage"),activeTab==="usage",()=>setActiveTab("usage"));
    contextAction("budget","Budget",activeTab==="budget",()=>setActiveTab("budget"));
  }else if(workspacePage==="settings"){
    contextAction("settings",text("Generali e provider","General & providers"),activeTab==="settings"&&settingsView==="general",()=>{setSettingsView("general");setActiveTab("settings");});
    contextAction("theme-diagnostics",text("Diagnostica sviluppatore","Developer diagnostics"),activeTab==="settings"&&settingsView==="theme-diagnostics",()=>{setSettingsView("theme-diagnostics");setActiveTab("settings");});
    contextAction("ai-core","ACA AI Core",activeTab==="ai-core",()=>setActiveTab("ai-core"));
  }

  return (
    <UiLanguageContext.Provider value={language}>
    <ContentPreviewProvider key={shop} read={apiCall}>
    <div className="aca-app-shell aca-workspace-shell" lang={language}>
      <style>{responsiveCss}</style><style>{`
.aca-13c1-tabs{display:flex;flex-wrap:wrap;gap:8px;padding:12px;background:white;border:1px solid #d7d9d4;border-radius:12px;margin-bottom:12px}
.aca-13c1-settings-stack:not([hidden]){display:grid;gap:12px}
.aca-13c1-provider-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px}
.aca-13c1-provider{border:1px solid #d7d9d4;border-radius:12px;padding:16px;background:white;min-width:0}
.aca-13c1-provider:has(.aca-13c1-quota){grid-column:1/-1}
.aca-13c1-quota{display:grid;gap:8px}.aca-13c1-meter{height:10px;background:#eeeee3;border-radius:20px;overflow:hidden}.aca-13c1-meter span{display:block;height:100%;border-radius:20px}
.aca-13c1-switch{display:flex;align-items:center;justify-content:space-between;gap:20px;margin-top:12px;padding:14px;border:1px solid #d7d9d4;border-radius:10px}
.aca-13c1-switch small{display:block;color:#637087;margin-top:5px}.aca-13c1-switch input{width:20px;height:20px;accent-color:#153c91}
.aca-13c1-ai .aca-13c1-suggestion{border:1px solid #cad7f1;border-radius:10px;padding:14px;background:#eff3fc;margin-top:12px;color:#153c91}
.aca-13c1-ai .aca-review-suggestion button{margin-top:8px}.aca-13c1-ai .aca-ts-head{gap:12px}
.aca-13c1-ai.aca-13c2-review{display:grid;gap:14px;padding:18px;border:1px solid #d7d9d4;background:#fff;border-radius:12px}
.aca-13c2-review .aca-ts-head{display:flex;justify-content:space-between;flex-wrap:wrap;gap:12px;align-items:flex-start;margin:0;padding:0 0 12px;border-bottom:1px solid #e6e7e1}
.aca-13c2-review .aca-ts-head h3{margin:0 0 5px;color:#153c91;font-size:17px}
.aca-13c2-review .aca-ts-head p,.aca-13c2-review p{margin:0;line-height:1.55}
.aca-13c2-overview{display:grid;grid-template-columns:minmax(155px,220px) minmax(0,1fr);gap:12px}
.aca-13c2-score,.aca-13c2-meta{border:1px solid #d7d9d4;background:#f8f8f2;border-radius:10px;padding:13px;display:grid;gap:8px;min-width:0}
.aca-13c2-score strong{font-size:27px;color:#153c91;font-variant-numeric:tabular-nums;line-height:1}
.aca-13c2-score strong small{font-size:13px;font-weight:500;color:#637087}
.aca-13c2-meta{background:#fff;align-content:center}.aca-13c2-meta small{color:#637087;overflow-wrap:anywhere}
.aca-13c2-score progress,.aca-13c2-batch progress{width:100%;height:8px;accent-color:#25a789}
.aca-13c2-issues{display:grid;gap:8px;min-width:0}
.aca-13c2-issue{display:grid;gap:7px;padding:12px;border:1px solid #f1d9b8;border-left:3px solid #f29942;border-radius:9px;background:#fff8ee;overflow-wrap:anywhere}
.aca-13c2-issue[data-severity="ERROR"]{border-color:#e6b7b7;border-left-color:#b84536;background:#fff3f3}
.aca-13c2-issue[data-severity="INFO"]{border-color:#cfdbeb;border-left-color:#153c91;background:#f3f6fc}
.aca-13c2-issue-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:13px}
.aca-13c2-issue p{font-size:13px;color:#24364a}
.aca-13c2-context{border:1px solid #d7d9d4;border-radius:9px;padding:10px 12px;color:#153c91}
.aca-13c2-context summary{font-weight:700;cursor:pointer}
.aca-13c2-context>div{margin-top:10px;color:#24364a}
.aca-13c2-review .aca-13c1-suggestion{margin:0;gap:10px}
.aca-13c2-review .aca-review-preview{min-height:44px}
.aca-13c2-review .aca-review-suggestion button{margin:0}
.aca-13c2-settings-optins{display:grid;gap:12px;margin-top:18px;padding-top:16px;border-top:1px solid #d7d9d4}
.aca-13c2-settings-optins .aca-13c1-switch{margin:0}
.aca-13c2-batch{display:grid;gap:10px;background:#eff3fc;border:1px solid #cad7f1;border-radius:10px;padding:14px;margin:12px 0;color:#153c91}
.aca-13c2-batch-head{display:flex;align-items:center;justify-content:space-between;gap:10px}
.aca-13c2-batch p{margin:0;font-size:13px}
.aca-review-studio .aca-ry-compare .aca-review-preview{min-height:64px}
@media(max-width:640px){.aca-13c2-overview{grid-template-columns:1fr}.aca-13c2-review{padding:12px}}

`}</style>

      <div className="aca-app-topline">
        <span style={{ background: ACA.blue }} />
        <span style={{ background: ACA.orange }} />
        <span style={{ background: ACA.green }} />
      </div>

      <header className="aca-header">
        <div className="aca-brand-block">
          <div className="aca-logo-wrap">
            <img
              src="/aca-logo-horizontal.png"
              alt="Amalfi Coast Artistry"
              className="aca-logo"
            />
          </div>
          <div>
            <div className="aca-eyebrow">ACA Locale</div>
            <h1 className="aca-title"><UiText value="Translation Operations" /></h1>
            <p className="aca-subtitle">
              <UiText value="Translation workflow, quality review and Shopify publication in one operational workspace." />
            </p>
          </div>
        </div>

        <div className="aca-header-tools">
          <label className="aca-language-picker">
            <span>{language === "it" ? "Lingua interfaccia" : "Interface language"}</span>
            <select aria-label={language === "it" ? "Lingua interfaccia" : "Interface language"} value={language} onChange={(event) => changeUiLanguage(event.target.value as UiLanguage)}>
              <option value="it">🇮🇹 Italiano</option>
              <option value="en">🇬🇧 English</option>
            </select>
          </label>
        <div className="aca-header-stats">
          <HeaderStat label={uiTranslate("Jobs", language)} value={dashboardStats.totalJobs} color={ACA.blue} />
          <HeaderStat label={uiTranslate("Active", language)} value={dashboardStats.activeJobs} color={ACA.orange} />
          <HeaderStat label={uiTranslate("Review", language)} value={dashboardStats.reviewItems} color={ACA.green} />
          <HeaderStat label={uiTranslate("Published", language)} value={dashboardStats.publishedItems} color={ACA.blue} />
        </div>
        </div>
      </header>

      <div className="aca-workspace-frame">
        <WorkspaceNavigation page={workspacePage} language={language} pending={(reviewPendingCount ?? reviewQueue.length) + themeDrafts.reduce((sum, draft) => sum + draft.selectedFields.filter(field => field.itemStatus === "NEEDS_REVIEW").length, 0)} disabled={navigationLocked} onNavigate={navigateWorkspace}/>
        <div className="aca-workspace-body">
          {activeTab!=="seo"&&<WorkspaceHeading page={workspacePage} language={language} actions={contextualActions}>
            {activeTab==="automations"&&<button type="button" className="aca-btn" disabled={automationMonitorLoading||automationBusy} onClick={async()=>{if(await askProjectConfirmation(text("Aggiorna dati","Refresh data"),text("Le modifiche non salvate saranno perse.","Unsaved changes will be lost."),text("Ricarica","Reload"))){void loadAutomationMonitor();void loadAutomationPolicy();}}}>{text("Aggiorna dati","Refresh data")}</button>}
            {activeTab==="markets"&&<MarketActions language={language} loading={marketsLoading} syncing={busyAction==="sync-shopify"} disabled={Boolean(busyAction)} refresh={()=>void loadMarketSnapshot()} sync={()=>void syncShopifyConfiguration()}/>}
            {activeTab==="review"&&editorDirty&&<span className="aca-muted-small" role="status">{text("Modifiche non salvate: puoi navigare confermando l’uscita.","Unsaved changes: you can navigate by confirming exit.")}</span>}
          </WorkspaceHeading>}
      <main className="aca-main">
        {projectConfirmation?<ReviewConfirmDialog confirmation={projectConfirmation} language={language} onCancel={()=>closeProjectConfirmation(false)} onConfirm={()=>void projectConfirmation.confirm()}/>:null}
        {activeTab === "overview" ? (
          <OverviewTab
            jobs={jobs}
            reviewQueue={reviewQueue}
            themeDrafts={themeDrafts}
            totalReviewCount={(reviewPendingCount ?? reviewQueue.length) + themeDrafts.reduce((sum, draft) => sum + draft.selectedFields.filter(field => field.itemStatus === "NEEDS_REVIEW").length, 0)}
            publishedCount={dashboardStats.publishedItems + themeDrafts.reduce((sum, draft) => sum + draft.selectedFields.filter(field => field.itemStatus === "PUBLISHED").length, 0)}
            usageSummary={usageSummary}
            loadingUsage={loadingUsage}
            usageError={usageError}
            formatUsd={formatUsd}
            formatDateTime={formatDateTime}
            statusBadge={statusBadge}
            onGoToJobs={() => {goJobList();setActiveTab("jobs");}}
            onGoToReview={() => { resetReviewFilters(); setReviewOrigin("ALL"); setReviewStatus("ALL"); setActiveTab("review"); }}
            onGoToPublish={() => { resetReviewFilters(); setReviewStatus("APPROVED"); setReviewOrigin("ALL"); setActiveTab("review"); }}
            onSelectTheme={(draftId) => openThemeReview(draftId)}
            onGoToScanner={() => setActiveTab("scanner")}
            onSelectJob={(jobId) => {
              setArchiveFilter("ALL"); jobListExternalRef.current=true;setJobSearch(jobId);setJobLocaleFilter("ALL");setJobCreationOriginFilter("ALL"); setJobStatusFilter("ALL"); setJobOriginFilter("ALL"); setJobsPage(1); setSelectedThemeDraftId(null);
              setSelectedJobId(jobId);
              void loadJobDetail(jobId).catch(()=>{});
              setActiveTab("jobs");
            }}
            onSelectReview={(jobId, itemId) => openStandardReview(jobId,itemId)}
          />
        ) : null}

        <div id="aca-theme-tool-translations" className="aca-ts-tool-pane" hidden={activeTab!=="scanner"||scannerMode!=="THEME"}><ThemeTranslationStudio key={shop} active={activeTab==="scanner"&&scannerMode==="THEME"} language={language} themes={shopifyThemes?.themes??[]} locales={scannerLocales??[]} read={apiCall}
          inventoryBusy={shopifyThemesLoading||scannerLocalesLoading} inventoryError={shopifyThemesError??scannerLocalesError??(shopifyThemes?.access==="SCOPE_REQUIRED"?(language==="it"?"Autorizza read_themes su Shopify.":"Authorize read_themes in Shopify."):null)}
          onReload={()=>{void loadShopifyThemeInventory();void loadScannerLocales();}}
          onOpenDraft={(id,key)=>openThemeWork(id,key)}/></div>
        {activeTab === "scanner" && scannerMode==="STORE" ? (
          <section className="aca-store-content-studio">
            <div className={"aca-sc-config"+(targetedProductScan?" aca-13d2-targeted-scan aca-13d21-unified-scan":"")}>
              <header className="aca-sc-config-heading"><h2>{language==="it"?"Scansiona i contenuti Shopify":"Scan Shopify content"}</h2><small>{language==="it"?"Seleziona cosa vuoi controllare e in quale lingua.":"Choose what to check and in which language."}</small></header>
              {!scanSnapshotReady&&<ScanLoading it={language==="it"} title={language==="it"?"Caricamento ultima scansione…":"Loading latest scan…"} detail={language==="it"?"Recupero dei risultati salvati.":"Retrieving saved results."}/>}
              {scanSnapshotError&&<div className="aca-sc-notice warning">{language==="it"?"Storico scansioni non disponibile o non salvato. Puoi continuare con una scansione manuale.":"Scan history unavailable or not saved. You can continue with a manual scan."}</div>}
              <div className="aca-sc-config-grid">
                <Field label={uiTranslate("Target locale", language)}>
                  <select aria-label={uiTranslate("Target locale",language)} value={scannerLocale}
                    disabled={!scanSnapshotReady||!!busyAction||scannerLocalesLoading||!scannerLocales?.some(item=>!item.primary)}
                    onChange={event=>{setScannerLocale(event.target.value);setScannerResult(null);setStoreScanError(null);scanPinnedRef.current=true;}} style={inputStyle}>
                    {!scannerLocales?.some(item=>!item.primary&&item.locale===scannerLocale)&&<option value={scannerLocale} disabled>{scannerLocalesLoading?(language==="it"?"Caricamento lingue…":"Loading languages…"):(language==="it"?"Seleziona lingua":"Select language")}</option>}
                    {scannerLocales?.filter(item=>!item.primary).map(item=><option key={item.locale} value={item.locale}>{item.name||item.locale} ({item.locale}) — {item.published?(language==="it"?"Pubblicata":"Published"):(language==="it"?"Non pubblicata":"Not published")}</option>)}
                  </select>
                </Field>
                <Field label={language==="it"?"Tipo contenuto Shopify":"Shopify content type"}>
                  <select value={scannerResourceType} disabled={!scanSnapshotReady||!!busyAction} style={inputStyle}
                    onChange={event=>{const next=event.target.value;setScannerResult(null);setStoreScanError(null);setScannerProductId("");setScannerResourceType(next);setTargetedProductScan(targetedProductScan||next==="PRODUCT"||!standardResourceTypes.includes(next));scanPinnedRef.current=true;}}>
                    {[...standardResourceTypes,"METAOBJECT","METAFIELD","MEDIA_IMAGE"].map(value=><option key={value} value={value}>{scannerContentLabel(value,language)}</option>)}
                  </select>
                </Field>
              </div>
              {scannerLocalesError||(!scannerLocalesLoading&&!scannerLocales?.some(item=>!item.primary))?<div className="aca-sc-notice warning">
                <span>{scannerLocalesError??(language==="it"?"Nessuna lingua di destinazione disponibile.":"No target language available.")}</span>
                <button type="button" className="aca-btn" disabled={!scanSnapshotReady||scannerLocalesLoading||!!busyAction} onClick={()=>void loadScannerLocales()}>{language==="it"?"Ricarica lingue":"Reload languages"}</button>
              </div>:null}
              <div className="aca-sc-scope" role="group" aria-label={text("Ambito della scansione","Scan scope")}>
                <strong>{text("Quali contenuti vuoi analizzare?","Which content do you want to scan?")}</strong>
                {standardResourceTypes.includes(scannerResourceType)&&<label><input type="radio" name="store-scan-scope" checked={!targetedProductScan} disabled={!scanSnapshotReady||!!busyAction} onChange={()=>{setScannerResult(null);setStoreScanError(null);setTargetedProductScan(false);scanPinnedRef.current=true;}}/><span className="aca-sc-scope-copy"><b>{text("Tutti i contenuti del tipo","All content of this type")}</b><small>{text("Controlla tutte le risorse del tipo selezionato.","Check all resources of the selected type.")}</small></span></label>}
                <label><input type="radio" name="store-scan-scope" checked={targetedProductScan} disabled={!scanSnapshotReady||!!busyAction} onChange={()=>{setScannerResult(null);setStoreScanError(null);setTargetedProductScan(true);scanPinnedRef.current=true;}}/><span className="aca-sc-scope-copy"><b>{text("Una sola risorsa","One resource")}</b><small>{text("Limita la scansione a un identificativo Shopify.","Restrict scanning to one Shopify identifier.")}</small></span></label>
              </div>
              {targetedProductScan&&<div className="aca-sc-product-id">
                <Field label={scannerResourceType==="PRODUCT"?uiTranslate("Shopify Product ID, GID or Admin product URL",language):text("ID o GID risorsa Shopify","Shopify resource ID or GID")}><input value={scannerProductId} disabled={!scanSnapshotReady||!!busyAction}
                  onChange={event=>{setScannerResult(null);setStoreScanError(null);setScannerProductId(event.target.value);scanPinnedRef.current=true;}} placeholder={scannerResourceType==="PRODUCT"?"https://admin.shopify.com/store/your-store/products/123456789":"123456789"} style={inputStyle}/></Field>
                <small>{text("Solo questa risorsa. I contenuti collegati non sono inclusi automaticamente.","Only this resource. Related content is not included automatically.")}</small>
              </div>}
              <div className="aca-sc-submit">
                <small>{language==="it"?"La scansione aggiorna lo stato dei contenuti. Non crea lavori né pubblica traduzioni.":"Scanning updates content statuses. It does not create jobs or publish translations."}</small>
                <ActionButton label={language==="it"?(busyAction==="scan-store"?"Scansione in corso":targetedProductScan?"Scansiona risorsa":"Scansiona negozio"):(busyAction==="scan-store"?"Scanning":targetedProductScan?"Scan resource":"Scan store")} actionKey="scan-store" busyAction={busyAction}
                  disabled={!scanSnapshotReady||scannerLocalesLoading||!scannerLocales?.some(item=>!item.primary&&item.locale===scannerLocale)||(targetedProductScan&&!singleGid)||(!targetedProductScan&&!standardResourceTypes.includes(scannerResourceType))} onClick={()=>void scanStore()} primary/>
              </div>
              {storeScanError&&<div role="alert" className="aca-sc-notice warning">{storeScanError}</div>}
              {busyAction==="scan-store"&&<ScanLoading it={language==="it"} title={language==="it"?"Scansione negozio in corso…":"Scanning store…"} detail={language==="it"?"Lettura e aggiornamento dei contenuti Shopify.":"Reading and updating Shopify content."}/>}
            </div>
            {showingScan&&scannerResult?.summary&&<>
              {scannerResult.scannedAt&&<div className="aca-ts-note aca-scan-snapshot-note"><strong>{text("Ultima scansione","Latest scan")}: {formatDateTime(scannerResult.scannedAt)}</strong><p>{text("Risultati dell’ultima rilevazione. I lavori e le assegnazioni vengono riletti da ACA; per dati Shopify aggiornati esegui una nuova scansione.","Results of the last scan. Jobs and assignments are reloaded from ACA; run a new scan for current Shopify data.")}</p></div>}
              <StoreContentResults key={scanKey} it={language==="it"} scope={scanKey} state={scanAvailability} read={apiCall}
                busy={!!busyAction} openClaim={openPlannerClaim} openJob={openInspectorJob} create={createSelectedScanJob} prepare={prepareScannedJob} canCreate={canCreateScannerJob}/>
              <details className="aca-sc-tech"><summary>{language==="it"?"Dettagli scansione originale · inclusi URL":"Original scan details · includes URLs"}</summary>
                <div className="aca-stat-grid-4">
                  <MiniStat label={uiTranslate("Resources",language)} value={String(scannerResult.summary.resources??"—")}/>
                  <MiniStat label={uiTranslate("Fields",language)} value={String(scannerResult.summary.fields??"—")}/>
                  <MiniStat label={language==="it"?"Mancanti, inclusi URL":"Missing incl. URLs"} value={String(scannerResult.summary.missing??"—")}/>
                  <MiniStat label={uiTranslate("Outdated",language)} value={String(scannerResult.summary.outdated??"—")}/>
                </div>
              </details>
            </>}
          </section>
        ):null}

        {activeTab==="settings"&&settingsView==="theme-diagnostics"&&<section className="aca-ts-card aca-ts-developer-tools">
          <header className="aca-ts-head"><div><h2>{language==="it"?"Diagnostica sviluppatore":"Developer diagnostics"}</h2><p>{language==="it"?"Controlli Shopify in sola lettura, separati dal flusso di traduzione.":"Read-only Shopify checks, separate from the translation workflow."}</p></div><button type="button" className="aca-btn" onClick={()=>{setScannerMode("THEME");setActiveTab("scanner");}}>{language==="it"?"Torna alle traduzioni":"Back to translations"}</button></header>
          {scannerLocalesError&&<div className="aca-ts-note warning" role="alert">{scannerLocalesError} <button type="button" className="aca-btn" disabled={scannerLocalesLoading} onClick={()=>void loadScannerLocales()}>{language==="it"?"Ricarica lingue":"Reload languages"}</button></div>}
          <div className="aca-ts-tool-nav" role="group" aria-label={language==="it"?"Strumenti diagnostici":"Diagnostic tools"}>
            {([["files","Inventario file e audit","File inventory & audit"],["advanced","Esplorazione globale","Global explorer"]] as const).map(([view,itLabel,enLabel])=>
              <button type="button" className="aca-btn" key={view} aria-pressed={themeDiagnosticView===view} aria-controls={"aca-theme-tool-"+view} onClick={()=>setThemeDiagnosticView(view)}>{language==="it"?itLabel:enLabel}</button>)}
          </div>
        </section>}
        {activeTab==="settings"&&settingsView==="theme-diagnostics"&&<section id="aca-theme-tool-files" className="aca-ts-card aca-ts-tool-pane aca-ts-file-tool" hidden={themeDiagnosticView!=="files"}>
          <header className="aca-ts-head"><div><h2>{language==="it"?"Inventario tecnico file del tema":"Technical theme file inventory"}</h2><p>{language==="it"?"Ispeziona il tema in sola lettura, senza creare traduzioni.":"Inspect theme files read-only, without creating translations."}</p></div></header>
          <div className="aca-form-grid-2" style={{marginTop:12}}>
            <Field label={language==="it"?"Tema Shopify":"Shopify theme"}>
              <select value={scannerSelectedThemeId} disabled={themeLiveScanLoading||themeTranslationAuditLoading||themeCoverageLoading||themeResourceLoading||!!busyAction} style={inputStyle}
                onChange={event=>{const id=event.target.value;setScannerEnvironment(id?"THEME":"SHOP");setScannerSelectedThemeId(id);setThemeLiveScan(null);setThemeLiveScanError(null);setThemeTranslationAudit(null);setThemeTranslationAuditError(null)}}>
                <option value="">{language==="it"?"Seleziona tema":"Select theme"}</option>
                {shopifyThemes?.access === "AVAILABLE" ? shopifyThemes.themes.map(theme=><option key={theme.id} value={theme.id}>{theme.name}</option>):null}
              </select>
            </Field>
            <Field label={language==="it"?"Lingua del controllo":"Audit language"}><select value={themeDiagnosticLocale} disabled={themeTranslationAuditLoading||themeCoverageLoading||themeResourceLoading||!!busyAction} style={inputStyle}
              onChange={event=>{setThemeDiagnosticLocale(event.target.value);setThemeTranslationAudit(null);setThemeTranslationAuditError(null);setThemeCoverage(null);setThemeResourceId(null);setThemeResourcePreview(null)}}>
              {scannerLocales?.filter(item=>!item.primary).map(item=><option key={item.locale} value={item.locale}>{item.name||item.locale}</option>)}
            </select></Field>
          </div>
          {shopifyThemesError||shopifyThemes?.access === "SCOPE_REQUIRED"?<InfoCallout tone="orange">{shopifyThemesError||"read_themes"} <button type="button" className="aca-btn" onClick={()=>void loadShopifyThemeInventory()}>{language==="it"?"Ricarica temi":"Reload themes"}</button></InfoCallout>:null}
          <ActionButton label={language==="it"?"Analizza tema Shopify":"Scan Shopify theme"} actionKey="scan-theme-files" busyAction={themeLiveScanLoading?"scan-theme-files":busyAction} disabled={!scannerSelectedThemeId||themeTranslationAuditLoading} onClick={scanSelectedTheme}/>
              {themeLiveScanLoading&&<ScanLoading it={language==="it"}/>}
              {scannerEnvironment === "THEME" && themeLiveScanError ? <InfoCallout tone="orange">{themeLiveScanError}</InfoCallout> : null}
              {scannerEnvironment === "THEME" && themeLiveScan ? (
                <div style={{ border: "1px solid #cfd7e5", borderRadius: 12, padding: 12, marginTop: 12, display: "grid", gap: 8 }}>
                  <strong>{language === "it" ? "Inventario live del tema selezionato" : "Live inventory of selected theme"}</strong>
                  <div style={{ fontSize: 12, color: ACA.textSoft }}>{themeLiveScan.theme.name} · {themeLiveScan.theme.role} · {themeLiveScan.totalFiles} {language === "it" ? "file rilevati" : "files found"}</div>
                  <div className="aca-stat-grid-4">
                    <MiniStat label="Template JSON" value={String(themeLiveScan.groups.templates)} />
                    <MiniStat label="Sezioni JSON" value={String(themeLiveScan.groups.sections)} />
                    <MiniStat label="Lingue" value={String(themeLiveScan.groups.locales)} />
                    <MiniStat label="Snippet Liquid" value={String(themeLiveScan.groups.snippets)} />
                  </div>
                  {themeLiveScan.truncated ? <InfoCallout tone="orange">{language === "it" ? "Inventario parziale: limite di paginazione raggiunto." : "Partial inventory: pagination limit reached."}</InfoCallout> : null}
                  <details>
                    <summary style={{ cursor: "pointer", fontWeight: 600 }}>{language === "it" ? "Visualizza file del tema" : "View theme files"}</summary>
                    <div style={{ maxHeight: 300, overflow: "auto", display: "grid", gap: 5, paddingTop: 8 }}>
                      {themeLiveScan.files.map(file => <div key={file.filename} style={{ fontSize: 12, overflowWrap: "anywhere" }}><code>{file.filename}</code></div>)}
                      {themeLiveScan.filesTruncated ? <div style={{ fontSize: 12 }}>{language === "it" ? "Mostrati soltanto i primi 120 file." : "Showing first 120 files only."}</div> : null}
                    </div>
                  </details>
                  <InfoCallout tone="blue">{language === "it" ? "Inventario dei file del tema, separato dall'analisi delle traduzioni qui sotto. Nessuna modifica al tema." : "Theme file inventory, separate from the translation audit below. No theme changes."}</InfoCallout>
                </div>
              ) : null}
              {scannerEnvironment === "THEME" && themeLiveScan ? (
                <div style={{ border: "1px solid #cfd7e5", borderRadius: 12, padding: 12, marginTop: 12, display: "grid", gap: 12 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                    <div>
                      <strong>{language === "it" ? "Traduzioni del tema selezionato" : "Selected theme translations"}</strong>
                      <div style={{ fontSize: 12, color: ACA.textSoft }}>{language === "it" ? "Campi del tema e risorse annidate, lingua " : "Theme fields and nested resources, locale "}{themeDiagnosticLocale}</div>
                    </div>
                    <ActionButton label={themeTranslationAuditLoading ? (language === "it" ? "Analisi in corso..." : "Auditing...") : (language === "it" ? "Analizza traduzioni" : "Audit translations")}
                      actionKey="theme-translation-audit" busyAction={themeTranslationAuditLoading ? "theme-translation-audit" : null}
                      onClick={() => auditSelectedThemeTranslations(false)} />
                  </div>
                  {themeTranslationAuditLoading&&<ScanLoading it={language==="it"}/>}
                  {themeTranslationAuditError ? <InfoCallout tone="orange">{themeTranslationAuditError}</InfoCallout> : null}
                  {themeTranslationAudit && themeTranslationAudit.themeId === scannerSelectedThemeId && themeTranslationAudit.locale === themeDiagnosticLocale.trim() ? (
                    <>
                      <div className="aca-stat-grid-4">
                        <MiniStat label={language === "it" ? "Campi letti" : "Fields read"} value={String(themeTranslationAudit.pageSummary.fields)} />
                        <MiniStat label={language === "it" ? "Tradotti" : "Translated"} value={String(themeTranslationAudit.pageSummary.translated)} />
                        <MiniStat label={language === "it" ? "Mancanti" : "Missing"} value={String(themeTranslationAudit.pageSummary.missing)} />
                        <MiniStat label={language === "it" ? "Obsoleti" : "Outdated"} value={String(themeTranslationAudit.pageSummary.outdated)} />
                      </div>
                      <div style={{ fontSize: 12, color: ACA.textSoft }}>
                        {language === "it" ? "Risorse lette:" : "Resources read:"} {themeTranslationAudit.resourceCount} · {language === "it" ? "Sorgenti vuote:" : "Empty sources:"} {themeTranslationAudit.pageSummary.emptySource} · URI: {themeTranslationAudit.pageSummary.uri}
                      </div>
                      {themeTranslationAudit.hasNextPage ? <InfoCallout tone="orange">{language === "it" ? "Risultati parziali: carica altre risorse per proseguire. I conteggi non rappresentano ancora l'intero tema." : "Partial results: load more resources to continue. Counts do not yet represent the whole theme."}</InfoCallout>
                        : <InfoCallout tone="blue">{language === "it" ? "Campi del tema e risorse direttamente annidate letti. Le categorie separate (template, sezioni e file lingua) non sono ancora incluse automaticamente nel totale." : "Theme fields and directly nested resources read. Separately listed templates, sections and locale content are not yet included automatically."}</InfoCallout>}
                      <div style={{ display: "grid", gap: 8, maxHeight: 420, overflowY: "auto" }}>
                        {themeTranslationAudit.resources.map(resource => (
                          <div key={resource.resourceId} style={{ border: "1px solid #e0e5ef", borderRadius: 9, padding: 10, display: "grid", gap: 6 }}>
                            <strong style={{ fontSize: 12, overflowWrap: "anywhere" }}>{resource.type}</strong>
                            <span style={{ fontSize: 11, color: ACA.textSoft, overflowWrap: "anywhere" }}>{resource.resourceId}</span>
                            <span style={{ fontSize: 12 }}>{language === "it" ? "Campi" : "Fields"}: {resource.counts.fields} · {language === "it" ? "Mancanti" : "Missing"}: {resource.counts.missing} · {language === "it" ? "Obsoleti" : "Outdated"}: {resource.counts.outdated}</span>
                            {resource.sample.length > 0 ? <details>
                              <summary style={{ cursor: "pointer", fontSize: 12, fontWeight: 600 }}>{language === "it" ? "Anteprima campi (priorità mancanti e obsoleti)" : "Fields preview (missing and outdated first)"}</summary>
                              <div style={{ display: "grid", gap: 6, paddingTop: 8 }}>
                                {resource.sample.map(field => <div key={field.key} style={{ borderTop: "1px solid #edf0f5", paddingTop: 6, fontSize: 12, overflowWrap: "anywhere" }}>
                                  <strong>{field.key}</strong> · {field.status}
                                  <div>{language === "it" ? "Originale" : "Source"}: {field.sourcePreview || "—"}</div>
                                  <div>{language === "it" ? "Traduzione" : "Translation"}: {field.translationPreview ?? "—"}</div>
                                  {field.previewTruncated ? <span style={{ color: ACA.textSoft }}>{language === "it" ? "Anteprima abbreviata" : "Preview truncated"}</span> : null}
                                </div>)}
                              </div>
                              {resource.sampleTruncated ? <div style={{ fontSize: 11, color: ACA.textSoft }}>{language === "it" ? "Mostrata solo un'anteprima dei campi" : "Only a sample of fields is displayed"}</div> : null}
                            </details> : null}
                          </div>
                        ))}
                      </div>
                      {themeTranslationAudit.hasNextPage ? <ActionButton label={themeTranslationAuditLoading ? (language === "it" ? "Caricamento..." : "Loading...") : (language === "it" ? "Carica altre risorse" : "Load more resources")}
                        actionKey="theme-translation-more" busyAction={themeTranslationAuditLoading ? "theme-translation-more" : null}
                        onClick={() => auditSelectedThemeTranslations(true)} /> : null}
                      <InfoCallout tone="blue">{language === "it" ? "Analisi in sola lettura dei campi del tema e delle risorse annidate. Nessun lavoro, salvataggio o pubblicazione. Escluse le traduzioni specifiche dei mercati e le categorie separate non associate in modo verificato." : "Read-only theme fields and directly nested resources. No jobs, saves or publishing. Market-specific translations and unverified separate categories are excluded."}</InfoCallout>
                    </>
                  ) : null}
                </div>
              ) : null}
        </section>}

        {activeTab==="settings"&&settingsView==="theme-diagnostics" ? (
          <div id="aca-theme-tool-advanced" className="aca-ts-tool-pane" hidden={themeDiagnosticView!=="advanced"}><Card
            title={language === "it" ? "Esplorazione globale dei temi" : "Global theme explorer"}
            subtitle={language === "it"
              ? "Interroga Shopify senza aggiornare il database, generare lavori o pubblicare traduzioni."
              : "Query Shopify without syncing the database, creating jobs, or publishing translations."}
          >
            <div className="aca-actions" style={{ marginBottom: 14 }}>
              <button type="button" className="aca-btn" onClick={() => setSettingsView("general")}>
                {language === "it" ? "Configura e visualizza temi Shopify in Impostazioni" : "Manage Shopify themes in Settings"}
              </button>
            </div>
            <InfoCallout tone="blue">
              {language === "it"
                ? "Scegli una lingua da verificare. I risultati possono includere temi non pubblicati: non equivalgono alla copertura del solo tema attivo."
                : "Choose a locale to audit. Results can include unpublished themes; this is not a live-theme-only audit."}
            </InfoCallout>
            <div className="aca-form-grid-3" style={{ marginTop: 14 }}>
              <Field label={language === "it" ? "Categoria di risorse del tema" : "Theme resource category"}>
                <select value={themeCoverageType} disabled={themeCoverageLoading||themeResourceLoading} onChange={(event) => { setThemeCoverageType(event.target.value); setThemeCoverage(null); setThemeResourceId(null); setThemeResourcePreview(null); }} style={inputStyle}>
                  {themeCoverageTypes.map(type => <option key={type} value={type}>{language === "it" ? themeCategoryDetails[type]?.it : themeCategoryDetails[type]?.en} — {type}</option>)}
                </select>
              </Field>
              <Field label={language === "it" ? "Lingua da verificare" : "Locale to audit"}>
                <select
                  aria-label={language === "it" ? "Lingua da verificare" : "Locale to audit"}
                  value={themeDiagnosticLocale}
                  disabled={scannerLocalesLoading || themeTranslationAuditLoading || themeCoverageLoading || themeResourceLoading || !scannerLocales?.length}
                  onChange={(event) => {
                    setThemeDiagnosticLocale(event.target.value);

                    setThemeCoverage(null);
                    setThemeResourceId(null);
                    setThemeResourcePreview(null);

                    setThemeTranslationAudit(null);
                    setThemeTranslationAuditError(null);
                  }}
                  style={inputStyle}
                >
                  {!scannerLocales?.some(item => item.locale === themeDiagnosticLocale) ? (
                    <option value={themeDiagnosticLocale} disabled>
                      {scannerLocalesLoading
                        ? (language === "it" ? "Caricamento lingue..." : "Loading locales...")
                        : (language === "it" ? `Lingua ${themeDiagnosticLocale} non disponibile` : `Locale ${themeDiagnosticLocale} unavailable`)}
                    </option>
                  ) : null}
                  {scannerLocales?.map(item => (
                    <option key={item.locale} value={item.locale}>
                      {item.name || item.locale} ({item.locale}) — {item.published
                        ? (language === "it" ? "Pubblicata" : "Published")
                        : (language === "it" ? "Non pubblicata" : "Not published")}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="aca-field-action">
                <ActionButton
                  label={themeCoverageLoading
                    ? (language === "it" ? "Analisi in corso..." : "Auditing...")
                    : (language === "it" ? "Analizza categoria" : "Audit category")}
                  actionKey="audit-theme-coverage"
                  busyAction={themeCoverageLoading ? "audit-theme-coverage" : null}
                  onClick={auditThemeCoverage}
                />
              </div>
            </div>
            <p style={{ margin: "9px 0 0", color: ACA.textSoft, fontSize: 12 }}>
              {language === "it" ? themeCategoryDetails[themeCoverageType]?.descriptionIt : themeCategoryDetails[themeCoverageType]?.descriptionEn}
            </p>
            {themeCoverageLoading&&<ScanLoading it={language==="it"}/>}
            {themeCoverageError ? <InfoCallout tone="orange">{themeCoverageError}</InfoCallout> : null}
            {themeCoverage ? (
              <div style={{ marginTop: 16 }}>
                <div className="aca-stat-grid-4">
                  <MiniStat label={language === "it" ? "Risorse" : "Resources"} value={String(themeCoverage.summary.resources)} />
                  <MiniStat label={language === "it" ? "Tradotti" : "Translated"} value={String(themeCoverage.summary.translated)} />
                  <MiniStat label={language === "it" ? "Mancanti" : "Missing"} value={String(themeCoverage.summary.missing)} />
                  <MiniStat label={language === "it" ? "Obsoleti" : "Outdated"} value={String(themeCoverage.summary.outdated)} />
                </div>
                <div className="aca-stat-grid-3" style={{ marginTop: 12 }}>
                  <MiniStat label={language === "it" ? "Sorgente vuota" : "Empty source"} value={String(themeCoverage.summary.emptySource)} />
                  <MiniStat label={language === "it" ? "URI esclusi" : "Excluded URI"} value={String(themeCoverage.summary.excludedUri)} />
                  <MiniStat label={language === "it" ? "Copertura" : "Coverage"} value={`${themeCoverage.summary.coverage}%`} />
                </div>
                {themeCoverage.summary.truncated ? (
                  <InfoCallout tone="orange">{language === "it"
                    ? "Risultato parziale: limite di 200 risorse per richiesta. La percentuale riguarda solo le risorse lette."
                    : "Partial result: 200 resource limit per request. Coverage only includes fetched resources."}</InfoCallout>
                ) : null}
                <p style={{ marginTop: 12, opacity: 0.8 }}>{language === "it"
                  ? "Esempio delle prime 30 risorse rilevate. Nessun dato è stato salvato in ACA Locale."
                  : "Sample of the first 30 resources. No data was saved in ACA Locale."}</p>
                <div style={{ overflowX: "auto" }}>
                  <table className="aca-theme-coverage-table">
                    <thead><tr>
                      <th scope="col" style={tableHeadCellStyle}>{language === "it" ? "Risorsa Shopify" : "Shopify resource"}</th>
                      <th scope="col" className="aca-theme-count-cell" style={{ ...tableHeadCellStyle, textAlign: "center" }}>{language === "it" ? "Campi" : "Fields"}</th>
                      <th scope="col" className="aca-theme-count-cell" style={{ ...tableHeadCellStyle, textAlign: "center" }}>{language === "it" ? "Tradotti" : "Translated"}</th>
                      <th scope="col" className="aca-theme-count-cell" style={{ ...tableHeadCellStyle, textAlign: "center" }}>{language === "it" ? "Mancanti" : "Missing"}</th>
                      <th scope="col" className="aca-theme-count-cell" style={{ ...tableHeadCellStyle, textAlign: "center" }}>{language === "it" ? "Obsoleti" : "Outdated"}</th>
                      <th scope="col" className="aca-theme-explore-cell" style={{ ...tableHeadCellStyle, textAlign: "center" }}>{language === "it" ? "Esplora" : "Explore"}</th>
                    </tr></thead>
                    <tbody>{themeCoverage.resourceSample.map((item) => (
                      <tr key={item.resourceId}>
                        <td style={tableBodyCellStyle}>
                          <code className="aca-theme-resource-id" title={item.resourceId}>{item.resourceId}</code>
                        </td>
                        <td className="aca-theme-count-cell" style={{ ...tableBodyCellStyle, textAlign: "center" }}>{item.fields}</td>
                        <td className="aca-theme-count-cell" style={{ ...tableBodyCellStyle, textAlign: "center" }}>{item.translated}</td>
                        <td className="aca-theme-count-cell" style={{ ...tableBodyCellStyle, textAlign: "center" }}>{item.missing}</td>
                        <td className="aca-theme-count-cell" style={{ ...tableBodyCellStyle, textAlign: "center" }}>{item.outdated}</td>
                        <td className="aca-theme-explore-cell" style={{ ...tableBodyCellStyle, textAlign: "center" }}>
                          <div className="aca-theme-explore-action">
                            <ActionButton
                              label={language === "it" ? "Esplora campi" : "Explore fields"}
                              actionKey={`explore-theme-${item.resourceId}`}
                              busyAction={themeResourceLoading ? `explore-theme-${themeResourceId}` : null}
                              primary
                              onClick={() => {
                                setThemeFieldSearch(""); setThemeFieldStatus("ALL");
                                void loadThemeResourcePreview(item.resourceId, 1, "", "ALL");
                              }}
                            />
                          </div>
                        </td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
                {themeResourceId ? (
                  <div style={{ marginTop: 18, padding: 16, border: "1px solid #cfd7e5", borderRadius: 12 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <strong>{language === "it" ? "Dettaglio risorsa e anteprima delle traduzioni" : "Resource details and translation previews"}</strong>
                      <ActionButton
                        label={language === "it" ? "Chiudi dettaglio" : "Close details"}
                        actionKey="close-theme-details"
                        busyAction={null}
                        onClick={() => {  setThemeResourceId(null); setThemeResourcePreview(null); setThemeResourceError(null); }}
                      />
                    </div>
                    <p style={{ margin: "8px 0", fontSize: 13, fontWeight: 700, color: ACA.ink }}>
                      {language === "it" ? themeCategoryDetails[themeCoverageType]?.it : themeCategoryDetails[themeCoverageType]?.en}
                    </p>
                    <p style={{ overflowWrap: "anywhere", fontSize: 12 }}><code>{themeResourceId}</code></p>
                    {themeResourcePreview ? (
                      <p style={{ margin: "6px 0", fontSize: 12 }}>
                        {language === "it" ? "Tipo risorsa" : "Resource type"}: <code>{themeResourcePreview.resourceType}</code>
                        {" · "}{language === "it" ? "Tema ID" : "Theme ID"}: <code>{themeResourcePreview.themeId ?? "—"}</code>
                      </p>
                    ) : null}
                    <InfoCallout tone="blue">{language === "it"
                      ? "Anteprima testuale dei campi Shopify. Non è la pagina renderizzata e non identifica necessariamente il tema attivo. Nessuna modifica o pubblicazione."
                      : "Text preview of Shopify fields, not a rendered storefront page or necessarily the live theme. No writes or publishing."}</InfoCallout>
                    <div style={{ display: "flex", gap: 10, alignItems: "end", flexWrap: "wrap", marginTop: 12 }}>
                      <div style={{ minWidth: 240, flex: 1 }}>
                        <Field label={language === "it" ? "Cerca chiave o testo" : "Search key or text"}>
                          <input value={themeFieldSearch} onChange={event => setThemeFieldSearch(event.target.value)} style={inputStyle} placeholder="es. header, cart, checkout..." />
                        </Field>
                      </div>
                      <div style={{ minWidth: 155 }}>
                        <Field label={language === "it" ? "Stato" : "Status"}>
                          <select value={themeFieldStatus} onChange={event => setThemeFieldStatus(event.target.value)} style={inputStyle}>
                            {(["ALL", "MISSING", "OUTDATED", "TRANSLATED", "EMPTY_SOURCE", "URI"] as const).map(value => <option key={value} value={value}>{value}</option>)}
                          </select>
                        </Field>
                      </div>
                      <ActionButton
                        label={language === "it" ? "Cerca campi" : "Find fields"}
                        actionKey="search-theme-fields"
                        busyAction={themeResourceLoading ? "search-theme-fields" : null}
                        primary
                        onClick={() => void loadThemeResourcePreview(themeResourceId, 1)}
                      />
                    </div>
                    {themeResourceLoading ? <ScanLoading it={language==="it"}/> : null}
                    {themeResourceError ? <InfoCallout tone="orange">{themeResourceError}</InfoCallout> : null}
                    {themeResourcePreview ? (
                      <>
                        <p style={{ marginTop: 12, fontSize: 13 }}>
                          {language === "it" ? "Campi corrispondenti" : "Matching fields"}: {themeResourcePreview.matchingFields} / {themeResourcePreview.totalFields}
                          {" · "}{language === "it" ? "Pagina" : "Page"} {themeResourcePreview.page} / {themeResourcePreview.pages}
                        </p>
                        <InfoCallout tone="blue">{language==="it"?"Diagnostica in sola lettura. Per creare un lavoro usa Traduzioni del tema.":"Read-only diagnostics. To create a job, use Theme translations."}</InfoCallout>
                        <div style={{ display: "grid", gap: 12, marginTop: 12 }}>
                          {themeResourcePreview.fields.map((field) => (
                            <article key={field.key} className={`aca-theme-field-card aca-theme-field-${field.status.toLowerCase()}`}>
                              <div className="aca-theme-field-top">
                                <div className="aca-theme-field-identity">
                                  <strong className="aca-theme-field-key">{field.key}</strong>
                                  <span className={`aca-theme-field-status aca-theme-field-status-${field.status.toLowerCase()}`}>
                                    {field.status === "TRANSLATED" ? (language === "it" ? "Tradotto su Shopify" : "Translated on Shopify")
                                      : field.status === "MISSING" ? (language === "it" ? "Mancante" : "Missing")
                                      : field.status === "OUTDATED" ? (language === "it" ? "Da aggiornare" : "Outdated")
                                      : field.status === "EMPTY_SOURCE" ? (language === "it" ? "Originale vuoto" : "Empty source")
                                      : field.status === "URI" ? (language === "it" ? "Riferimento escluso" : "Excluded reference")
                                      : field.status}
                                  </span>
                                </div>
                              </div>
                              <div className="aca-theme-field-grid">
                                <section className="aca-theme-field-content">
                                  <strong>{language === "it" ? "Originale" : "Source"} ({field.sourceLocale || "—"})</strong>
                                  <pre>{field.sourcePreview || "—"}{field.sourceTruncated ? " …" : ""}</pre>
                                </section>
                                <section className="aca-theme-field-content">
                                  <strong>{language === "it" ? "Traduzione attuale su Shopify" : "Current Shopify translation"} ({themeDiagnosticLocale})</strong>
                                  <pre>{field.translatedPreview ?? (language === "it" ? "Nessuna traduzione" : "No translation")}{field.translatedTruncated ? " …" : ""}</pre>
                                </section>
                              </div>
                              {field.status === "TRANSLATED" ? (
                                <div className="aca-theme-field-note">
                                  {language === "it"
                                    ? "Traduzione già presente su Shopify. Per correggerla o rigenerarla è necessario un nuovo lavoro con revisione: questa anteprima è in sola lettura."
                                    : "Translation already exists on Shopify. Editing or regeneration requires a reviewed job; this preview is read-only."}
                                </div>
                              ) : field.status === "OUTDATED" ? (
                                <div className="aca-theme-field-note aca-theme-field-note-warning">
                                  {language === "it" ? "L'originale è cambiato: verifica il testo in Traduzioni del tema." : "Source has changed: check the text in Theme translations."}
                                </div>
                              ) : null}
                              <details className="aca-theme-field-technical">
                                <summary>{language === "it" ? "Dettagli tecnici" : "Technical details"}</summary>
                                <div>{language === "it" ? "Tipo campo" : "Field type"}: <code>{field.type}</code></div>
                                {field.digest ? <div>Digest: <code>{field.digest}</code></div> : null}
                                {(field.sourceTruncated || field.translatedTruncated) ? <div>{language === "it" ? "I contenuti visualizzati sono anteprime abbreviate." : "Displayed content is a shortened preview."}</div> : null}
                              </details>
                            </article>
                          ))}
                          {themeResourcePreview.fields.length === 0 ? <p>{language === "it" ? "Nessun campo corrisponde ai filtri." : "No matching fields."}</p> : null}
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 12 }}>
                          <ActionButton
                            label={language === "it" ? "Precedente" : "Previous"}
                            actionKey="theme-preview-previous"
                            busyAction={themeResourceLoading ? "theme-preview-previous" : null}
                            disabled={themeResourcePreview.page <= 1}
                            onClick={() => void loadThemeResourcePreview(themeResourceId, themeResourcePreview.page - 1)}
                          />
                          <span>{themeResourcePreview.page} / {themeResourcePreview.pages}</span>
                          <ActionButton
                            label={language === "it" ? "Successiva" : "Next"}
                            actionKey="theme-preview-next"
                            busyAction={themeResourceLoading ? "theme-preview-next" : null}
                            disabled={themeResourcePreview.page >= themeResourcePreview.pages}
                            onClick={() => void loadThemeResourcePreview(themeResourceId, themeResourcePreview.page + 1)}
                          />
                        </div>
                      </>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}
          </Card></div>
        ) : null}

        {activeTab === "seo" ? (
          <SeoStudio language={language} read={apiCall} onScan={target=>void openSeoScan(target)} confirm={askProjectConfirmation} onReview={openStandardReview}/>
        ) : null}

        {activeTab === "operations" ? <><OperationsStudio language={language} snapshot={operations} loading={operationsLoading} error={operationsError} refresh={()=>void loadOperations()}
          openJob={jobId=>{setArchiveFilter("ALL");jobListExternalRef.current=true;setJobSearch(jobId);setJobLocaleFilter("ALL");setJobCreationOriginFilter("ALL");setJobStatusFilter("ALL");setJobOriginFilter("ALL");setJobsPage(1);setSelectedThemeDraftId(null);setSelectedJobId(jobId);setActiveTab("jobs");void loadJobDetail(jobId).catch(()=>{});}}
          openJobs={()=>{setArchiveFilter("ALL");setJobSearch("");setJobStatusFilter("ALL");setJobOriginFilter("ALL");setJobsPage(1);setActiveTab("jobs");}}
          openEvents={()=>{setAutomationView("events");setActiveTab("automations");}}
          openUsage={()=>setActiveTab("usage")} openSettings={()=>setActiveTab("settings")}/>            <details className="aca-a13-diagnostics"><summary>{text('Diagnostica automazioni','Automation diagnostics')}</summary><div className="aca-automation-center aca-automation-v2"><div className="aca-automation-main">
              <section className="aca-automation-panel">
                <h2>{language === 'it' ? 'Registro webhook — 30 giorni' : 'Webhook log — 30 days'}</h2><p className="aca-automation-sub">{language === 'it' ? 'Totali reali per negozio; i dettagli degli eventi riusciti non sono esposti dall’API corrente.' : 'Actual shop-scoped totals; details of successful events are not exposed by the current API.'}</p>
                <div className="aca-automation-summary-row"><span>{language === 'it' ? 'Ricevuti' : 'Received'}</span><strong>{automationMonitor?.events.total ?? '—'}</strong></div>
                <div className="aca-automation-summary-row"><span>{language === 'it' ? 'Completati' : 'Completed'}</span><strong>{automationMonitor?.events.COMPLETED ?? '—'}</strong></div>
                <div className="aca-automation-summary-row"><span>{language === 'it' ? 'In elaborazione' : 'Processing'}</span><strong>{automationMonitor?.events.PROCESSING ?? '—'}</strong></div>
                <div className="aca-automation-summary-row"><span>{language === 'it' ? 'Falliti' : 'Failed'}</span><strong>{automationMonitor?.events.FAILED ?? '—'}</strong></div>
                <div className="aca-automation-summary-row"><span>{language === 'it' ? 'Lavori automatici' : 'Automatic jobs'}</span><strong>{automationMonitor?.automaticJobs.total ?? '—'}</strong></div>
                <div className="aca-automation-summary-row"><span>{language === 'it' ? 'Retry programmati' : 'Scheduled retries'}</span><strong>{automationMonitor?.pendingRetries ?? '—'}</strong></div>
                <p className="aca-automation-disclaimer">{automationMonitor?.note ?? ''}</p>
              </section>
              <section className="aca-automation-panel">
                <h2>{language === 'it' ? 'Eventi falliti' : 'Failed events'}</h2>
                {automationMonitor?.recentFailures.length ? <div className="aca-automation-failures">{automationMonitor.recentFailures.map(event => <div key={event.id}><strong>{event.resourceType}</strong><span>{event.topic}</span><span>{event.attempts} {language === 'it' ? 'tentativi' : 'attempts'}</span><small>{new Date(event.createdAt).toLocaleString(language === 'it' ? 'it-IT' : 'en-US')}</small></div>)}</div> : <div className="aca-automation-empty">{automationMonitor ? (language === 'it' ? 'Nessun webhook fallito nello storico disponibile.' : 'No failed webhooks in the available history.') : (language === 'it' ? 'Carica i dati per vedere gli eventi.' : 'Load data to see events.')}</div>}
                <h3>{language === 'it' ? 'Simulazioni manuali recenti' : 'Recent manual simulations'}</h3><button className="aca-btn" type="button" disabled={automationBusy} onClick={()=>void simulateAutomation()}>{text("Simula webhook storici (senza Shopify)","Simulate stored webhooks (no Shopify)")}</button>{automationPolicyError?<p role="alert">{automationPolicyError}</p>:null}{automationPolicyMessage?<p role="status">{automationPolicyMessage}</p>:null}
                {automationSimulationHistory.length ? automationSimulationHistory.map(run => <div className="aca-automation-summary-row" key={run.id}><span>{new Date(run.createdAt).toLocaleString(language === 'it' ? 'it-IT' : 'en-US')}</span><strong>{run.matchingEvents} / {run.inspectedEvents} {run.truncated ? '(limite 500)' : ''}</strong></div>) : <div className="aca-automation-empty">{language === 'it' ? 'Nessuna simulazione ancora registrata.' : 'No simulations recorded yet.'}</div>}
                <div className="aca-automation-next-steps">
                  <strong>{language==='it'?'Registro approvazioni automatiche':'Automatic approval decisions'}</strong>
                  <p>{language==='it'?'Decisioni reali, registrate dopo l’esecuzione dei lavori DeepL. Nessuna approvazione automatica equivale a pubblicazione Shopify.':'Recorded decisions after DeepL execution. Automatic approval never means Shopify publication.'}</p>
                  {automationApprovalDecisions.length ? <div className="aca-automation-run-list">{automationApprovalDecisions.map(d=><div key={d.id} className="aca-automation-summary-row"><span>{new Date(d.createdAt).toLocaleString(language==='it'?'it-IT':'en-US')} · {d.decision==='APPROVED'?(language==='it'?'Approvata':'Approved'):(language==='it'?'Revisione manuale':'Manual review')} · {d.reason==='STRICT_VALIDATION_PASSED' ? (language==='it'?'Validazione rigorosa superata':'Strict validation passed') : d.reason}</span><button type="button" className="aca-btn" onClick={()=>{setArchiveFilter('ALL');jobListExternalRef.current=true;setJobSearch(d.jobId);setJobLocaleFilter('ALL');setJobCreationOriginFilter('ALL');setJobStatusFilter('ALL');setJobOriginFilter('ALL');setJobsPage(1);setSelectedThemeDraftId(null);setSelectedJobId(d.jobId);setActiveTab('jobs');void loadJobDetail(d.jobId).catch(()=>{});}}>{language==='it'?'Apri lavoro':'Open job'}</button></div>)}</div> : <p>{language==='it'?'Nessuna approvazione automatica registrata.':'No automatic approval decisions recorded.'}</p>}
                </div>
                <div className="aca-automation-next-steps">
                  <div className="aca-automation-log-head"><strong>{language==='it'?'Registro pubblicazioni automatiche':'Automatic publication audit'}</strong><button type="button" className="aca-btn" disabled={automationBusy} onClick={()=>void loadAutomationPolicy()}>{language==='it'?'Aggiorna':'Refresh'}</button></div>
                  <p>{language==='it'?'Esiti per campo, incluse esclusioni, errori e conferme Shopify. Le operazioni interrotte non vengono ripetute automaticamente.':'Per-field outcomes, including exclusions, errors and Shopify confirmations. Interrupted writes are not blindly repeated.'}</p>
                  {automationPublicationError ? <p role="alert">{language==='it'?'Registro non disponibile. Riprova.':'Audit unavailable. Try again.'}</p> : automationPublicationDecisions.length ? <div className="aca-automation-run-list">{automationPublicationDecisions.map(d=><div key={d.id} className="aca-automation-summary-row"><span>{new Date(d.updatedAt).toLocaleString(language==='it'?'it-IT':'en-US')} · {d.item?.field.resource.resourceType ?? '—'} / {d.item?.field.key ?? '—'} · {language==='it' ? ({PUBLISHED:'Pubblicata',RECONCILED:'Confermata su Shopify',SKIPPED:'Esclusa',FAILED:'Da verificare',IN_PROGRESS:'In lavorazione / interrotta'} as Record<string,string>)[d.decision] ?? d.decision : d.decision} · <span title={d.reason}>{publicationReasonLabel(d.reason,language)}</span> · {language==='it'?'Tentativi':'Attempts'}: {d.attempts}</span><button type="button" className="aca-btn" onClick={()=>{setArchiveFilter('ALL');jobListExternalRef.current=true;setJobSearch(d.jobId);setJobLocaleFilter('ALL');setJobCreationOriginFilter('ALL');setJobStatusFilter('ALL');setJobOriginFilter('ALL');setJobsPage(1);setSelectedThemeDraftId(null);setSelectedJobId(d.jobId);setActiveTab('jobs');void loadJobDetail(d.jobId).catch(()=>{});}}>{language==='it'?'Apri lavoro':'Open job'}</button></div>)}</div> : <p>{language==='it'?'Nessuna pubblicazione automatica registrata.':'No automatic publication decisions recorded.'}</p>}
                </div>
                <div className="aca-automation-next-steps"><strong>{language==='it'?'Dove trovo le traduzioni?':'Where are translations?'}</strong><p>{language==='it'?'Le scansioni compaiono qui. Solo se DeepL genera un job, quel lavoro compare in Lavori e le proposte da approvare in Revisione.':'Scans appear here. If DeepL creates a job, find it under Jobs and approve proposals under Review.'}</p><div className="aca-automation-feedback-actions"><button className="aca-btn" type="button" onClick={()=>setActiveTab('jobs')}>{language==='it'?'Apri Lavori →':'Open Jobs →'}</button><button className="aca-btn" type="button" onClick={()=>setActiveTab('review')}>{language==='it'?'Apri Revisione →':'Open Review →'}</button></div></div>
              </section>
            </div></div></details></> : null}

        {activeTab === "automations" ? (
          <div className="aca-automation-center aca-automation-v2">
            {automationView==='overview'?<header className="aca-automation-header aca-automation-new-hero">
              <div className="aca-automation-hero-copy">
                <span className="aca-automation-eyebrow">ACA LOCALE / SHOPIFY</span>
                <h1>{language === 'it' ? 'Centro automazioni' : 'Automation center'}</h1>
                <p>{language === 'it' ? 'Dalla scansione alla traduzione: configura, esegui e controlla ogni passaggio.' : 'From scanning to translation: configure, run, and monitor every step.'}</p>
              </div>
              <div className={`aca-automation-pill ${automationSchedulerEnabled ? 'is-on' : ''}`}>
                <span aria-hidden="true" className="aca-automation-dot"/>
                {automationSchedulerEnabled ? (language === 'it' ? 'Scheduler attivo' : 'Scheduler active') : (language === 'it' ? 'Scheduler disattivato' : 'Scheduler disabled')}
              </div>
            </header>:null}
            <div className="aca-automation-stepper" aria-label={language === 'it' ? 'Flusso delle automazioni' : 'Automation workflow'}>
              {([['rules','01','Regole','Rules'],['schedule','02','Pianificazione','Scheduling'],['events','03','Esecuzioni','Runs']] as const).map(([id,num,it,en])=><button type="button" key={id} onClick={()=>setAutomationView(id)} className={automationView===id?'is-current':''}><span>{num}</span>{language==='it'?it:en}</button>)}
              <div className="aca-automation-stepper-static"><span>04</span>{language==='it'?'Revisione manuale':'Manual review'}</div>
            </div>
            {automationMonitorError ? <InfoCallout tone="orange">{automationMonitorError}</InfoCallout> : null}
            {automationPolicyError ? <div role="alert" className="aca-automation-feedback is-error"><strong>{language==='it'?'Operazione non riuscita':'Action failed'}</strong><p>{automationPolicyError}</p></div> : null}
            {automationPersistedAutoPublish ? <button type="button" className="aca-btn" disabled={automationBusy} onClick={()=>void stopStrictPublication()}>{language==='it'?'Arresta pubblicazione e scheduler':'Stop publishing and scheduler'}</button> : null}
            {automationFeedback && automationPolicyMessage ? <div className={`aca-automation-feedback is-${automationFeedback}`} role="status" aria-live="polite">
              <div className="aca-automation-feedback-icon" aria-hidden="true">{automationFeedback==='saved'?'✓':automationFeedback==='queued'?'↻':'i'}</div>
              <div className="aca-automation-feedback-copy">
                <h2>{automationFeedback==='saved'?(language==='it'?'Regole e pianificazione salvate':'Rules and scheduling saved'):automationFeedback==='queued'?(language==='it'?'Scansione Shopify accodata':'Shopify scan queued'):(language==='it'?'Simulazione registrata':'Simulation recorded')}</h2>
                <p>{automationPolicyMessage}</p>
                {automationFeedback==='saved'?<div className="aca-automation-feedback-facts"><span>{language==='it'?'Modalità':'Mode'}: <b>{automationSavedSnapshot?.mode==='DEEPL'?'DeepL + controllo qualità':language==='it'?'Solo rilevamento':'Detection only'}</b></span><span>{language==='it'?'Ambito':'Scope'}: <b>{automationSavedSnapshot?.scope==='ALL'?(language==='it'?'Negozio completo':'All store content'):(automationSavedSnapshot?.types.join(', ') ?? '—')}</b></span><span>Scheduler: <b>{automationSavedSnapshot?.enabled?`${automationSavedSnapshot.interval}`:(language==='it'?'Disattivato':'Disabled')}</b></span></div>:null}
                {automationFeedback==='queued' && automationQueuedRunId?<div className="aca-automation-run-id">Run ID: <code>{automationQueuedRunId}</code> <button type="button" onClick={()=>void navigator.clipboard?.writeText(automationQueuedRunId)}>{language==='it'?'Copia':'Copy'}</button></div>:null}
                <div className="aca-automation-feedback-actions">
                  <button type="button" className="aca-btn aca-btn-primary" onClick={()=>{setAutomationView('events');}}>{language==='it'?'Apri storico →':'Open history →'}</button>
                  {automationFeedback==='saved'?<button type="button" className="aca-btn" onClick={()=>setAutomationView('schedule')}>{language==='it'?'Vai a Pianificazione':'Go to Scheduling'}</button>:null}
                  <button type="button" className="aca-btn" onClick={()=>setActiveTab('jobs')}>{language==='it'?'Vai ai Lavori':'Go to Jobs'}</button>
                </div>
              </div>
              <button type="button" className="aca-automation-feedback-close" aria-label={language==='it'?'Chiudi notifica':'Dismiss notification'} onClick={()=>{setAutomationFeedback(null);setAutomationPolicyMessage(null);}}>×</button>
            </div> : null}
            {automationView === 'overview' ? <>
              <div className="aca-automation-hero-metrics" aria-label={language === 'it' ? 'Stato delle automazioni' : 'Automation status'}>
                <div className="aca-automation-metric aca-automation-metric--worker"><span>{language === 'it' ? 'Worker BullMQ (processo locale)' : 'BullMQ worker (local process)'}</span><strong>{!automationMonitor?.worker ? '—' : automationMonitor.worker.state === 'RUNNING' ? (language === 'it' ? 'In esecuzione' : 'Running') : automationMonitor.worker.state === 'STOPPED' ? (language === 'it' ? 'Fermo' : 'Stopped') : (language === 'it' ? 'Non inizializzato' : 'Not initialized')}</strong><small>{language === 'it' ? 'Stato del processo backend che risponde' : 'Status of the responding backend process'}</small></div>
                <div className="aca-automation-metric"><span>{language === 'it' ? 'Scheduler Shopify' : 'Shopify scheduler'}</span><strong>{automationMonitor?.scheduler?.enabled ? (language === 'it' ? 'Attivo' : 'Enabled') : (language === 'it' ? 'Disabilitato' : 'Disabled')}</strong><small>{language === 'it' ? 'Riconciliazione Shopify periodica su richiesta' : 'Opt-in periodic Shopify reconciliation'}</small></div>
                <div className="aca-automation-metric"><span>{language === 'it' ? 'Eventi ultimi 30 giorni' : 'Events in last 30 days'}</span><strong>{automationMonitor?.events.total ?? '—'}</strong><small>{automationMonitor?.events.FAILED ?? '—'} {language === 'it' ? 'eventi falliti' : 'failed events'}</small></div>
              </div>
              <div className="aca-automation-main">
                <section className="aca-automation-panel">
                  <h2>{language === 'it' ? 'Regole di rilevamento' : 'Detection rules'}</h2>
                  <p className="aca-automation-sub">{language === 'it' ? 'Le regole e lo scheduler si salvano dalle schede Regole e Pianificazione.' : 'Save detection rules and scheduler in Rules and Scheduling.'}</p>
                  <div className="aca-automation-summary-row"><span>{language === 'it' ? 'Risorse selezionate' : 'Selected resources'}</span><strong>{automationScope === 'ALL' ? (language === 'it' ? 'Tutti i contenuti' : 'All store content') : automationTypes.length}</strong></div>
                  <div className="aca-automation-summary-row"><span>{text("Tema Shopify","Shopify theme")}</span><strong>{automationSavedSnapshot?.themeId??text("Disattivato","Disabled")}</strong></div>
                  <div className="aca-automation-summary-row"><span>{language === 'it' ? 'Modalità selezionata' : 'Selected mode'}</span><strong>{automationMode === 'DETECT' ? (language === 'it' ? 'Rilevamento' : 'Detection') : automationMode === 'DEEPL' ? 'DeepL' : (language === 'it' ? 'Completa (progetto)' : 'Full (design)')}</strong></div>
                  <div className="aca-automation-summary-row"><span>{language === 'it' ? 'Intervallo preferito' : 'Preferred interval'}</span><strong>{automationInterval}</strong></div>
                  <div className="aca-automation-summary-row"><span>{language === 'it' ? 'Approvazione automatica' : 'Automatic approval'}</span><strong>{automationAutoApprove ? (language==='it'?'Rigorosa (abilitata)':'Strict (enabled)') : (language === 'it' ? 'Disattivata' : 'Disabled')}</strong></div>
                  <div className="aca-automation-summary-row"><span>{language === 'it' ? 'Pubblicazione automatica' : 'Automatic publishing'}</span><strong>{automationPersistedAutoPublish ? (language==='it'?'Consenso salvato':'Consent saved') : (language==='it'?'Disattivata':'Disabled')}</strong></div>
                  <div className="aca-automation-actions-inline"><button type="button" className="aca-btn" onClick={() => setAutomationView('rules')}>{language === 'it' ? 'Esplora regole →' : 'Explore rules →'}</button><button type="button" className="aca-btn" onClick={() => setAutomationView('events')}>{language === 'it' ? 'Vedi eventi →' : 'See events →'}</button></div>
                </section>
                <section className="aca-automation-panel aca-automation-flow-v2">
                  <h2>{language === 'it' ? 'Stato del flusso' : 'Workflow status'}</h2>
                  <div className="aca-automation-steps">
                    {([['01',language === 'it' ? 'Rilevamento' : 'Detection',language === 'it' ? 'Webhook ricevuti' : 'Webhooks received',true],['02',language === 'it' ? 'Traduzione' : 'Translation',language === 'it' ? 'DeepL su opt-in' : 'Opt-in DeepL',false],['03',language === 'it' ? 'Approvazione' : 'Approval',automationAutoApprove ? (language==='it'?'Rigorosa':'Strict') : (language==='it'?'Manuale':'Manual'),automationAutoApprove],['04',language === 'it' ? 'Pubblicazione' : 'Publishing',automationPersistedAutoPublish ? (language==='it'?'Consenso salvato':'Consent saved') : (language==='it'?'Manuale':'Manual'),automationPersistedAutoPublish]] as const).map(([n,title,subtitle,active]) => <div key={n} className={active ? 'is-live' : ''}><b>{n}</b><strong>{title}</strong><small>{subtitle}</small></div>)}
                  </div>
                  <p className="aca-automation-guide">{language === 'it' ? 'DeepL e scansioni disponibili. Approvazione e pubblicazione protetta hanno consensi separati.' : 'DeepL and scans are available. Strict approval and protected publishing require separate opt-ins.'}</p>
                </section>
              </div>
              <section className="aca-automation-panel"><h2>{language === 'it' ? 'Azioni disponibili' : 'Available actions'}</h2><div className="aca-automation-actions-grid">
                <button type="button" className="aca-automation-action" onClick={() => setAutomationView('rules')}><strong>{language === 'it' ? 'Configura regole' : 'Configure rules'}</strong><span>{language === 'it' ? 'Anteprima risorse e livello di automazione' : 'Preview resource and automation choices'}</span></button>
                <button type="button" className="aca-automation-action" onClick={() => setAutomationView('schedule')}><strong>{language === 'it' ? 'Imposta pianificazione' : 'Plan scheduling'}</strong><span>{language === 'it' ? 'Imposta la frequenza anche personalizzata' : 'Set a preset or custom frequency'}</span></button>
                <button type="button" className="aca-automation-action" onClick={() => setActiveTab('scanner')}><strong>{language === 'it' ? 'Apri scansione QA' : 'Open QA scanner'}</strong><span>{language === 'it' ? 'Usa il flusso di scansione esistente' : 'Use the existing scanning workflow'}</span></button>
              </div></section>
            </> : null}
            {automationView === 'rules' ? <div className="aca-a13-studio">
              <section className="aca-automation-panel">
                <div className="aca-a13-header"><div><h2>{text("Regole di automazione","Automation rules")}</h2><p className="aca-automation-sub">{text("Scegli quali contenuti elaborare e fino a quale fase.","Choose resources and workflow stages.")}</p></div><span className={`aca-automation-pill ${automationSavedSnapshot?.enabled?'is-on':''}`}>{automationSavedSnapshot?.enabled?text("Scheduler attivo","Scheduler active"):text("Scheduler disattivato","Scheduler disabled")}</span></div>
                <h2>{text("Ambito di applicazione","Resource scope")}</h2>
                <fieldset className="aca-automation-fieldset"><legend>{language === 'it' ? 'Risorse Shopify' : 'Shopify resources'}</legend>
                  <label className="aca-automation-choice"><input type="radio" name="automationScope" checked={automationScope === 'ALL'} onChange={() => setAutomationScope('ALL')}/>{language === 'it' ? 'Tutti i contenuti del negozio' : 'All store content'}</label>
                  <label className="aca-automation-choice"><input type="radio" name="automationScope" checked={automationScope === 'SELECTED'} onChange={() => setAutomationScope('SELECTED')}/>{language === 'it' ? 'Solo risorse selezionate' : 'Selected resource types only'}</label>
                  {automationScope === 'SELECTED' ? <div className="aca-automation-types">{([['PRODUCT','Prodotti','Products'],['COLLECTION','Collezioni','Collections'],['PAGE','Pagine','Pages'],['BLOG','Blog','Blogs'],['ARTICLE','Articoli','Articles']] as const).map(([type,it,en]) => <label key={type}><input type="checkbox" checked={automationTypes.includes(type)} onChange={(event) => setAutomationTypes(prev => event.target.checked ? [...prev,type] : prev.filter(entry => entry !== type))}/>{language === 'it' ? it : en}</label>)}</div> : null}
                <small className="aca-automation-sub">{text("Lingua delle automazioni: inglese (EN).","Automation language: English (EN).")}</small>{automationTypes.includes('THEME')?<button className="aca-btn" type="button" onClick={()=>setAutomationTypes(a=>a.filter(t=>t!=='THEME'))}>{text("Rimuovi temi dalla configurazione precedente","Remove themes from previous configuration")}</button>:null}
                </fieldset>
                <h2>{language === 'it' ? 'Flusso di traduzione' : 'Translation workflow'}</h2>
                <fieldset className="aca-automation-fieldset"><legend>{language === 'it' ? 'Modalità selezionata' : 'Selected mode'}</legend>
                  <label className="aca-automation-choice"><input type="radio" name="automationMode" checked={automationMode === 'DETECT'} onChange={() => {setAutomationMode('DETECT');setAutomationAutoApprove(false);setAutomationAutoPublish(false);}}/>{language === 'it' ? 'Solo rilevamento' : 'Detection only'}</label>
                  <label className="aca-automation-choice"><input type="radio" name="automationMode" checked={automationMode === 'DEEPL'} onChange={() => setAutomationMode('DEEPL')}/>{language === 'it' ? 'Traduzione DeepL automatica con controllo qualità' : 'Automatic DeepL translation with quality checks'}</label>
                {automationMode === 'DEEPL' && automationSchedulerEnabled && automationPersistedMode !== 'DEEPL' ? <div className="aca-automation-safety-warning" role="status">
                  <strong>{language === 'it' ? 'Prima disattiva lo scheduler' : 'Disable the scheduler first'}</strong>
                  <p>{language === 'it' ? 'La pianificazione è ancora selezionata. Per passare a DeepL senza avviare traduzioni a pagamento, apri Pianificazione, togli la spunta, salva, poi torna qui per salvare DeepL.' : 'Scheduling is still selected. Open Scheduling, disable it and save, then return to Rules to save DeepL.'}</p>
                  <button type="button" className="aca-btn" onClick={() => setAutomationView('schedule')}>{language === 'it' ? 'Vai a Pianificazione →' : 'Go to Scheduling →'}</button>
                </div> : null}
                {automationMode === 'DEEPL' ? <div className="aca-automation-deepl-limits"><div className="aca-automation-limit-grid"><label><span>{language==='it'?'Limite giornaliero':'Daily character limit'}</span><small>1.000 – 20.000 {language==='it'?'caratteri':'characters'}</small><input type="number" min={1000} max={20000} value={deeplDailyLimit} onChange={e=>setDeeplDailyLimit(Number(e.target.value))}/></label><label><span>{language==='it'?'Limite per scansione':'Per-scan limit'}</span><small>500 – 5.000 {language==='it'?'caratteri':'characters'}</small><input type="number" min={500} max={5000} value={deeplRunLimit} onChange={e=>setDeeplRunLimit(Number(e.target.value))}/></label></div><p>{language==='it'?'Prima disattiva lo scheduler, salva la modalità DeepL e poi riattivalo con un secondo salvataggio. Queste soglie limitano l’ammissione dei campi, non garantiscono un importo massimo fatturato. Approvazione e pubblicazione dipendono dai consensi separati.':'Disable the scheduler, save DeepL mode, then re-enable it with a second save. Admission limits do not guarantee a maximum bill. Approval and publishing depend on separate opt-ins.'}</p></div> : null}
                </fieldset>

                <fieldset className="aca-a13-theme-automation">
                  <div className="aca-a13-header"><div><h2>{text("Temi Shopify","Shopify themes")}</h2><p className="aca-automation-sub">{text("Consenso separato per il tema pubblicato selezionato. Nessuna pubblicazione automatica del tema.","Separate opt-in for the selected published theme. No automatic theme publishing.")}</p></div><span className={`aca-automation-pill ${automationSavedSnapshot?.themeId?'is-on':''}`}>{automationSavedSnapshot?.themeId?text("Configurato","Configured"):text("Disattivato","Disabled")}</span></div>
                  <label className="aca-automation-toggle-preview"><input type="checkbox" checked={automationThemeId!==null} disabled={automationBusy||!!automationSavedSnapshot?.enabled||automationSchedulerEnabled||automationPersistedAutoPublish||automationAutoPublish||(!automationThemeId&&!(shopifyThemes?.themes??[]).some(t=>t.role==='MAIN'))} onChange={e=>setAutomationThemeId(e.target.checked?((shopifyThemes?.themes??[]).find(t=>t.role==='MAIN')?.id.split('/').pop()??null):null)}/><span><strong>{text("Includi il tema nelle automazioni","Include theme in automation")}</strong><small>{text("Solo rilevamento oppure traduzione DeepL dei nuovi testi mancanti, secondo la modalità scelta. I testi vengono inviati in Revisione.","Detection only or DeepL translation of new missing text, depending on the selected mode. Proposals go to Review.")}</small></span></label>
                  {automationThemeId?<div className="aca-a13-theme-select"><label>{text("Tema Shopify pubblicato","Published Shopify theme")}<select value={automationThemeId} disabled={automationBusy||!!automationSavedSnapshot?.enabled||automationSchedulerEnabled} onChange={e=>setAutomationThemeId(e.target.value)}>
                    {!(shopifyThemes?.themes??[]).some(t=>t.role==='MAIN'&&t.id.split('/').pop()===automationThemeId)?<option value={automationThemeId}>{text("Tema configurato non verificato","Configured theme not verified")} · {automationThemeId}</option>:null}
                    {(shopifyThemes?.themes??[]).filter(t=>t.role==='MAIN').map(t=><option key={t.id} value={t.id.split('/').pop()}>{t.name} · {text("Pubblicato","Published")}</option>)}</select></label><button className="aca-btn" type="button" disabled={shopifyThemesLoading} onClick={()=>void loadShopifyThemeInventory()}>{text("Aggiorna temi","Refresh themes")}</button></div>:<button className="aca-btn" type="button" disabled={shopifyThemesLoading} onClick={()=>void loadShopifyThemeInventory()}>{text("Aggiorna temi","Refresh themes")}</button>}
                  {shopifyThemesError?<p role="alert">{shopifyThemesError}</p>:null}
                  {automationSavedSnapshot?.enabled||automationPersistedAutoPublish?<p className="aca-automation-guide">{text("Per cambiare tema, disattiva e salva prima scheduler e pubblicazione automatica.","To change the theme, disable and save scheduling and automatic publishing first.")}</p>:null}
                  <p className="aca-automation-guide">{text("Limiti DeepL condivisi con il negozio: massimo 10 campi per esecuzione. Sono esclusi testi obsoleti, variabili Liquid, URL, campi già assegnati e traduzioni specifiche per mercato. Il tema non cambia automaticamente quando pubblichi un altro tema.","Shared DeepL limits: up to 10 fields per run. Outdated text, Liquid, URLs, assigned fields and market-specific entries are excluded. The configured theme never switches automatically.")}</p>
                </fieldset>
                <h2>{language === 'it' ? 'Controlli di approvazione e pubblicazione' : 'Approval and publishing controls'}</h2>
                <p className="aca-automation-sub">{language === 'it' ? 'L’approvazione automatica da sola non pubblica mai su Shopify. La pubblicazione automatica richiede un consenso separato.' : 'Automatic approval alone never publishes to Shopify. Automatic publishing requires separate consent.'}</p>
                <label className="aca-automation-toggle-preview"><input type="checkbox" checked={automationAutoApprove} disabled={automationBusy || automationMode !== 'DEEPL'} onChange={e=>{setAutomationAutoApprove(e.target.checked);if(!e.target.checked)setAutomationAutoPublish(false)}}/><span><strong>{language === 'it' ? 'Approvazione automatica rigorosa' : 'Strict automatic approval'}</strong><small>{language === 'it' ? 'Solo nuovi lavori DeepL, sorgente invariata e validazione senza errori o avvisi. Richiede anche Impostazioni negozio: revisione umana non obbligatoria e pubblicazione automatica spenta. I campi esclusi restano in Revisione.' : 'Only future DeepL jobs with unchanged source and zero validation issues. Shop settings must allow non-mandatory human review and disable auto publishing. Excluded items remain for human review.'}</small></span></label>
                <div className="aca-actions"><button type="button" className="aca-btn" onClick={() => {setSettingsSection("safety");setSettingsView("general");setActiveTab("settings");}}>{language === 'it' ? 'Apri sicurezza traduzioni' : 'Open translation safety settings'}</button></div>
                {automationAutoApprove && automationSchedulerEnabled && !automationPersistedAutoApprove ? <div className="aca-automation-safety-warning" role="status">{language==='it'?'Per attivare l’approvazione automatica, disattiva lo scheduler e salva. Potrai riattivarlo con un altro salvataggio.':'Disable scheduling and save strict approval first, then re-enable scheduling separately.'}<button type="button" className="aca-btn" onClick={()=>setAutomationView('schedule')}>{language==='it'?'Vai a Pianificazione':'Go to Scheduling'}</button></div>:null}
                <label className="aca-automation-toggle-preview"><input type="checkbox" checked={automationAutoPublish} disabled={automationBusy || (!automationAutoPublish && (!automationPersistedAutoApprove || !automationAutoApprove || automationMode !== 'DEEPL' || automationSchedulerEnabled || automationScope !== 'SELECTED' || (automationTypes.includes('THEME')||!!automationThemeId)))} onChange={e=>setAutomationAutoPublish(e.target.checked)}/><span><strong>{language === 'it' ? 'Pubblicazione automatica protetta' : 'Protected automatic publishing'}</strong><small>{language === 'it' ? 'Consenso a pubblicare su Shopify solo nuovi campi mancanti, approvati con i controlli rigorosi. Nessuna sovrascrittura intenzionale, nessuna pubblicazione retroattiva. Salva prima con scheduler spento.' : 'Consent to publish only new missing fields approved by strict quality checks. No intentional overwrite or retroactive publishing. Save with scheduling off first.'}</small></span></label>
                <div className="aca-automation-guide">{language === 'it' ? 'Prima di attivare la pubblicazione automatica, salva l’approvazione rigorosa, disattiva la revisione umana in Sicurezza traduzioni, salva il consenso alla pubblicazione e infine attiva lo scheduler. Shopify non offre un blocco atomico contro modifiche esterne concorrenti: evita modifiche contemporanee.' : 'Before enabling automatic publishing, save strict approval, disable mandatory human review in Translation safety, save publication consent, then enable scheduling. Shopify has no atomic guard against concurrent external edits; avoid simultaneous edits.'}</div>
                <div className="aca-automation-guide"><strong>{text("Riepilogo configurazione","Configuration summary")}</strong><p>{automationScope==='ALL'?text("Tutti i contenuti del negozio","All store content"):automationTypes.filter(t=>t!=='THEME').map(t=>reviewResourceLabel(t,language)).join(', ')||'—'}{automationThemeId?' + '+text("Tema Shopify","Shopify theme"):''} · {automationMode==='DEEPL'?'DeepL':text("Solo rilevamento","Detection only")} · {automationAutoApprove?text("Approvazione automatica","Automatic approval"):text("Revisione umana","Human review")} · {automationAutoPublish?text("Pubblicazione automatica","Automatic publishing"):text("Pubblicazione manuale","Manual publishing")}</p></div><div className="aca-a13-footer"><button type="button" className="aca-btn aca-btn-primary" disabled={!automationSaved || intervalHours(automationInterval)===null || automationBusy || automationMode === 'FULL' || (automationMode === 'DEEPL' && automationSchedulerEnabled && automationPersistedMode !== 'DEEPL') || (automationAutoApprove && (automationMode !== 'DEEPL' || (automationSchedulerEnabled && !automationPersistedAutoApprove))) || (automationAutoPublish && (!automationAutoApprove || automationMode !== 'DEEPL' || automationScope !== 'SELECTED' || automationTypes.includes('THEME') || !!automationThemeId || (automationSchedulerEnabled && !automationPersistedAutoPublish))) || (automationScope === 'SELECTED' && !automationTypes.some(t=>t!=='THEME')&&!automationThemeId)} onClick={() => void saveAutomationPolicy()}>{automationBusy ? (language === 'it' ? 'Salvataggio…' : 'Saving…') : (language === 'it' ? 'Salva regole e pianificazione' : 'Save rules and schedule')}</button><button type="button" className="aca-btn" onClick={() => setAutomationView('schedule')}>{language === 'it' ? 'Continua alla pianificazione →' : 'Continue to scheduling →'}</button></div>
              </section>
            </div> : null}
            {automationView === 'schedule' ? <div className="aca-a13-studio"><section className="aca-automation-panel">
                <div className="aca-a13-header"><div><h2>{text("Pianificazione","Scheduling")}</h2><p className="aca-automation-sub">{text("Configura la frequenza e controlla le esecuzioni effettive.","Configure frequency and monitor actual runs.")}</p></div><span className={`aca-automation-pill ${automationSavedSnapshot?.enabled?'is-on':''}`}>{automationSavedSnapshot?.enabled?text("Scheduler attivo","Scheduler active"):text("Scheduler disattivato","Scheduler disabled")}</span></div>
                <label className="aca-automation-toggle-preview"><input type="checkbox" checked={automationSchedulerEnabled} onChange={e=>setAutomationSchedulerEnabled(e.target.checked)}/><span><strong>{text("Abilita scheduler Shopify","Enable Shopify scheduler")}</strong><small>{text("L'attivazione può avviare subito una scansione. Restano validi i consensi separati.","Enabling may start a scan immediately. Separate consents still apply.")}</small></span></label>
                <fieldset className="aca-automation-fieldset"><legend>{text("Frequenza di esecuzione","Run frequency")}</legend><div className="aca-a13-frequency">
                  {([['6h','6'],['12h','12'],['24h','24']] as const).map(([v,h])=><label key={v} className="aca-automation-choice"><input type="radio" name="automationInterval" checked={!automationCustomInterval&&automationInterval===v} onChange={()=>{setAutomationCustomInterval(false);setAutomationInterval(v)}}/>{text(`Ogni ${h} ore`,`Every ${h} hours`)}</label>)}
                  <label className="aca-automation-choice"><input name="automationInterval" type="radio" checked={automationCustomInterval} onChange={()=>setAutomationCustomInterval(true)}/>{text("Personalizzata","Custom")}</label>
                </div>{automationCustomInterval?<label className="aca-automation-field">{text("Ripeti ogni (1–168 ore)","Repeat every (1–168 hours)")}<input type="number" min={1} max={168} step={1} value={automationInterval.slice(0,-1)} aria-invalid={intervalHours(automationInterval)===null} onChange={e=>setAutomationInterval(e.target.value+'h')}/>{intervalHours(automationInterval)===null?<small role="alert">{text("Inserisci un numero intero da 1 a 168.","Enter an integer from 1 to 168.")}</small>:null}</label>:null}
                </fieldset>
                <div className="aca-a13-schedule-metrics">
                  <div><small>{text("Intervallo salvato","Saved interval")}</small><strong>{automationSavedSnapshot?.interval??'—'}</strong></div>
                  <div><small>{text("Intervallo da salvare","Draft interval")}</small><strong>{intervalHours(automationInterval)===null?'—':automationInterval}</strong></div>
                  <div><small>{text("Ultima esecuzione","Last run")}</small><strong>{automationMonitor?.scheduler?.lastRunAt?formatDateTime(automationMonitor.scheduler.lastRunAt):'—'}</strong></div>
                  <div><small>{text("Prossima esecuzione","Next run")}</small><strong>{automationSavedSnapshot?.enabled&&automationMonitor?.scheduler?.nextRunAt?formatDateTime(automationMonitor.scheduler.nextRunAt):'—'}</strong></div>
                </div><small className="aca-automation-sub">{text("Orari visualizzati nel fuso locale del browser; l'intervallo normale decorre dalla fine della scansione. In caso di errore il retry esistente resta di 15 minuti.","Times use the browser timezone; the usual interval starts at scan completion. Existing failure retry remains 15 minutes.")}</small>
                <div className="aca-automation-guide">{text("Il salvataggio include le regole e i consensi correnti. Per abilitare DeepL, approvazione o pubblicazione per la prima volta, salva prima con scheduler spento.","Saving includes the current rules and consents. Enable new DeepL, approval or publishing consent with scheduling disabled first.")}</div>
                <div className="aca-a13-footer"><button className="aca-btn" type="button" onClick={()=>setAutomationView('rules')}>{text("Torna alle regole","Back to rules")}</button><button type="button" className="aca-btn aca-btn-primary" disabled={!automationSaved||automationBusy||intervalHours(automationInterval)===null||automationMode==='FULL'||(automationAutoPublish&&automationSchedulerEnabled&&!automationPersistedAutoPublish)} onClick={()=>void saveAutomationPolicy()}>{text("Salva configurazione scheduler","Save scheduler settings")}</button></div>
              </section><section className="aca-automation-panel"><h2>{text("Esecuzione manuale","Manual execution")}</h2><p className="aca-automation-sub">{text("Usa soltanto la configurazione già salvata. Lo scheduler non viene attivato automaticamente.","Uses only saved configuration. Scheduling is not enabled automatically.")}</p><div className="aca-a13-actions"><button className="aca-btn aca-btn-primary" type="button" disabled={automationBusy||!automationSaved} onClick={()=>void runShopifyAutomation()}>{automationSavedSnapshot?.mode==='DEEPL'&&automationSavedSnapshot.enabled?text("Esegui ora + DeepL (a pagamento)","Run now + paid DeepL"):text("Esegui ora","Run now")}</button><button className="aca-btn" type="button" disabled={automationBusy||!automationSavedSnapshot?.enabled} onClick={()=>void stopStrictPublication()}>{text("Disattiva scheduler","Disable scheduler")}</button><button className="aca-btn" type="button" onClick={()=>setAutomationView('events')}>{text("Vedi storico →","Open history →")}</button></div></section></div>:null}
            {automationView === 'events' ? <AutomationHistory language={language} read={apiCall} openTheme={(id)=>{setArchiveFilter('ALL');jobListExternalRef.current=true;setJobSearch(id);setJobLocaleFilter('ALL');setJobCreationOriginFilter('ALL');setJobStatusFilter('ALL');setJobOriginFilter('ALL');setJobsPage(1);clearJobDetail();selectedThemeDraftRef.current=id;setSelectedThemeDraftId(id);setActiveTab('jobs');void loadThemeDrafts();}} openJob={(jobId)=>{setArchiveFilter('ALL');jobListExternalRef.current=true;setJobSearch(jobId);setJobLocaleFilter('ALL');setJobCreationOriginFilter('ALL');setJobStatusFilter('ALL');setJobOriginFilter('ALL');setJobsPage(1);setSelectedThemeDraftId(null);setSelectedJobId(jobId);setActiveTab('jobs');void loadJobDetail(jobId).catch(()=>{});}}/> : null}
            <p className="aca-automation-disclaimer">{language === 'it' ? `Dati aggiornati: ${automationMonitor?.snapshotAt ? new Date(automationMonitor.snapshotAt).toLocaleString('it-IT') : 'non caricati'}. Regole e scheduler possono essere salvati; L'uso DeepL richiede selezione esplicita; pubblicazione protetta solo con consenso separato.` : `Snapshot: ${automationMonitor?.snapshotAt ? new Date(automationMonitor.snapshotAt).toLocaleString('en-US') : 'not loaded'}. Rules and scheduling are persisted; Protected publishing requires separate consent.`}</p>
          </div>
        ) : null}

        {activeTab === "jobs" ? (
          <div id="aca-jx-workspace" className="aca-jx">
            {jobConfirmation?<ReviewConfirmDialog confirmation={jobConfirmation} language={language} onCancel={()=>setJobConfirmation(null)} onConfirm={()=>{if(busyAction)return;const confirm=jobConfirmation.confirm;setJobConfirmation(null);void confirm();}}/>:null}
            {workspaceError?<InfoCallout tone="orange">{text("Archivio e conteggi non disponibili. Aggiorna l’elenco.","Archive and counts unavailable. Refresh the list.")}</InfoCallout>:null}
            {showCreateJob ? (
              <Card title={uiTranslate("Create Job", language)} subtitle={uiTranslate("Create and enqueue a background translation job.", language)}>
                <div className="aca-actions">
                  <button type="button" className="aca-btn" onClick={() => setShowCreateJob(false)}>{language === "it" ? "Chiudi creazione" : "Close creation"}</button>

                </div>
                <div className="aca-form-grid-2">
                  <Field label={uiTranslate("Target locale", language)}>
                    {scannerLocales?.some(item=>!item.primary) ? <select value={targetLocale} onChange={event=>setTargetLocale(event.target.value)} style={inputStyle}>
                      {!scannerLocales.some(item=>!item.primary && item.locale===targetLocale) && <option value={targetLocale} disabled>{targetLocale}</option>}
                      {scannerLocales.filter(item=>!item.primary).map(item=><option key={item.locale} value={item.locale}>{item.locale.toUpperCase()}</option>)}
                    </select> : <input value={targetLocale} onChange={event=>setTargetLocale(event.target.value)} style={inputStyle}/>}
                  </Field>
                  <Field label={uiTranslate("Resource type", language)}>
                    <select
                      value={resourceType}
                      onChange={(event) => setResourceType(event.target.value)}
                      style={inputStyle}
                    >
                      {[...standardResourceTypes,...(scopedMetaobject?["METAOBJECT"]:[])].map((value) => (
                        <option key={value} value={value}>
                          {scannerContentLabel(value,language)}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
                {jobKey ? <Availability read={apiCall} state={jobAvailability} it={language==="it"} openClaim={openPlannerClaim}/> :
                  <div className="aca-availability" role="status">{targetedProductScan
                    ? (language==="it"?"È attiva la scansione di una sola risorsa. Verifica tipo, ID e lingua oppure scegli tutti i contenuti in Scansione negozio.":"Single-resource mode is active. Check type, ID and locale or choose all content in Scan.")
                    : (language==="it"?"Scegli una lingua di destinazione.":"Choose a target language.")}
                    <button className="aca-btn" type="button" onClick={()=>{setScannerMode("STORE");setActiveTab("scanner");}}>{language==="it"?"Configura scansione":"Configure scan"}</button>
                  </div>}
                {availableForJob !== undefined && availableForJob > 0 && (
                  <div className="aca-planner-batch">
                    <strong>{language==="it"?"Scegli il lotto di traduzione":"Choose translation batch"}</strong>
                    <label className="aca-planner-choice"><input type="radio" name="translation-batch" checked={batchMode==="all"} onChange={()=>setBatchMode("all")}/>
                      {availableForJob<=MAX_JOB_FIELDS ? (language==="it"?`Traduci tutti i campi disponibili (${availableForJob})`:`Translate all available fields (${availableForJob})`) :
                        (language==="it"?`Traduci il prossimo lotto (${MAX_JOB_FIELDS} di ${availableForJob})`:`Translate next batch (${MAX_JOB_FIELDS} of ${availableForJob})`)}
                    </label>
                    <label className="aca-planner-choice"><input type="radio" name="translation-batch" checked={batchMode==="custom"} onChange={()=>{setMaxItems(Math.min(10,availableForJob));setBatchMode("custom");}}/>
                      {language==="it"?"Scegli una quantità personalizzata":"Choose a custom quantity"}
                    </label>
                    {batchMode==="custom" && <Field label={language==="it"?`Campi da tradurre (1–${Math.min(MAX_JOB_FIELDS,availableForJob)})`:`Fields to translate (1–${Math.min(MAX_JOB_FIELDS,availableForJob)})`}>
                      <input type="number" min={1} max={Math.min(MAX_JOB_FIELDS,availableForJob)} value={maxItems || ""} aria-invalid={!canCreateNow} onChange={event=>setMaxItems(Number(event.target.value))} style={inputStyle}/>
                    </Field>}
                    <small>{language==="it"?`Nel prossimo lavoro: ${nextJobSize}. Restano disponibili: ${availableForJob-nextJobSize}. I campi già assegnati sono esclusi. La quantità effettiva sarà verificata prima dell’accodamento.`:
                      `Next job: ${nextJobSize}. Remaining: ${availableForJob-nextJobSize}. Assigned fields are skipped. Actual quantity is checked before enqueueing.`}</small>
                    {availableForJob>MAX_JOB_FIELDS && <small>{language==="it"?"Massimo 500 campi per lavoro. Dopo la creazione, aggiorna e prepara il lotto successivo.":"Maximum 500 fields per job. After creating, refresh and prepare the next batch."}</small>}
                    <small>{language==="it"?"La creazione avvia traduzioni a consumo, senza pubblicare.":"Creation starts metered translations, without publishing."}</small>
                    <div className="aca-13c5-forecast"><strong>{text("Previsione costo del lotto","Batch cost forecast")}</strong><div className="aca-actions"><button type="button" className="aca-btn" disabled={!!busyAction||aiConfigurationLoading} onClick={()=>void runAction("model-cost-forecast",async()=>{await Promise.all([loadCostObservations(),loadAiConfiguration()]);})}>{text("Calcola previsione","Calculate forecast")}</button></div>
                    {aiConfigurationLoaded&&usageSummary?.modelObservations?(()=>{const row=usageSummary.modelObservations.find(r=>r.stage==="TRANSLATION"&&r.provider===aiConfiguration.translationProvider&&r.model===(aiConfiguration.translationProvider==="DEEPL"?null:aiConfiguration.translationModel));const cost=row?observedModelCost(row,catalogPricing?.rules):null;return <p>{cost===null?text("Dati o tariffe non disponibili per il modello configurato.","Data or rates unavailable for the configured model."):text("Traduzione stimata","Estimated translation")+": "+moneyEstimate(cost*nextJobSize,language)+" · "+row!.samples+" "+text("chiamate osservate","observed calls")}. {text("Ipotesi di una chiamata riuscita per campo; revisioni IA, retry e fallback esclusi.","Assumes one successful call per field; AI review, retries and fallback excluded.")}</p>})():null}</div>
                  </div>
                )}
                <div className="aca-actions">
                  {availableForJob !== undefined && availableForJob > 0 && <ActionButton
                    disabled={!canCreateNow}
                    label={language==="it"?`Crea lavoro · ${nextJobSize} campi`:`Create job · ${nextJobSize} fields`}
                    actionKey="create-job"
                    busyAction={busyAction}
                    onClick={createJob}
                    primary
                  />}
                  <ActionButton
                    label={uiTranslate("Refresh", language)}
                    actionKey="refresh-jobs"
                    busyAction={busyAction}
                    onClick={() =>
                      void runAction(
                        "refresh-jobs",
                        async () => {
                          jobAvailability.refresh();
                          await loadJobs(false);

                        },
                        "Jobs refreshed.",
                      )
                    }
                  />
                </div>
                {jobCreationNotice ? (
                  <div role="status" style={{ marginTop: 12, border: "1px solid #d4d9e1", borderRadius: 8, padding: 12 }}>
                    <strong>{uiTranslate("No new translation job was created", language)}</strong>
                    <p style={mutedTextStyle}>
                      {uiTranslate(jobCreationNotice.code === "TRANSLATION_FIELDS_ALREADY_ASSIGNED"
                        ? "Eligible fields are already assigned to existing translation jobs. Review or publish those items before creating duplicates."
                        : "No missing or outdated translatable text fields are available for this resource type and language.", language)}
                    </p>
                    {(jobCreationNotice.blocked !== null || jobCreationNotice.excludedUri !== null) ? (
                      <p style={mutedTextStyle}>
                        {jobCreationNotice.blocked !== null ? `${uiTranslate("Already assigned fields:", language)} ${jobCreationNotice.blocked}` : null}
                        {jobCreationNotice.blocked !== null && jobCreationNotice.excludedUri !== null ? " · " : null}
                        {jobCreationNotice.excludedUri !== null ? `${uiTranslate("Excluded URI fields:", language)} ${jobCreationNotice.excludedUri}` : null}
                      </p>
                    ) : null}
                    <p style={mutedTextStyle}>{uiTranslate("Use the Review tab or inspect existing jobs. Changing Max items does not make unavailable fields eligible.", language)}</p>
                  </div>
                ) : null}
              </Card>
            ) : chooseJobType ? <Card title={text("Nuovo lavoro","New job")}>
              <button type="button" className="aca-btn" onClick={()=>setChooseJobType(false)}>{text("← Torna ai lavori","← Back to jobs")}</button>
              <div className="aca-jx-choices">
                <button type="button" onClick={()=>{setChooseJobType(false);setShowCreateJob(true);}}><strong>{text("Contenuti negozio","Store content")}</strong><span>{text("Prodotti, collezioni, pagine e articoli già scansionati.","Previously scanned products, collections, pages and articles.")}</span><b>{text("Configura lavoro →","Configure job →")}</b></button>
                <button type="button" onClick={()=>{setChooseJobType(false);setScannerMode("THEME");setActiveTab("scanner");}}><strong>{text("Tema Shopify","Shopify theme")}</strong><span>{text("Seleziona i testi nella scansione del tema e crea un lavoro.","Select theme text in Scan and create a job.")}</span><b>{text("Vai alla scansione →","Go to scan →")}</b></button>
              </div>
            </Card> : jobDetailVisible ? <section className="aca-jx-detail">
              <div className="aca-jx-toolbar"><button type="button" className="aca-btn" disabled={!!busyAction} onClick={goJobList}>{text("← Tutti i lavori","← All jobs")}</button>
                <button type="button" className="aca-btn" disabled={!!busyAction||jobDetailLoading||themeDraftsLoading} onClick={()=>{if(selectedThemeDraftId)void loadThemeDrafts();else if(selectedJobId)void loadJobDetail(selectedJobId).catch(()=>{});void loadWorkspace();}}>{text("Aggiorna lavoro","Refresh job")}</button></div>
              {jobDetailLoading||selectedThemeDraftId&&themeDraftsLoading?<ScanLoading it={language==="it"} title={text("Caricamento lavoro…","Loading job…")} />:null}
              {jobDetailError||selectedThemeDraftId&&themeDraftsError?<InfoCallout tone="orange">{jobDetailError??themeDraftsError}</InfoCallout>:null}
              {selectedWork&&!(jobDetailLoading||jobDetailError||selectedThemeDraftId&&(themeDraftsLoading||themeDraftsError)) ? (()=>{
                const summary=selectedJob?jobLifecycle(selectedJob.status,selectedJob.totalItems,standardCounts(selectedJob,true)):selectedWork.summary;
                const origin=selectedWork.origin==="AUTOMATIC"?text("Automatica","Automatic"):selectedWork.origin==="MANUAL"?text("Manuale","Manual"):text("Non registrata","Not recorded");
                const draft=selectedThemeJob;
                const statusMatch=(status:string)=>jobFieldFilter==="ALL"||jobFieldFilter===status||jobFieldFilter==="PENDING"&&["PENDING","GENERATING","GENERATED"].includes(status)||jobFieldFilter==="REVIEW"&&["VALIDATED","NEEDS_REVIEW"].includes(status)||jobFieldFilter==="ATTENTION"&&["FAILED","VALIDATION_FAILED"].includes(status)||jobFieldFilter==="DISCARDED"&&["REJECTED","DISCARDED"].includes(status);
                const standardItems=selectedJob?.items??[];
                const themeItems=draft?draft.selectedFields.filter(field=>themeJobFocus?.draftId!==draft.id||themeJobFocus.key===field.key):[];
                const groups=groupJobFields(standardItems);
                return <>
                <div className="aca-jx-panel">
                  <div className="aca-jx-detail-heading"><div><span className="aca-jx-kind">{selectedWork.kind==="THEME"?text("Tema Shopify","Shopify theme"):text("Contenuti negozio","Store content")}</span><h2>{selectedWork.title}</h2><p>{selectedWork.source.toUpperCase()} → {selectedWork.locale.toUpperCase()} · {formatDateTime(selectedWork.createdAt)}</p></div><JobLifecycleBadge summary={summary} it={language==="it"}/></div>
                  <JobLifecycleProgress summary={summary} it={language==="it"}/>
                  <div className="aca-jx-detail-stats">
                    <MiniStat label={text("Stato tecnico","Technical status")} valueNode={statusBadge(selectedWork.rawStatus)}/>
                    <MiniStat label={text("Origine","Origin")} valueNode={<OriginBadge actor={selectedWork.origin} language={language}/>}/>
                    <MiniStat label={text("Provider","Provider")} value={draft?"DeepL":selectedJob?.provider??"—"}/>
                    <MiniStat label={text("Revisione IA","AI review")} value={selectedJob?.reviewProvider??"—"}/>
                  </div>
                  {selectedJob?.errorMessage?<InfoCallout tone="orange">{selectedJob.errorMessage}</InfoCallout>:null}
                  <div className="aca-jx-actions">
                    {selectedJob? <>

                    {selectedJob.status === "QUEUED" ? (
                      <ActionButton
                        label={uiTranslate("Execute now", language)}
                        actionKey="execute-job"
                        busyAction={busyAction}
                        onClick={executeJob}
                      />
                    ) : null}
                    {canReviewJob ? (
                      <ActionButton
                        label={language === "it" ? "Avvia revisione IA contestuale" : "Run contextual AI review"}
                        actionKey="review-job"
                        busyAction={busyAction}
                        onClick={reviewJob}
                        primary
                      />
                    ) : null}
                    {canRetryJob ? (
                      <ActionButton
                        label={uiTranslate("Retry Failed", language)}
                        actionKey="retry-failed-job"
                        busyAction={busyAction}
                        onClick={retryFailedJob}
                      />
                    ) : null}
                    {canResumeJob ? (
                      <ActionButton
                        label={uiTranslate("Resume", language)}
                        actionKey="resume-job"
                        busyAction={busyAction}
                        onClick={resumeJob}
                      />
                    ) : null}
                    {canCancelJob ? (
                      <ActionButton
                        label={uiTranslate("Cancel", language)}
                        actionKey="cancel-job"
                        busyAction={busyAction}
                        onClick={cancelJob}
                        destructive
                      />
                    ) : null}
                    </>:null}
                    {draft&&workspaceReady&&!isArchived("THEME",draft.id)&&planManualBatch(draft).length>0?<ActionButton label={(draft.manualBatch&&["PAUSED","BLOCKED","UNCERTAIN"].includes(draft.manualBatch.state)?text("Riprendi traduzione","Resume translation"):text("Traduci tutti","Translate all"))+" ("+planManualBatch(draft).length+")"} actionKey="translate-theme-batch" busyAction={busyAction} disabled={!!busyAction||batchRefreshNeeded} onClick={()=>translateThemeDraftAll(draft)} primary/>:null}
                    {draft&&workspaceReady&&!isArchived("THEME",draft.id)&&["DRAFT","PARTIAL_REVIEW"].includes(draft.status)&&draft.selectedFields.some(f=>!f.manualBatchUncertain&&!["NEEDS_REVIEW","APPROVED","PUBLISHED","DISCARDED","REJECTED","OBSOLETE"].includes(f.itemStatus??""))?<ActionButton label={text("Traduci prossimo campo con DeepL","Translate next field with DeepL")} actionKey="translate-theme-draft" busyAction={busyAction} disabled={!!busyAction||batchRefreshNeeded} onClick={()=>void translateThemeDraftNext(draft.id)}/>:null}
                    {jobReviewActions(selectedWork.kind,selectedWork.id,selectedJob?standardCounts(selectedJob,true):draft?themeCounts(draft):undefined)}
                    {archiveButton(selectedWork.kind,selectedWork.id,selectedWork.rawStatus)}
                  </div>
                  {selectedJob&&["COMPLETED","PARTIAL"].includes(selectedJob.status)&&(!selectedJob.reviewProvider||!selectedJob.reviewModel)&&summary.review!==0?<p className="aca-muted-small">{text("Modello di revisione IA non registrato per questo lavoro.","No AI review model recorded for this job.")}</p>:null}
                  {canReviewJob?<p className="aca-muted-small">{text("La revisione IA usa token del provider configurato; non approva né pubblica.","AI review uses configured provider tokens; it does not approve or publish.")}</p>:null}
                  {draft?<p className="aca-muted-small">{text("DeepL a consumo. Entrambe le azioni riguardano il lavoro intero, indipendentemente dal filtro dei campi.","Metered DeepL. Both actions apply to the entire job, regardless of the field filter.")}</p>:null}
                  {draft&&batchRefreshDraftId===draft.id&&batchRefreshNeeded?<div className="aca-13c2-batch" role="status">{text("Connessione interrotta: verifica dello stato sul server. Nessun nuovo invio automatico.","Connection interrupted: checking server state. No automatic resend.")}</div>:null}
                  {draft&&draft.manualBatch?<div className="aca-13c2-batch aca-13c52-batch" aria-live="polite">
                    <div className="aca-13c2-batch-head"><strong>{draft.manualBatch.state==="QUEUED"?text("Traduzione in coda","Translation queued"):draft.manualBatch.state==="RUNNING"?text(draft.manualBatch.pauseRequested?"Pausa richiesta…":"Traduzione in background…",draft.manualBatch.pauseRequested?"Pause requested…":"Background translation…"):draft.manualBatch.state==="COMPLETED"?text("Traduzione completata","Translation completed"):draft.manualBatch.state==="PAUSED"?text("Traduzione in pausa","Translation paused"):text("Traduzione sospesa in sicurezza","Translation stopped safely")}</strong><Pill tone={draft.manualBatch.state==="COMPLETED"?"green":batchActive(draft.manualBatch)?"blue":"orange"} text={draft.manualBatch.completed+"/"+draft.manualBatch.total}/></div>
                    <progress max={draft.manualBatch.total} value={draft.manualBatch.completed} aria-label={text("Avanzamento traduzione","Translation progress")}/>
                    {themeDraftsError?<p role="status">{text("Connessione non disponibile: ultimo stato salvato mostrato. Il worker non viene interrotto dal browser.","Connection unavailable: showing last saved state. The browser does not interrupt the worker.")}</p>:null}
                    <div className="aca-13c52-metrics">
                      <span>{text("Campi salvati","Saved fields")} <b>{draft.manualBatch.completed}/{draft.manualBatch.total}</b></span>
                      <span>{text("Caratteri stimati batch","Estimated batch characters")} <b>{draft.manualBatch.estimatedCharacters.toLocaleString(language==="it"?"it-IT":"en-US")}</b></span>
                      <span>{text("Aggiornato","Updated")} <b>{formatDateTime(draft.manualBatch.updatedAt)}</b></span>
                    </div>
                    {batchActive(draft.manualBatch)?<div className="aca-jx-actions"><span>{draft.manualBatch.phase==="AI_REVIEW"?text("Analisi IA del campo salvato. Puoi lasciare la pagina.","AI review of the saved field. You can leave this page."):text("Il worker continua anche se chiudi questa pagina. I risultati vengono salvati man mano.","The worker continues if you close this page. Results are saved incrementally.")}</span><button type="button" className="aca-btn" disabled={draft.manualBatch.pauseRequested||!!busyAction} onClick={()=>pauseManualBatch(draft)}>{draft.manualBatch.pauseRequested?text("Pausa richiesta…","Pause requested…"):text("Ferma dopo il campo corrente","Stop after current field")}</button></div>:<p>{draft.manualBatch.errorCode?batchErrorText(draft.manualBatch.errorCode,language==="it"):draft.manualBatch.state==="COMPLETED"?text("I campi sono pronti per la revisione. Nessuna pubblicazione.","Fields are ready for review. Nothing published."):text("I campi salvati sono conservati. Puoi riprendere quelli rimanenti.","Saved fields are retained. Resume remaining fields.")}</p>}
                    {draft.manualBatch.currentKey&&draft.manualBatch.errorCode?<small>{text("Campo","Field")}: {draft.manualBatch.currentKey}</small>:null}
                  </div>:null}
                  {draft&&draft.selectedFields.some(f=>f.manualBatchUncertain)?<div className="aca-13c2-batch" role="status"><strong>{text("Richieste con esito incerto","Requests with uncertain outcome")}</strong><p>{text("Escluse da Traduci tutti e Traduci prossimo. Verifica i consumi prima di sbloccarle.","Excluded from Translate all and Translate next. Check consumption before unlocking.")}</p>{draft.selectedFields.filter(f=>f.manualBatchUncertain).map(f=><div key={f.key} className="aca-jx-actions"><small>{f.key}</small><button className="aca-btn" type="button" disabled={!!busyAction||draft.status==="TRANSLATING"} onClick={()=>resetUncertainThemeField(draft,f)}>{text("Sblocca dopo verifica","Unlock after checking")}</button></div>)}</div>:null}
                  <details className="aca-jx-technical"><summary>{text("Informazioni tecniche del lavoro","Technical job information")}</summary><div>ID: {selectedWork.id}</div>
                    {selectedJob?<><div>{text("Modello traduzione","Translation model")}: {selectedJob.model??"—"} · {text("Modello revisione IA","AI review model")}: {selectedJob.reviewModel??"—"}</div><div>{text("Avviato","Started")}: {formatDateTime(selectedJob.startedAt)} · {text("Fine elaborazione","Execution finished")}: {formatDateTime(selectedJob.completedAt)}</div></>:null}
                    {draft?<div>Shopify GID: {draft.resourceGid}<br/>Theme ID: {draft.themeId}</div>:null}
                  </details>
                </div>
                <div className="aca-jx-panel">
                  <div className="aca-jx-toolbar"><h3>{text("Campi del lavoro","Job fields")}</h3>
                    <select aria-label={text("Filtra campi per stato","Filter fields by status")} value={jobFieldFilter} onChange={e=>setJobFieldFilter(e.target.value)} style={inputStyle}>
                      {[["ALL",text("Tutti i campi","All fields")],["PENDING",text("In attesa","Pending")],["REVIEW",text("Da revisionare","To review")],["APPROVED",text("Da pubblicare","Ready to publish")],["PUBLISHED",text("Pubblicati","Published")],["ATTENTION",text("Da verificare","Needs attention")],["DISCARDED",text("Scartati / rifiutati","Discarded / rejected")]].map(([v,l])=><option key={v} value={v}>{l}</option>)}
                    </select>
                  </div>
                  {selectedJob&&inspectorJobFocus?.jobId===selectedJob.id?<div className="aca-sc-notice"><b>{text("Campo selezionato dalla scansione","Field selected from scan")}</b><button type="button" className="aca-btn" onClick={()=>{setInspectorJobFocus(null);setJobFieldFilter("ALL");}}>{text("Mostra tutti i campi","Show all fields")}</button></div>:null}
                  {draft&&themeJobFocus?.draftId===draft.id?<div className="aca-theme-job-focus"><strong>{text("Campo selezionato dalla scansione","Field selected from scan")}</strong><span>{themeJobFocus.key}</span>{!themeItems.length?<p role="alert">{text("Campo non più disponibile nel lavoro.","Field no longer present in this job.")}</p>:null}<button type="button" className="aca-btn" onClick={()=>{setThemeJobFocus(null);setJobFieldFilter("ALL");}}>{text("Mostra tutti i campi","Show all fields")}</button></div>:null}
                  {selectedJob?groups.map(group=>{
                    const items=group.items.filter(item=>(inspectorJobFocus?.jobId!==selectedJob.id||item.id===inspectorJobFocus.itemId)&&statusMatch(item.status));
                    if(!items.length)return null;
                    return <section className="aca-jx-resource" key={group.key}>
                      <div className="aca-jx-resource-head aca-jx-resource-head-store"><div><ContentIdentity gid={group.resourceId} it={language==="it"}><span>{reviewResourceLabel(group.resourceType,language)}</span><h4>{group.title?reviewExcerpt(group.title,150):reviewResourceLabel(group.resourceType,language)} · {items.length}/{group.items.length} {text("campi","fields")}</h4></ContentIdentity></div><ResourceLinks it={language==="it"} read={apiCall} gid={group.resourceId} locale={selectedJob.targetLocale} compact/></div>
                      {items.map(item=><div key={item.id} className="aca-jx-field">
                        <div className="aca-jx-field-main"><strong>{reviewFieldTitle(item.field?.key,language)}</strong><small>{item.provider??"—"} · {text("IA","AI")}: {item.aiReviewScore==null?"—":`${item.aiReviewScore}/100`} <ContextReviewBadge item={item} language={language}/></small></div>
                        <div>{statusBadge(item.status)}</div>
                        <div className="aca-jx-field-action">{["VALIDATED","NEEDS_REVIEW","APPROVED","PUBLISHED","REJECTED"].includes(item.status)?<button type="button" className="aca-btn" onClick={()=>openStandardReview(selectedJob.id,item.id,item.status)}>{text("Apri revisione →","Open review →")}</button>:null}</div>
                        {item.errorMessage?<p className="aca-jx-error" role="alert">{item.errorMessage}</p>:null}
                        <details className="aca-jx-technical"><summary>{text("Dettagli campo","Field details")}</summary><div>{text("Chiave","Key")}: {item.field?.key??"—"} · ID: {item.id}</div><div>{text("Modello","Model")}: {item.model??"—"} · {text("Validazione","Validation")}: {item.validationPassed===true?"PASS":item.validationPassed===false?"FAIL":"—"}</div>
                          {item.aiReviewedAt||item.aiReviewErrorMessage?<ContextReviewPanel item={item} language={language}/>:null}
                          {item.aiReviewSuggestedTranslation?<ReadOnlyBlock label={text("Proposta IA","AI proposal")} value={item.aiReviewSuggestedTranslation}/>:null}
                        </details>
                      </div>)}
                    </section>;
                  }):draft?<section className="aca-jx-resource">
                    <div className="aca-jx-resource-head"><div><span>{text("Tema Shopify","Shopify theme")}</span><h4>{selectedWork.title} · {themeItems.filter(f=>statusMatch(f.itemStatus??"PENDING")).length}/{draft.selectedFields.length} {text("campi","fields")}</h4></div><ResourceLinks it={language==="it"} read={apiCall} themeId={draft.themeId} locale={draft.targetLocale}/></div>
                    {themeItems.filter(field=>statusMatch(field.itemStatus??"PENDING")).map(field=>{
                      const source=field.sourceValue??"";
                      const presentation=themeFieldPresentation({key:field.key,type:field.contentType??"",sourceLocale:"it",digest:field.digest,status:"MISSING",reason:null,sourcePreview:source.slice(0,800),translatedPreview:null,sourceTruncated:source.length>800,translatedTruncated:false,assigned:true,blocked:false},language==="it");
                      const status=field.itemStatus??"PENDING";
                      return <div key={field.key} className="aca-jx-field">
                        <div className="aca-jx-field-main"><ContentIdentity gid={draft.resourceGid} field={field.key} it={language==="it"} context><strong>{presentation.title}</strong><small>{field.provider??"—"} · {themeGroupName(presentation.group,language==="it")}{field.aiReview?` · IA: ${field.aiReview.score}/100`:""}{presentation.variant?` · ${presentation.variant}`:""} · {text("Validazione","Validation")}: {field.validationPassed===true?"PASS":field.validationPassed===false?"FAIL":"—"}</small></ContentIdentity></div>
                        <div>{statusBadge(status)}</div><div className="aca-jx-field-action">{status!=="PENDING"&&["NEEDS_REVIEW","FAILED","VALIDATION_FAILED","APPROVED","PUBLISHED","DISCARDED","OBSOLETE"].includes(status)?<button type="button" className="aca-btn" onClick={()=>openThemeReview(draft.id,status==="DISCARDED"?"REJECTED":status,field.key)}>{text("Apri revisione →","Open review →")}</button>:null}</div>
                        {field.errorMessage?<p className="aca-jx-error" role="alert">{field.errorMessage}</p>:null}
                        <details className="aca-jx-technical"><summary>{text("Dettagli campo","Field details")}</summary><div>{field.key}</div>{field.aiReview?<div>{field.aiReview.provider} · {field.aiReview.model} · {field.aiReview.score}/100</div>:null}{presentation.snippet?<p>{presentation.snippet}</p>:null}</details>
                      </div>;
                    })}
                  </section>:null}
                  {!(selectedJob?standardItems.some(item=>(inspectorJobFocus?.jobId!==selectedJob.id||item.id===inspectorJobFocus.itemId)&&statusMatch(item.status)):themeItems.some(f=>statusMatch(f.itemStatus??"PENDING")))?<p className="aca-muted-small">{text("Nessun campo nei filtri.","No fields match the filters.")}</p>:null}
                </div>
                </>;
              })():!(jobDetailLoading||jobDetailError||selectedThemeDraftId&&(themeDraftsLoading||themeDraftsError))?<EmptyState title={text("Lavoro non disponibile","Job unavailable")} text={text("Aggiorna il lavoro o torna all’elenco.","Refresh the job or return to the list.")}/>:null}
            </section> : <section className="aca-jx-list">
              <div className="aca-jx-kpis" aria-label={text("Indicatori dei lavori correnti caricati","Metrics for loaded current jobs")}>{jobMetrics.map(metric=><button type="button" key={metric.filter} disabled={!jobsMetricsReady||!!busyAction} onClick={()=>changeJobContext(metric.filter,"CURRENT")}><span>{metric.label}</span><strong>{jobsMetricsReady?metric.value:"—"}</strong></button>)}</div>
              <div className="aca-jx-panel">
                <div className="aca-jx-toolbar"><h2>{text("Tutti i lavori di traduzione","All translation jobs")}</h2><div className="aca-jx-actions"><button type="button" className="aca-btn aca-btn-primary" disabled={!!busyAction} onClick={()=>setChooseJobType(true)}>{text("+ Nuovo lavoro","+ New job")}</button><button type="button" className="aca-btn" disabled={loadingJobs||themeDraftsLoading||!!busyAction} onClick={()=>{void loadJobs(true); void loadThemeDrafts();}}>{text("Aggiorna elenco","Refresh list")}</button></div></div>
                <div className="aca-jx-filters">
                  <Field label={text("Cerca lavoro","Search jobs")}><input style={inputStyle} value={jobSearch} onChange={e=>{setJobSearch(e.target.value);setJobsPage(1);}} placeholder={text("Nome, lingua o provider…","Name, locale or provider…")}/></Field>
                  <Field label={text("Tipo","Type")}><select style={inputStyle} value={jobOriginFilter} onChange={e=>{setJobOriginFilter(e.target.value);setJobsPage(1);}}><option value="ALL">{text("Tutti","All")}</option><option value="STANDARD">{text("Contenuti negozio","Store content")}</option><option value="THEME">{text("Tema Shopify","Shopify theme")}</option></select></Field>
                  <Field label={text("Lingua","Language")}><select style={inputStyle} value={jobLocaleFilter} onChange={e=>{setJobLocaleFilter(e.target.value);setJobsPage(1);}}><option value="ALL">{text("Tutte","All")}</option>{[...new Set(allUnifiedJobs.map(e=>e.locale))].sort().map(l=><option key={l} value={l}>{glossaryLocaleName(l)} ({l.toUpperCase()})</option>)}</select></Field>
                  <Field label={text("Stato","Status")}><select style={inputStyle} value={jobStatusFilter} onChange={e=>{setJobStatusFilter(e.target.value);setJobsPage(1);}}><option value="ALL">{text("Tutti","All")}</option>{(["ACTIVE","PENDING","REVIEW","PUBLISH","DONE","ATTENTION","CANCELLED","VERIFY"] as const).map(v=><option key={v} value={v}>{lifecycleLabel(v,language==="it")}</option>)}<optgroup label={text("Stato tecnico","Technical status")}>{[...new Set(allUnifiedJobs.map(e=>e.rawStatus))].sort().map(v=><option key={v} value={"RAW:"+v}>{uiTranslate(v,language)}</option>)}</optgroup></select></Field>
                  <Field label={text("Origine","Origin")}><select style={inputStyle} value={jobCreationOriginFilter} onChange={e=>{setJobCreationOriginFilter(e.target.value);setJobsPage(1);}}><option value="ALL">{text("Tutte","All")}</option><option value="MANUAL">{text("Manuale","Manual")}</option><option value="AUTOMATIC">{text("Automatica","Automatic")}</option><option value="UNKNOWN">{text("Non registrata","Not recorded")}</option></select></Field>
                </div>
                {loadingJobs||themeDraftsLoading||workspaceLoading?<p role="status" className="aca-muted-small">{text("Aggiornamento lavori…","Updating jobs…")}</p>:null}
                {jobsError||themeDraftsError?<InfoCallout tone="orange">{jobsError??themeDraftsError}</InfoCallout>:null}
                {!workspaceReady?<p className="aca-muted-small">{text("In attesa di verificare archivio e stati dei campi.","Waiting to verify archive and field states.")}</p>:null}
                <p className="aca-jx-count">{archiveFilter!=="ALL"&&(!workspace||workspaceError)? "—":unifiedJobs.length} {text("risultati","results")} · {text("Temi: ultimi 100 lavori e quelli archiviati/ripristinati.","Themes: latest 100 jobs plus archived/restored jobs.")}</p>
                <div className="aca-jx-rows">
                  {visibleUnifiedJobs.map(entry=><article key={workKey(entry.kind,entry.id)} className="aca-jx-row">
                    <div className="aca-jx-identity"><ContentIdentity gid={entry.kind==="STANDARD"?(standardResources(entry.job).length===1?standardResources(entry.job)[0].resourceId:undefined):entry.draft.resourceGid} field={entry.kind==="THEME"&&entry.draft.selectedFields.length===1?entry.draft.selectedFields[0].key:undefined} it={language==="it"}><span className="aca-jx-kind">{entry.kind==="STANDARD"?text("Contenuti negozio","Store content"):text("Tema Shopify","Shopify theme")}</span><OriginBadge actor={entry.origin} language={language}/><h3>{entry.title}</h3>{entry.kind==="STANDARD"&&standardResources(entry.job).length>1?<p className="aca-jx-resource-names">{standardResources(entry.job).slice(0,2).map(r=>r.title?reviewExcerpt(r.title,74):reviewResourceLabel(r.resourceType,language)).join(" · ")}{standardResources(entry.job).length>2?` +${standardResources(entry.job).length-2}`:""}</p>:null}<span>{entry.source.toUpperCase()} → {entry.locale.toUpperCase()} · {formatDateTime(entry.createdAt)}</span></ContentIdentity></div>
                    <div className="aca-jx-row-progress"><JobLifecycleProgress summary={entry.summary} it={language==="it"}/></div>
                    <div className="aca-jx-row-actions"><JobLifecycleBadge summary={entry.summary} it={language==="it"}/>{workspaceReady&&isArchived(entry.kind,entry.id)?<span className="aca-workspace-tag">{text("Archiviato","Archived")}</span>:null}
                      <button type="button" className="aca-btn aca-btn-primary" disabled={!!busyAction} onClick={()=>{jobListExternalRef.current=false;setJobFieldFilter("ALL");if(entry.kind==="STANDARD"){setInspectorJobFocus(null);void loadJobDetail(entry.job.id).catch(()=>{});}else{clearJobDetail();selectedThemeDraftRef.current=entry.id;setSelectedThemeDraftId(entry.id);void loadThemeDrafts();}}}>{text("Apri lavoro →","Open job →")}</button>
                    </div>
                  </article>)}
                  {!visibleUnifiedJobs.length&&!loadingJobs&&!themeDraftsLoading&&workspaceReady?<EmptyState title={text("Nessun lavoro nei filtri","No matching jobs")} text={text("Modifica i filtri o crea un nuovo lavoro.","Change filters or create a new job.")}/>:null}
                </div>
                <div className="aca-jx-pagination"><span>{unifiedJobs.length?`${(jobsCurrentPage-1)*jobsPageSize+1}–${Math.min(jobsCurrentPage*jobsPageSize,unifiedJobs.length)}`:"0"} / {unifiedJobs.length}</span><button type="button" className="aca-btn" disabled={jobsCurrentPage<=1} onClick={()=>setJobsPage(p=>Math.max(1,p-1))}>{text("Precedente","Previous")}</button><span>{jobsCurrentPage} / {jobsTotalPages}</span><button type="button" className="aca-btn" disabled={jobsCurrentPage>=jobsTotalPages} onClick={()=>setJobsPage(p=>Math.min(jobsTotalPages,p+1))}>{text("Successiva","Next")}</button></div>
                {workspaceReady?<details className="aca-jx-technical"><summary>{text("Registro attività locali (ultime 50)","Local activity log (latest 50)")}</summary>{workspace.events.length?workspace.events.map(event=><div key={event.id} className="aca-workspace-event"><strong>{event.action==="ARCHIVE"?text("Archiviazione","Archived"):event.action==="RESTORE"?text("Ripristino","Restored"):event.action==="REVISE"?text("Nuova revisione","New revision"):text("Scarto proposta","Discarded")}</strong> · {formatDateTime(event.createdAt)}<div className="aca-muted-small">{event.kind==="THEME"?text("Tema","Theme"):text("Lavoro","Job")} · {event.workId}{event.field?` · ${event.field}`:""}{event.note&&event.action!=="REVISE"?` · ${event.note}`:""}</div></div>):<p>{text("Nessuna attività registrata.","No activity recorded.")}</p>}</details>:null}
              </div>
            </section>}
          </div>
        ) : null}

        {activeTab==="review"&&workspacePage==="publish"?<div className="aca-pz-studio">
          {reviewFeedback?<div role="status" className="aca-review-feedback">{reviewFeedback}</div>:null}
          {reviewActionError?<InfoCallout tone="orange">{reviewActionError}</InfoCallout>:null}
          {publicationProgress?<div role="status" aria-live="polite"><InfoCallout tone="blue">{publicationProgress}</InfoCallout></div>:null}
          {reviewConfirmation?<ReviewConfirmDialog confirmation={reviewConfirmation} language={language} onCancel={()=>setReviewConfirmation(null)} onConfirm={()=>{if(busyAction)return;const confirm=reviewConfirmation.confirm;setReviewConfirmation(null);void confirm();}}/>:null}
          {!reviewDetailOpen?<><section className="aca-pz-toolbar">
            <div><h2>{text("Pubblicazioni Shopify","Shopify publications")}</h2><p>{text("Controlla le traduzioni approvate, pubblica e verifica il risultato.","Check approved translations, publish and verify the result.")}</p></div>
            <button type="button" className="aca-btn" disabled={!!busyAction||reviewPageLoading||themeDraftsLoading} onClick={()=>{setPublicationSelected([]);refreshReview();}}>{text("↻ Aggiorna","↻ Refresh")}</button>
          </section>
          <div className="aca-pz-kpis">
            {[
              {id:"APPROVED",label:text("Da pubblicare","Ready to publish"),hint:text("Approvate in ACA","Approved in ACA")},
              {id:"PUBLISHED",label:text("Pubblicate","Published"),hint:text("Registrate nello storico ACA","Recorded in ACA history")},
              {id:"PUBLICATION_ATTENTION",label:text("Richiede attenzione","Needs attention"),hint:text("Problemi noti e controlli di questa sessione","Known issues and checks in this session")},
              {id:"OBSOLETE",label:text("Campi obsoleti","Obsolete fields"),hint:text("Storico locale conservato","Local history preserved")},
            ].map(kpi=>{
              const standard=reviewOrigin==="THEME"||kpi.id==="OBSOLETE"?0:reviewPageReady?reviewPageData?.counts[kpi.id]??0:null;
              const theme=reviewOrigin==="STANDARD"?0:themeDraftsLoading||themeDraftsError?null:scopedThemeReviews.filter(({draft,field})=>kpi.id==="PUBLICATION_ATTENTION"?themeAttention(draft,field):field.itemStatus===kpi.id).length;
              return <button key={kpi.id} type="button" className="aca-pz-kpi" aria-pressed={reviewStatus===kpi.id} disabled={!!busyAction} onClick={()=>chooseReviewStatus(kpi.id)}><b>{kpi.label}</b><strong>{standard===null||theme===null?"—":standard+theme}</strong><small>{kpi.hint}</small></button>;
            })}
          </div>
          <Card title={reviewStatus==="APPROVED"?text("Traduzioni da pubblicare","Translations ready to publish"):reviewStatus==="PUBLISHED"?text("Storico pubblicazioni","Publication history"):reviewStatus==="OBSOLETE"?text("Campi tema archiviati","Archived theme fields"):text("Pubblicazioni da verificare","Publications requiring attention")}>
            <fieldset className="aca-pz-filter" disabled={!!busyAction}>
              <select aria-label={text("Provenienza lavoro","Job provenance")} style={inputStyle} value={reviewCreationOrigin} onChange={e=>{setReviewCreationOrigin(e.target.value);setReviewPageNumber(1);setSelectedReviewIds([]);selectReview("");}}><option value="ALL">{text("Manuale e automazione","Manual and automation")}</option><option value="MANUAL">{text("Manuale","Manual")}</option><option value="AUTOMATIC">{text("Automazione","Automation")}</option></select><input aria-label={text("Cerca pubblicazioni","Search publications")} placeholder={text("Cerca contenuto, testo o campo…","Search content, text or field…")} style={inputStyle} value={reviewSearch} onChange={e=>{setReviewSearch(e.target.value);setReviewPageNumber(1);selectReview("");}}/>
              <select aria-label={text("Origine","Origin")} style={inputStyle} value={reviewOrigin} onChange={e=>{setReviewOrigin(e.target.value as "ALL"|"STANDARD"|"THEME");setReviewPageNumber(1);selectReview("");}}>
                <option value="ALL">{text("Tutte le origini","All origins")}</option><option value="STANDARD">{text("Contenuti negozio","Store content")}</option><option value="THEME">{text("Temi Shopify","Shopify themes")}</option>
              </select>
              <select aria-label={text("Lingua","Language")} style={inputStyle} value={reviewLocale} onChange={e=>{setReviewLocale(e.target.value);setReviewPageNumber(1);selectReview("");}}>
                <option value="ALL">{text("Tutte le lingue","All languages")}</option>{Array.from(new Set([...reviewLocales,...jobs.map(j=>j.targetLocale),...themeDrafts.map(d=>d.targetLocale),...(reviewPageData?.items??[]).map(i=>i.job.targetLocale)])).sort().map(locale=><option key={locale} value={locale}>{glossaryLocaleName(locale)} ({locale.toUpperCase()})</option>)}
              </select>
              <select aria-label={text("Tipo contenuto","Content type")} style={inputStyle} value={reviewType} onChange={e=>{setReviewType(e.target.value);setReviewPageNumber(1);selectReview("");}}>
                <option value="ALL">{text("Tutti i contenuti","All content")}</option>{Array.from(new Set([...resourceTypes,...themeCoverageTypes])).sort().map(type=><option key={type} value={type}>{reviewResourceLabel(type,language)}</option>)}
              </select>
              <button type="button" className="aca-btn" onClick={()=>{resetReviewFilters();setReviewOrigin("ALL");}}>{text("Azzera filtri","Reset filters")}</button>
            </fieldset>
            {reviewStatus==="APPROVED"?<div className="aca-pz-batch">
              <div><strong>{pubPicked.length}/{PUBLICATION_BATCH_LIMIT} {text("selezionati","selected")}</strong><small>{text("Selezione nella pagina corrente. Controllo obbligatorio prima dell’invio.","Current-page selection. Preflight required before sending.")}</small></div>
              <div className="aca-pz-actions">
                <button type="button" className="aca-btn" disabled={!!busyAction||!reviewReady||!pubEligible.length} onClick={()=>{
                  const chosen:StudioRow[]=[];for(const row of pubEligible){if(chosen.length>=PUBLICATION_BATCH_LIMIT)break;if(validPublicationBatch([...chosen,row]))chosen.push(row);}setPublicationSelected(chosen.map(r=>r.id));
                }}>{text("Seleziona disponibili","Select available")}</button>
                <button type="button" className="aca-btn" disabled={!!busyAction||!publicationSelected.length} onClick={()=>setPublicationSelected([])}>{text("Deseleziona","Clear")}</button>
                <button type="button" className="aca-btn" disabled={!!busyAction||!reviewReady||!validPublicationBatch(pubPicked)} onClick={()=>checkPublications(pubPicked)}>{text("Controlla selezionati","Check selected")}</button>
                <button type="button" className="aca-btn aca-btn-primary" disabled={!!busyAction||!reviewReady||!validPublicationBatch(pubPicked)||pubPicked.some(r=>pubCheck(r)?.state!=="READY")} onClick={()=>sendPublications(pubPicked)}>{text("Pubblica","Publish")} ({pubPicked.length})</button>
              </div>
            </div>:null}
            {reviewPageError&&reviewOrigin!=="THEME"?<InfoCallout tone="orange">{reviewPageError}</InfoCallout>:null}
            {themeDraftsError&&reviewOrigin!=="STANDARD"?<InfoCallout tone="orange">{themeDraftsError}</InfoCallout>:null}
            {!reviewReady?<p role="status">{text("Caricamento pubblicazioni…","Loading publications…")}</p>:publicationRows.length?<div className="aca-pz-list">
              {publicationRows.map(row=><article className="aca-pz-row" key={row.id}>
                {reviewStatus==="APPROVED"?<input type="checkbox" aria-label={`${text("Seleziona","Select")} ${row.title} · ${row.fieldTitle}`} checked={publicationSelected.includes(row.id)} disabled={!!busyAction||!batchEligible(row,pubCheck(row))||(!publicationSelected.includes(row.id)&&!validPublicationBatch([...pubPicked,row]))} onChange={e=>setPublicationSelected(old=>e.target.checked?[...new Set([...old,row.id])]:old.filter(id=>id!==row.id))}/>:<span/>}
                <div><ContentIdentity gid={row.resourceId} field={row.kind==="THEME"?row.field:undefined} it={language==="it"}><span className="aca-pz-kind">{row.kind==="THEME"?text("Tema Shopify","Shopify theme"):text("Contenuti negozio","Store content")}</span><OriginBadge actor={row.actor} language={language}/><strong>{row.title}</strong><ContentSnippet source={row.source} target={row.value} proposal={row.proposal} search={reviewSearch} it={language==="it"}/><small>{row.fieldTitle} · {row.sourceLocale.toUpperCase()} → {row.locale.toUpperCase()}{row.themeId?` · Tema ${row.themeId}`:""}</small><small>{formatDateTime(row.date)}{pubCheck(row)?.reason?` · ${pubCheck(row)?.reason}`:""}</small></ContentIdentity></div>
                <div className="aca-pz-status">{pubBadge(row)}{pubCheck(row)?.verifiedAt?<small>{formatDateTime(pubCheck(row)?.verifiedAt)}</small>:null}</div>
                <div className="aca-pz-actions"><button type="button" className="aca-btn" disabled={!!busyAction} onClick={()=>selectReview(row.id)}>{text("Apri dettagli →","Open details →")}</button></div>
              </article>)}
            </div>:<EmptyState title={text("Nessuna pubblicazione nei filtri","No matching publications")} text={reviewStatus==="PUBLICATION_ATTENTION"?text("Nessun problema noto. Verifica le traduzioni pubblicate per controllare Shopify.","No known issues. Verify published translations to check Shopify."):text("Modifica i filtri o approva nuove traduzioni in Revisione.","Change filters or approve new translations in Review.")}/>}
            {reviewOrigin!=="THEME"?<div className="aca-jx-pagination"><span>{text("Pagina contenuti negozio","Store content page")} {reviewPageNumber}/{reviewPageReady?reviewPageData?.pages??1:"—"}</span><button type="button" className="aca-btn" disabled={!!busyAction||!reviewReady||reviewPageNumber<=1} onClick={()=>{setReviewPageNumber(n=>n-1);selectReview("");}}>{text("Precedente","Previous")}</button><button type="button" className="aca-btn" disabled={!!busyAction||!reviewReady||reviewPageNumber>=(reviewPageData?.pages??1)} onClick={()=>{setReviewPageNumber(n=>n+1);selectReview("");}}>{text("Successiva","Next")}</button></div>:null}
            <p className="aca-muted-small">{text("Conteggi dei contenuti negozio nei filtri; temi: ultime 100 bozze e archiviate/ripristinate. Lo storico ACA non prova lo stato live; Richiede attenzione include gli errori noti, non un audit dell’intero negozio.","Store counts within filters; themes: latest 100 drafts and archived/restored drafts. ACA history is not proof of live status; Needs attention includes known issues, not a full-store audit.")}</p>
          </Card></>:<Card title={text("Dettaglio pubblicazione","Publication detail")}>
            <div className="aca-pz-detail">
              <div className="aca-pz-toolbar"><button type="button" className="aca-btn" disabled={!!busyAction} onClick={()=>setReviewDetailOpen(false)}>{text("← Torna alle pubblicazioni","← Back to publications")}</button><div className="aca-pz-actions">
                <button type="button" className="aca-btn" disabled={!!busyAction||reviewKeys.indexOf(reviewSelection)<=0} onClick={()=>selectReview(reviewKeys[reviewKeys.indexOf(reviewSelection)-1])}>{text("← Precedente","← Previous")}</button>
                <button type="button" className="aca-btn" disabled={!!busyAction||reviewKeys.indexOf(reviewSelection)<0||reviewKeys.indexOf(reviewSelection)>=reviewKeys.length-1} onClick={()=>selectReview(reviewKeys[reviewKeys.indexOf(reviewSelection)+1])}>{text("Successivo →","Next →")}</button>
              </div></div>
              {pubDetail?<><div className="aca-review-identity"><div><span className="aca-pz-kind">{pubDetail.kind==="THEME"?text("Tema Shopify","Shopify theme"):text("Contenuti negozio","Store content")}</span><OriginBadge actor={pubDetail.actor} language={language}/><h3>{pubDetail.title}</h3><span>{pubDetail.fieldTitle} · {pubDetail.sourceLocale.toUpperCase()} → {pubDetail.locale.toUpperCase()}{pubDetail.themeId?` · Tema ${pubDetail.themeId}`:""}</span></div>{pubBadge(pubDetail)}</div>
                <div className="aca-pz-toolbar"><ResourceLinks it={language==="it"} read={apiCall} gid={pubDetail.kind==="STANDARD"?pubDetail.resourceId:undefined} themeId={pubDetail.themeId} locale={pubDetail.locale}/>
                  <button type="button" className="aca-btn" disabled={!!busyAction} onClick={()=>pubDetail.kind==="THEME"?openThemeWork(pubDetail.workId,pubDetail.field):openInspectorJob({id:JSON.parse(pubDetail.id)[1],jobId:pubDetail.workId,status:pubDetail.status})}>{text("Apri lavoro →","Open job →")}</button>
                </div>
                <ContentContextCard gid={pubDetail.resourceId} field={pubDetail.kind==="THEME"?pubDetail.field:undefined} it={language==="it"}/>
                <div className="aca-a13-provenance"><span>{text("Origine lavoro","Job origin")}: <OriginBadge actor={pubDetail.actor} language={language}/></span>{pubDetail.approval?<span>{text("Approvazione","Approval")}: <OriginBadge actor={pubDetail.approval} language={language}/></span>:null}{pubDetail.publication?<span>{text("Pubblicazione","Publication")}: <OriginBadge actor={pubDetail.publication} language={language}/></span>:null}</div><div className="aca-pz-checklist">
                  <div><small>{text("Approvazione ACA","ACA approval")}</small><strong>{pubDetail.status==="OBSOLETE"?text("Campo archiviato","Archived field"):text("Approvata","Approved")}</strong><small>{formatDateTime(pubDetail.status==="OBSOLETE"?selectedThemeReview?.field.archivedFieldAt:pubDetail.approvedAt)}</small></div>
                  <div><small>{text("Controlli preliminari","Preflight checks")}</small><strong>{pubCheck(pubDetail)?.state==="READY"?text("Superati","Passed"):pubCheck(pubDetail)?.state==="ATTENTION"||pubCheck(pubDetail)?.state==="UNCERTAIN"?text("Da verificare","Needs attention"):text("Da controllare","Check required")}</strong><small>{text("Sorgente, destinazione, HTML, variabili e glossario","Source, destination, HTML, variables and glossary")}</small></div>
                  <div><small>{text("Stato Shopify","Shopify status")}</small><strong>{pubCheck(pubDetail)?.state==="VERIFIED"?text("Verificata","Verified"):pubDetail.status==="PUBLISHED"?text("Registrata in ACA","Recorded in ACA"):text("Non verificata","Not verified")}</strong><small>{pubCheck(pubDetail)?.verifiedAt?formatDateTime(pubCheck(pubDetail)?.verifiedAt):text("Nessuna rilettura in questa sessione","No read-back in this session")}</small></div>
                </div>
                {pubDetail.audit?<InfoCallout tone="orange">{pubDetail.audit}</InfoCallout>:null}
                {pubCheck(pubDetail)?.reason?<InfoCallout tone="orange">{pubCheck(pubDetail)?.reason}{pubCheck(pubDetail)?.checkedAt?<> · {text("Ultimo controllo","Last check")}: {formatDateTime(pubCheck(pubDetail)?.checkedAt)}</>:null}</InfoCallout>:null}
                {pubDetail.kind==="THEME"&&selectedThemeReview&&<ThemeSourceRecovery key={pubDetail.id+pubDetail.version} it={language==="it"} draftId={pubDetail.workId} fieldKey={pubDetail.field} revision={pubDetail.revision??null} source={pubDetail.source} obsolete={pubDetail.status==="OBSOLETE"} disabled={!!busyAction||!!pubDetail.claim||["PUBLISHING","TRANSLATING"].includes(selectedThemeReview.draft.status)} read={apiCall} confirm={askProjectConfirmation} perform={fn=>runReviewAction("theme-recovery",fn)} onDone={async data=>{
                  await loadThemeDrafts();setReviewOrigin("THEME");setReviewSearch(data.id);setReviewStatus(data.status==="OBSOLETE"?"OBSOLETE":"ALL");setReviewSelection(themeKey(data.id,data.key));setReviewDetailOpen(true);setReviewEditor(null);setThemeGlossaryCheck(null);setReviewMarks(null);autoReviewCheck.current=null;setReviewFeedback(text("Campo aggiornato. Storico conservato; nessuna modifica su Shopify.","Field updated. History preserved; Shopify unchanged."));
                }}/>}
                <ReviewComparison language={language} source={pubDetail.source} target={pubDetail.value} marks={activeMarks} sourceLabel={`${text("Originale","Original")} · ${pubDetail.sourceLocale.toUpperCase()}`} targetLabel={`${pubDetail.status==="OBSOLETE"?text("Traduzione storica","Historical translation"):text("Traduzione approvata","Approved translation")} · ${pubDetail.locale.toUpperCase()}`}/>
                {pubCheck(pubDetail)?.actualValue!==undefined?<div className="aca-ts-card"><h3>{text("Traduzione letta su Shopify","Translation read from Shopify")}</h3><ReviewPreview value={pubCheck(pubDetail)?.actualValue??""} language={language}/><p className="aca-muted-small">{text("Lettura della traduzione globale, non della pagina renderizzata o di una traduzione specifica di mercato.","Read of the global translation, not a rendered page or a market-specific translation.")}</p></div>:null}
                <div className="aca-review-history"><h3>{text("Storico","History")}</h3><p>{text("Approvata","Approved")}: {formatDateTime(pubDetail.approvedAt)}{pubDetail.status==="PUBLISHED"?` · ${text("Pubblicata in ACA","Published in ACA")}: ${formatDateTime(pubDetail.date)}`:""}</p>
                  {pubDetail.note?<p>{pubDetail.note}</p>:null}
                  <ManualExceptionHistory issues={reviewItem?.validationIssues??selectedThemeReview?.field.validationIssues} language={language}/>
                  {selectedThemeReview?.field.revisionHistory?.length?<details className="aca-review-technical"><summary>{text("Versioni precedenti","Previous versions")} ({selectedThemeReview.field.revisionHistory.length})</summary>{[...selectedThemeReview.field.revisionHistory].reverse().map((previous,i)=><div key={i}><p>{statusBadge(previous.status)} · {formatDateTime(previous.publishedAt??previous.reviewedAt??previous.reopenedAt)}</p>{previous.sourceKey?<p className="aca-muted-small">{text("Chiave precedente","Previous key")}: {previous.sourceKey}</p>:null}{previous.sourceChanged&&previous.sourceValue?<><b>{text("Originale precedente","Previous source")}</b><ReviewPreview value={previous.sourceValue} language={language}/></>:null}<ReviewPreview value={previous.value} language={language}/>{previous.reviewNote?<p>{previous.reviewNote}</p>:null}</div>)}</details>:null}
                  <details className="aca-review-technical"><summary>{text("Identificativi tecnici","Technical identifiers")}</summary><p>{pubDetail.resourceId} · {pubDetail.field} · {pubDetail.workId}</p></details>
                </div>
                <div className="aca-pz-actions">
                  {(pubDetail.kind==="STANDARD"?workspaceReady&&!!focusedReviewJob&&canArchive("STANDARD",focusedReviewJob.status)&&reviewItem?.publicationDecision?.decision!=="IN_PROGRESS"&&pubCheck(pubDetail)?.state!=="UNCERTAIN":pubDetail.status!=="OBSOLETE"&&!["PUBLISHING","TRANSLATING"].includes(selectedThemeReview?.draft.status??"")&&pubCheck(pubDetail)?.state!=="UNCERTAIN")?<button type="button" className="aca-btn" disabled={!!busyAction} onClick={()=>pubDetail.kind==="STANDARD"?reopenReview():reopenThemeField()}>{text("Riapri in revisione","Reopen for review")}</button>:null}
                  {pubDetail.status==="PUBLISHED"?<button type="button" className="aca-btn aca-btn-primary" disabled={!!busyAction} onClick={()=>checkPublications([pubDetail])}>{text("Verifica su Shopify","Verify on Shopify")}</button>:null}
                  {pubDetail.status==="APPROVED"&&(pubDetail.claim||pubCheck(pubDetail)?.state==="UNCERTAIN")?<button type="button" className="aca-btn" disabled={!!busyAction} onClick={()=>reconcilePub(pubDetail)}>{text("Verifica e riconcilia","Verify and reconcile")}</button>:null}
                  {batchEligible(pubDetail,pubCheck(pubDetail))?<><button type="button" className="aca-btn" disabled={!!busyAction} onClick={()=>checkPublications([pubDetail])}>{text("Controlla prima di pubblicare","Check before publishing")}</button><button type="button" className="aca-btn aca-btn-primary" disabled={!!busyAction||pubCheck(pubDetail)?.state!=="READY"} onClick={()=>sendPublications([pubDetail])}>{text("Pubblica su Shopify","Publish to Shopify")}</button></>:null}
                </div>
                <p className="aca-muted-small">{text("Una nuova revisione conserva lo storico; la pubblicazione necessita di conferma. Non modificare contemporaneamente lo stesso contenuto su Shopify.","A new review retains history; publication requires confirmation. Avoid simultaneous edits to the same content on Shopify.")}</p>
              </>:<p role="status">{text("Dettaglio in aggiornamento o non più disponibile.","Detail loading or no longer available.")}</p>}
            </div>
          </Card>}
        </div>:null}

        {workspacePage!=="publish"?<>
        {activeTab === "review" ? (
          <div className="aca-layout-review aca-review-studio">
            {reviewFeedback?<div role="status" className="aca-review-feedback">{reviewFeedback}</div>:null}
            {reviewActionError?<InfoCallout tone="orange">{reviewActionError}</InfoCallout>:null}
            {reviewConfirmation?<ReviewConfirmDialog confirmation={reviewConfirmation} language={language} onCancel={()=>setReviewConfirmation(null)} onConfirm={()=>{if(busyAction)return;const confirm=reviewConfirmation.confirm;setReviewConfirmation(null);void confirm();}}/>:null}
            <div className="aca-ry-list" hidden={reviewDetailOpen}>
            <section className="aca-review-overview">
              <div className="aca-review-overview-head">
                <div><h2>{text("Revisione traduzioni","Translation review")}</h2><p>{text("Controlla i testi, applica le correzioni e approva prima di pubblicare.","Check text, apply corrections and approve before publishing.")}</p></div>
                <div className="aca-actions">{reviewStatus!=="ALL"?<button type="button" className="aca-btn" disabled={Boolean(busyAction)||editorDirty} onClick={()=>{resetReviewFilters();setReviewOrigin("ALL");setReviewStatus("ALL");}}>{language==="it"?"Torna alla coda":"Back to queue"}</button>:null}
                <button type="button" className="aca-btn" disabled={Boolean(busyAction) || reviewPageLoading || themeDraftsLoading || editorDirty} onClick={refreshReview}>{language === "it" ? "↻ Aggiorna" : "↻ Refresh"}</button></div>
              </div>
              <div className="aca-review-kpis">
                {[
                  {status:"ALL", label:language === "it" ? "Da revisionare" : "To review", statuses:["VALIDATED","NEEDS_REVIEW"], themes:["NEEDS_REVIEW","FAILED","VALIDATION_FAILED"]},
                  {status:"NEEDS_REVIEW", label:language === "it" ? "Richiede attenzione" : "Needs attention", statuses:["NEEDS_REVIEW"], themes:["NEEDS_REVIEW"]},
                  {status:"REJECTED",label:language==="it"?"Scartate":"Discarded",statuses:["REJECTED"],themes:["DISCARDED","REJECTED"]},
                  {status:"APPROVED", label:language === "it" ? "Approvate" : "Approved", statuses:["APPROVED"], themes:["APPROVED"]},
                  {status:"PUBLISHED", label:language === "it" ? "Pubblicate" : "Published", statuses:["PUBLISHED"], themes:["PUBLISHED"]},
                ].filter(kpi=>!["APPROVED","PUBLISHED"].includes(kpi.status)).map(kpi => {
                  const standardCount = reviewOrigin === "THEME" ? 0 : reviewPageReady ? kpi.statuses.reduce((sum,key) => sum + (reviewPageData?.counts?.[key] ?? 0),0) : null;
                  const themeCount = reviewOrigin === "STANDARD" ? 0 : themeDraftsLoading || themeDraftsError ? null : scopedThemeReviews.filter(({field}) => kpi.themes.includes(field.itemStatus ?? "")).length;
                  return <button key={kpi.status} type="button" className={`aca-review-kpi ${reviewStatus === kpi.status ? "aca-review-kpi-active" : ""}`} aria-pressed={reviewStatus === kpi.status} disabled={Boolean(busyAction) || editorDirty} onClick={() => {setReviewStatus(kpi.status);setReviewPageNumber(1);setSelectedReviewIds([]);selectReview("");}}>
                    <span>{kpi.label}</span><strong>{standardCount === null || themeCount === null ? "—" : standardCount + themeCount}</strong>
                    <small>{kpi.status === "NEEDS_REVIEW" ? (language === "it" ? "Sottoinsieme della coda" : "Subset of queue") : (language === "it" ? "Nell'ambito dei filtri" : "Within filters")}</small>
                  </button>;
                })}
              </div>
              <p className="aca-muted-small">{language==="it"?"Conteggi standard nell'ambito dei filtri; per i temi, ultime 100 bozze e quelle archiviate/ripristinate.":"Standard counts within filter scope; theme counts cover the latest 100 drafts plus archived/restored drafts."}</p>
            </section>
            <Card title={text("Coda di revisione unificata","Unified review queue")}>
              <fieldset className="aca-review-filter-set" disabled={Boolean(busyAction) || editorDirty}>
                <input className="aca-review-search" aria-label={language === "it" ? "Cerca traduzioni" : "Search translations"} placeholder={language === "it" ? "Cerca titolo, testo, campo o ID…" : "Search title, text, field or ID…"}
                  value={reviewSearch} onChange={event => {setReviewSearch(event.target.value);setReviewPageNumber(1);setSelectedReviewIds([]);selectReview("");}} style={inputStyle}/>
                <div className="aca-review-filters">
                  <select aria-label={text("Provenienza lavoro","Job provenance")} style={inputStyle} value={reviewCreationOrigin} onChange={e=>{setReviewCreationOrigin(e.target.value);setReviewPageNumber(1);setSelectedReviewIds([]);selectReview("");}}><option value="ALL">{text("Manuale e automazione","Manual and automation")}</option><option value="MANUAL">{text("Manuale","Manual")}</option><option value="AUTOMATIC">{text("Automazione","Automation")}</option></select><select aria-label={language === "it" ? "Origine revisione" : "Review origin"} value={reviewOrigin} onChange={event => {setReviewOrigin(event.target.value as "ALL" | "STANDARD" | "THEME");setReviewPageNumber(1);setSelectedReviewIds([]);selectReview("");}} style={inputStyle}>
                    <option value="ALL">{language === "it" ? "Tutte le origini" : "All origins"}</option><option value="STANDARD">{language === "it" ? "Traduzioni standard" : "Standard translations"}</option><option value="THEME">{language === "it" ? "Temi Shopify" : "Shopify themes"}</option>
                  </select>
                  <select aria-label={uiTranslate("Review target language", language)} value={reviewLocale} onChange={event => {setReviewLocale(event.target.value);setReviewPageNumber(1);setSelectedReviewIds([]);selectReview("");}} style={inputStyle}>
                    <option value="ALL">{uiTranslate("All languages",language)}</option>
                    {Array.from(new Set([...reviewLocales, ...jobs.map(job=>job.targetLocale), ...themeDrafts.map(d=>d.targetLocale), ...(reviewPageData?.items ?? []).map(item=>item.job.targetLocale)])).sort().map(locale=><option key={locale} value={locale}>{glossaryLocaleName(locale)} ({locale.toUpperCase()})</option>)}
                  </select>
                  <select aria-label={uiTranslate("Review resource type",language)} value={reviewType} onChange={event=>{setReviewType(event.target.value);setReviewPageNumber(1);setSelectedReviewIds([]);selectReview("");}} style={inputStyle}>
                    <option value="ALL">{uiTranslate("All resource types",language)}</option>
                    {Array.from(new Set([...reviewTypes,...resourceTypes,...themeCoverageTypes])).sort().map(type=><option key={type} value={type}>{reviewResourceLabel(type,language)}</option>)}
                  </select>
                  <select aria-label={uiTranslate("Review status",language)} value={reviewStatus} onChange={event=>{setReviewStatus(event.target.value);setReviewPageNumber(1);setSelectedReviewIds([]);selectReview("");}} style={inputStyle}>
                    {[
                      ["ALL",language==="it"?"Coda da revisionare":"Review queue"],["VALIDATED",uiTranslate("Validated",language)],["NEEDS_REVIEW",uiTranslate("Needs review",language)],
                      ["APPROVED",uiTranslate("Approved (history)",language)],["PUBLISHED",uiTranslate("Published (history)",language)],["REJECTED",language==="it"?"Scartate / rifiutate (storico)":"Discarded / rejected (history)"],
                      ["VALIDATION_FAILED",language==="it"?"Tema: validazione fallita":"Theme: validation failed"],["FAILED",language==="it"?"Tema: errore":"Theme: failed"],
                     ].filter(([value])=>!["APPROVED","PUBLISHED"].includes(value)).map(([value,label])=><option key={value} value={value}>{label}</option>)}
                  </select>
                  <select aria-label={language==="it"?"Ordinamento standard":"Standard sort"} value={reviewSort} onChange={event=>{setReviewSort(event.target.value);setReviewPageNumber(1);setSelectedReviewIds([]);selectReview("");}} style={inputStyle}>
                    <option value="priority">{language==="it"?"Standard: priorità":"Standard: priority"}</option><option value="recent">{language==="it"?"Standard: più recenti":"Standard: newest"}</option>
                  </select>
                  <button type="button" className="aca-btn" onClick={()=>{resetReviewFilters();setReviewOrigin("ALL");setReviewStatus("ALL");}}>{language==="it"?"Azzera filtri":"Reset filters"}</button>
                </div>
              </fieldset>
              <div className="aca-review-count-row">
                <span>{language==="it"?"Totale standard":"Standard total"}: {reviewOrigin==="THEME" ? 0 : !reviewPageReady ? "—" : ["FAILED","VALIDATION_FAILED"].includes(reviewStatus) ? 0 : reviewPageData?.total ?? 0}</span>
                <span>{language==="it"?"Proposte tema filtrate":"Filtered theme proposals"}: {(themeDraftsLoading || themeDraftsError) && reviewOrigin!=="STANDARD" ? "—" : themeReviewEntries.length}</span>
              </div>
              {reviewOrigin !== "THEME" && (reviewStatus === "ALL" || reviewStatus === "VALIDATED") ? <div className="aca-review-batch">
                <div className="aca-actions">
                  <button type="button" className="aca-btn" disabled={!reviewReady || Boolean(busyAction) || editorDirty || !standardReviewEntries.some(({item})=>bulkEligible(item))} onClick={()=>setSelectedReviewIds(standardReviewEntries.filter(({item})=>bulkEligible(item)).map(({item})=>item.id))}>{language==="it"?"Seleziona idonee nella pagina":"Select eligible on page"}</button>
                  {selectedReviewIds.length>0?<button type="button" className="aca-btn" disabled={Boolean(busyAction)} onClick={()=>setSelectedReviewIds([])}>{language==="it"?"Deseleziona":"Clear"}</button>:null}
                  {bulkTargets.length>0?<button type="button" className="aca-btn aca-btn-primary" disabled={!reviewReady || Boolean(busyAction) || editorDirty} onClick={()=>void bulkApproveSelected()}>{language==="it"?`Approva ${bulkTargets.length} selezionate`:`Approve ${bulkTargets.length} selected`}</button>:null}
                </div>
                <p className="aca-muted-small">{language==="it"?"Selezione multipla disponibile solo per i job standard tecnicamente validi senza avvisi contestuali.":"Bulk selection applies only to technically valid standard jobs without contextual warnings."}</p>
              </div>:null}
              {themeDraftsError && reviewOrigin!=="STANDARD"?<InfoCallout tone="orange">{themeDraftsError}</InfoCallout>:null}
              {reviewPageError && reviewOrigin!=="THEME"?<InfoCallout tone="orange">{reviewPageError}</InfoCallout>:null}
              {!reviewReady ? <p role="status" className="aca-muted-small">{language==="it"?"Coda in aggiornamento o non disponibile.":"Queue loading or unavailable."}</p> : reviewKeys.length===0 ? <EmptyState title={language==="it"?"Nessuna traduzione nei filtri":"No matching translations"} text={language==="it"?"Cambia i filtri o apri lo storico delle approvate e pubblicate.":"Change filters or open approved and published history."}/> : null}
              <label className="aca-workspace-group-toggle"><input type="checkbox" checked={groupReview} disabled={!!busyAction||editorDirty} onChange={event=>setGroupReview(event.target.checked)}/>{language==="it"?"Raggruppa per contenuto (pagina corrente)":"Group by content (current page)"}</label>
              {workspaceError?<InfoCallout tone="orange">{language==="it"?"Scarto non disponibile: aggiorna la coda.":"Discard unavailable: refresh the queue."}</InfoCallout>:null}
              {reviewReady ? <div className="aca-review-list">
                {themeReviewEntries.map(({draft,field},index)=><div key={themeKey(draft.id,field.key)}>
                  {groupReview&&(index===0||themeGroup(themeReviewEntries[index-1])!==themeGroup({draft}))?<div className="aca-workspace-group-title">{themeResourceName(draft.resourceGid,language==="it")} · {draft.targetLocale.toUpperCase()}</div>:null}
                  <div className="aca-review-choice">
                  <span className="aca-review-selection-spacer" aria-hidden="true"/>
                  <button type="button" className={`aca-review-row ${reviewSelection===themeKey(draft.id,field.key)?"aca-review-row-active":""}`} aria-pressed={reviewSelection===themeKey(draft.id,field.key)} disabled={Boolean(busyAction)}
                    aria-label={`${language==="it"?"Revisiona proposta tema":"Review theme proposal"}: ${field.key}`} onClick={()=>{const key=themeKey(draft.id,field.key);if(key!==reviewSelection)confirmReviewExit(()=>selectReview(key));else setReviewDetailOpen(true);}}>
                    <div><ContentIdentity gid={draft.resourceGid} field={field.key} it={language==="it"}><strong className="aca-review-field-name">{reviewFieldTitle(field.key,language)}</strong>
                      <div className="aca-review-row-preview">{reviewExcerpt(field.sourceValue??"")||"—"}</div><div className="aca-muted-small">{language==="it"?"Bozza tema Shopify":"Shopify theme draft"} · IT → {draft.targetLocale.toUpperCase()}</div></ContentIdentity></div>
                    <div className="aca-review-row-status"><OriginBadge actor={themeFieldOrigin(field)} language={language}/>{statusBadge(field.itemStatus??"PENDING")}<div className="aca-muted-small">QA {field.validationPassed===true?"PASS":field.validationPassed===false?"FAIL":"—"} · DeepL</div></div>
                  </button>
                </div></div>)}
                {reviewOrigin !== "THEME" ? standardReviewEntries.map(({job,item},index)=><div key={standardKey(item.id)}>
                  {groupReview&&(index===0||standardGroup(standardReviewEntries[index-1])!==standardGroup({job,item}))?<div className="aca-workspace-group-title">{reviewResourceTitle(item,language)} · {job.targetLocale.toUpperCase()}</div>:null}
                  <div className="aca-review-choice">
                  <input type="checkbox" aria-label={`${language==="it"?"Seleziona":"Select"} ${reviewFieldTitle(item.field?.key,language)} ${item.id}`} checked={selectedReviewIds.includes(item.id)} disabled={!bulkEligible(item)||Boolean(busyAction)||editorDirty}
                    onChange={event=>setSelectedReviewIds(current=>event.target.checked?[...new Set([...current,item.id])]:current.filter(id=>id!==item.id))}/>
                  <button type="button" className={`aca-review-row ${reviewSelection===standardKey(item.id)?"aca-review-row-active":""}`} aria-pressed={reviewSelection===standardKey(item.id)} disabled={Boolean(busyAction)}
                    onClick={()=>{const key=standardKey(item.id);if(key!==reviewSelection)confirmReviewExit(()=>selectReview(key));else setReviewDetailOpen(true);}}>
                    <div><ContentIdentity gid={item.field?.resource?.shopifyResourceId} it={language==="it"}><strong className="aca-review-field-name">{reviewResourceTitle(item,language)}</strong>
                      <div className="aca-muted-small">{reviewFieldTitle(item.field?.key,language)} · {job.sourceLocale.toUpperCase()} → {job.targetLocale.toUpperCase()}</div>
                      <div className="aca-review-row-preview">{reviewExcerpt(item.sourceValue)||"—"}</div></ContentIdentity></div>
                    <div className="aca-review-row-status"><OriginBadge actor={jobCreationOrigin(job.origin,job.automationKey)} language={language}/>{statusBadge(item.status)}<div className="aca-muted-small">QA {qualitySnapshot(item).score??"—"} · IA {item.aiReviewScore??"—"}</div>
                    <ContextReviewBadge item={item} language={language}/></div>
                  </button>
                </div></div>):null}
              </div>:null}
              {reviewOrigin !== "THEME" ? <div className="aca-actions aca-review-pagination">
                <button type="button" className="aca-btn" disabled={!reviewReady||reviewPageNumber<=1||Boolean(busyAction)||editorDirty} onClick={()=>{setSelectedReviewIds([]);setReviewPageNumber(n=>Math.max(1,n-1));selectReview("");}}><UiText value="Previous"/></button>
                <span className="aca-muted-small">{language==="it"?"Pagina standard":"Standard page"} {reviewPageNumber}/{reviewPageReady?reviewPageData?.pages??1:"—"}</span>
                <button type="button" className="aca-btn" disabled={!reviewReady||reviewPageNumber>=(reviewPageData?.pages??1)||Boolean(busyAction)||editorDirty} onClick={()=>{setSelectedReviewIds([]);setReviewPageNumber(n=>n+1);selectReview("");}}><UiText value="Next"/></button>
              </div>:null}
            </Card>
            </div>
            <div className="aca-ry-detail" hidden={!reviewDetailOpen}>
            <Card title={language==="it"?"Revisione traduzione":"Translation review"}>
              <div className="aca-ry-toolbar aca-13c4-review-toolbar"><button type="button" className="aca-btn" disabled={Boolean(busyAction)} onClick={()=>confirmReviewExit(()=>setReviewDetailOpen(false))}>← {language==="it"?"Torna all’elenco":"Back to list"}</button>
              {(themeEditable||canApproveItem)?<button type="button" className="aca-btn aca-btn-primary" disabled={Boolean(busyAction)} onClick={focusReviewEditor}>{language==="it"?"Apri editor":"Open editor"}</button>:null}</div>
              {reviewReady && reviewSelection ? <div className="aca-review-detail-nav">
                <span className="aca-muted-small">{language==="it"?"Elemento nella lista":"Item in list"} {Math.max(0,reviewKeys.indexOf(reviewSelection)+1)}/{reviewKeys.length}</span>
                <div className="aca-actions">
                  <button type="button" className="aca-btn" disabled={Boolean(busyAction)||reviewKeys.indexOf(reviewSelection)<=0} onClick={()=>confirmReviewExit(()=>selectReview(reviewKeys[reviewKeys.indexOf(reviewSelection)-1]))}>← {language==="it"?"Precedente":"Previous"}</button>
                  <button type="button" className="aca-btn" disabled={Boolean(busyAction)||reviewKeys.indexOf(reviewSelection)>=reviewKeys.length-1} onClick={()=>confirmReviewExit(()=>selectReview(reviewKeys[Math.max(0,reviewKeys.indexOf(reviewSelection)+1)]))}>{language==="it"?"Successivo":"Next"} →</button>
                </div>
              </div>:null}
              {selectedThemeReview ? <div className="aca-column-stack">
                <div className="aca-review-identity"><div><span className="aca-unified-job-origin">{language==="it"?"Bozza tema Shopify":"Shopify theme draft"}</span><h3>{themeResourceName(selectedThemeReview.draft.resourceGid,language==="it")}</h3><span>{reviewFieldTitle(selectedThemeReview.field.key,language)} · IT → {selectedThemeReview.draft.targetLocale.toUpperCase()}</span></div>{statusBadge(selectedThemeReview.field.itemStatus)}</div>
                <div className="aca-ry-toolbar"><ResourceLinks it={language==="it"} read={apiCall} themeId={selectedThemeReview.draft.themeId} locale={selectedThemeReview.draft.targetLocale}/><button type="button" className="aca-btn" disabled={Boolean(busyAction)} onClick={()=>confirmReviewExit(()=>openThemeWork(selectedThemeReview.draft.id,selectedThemeReview.field.key))}>{language==="it"?"Apri lavoro →":"Open job →"}</button></div>
                <ContentContextCard gid={selectedThemeReview.draft.resourceGid} field={selectedThemeReview.field.key} it={language==="it"}/>
                <details className="aca-review-technical"><summary>{language==="it"?"Identificativi tecnici":"Technical identifiers"}</summary><div>{selectedThemeReview.draft.resourceGid}</div><div>{language==="it"?"Tema":"Theme"}: {selectedThemeReview.draft.themeId}</div><div>{selectedThemeReview.field.key}</div><div>{selectedThemeReview.draft.id}</div></details>
                <div className="aca-stat-grid-3">
                  <MiniStat label={language==="it"?"Validazione tecnica":"Technical validation"} value={selectedThemeReview.field.validationPassed===true?"PASS":selectedThemeReview.field.validationPassed===false?"FAIL":"—"}/>
                  <MiniStat label={language==="it"?"Qualità IA (stima)":"AI quality (estimate)"} value={selectedThemeReview.field.aiReview&&selectedThemeReview.field.aiReview.revision===(selectedThemeReview.field.reviewRevision??null)?String(selectedThemeReview.field.aiReview.score)+"/100":"—"}/>
                  <MiniStat label={language==="it"?"Pubblicazione":"Publication"} value={selectedThemeReview.draft.status==="PUBLISHING"&&selectedThemeReview.field.publicationClaim?(language==="it"?"Da verificare":"Needs verification"):selectedThemeReview.field.itemStatus==="PUBLISHED"?(language==="it"?"Verificata":"Verified"):selectedThemeReview.field.expectedTargetDigest?(language==="it"?"Versione precedente online":"Previous version online"):(language==="it"?"Non pubblicata":"Not published")}/>
                </div>
                <div className="aca-a13-provenance">{text("Origine lavoro","Job origin")}: <OriginBadge actor={themeFieldOrigin(selectedThemeReview.field)} language={language}/></div><ReviewComparison language={language} source={selectedThemeReview.field.sourceValue??""} target={editor.value} marks={activeMarks} sourceLabel={language==="it"?"Originale (IT)":"Source (IT)"} targetLabel={editor.value!==initialReviewValue?(language==="it"?"Traduzione nell’editor":"Editor translation"):(language==="it"?"Traduzione salvata":"Saved translation")}/>
                <div className="aca-ts-card aca-13c1-ai aca-13c2-review">
                  <header className="aca-ts-head"><div><h3>{language==="it"?"Revisione IA contestuale":"Context-aware AI review"}</h3><p>{language==="it"?"Valuta significato, grammatica e regole del glossario sul testo salvato.":"Assess meaning, grammar and glossary rules on the saved text."}</p></div>
                  {themeEditable?<button type="button" className="aca-btn" disabled={Boolean(busyAction)||editor.value!==initialReviewValue||guideDecisions.length>0||guideDraftDirty||!selectedThemeReview.field.translatedValue||!selectedThemeReview.field.sourceValue} onClick={reviewThemeWithAi}>{busyAction==="theme-ai-review"?text("Analisi in corso…","Analyzing…"):savedThemeReport?text("Riesegui analisi IA","Rerun AI review"):text("Revisiona con IA","Review with AI")}</button>:null}</header>
                  {savedThemeReport?(()=>{
                    const report=savedThemeReport;
                    return <><AiReviewOverview language={language} score={report.score} provider={report.provider} model={report.model} reviewedAt={report.reviewedAt} automatic={report.automatic} complete={report.context.complete} occurrences={report.context.totalOccurrences} analyzed={report.context.rows.length}/>
                    {!themeReportCurrent?<InfoCallout tone="orange">{text("Analisi precedente salvata: il testo o la versione è cambiata. Le osservazioni restano consultabili; riesegui l’analisi solo se necessario.","Previous saved review: text or version changed. Observations remain available; rerun only if needed.")}</InfoCallout>:null}
                    {themeReportCurrent&&(editor.value!==initialReviewValue||report.rulesChanged)?<InfoCallout tone="orange">{language==="it"?"Il risultato riguarda il testo e le regole al momento dell'analisi. Ricontrolla le modifiche.":"The result refers to the text and rules at review time. Recheck changes."}</InfoCallout>:null}
                    {!report.context.complete?<InfoCallout tone="orange">{text("Analisi incompleta: verifica il testo manualmente.","Incomplete analysis: check text manually.")}</InfoCallout>:null}
                    {report.issues.length||report.context.complete?<AiReviewIssues issues={report.issues} language={language}/>:null}
                    {report.context.rows.length>0?<details className="aca-13c2-context"><summary>{language==="it"?"Dettaglio contesto e glossario":"Context and glossary details"}</summary>{report.context.rows.map(row=><div key={row.id} className="aca-ts-field"><strong>{row.sourceMatch} → {row.targetForm??"—"}</strong><small>{row.sourceRole} → {row.targetRole} · {row.verdict}</small><p>{row.explanation}</p></div>)}</details>:null}
                    {report.suggestedTranslation&&report.correction.state==="VALIDATED"?<div className="aca-review-suggestion aca-13c1-suggestion"><div className="aca-13c2-batch-head"><strong>{language==="it"?"Traduzione suggerita dall’IA":"AI suggested translation"}</strong><Pill tone={themeReportCurrent?"green":"orange"} text={themeReportCurrent?text("Validata tecnicamente","Technically validated"):text("Proposta precedente","Previous proposal")}/></div><ReviewPreview value={report.suggestedTranslation} language={language}/><ReviewDifference before={selectedThemeReview.field.translatedValue??""} after={report.suggestedTranslation} language={language}/><div className="aca-actions">{themeEditable?<button type="button" className="aca-btn aca-btn-primary" disabled={Boolean(busyAction)||!themeReportCurrent||report.rulesChanged||!!selectedThemeReview.field.aiAutoError} onClick={()=>restoreReviewChoice(report.suggestedTranslation!)}>{language==="it"?"Usa suggerimento IA":"Use AI suggestion"}</button>:null}{themeEditable?<button type="button" className="aca-btn" disabled={Boolean(busyAction)} onClick={()=>restoreReviewChoice(initialReviewValue)}>{text("Mantieni traduzione","Keep translation")}</button>:null}</div></div>:<InfoCallout tone={report.correction.state==="BLOCKED"?"orange":"blue"}>{report.correction.state==="BLOCKED"?text("Correzione non adottabile: non supera i controlli tecnici.","Correction not available: technical validation failed."):text("Nessuna correzione validata disponibile. Puoi mantenere la traduzione o modificarla manualmente.","No validated correction available. You can keep or manually edit the translation.")}</InfoCallout>}</>;
                  })():<p role="status">{busyAction==="theme-ai-review"?text("Analisi IA in corso…","AI analysis in progress…"):selectedThemeReview.field.aiAutoError?text("Analisi automatica non riuscita. Riprova manualmente.","Automatic analysis failed. Retry manually."):text("Nessuna analisi salvata per questa versione.","No analysis saved for this version.")}</p>}
                </div>
                {selectedThemeReview.field.errorMessage?<InfoCallout tone="orange">{selectedThemeReview.field.errorMessage}</InfoCallout>:null}
                {selectedThemeReview.field.itemStatus==="VALIDATION_FAILED"?<InfoCallout tone="orange">{language==="it"?"Validazione precedente fallita: correggi il testo e ripeti il controllo.":"Previous validation failed: edit the text and check again."}</InfoCallout>:null}
                {selectedThemeReview.field.expectedTargetDigest?<InfoCallout tone="blue">{language==="it"?"La versione precedente resta pubblicata su Shopify fino alla nuova pubblicazione esplicita.":"The previous version stays live until explicit publication."}</InfoCallout>:null}
                {selectedThemeReview.draft.status==="PUBLISHING"?<InfoCallout tone="orange">{language==="it"?"Pubblicazione da verificare. Ricarica e verifica su Shopify: non verrà ripetuta una scrittura incerta.":"Publication requires verification. Reload and verify on Shopify; an uncertain write will not be repeated."}</InfoCallout>:null}
                {themeEditable?<div className="aca-review-history">
                  <HtmlFormatRepairPanel key={reviewSelection+"|"+editor.value} source={selectedThemeReview.field.sourceValue??""} value={editor.value} it={language==="it"} disabled={!!busyAction||guideDraftDirty||guideDecisions.length>0} onApply={value=>{if(!updateReviewValue(value))return;if(selectedThemeReview)checkThemeGlossary(value,null);else checkReviewValue(value,null);}}/>
                  <Field label={language==="it"?"Testo tema da approvare":"Theme text to approve"}><textarea ref={reviewTextArea} value={editor.value} disabled={Boolean(busyAction)||guideDraftDirty} onChange={event=>updateReviewValue(event.target.value)} style={{...inputStyle,minHeight:140,resize:"vertical"}} maxLength={25000}/></Field>
                  {protectedWarning?<InfoCallout tone="orange">{language==="it"?"Modifica bloccata: mantieni le variabili e i termini protetti presenti.":"Edit blocked: preserve existing variables and protected terms."}</InfoCallout>:null}
                  <Field label={language==="it"?"Nota di revisione (facoltativa)":"Review note (optional)"}><textarea value={editor.note} maxLength={5000} disabled={Boolean(busyAction)} onChange={event=>setReviewEditor({...editor,note:event.target.value})} style={{...inputStyle,minHeight:65,resize:"vertical"}}/></Field>
                  <p className="aca-muted-small">{language==="it"?"Mantieni tag HTML, link e placeholder. Le modifiche vengono salvate e rivalidate solo con Approva.":"Preserve HTML tags, links and placeholders. Approve saves and revalidates the edited text."}</p>
                  {editorDirty?<><ReviewPreview value={editor.value} language={language}/><ReviewDifference before={initialReviewValue} after={editor.value} language={language}/><button type="button" className="aca-btn" disabled={Boolean(busyAction)} onClick={discardReviewEdits}>{language==="it"?"Annulla modifiche":"Discard edits"}</button></>:null}
                </div>:null}
                <div className="aca-review-history">
                  <h3>{language==="it"?"Glossario attuale":"Current glossary"}</h3>
                  <p className="aca-muted-small">{language==="it"?"Controlla il testo sorgente salvato e la traduzione con le regole attuali. Nessuna chiamata a DeepL o scrittura su Shopify.":"Check the saved source and translation against current rules. No DeepL call or Shopify write."}</p>
                  <ActionButton label={language==="it"?"Controlla glossario":"Check glossary"} actionKey="check-theme-glossary" busyAction={busyAction} disabled={!selectedThemeReview.field.sourceValue||!editor.value.trim()||guideDraftDirty} onClick={()=>checkThemeGlossary()}/>
                  {guidedPanel}
                  {activeThemeCheck?<div className="aca-column-stack">
                    <InfoCallout tone={activeThemeCheck.validation.passed?"green":"orange"}>{activeThemeCheck.validation.passed?(language==="it"?"Validazione attuale superata":"Current validation passed"):(language==="it"?"Controllo non superato":"Current check failed")}</InfoCallout>
                    <strong>{language==="it"?"Regole applicabili":"Applicable rules"}: {activeThemeCheck.rules.length}</strong>
                    {activeThemeCheck.rules.map((rule,index)=><div key={index}><strong>{rule.sourceTerm}</strong> → {rule.targetTerm??(language==="it"?"Mantieni originale":"Keep original")} · {language==="it"?({PREFERRED_TRANSLATION:"Obbligatoria",DO_NOT_TRANSLATE:"Protetta",FORBIDDEN_TRANSLATION:"Vietata"} as Record<string,string>)[rule.ruleType]??rule.ruleType:rule.ruleType}</div>)}
                    {!activeThemeCheck.rules.length?<p>{language==="it"?"Nessuna regola esatta o variante corrispondente.":"No matching exact rule or variant."}</p>:null}
                    {activeThemeCheck.validation.issues.map((issue,index)=><p key={index}>{issue.severity} · {language==="it"&&issue.message==="HTML structure was changed during translation."?"La struttura HTML della traduzione non corrisponde all’originale. Ripristina i tag richiesti.":issue.message}</p>)}
                  </div>:null}
                </div>
                {selectedThemeReview.field.reviewNote?<p><strong>{language==="it"?"Nota di revisione":"Review note"}:</strong> {selectedThemeReview.field.reviewNote}</p>:null}
                {selectedThemeReview.field.discardHistory?.length?<details className="aca-review-technical"><summary>{language==="it"?"Storico scarti":"Discard history"} ({selectedThemeReview.field.discardHistory.length})</summary>{selectedThemeReview.field.discardHistory.map((h,i)=><div key={i}><p>{formatDateTime(h.reopenedAt)} · {h.note??"—"}</p><ReviewPreview value={h.value} language={language}/></div>)}</details>:null}
                <ManualExceptionHistory issues={selectedThemeReview.field.validationIssues} language={language}/>
                {Boolean(selectedThemeReview.field.revisionHistory?.length)?<details className="aca-review-technical"><summary>{language==="it"?"Versioni precedenti":"Previous versions"} ({selectedThemeReview.field.revisionHistory?.length??0})</summary>
                  {[...(selectedThemeReview.field.revisionHistory??[])].reverse().map((previous,index)=><div key={index}><p>{statusBadge(previous.status)} · {formatDateTime(previous.publishedAt??previous.reviewedAt??previous.reopenedAt)}</p>{previous.sourceKey?<p className="aca-muted-small">{text("Chiave precedente","Previous key")}: {previous.sourceKey}</p>:null}{previous.sourceChanged&&previous.sourceValue?<><b>{text("Originale precedente","Previous source")}</b><ReviewPreview value={previous.sourceValue} language={language}/></>:null}<ReviewPreview value={previous.value} language={language}/>{previous.reviewNote?<p>{previous.reviewNote}</p>:null}</div>)}
                </details>:null}
                <p className="aca-muted-small">{language==="it"?"Approvazione e pubblicazione rimangono separate.":"Approval and publication remain separate."}</p>
                {["APPROVED","PUBLISHED","DISCARDED","REJECTED"].includes(selectedThemeReview.field.itemStatus??"")&&Boolean(selectedThemeReview.field.translatedValue)&&selectedThemeReview.draft.status!=="PUBLISHING"&&selectedThemeReview.field.sourceValue?<div className="aca-actions"><ActionButton label={language==="it"?"Riapri campo tema":"Reopen theme field"} actionKey="reopen-theme-field" busyAction={busyAction} onClick={()=>reopenThemeField()}/></div>:null}
                {themeEditable&&selectedThemeReview.field.sourceChangedOnReopen?<div className="aca-13c2-batch" role="status">{text("Originale aggiornato da Shopify. La traduzione precedente è conservata come proposta: verifica significato, glossario e variabili prima di approvarla.","Original refreshed from Shopify. Previous translation retained as a proposal; verify meaning, glossary and variables before approval.")}</div>:null}
                {themeEditable&&Boolean(selectedThemeReview.field.revisionHistory?.length)&&!selectedThemeReview.field.revisionHistory?.at(-1)?.sourceChanged&&selectedThemeReview.field.itemStatus==="NEEDS_REVIEW"?<div className="aca-actions"><ActionButton label={language==="it"?"Annulla nuova revisione":"Cancel revision"} actionKey="reopen-theme-field" busyAction={busyAction} onClick={()=>reopenThemeField(true)}/></div>:null}
                {workspaceReady&&!selectedThemeReview.field.revisionHistory?.length&&editor.value===initialReviewValue&&!guideDraftDirty&&!guideDecisions.length&&canDiscard("THEME",selectedThemeReview.draft.status,selectedThemeReview.field)?<div className="aca-actions"><ActionButton label={language==="it"?"Scarta proposta":"Discard proposal"} actionKey="reject-item" busyAction={busyAction} destructive onClick={()=>discardProposal("THEME",selectedThemeReview.draft.id,selectedThemeReview.field.key,editor.note.trim()||undefined)}/></div>:null}
                {["DISCARDED","REJECTED"].includes(selectedThemeReview.field.itemStatus??"")?<InfoCallout tone="green">{language==="it"?"Proposta scartata, conservata nello storico.":"Discarded proposal retained in history."}{selectedThemeReview.field.reviewedAt?` · ${formatDateTime(selectedThemeReview.field.reviewedAt)}`:""}{selectedThemeReview.field.discardNote?` · ${selectedThemeReview.field.discardNote}`:""}</InfoCallout>:null}
                {themeEditable ? <div className="aca-review-actionbar">
                  <div className={guideStatus.kind==="ready"?"aca-guided-ready":guideBlocksApproval?"aca-guided-notice":"aca-muted-small"} role="status">{approvalStatusMessage}</div>
                  <div className="aca-actions">
                  <ActionButton label={language==="it"?"Approva":"Approve"} actionKey="review-theme-draft" busyAction={busyAction} disabled={!editor.value.trim()||guideBlocksApproval} onClick={()=>void reviewThemeDraftField(selectedThemeReview.draft.id, selectedThemeReview.field.key, "APPROVE")}/>
                  <ActionButton label={language==="it"?"Approva e continua →":"Approve and continue →"} actionKey="review-theme-draft" busyAction={busyAction} primary disabled={!editor.value.trim()||guideBlocksApproval} onClick={()=>void reviewThemeDraftField(selectedThemeReview.draft.id,selectedThemeReview.field.key,"APPROVE",true)}/>
                  </div>
                </div>:null}
                {selectedThemeReview.field.itemStatus === "APPROVED" && selectedThemeReview.field.validationPassed === true ? <div className="aca-review-actionbar aca-actions"><ActionButton label={selectedThemeReview.draft.status==="PUBLISHING"?(language==="it"?"Verifica pubblicazione":"Verify publication"):(language==="it"?"Pubblica su Shopify":"Publish to Shopify")} disabled={selectedThemeReview.draft.status==="PUBLISHING"&&!selectedThemeReview.field.publicationClaim} actionKey="publish-theme-field" busyAction={busyAction} success onClick={()=>publishApprovedThemeField(selectedThemeReview.draft.id, selectedThemeReview.field.key)}/></div>:null}
                {selectedThemeReview.field.itemStatus==="PUBLISHED"?<InfoCallout tone="green">{language==="it"?"Traduzione pubblicata e riletta da Shopify.":"Translation published and read back from Shopify."}</InfoCallout>:null}
              </div> : reviewItem && focusedReviewJob ? <div className="aca-column-stack">
                <div className="aca-review-identity"><div><span className="aca-unified-job-origin">{reviewResourceLabel(reviewItem.field?.resource?.resourceType,language)} · {focusedReviewJob.sourceLocale.toUpperCase()} → {focusedReviewJob.targetLocale.toUpperCase()}</span><h3>{reviewResourceTitle(reviewItem,language)}</h3><span>{reviewFieldTitle(reviewItem.field?.key,language)} · {reviewItem.provider??"—"}{reviewItem.model?` · ${reviewItem.model}`:""}</span></div>{statusBadge(reviewItem.status)}</div>
                <div className="aca-ry-toolbar"><ResourceLinks it={language==="it"} read={apiCall} gid={reviewItem.field?.resource?.shopifyResourceId} locale={focusedReviewJob.targetLocale}/><button type="button" className="aca-btn" disabled={Boolean(busyAction)} onClick={()=>confirmReviewExit(()=>openInspectorJob({id:reviewItem.id,jobId:focusedReviewJob.id,status:reviewItem.status}))}>{language==="it"?"Apri lavoro →":"Open job →"}</button></div>
                <ContentContextCard gid={reviewItem.field?.resource?.shopifyResourceId} it={language==="it"}/>
                <details className="aca-review-technical"><summary>{language==="it"?"Identificativi tecnici":"Shopify resource identity"}</summary><div>{reviewItem.field?.resource?.shopifyResourceId??"—"}</div><div>Job: {focusedReviewJob.id} · Item: {reviewItem.id}</div><div>{reviewItem.field?.key??"—"} · {reviewItem.field?.type??"—"}</div></details>
                <div className="aca-stat-grid-3 aca-review-quality">
                  <MiniStat label={currentStandardCheck?(language==="it"?"Qualità tecnica (editor)":"Technical quality (editor)"):(language==="it"?"Qualità tecnica (salvata)":"Technical quality (saved)")} value={displayedQuality!.score===null?"—":`${displayedQuality!.score}/100`}/>
                  <MiniStat label={language==="it"?"Qualità IA (stima)":"AI quality (estimate)"} value={editor.value!==initialReviewValue||reviewItem.aiReviewScore==null?"—":`${reviewItem.aiReviewScore}/100`}/>
                  <MiniStat label={language==="it"?"Occorrenze glossario":"Glossary occurrences"} value={readContextReview(reviewItem.aiReviewIssues)?.context.totalOccurrences?.toString()??"—"}/>
                </div>
                {!editingUnchecked&&(displayedQuality!.state==="BLOCKED"||displayedQuality!.state==="NOT_CHECKED")?<InfoCallout tone="orange">{language==="it"?"Controllo tecnico mancante o bloccato. Il backend deve validare il testo prima dell'approvazione.":"Technical validation missing or blocked. The backend must validate the text before approval."}</InfoCallout>:null}
                {editingUnchecked?<InfoCallout tone="blue">{language==="it"?"Il testo nell’editor è cambiato. Il risultato qui sotto riguarda la versione salvata; controlla il testo attuale.":"The editor text changed. The result below is for the saved version; check the current text."}</InfoCallout>:null}
                <details className="aca-review-technical" open={displayedQuality!.errors>0||displayedQuality!.warnings>0?true:undefined}><summary>{currentStandardCheck?(language==="it"?"Controllo del testo attuale":"Current text check"):(language==="it"?"Esito validazione salvata":"Saved validation details")} · {uiTranslate(displayedQuality!.state,language)} · {displayedQuality!.errors} {language==="it"?"errori":"errors"} · {displayedQuality!.warnings} {language==="it"?"avvisi":"warnings"}</summary>
                  <p className="aca-muted-small">{language==="it"?"Il punteggio tecnico non misura la qualità linguistica. Le modifiche vengono rivalidate dal server.":"Technical score is not a linguistic rating. Edited text is validated again on the server."}</p>
                  {displayedQuality!.issues.map((issue,index)=><div key={index}><strong>{issue.severity} · {issue.code}</strong><p>{issue.message}</p>{issue.expectedCount!==undefined?<p>{language==="it"?"Richieste":"Required"}: {issue.expectedCount} · {language==="it"?"Trovate":"Found"}: {issue.actualCount} · {language==="it"?"Mancanti":"Missing"}: {issue.missingCount}{issue.remainingCount!==undefined?` · ${language==="it"?"Da risolvere":"Remaining"}: ${issue.remainingCount}`:""}</p>:null}{issue.code==="NUMBER_TOKEN_MISMATCH"?<p>{language==="it"?"Originale":"Source"}: {issue.expected.join(", ")||"—"} · {language==="it"?"Traduzione":"Translation"}: {issue.actual.join(", ")||"—"}</p>:null}</div>)}
                  {displayedQuality!.moreIssues>0?<p>{language==="it"?"Ulteriori problemi salvati":"Additional stored issues"}: {displayedQuality!.moreIssues}</p>:null}
                </details>
                <div className="aca-a13-provenance">{text("Origine lavoro","Job origin")}: <OriginBadge actor={jobCreationOrigin(focusedReviewJob.origin,focusedReviewJob.automationKey)} language={language}/></div><ReviewComparison language={language} source={reviewItem.sourceValue} target={editor.value} marks={activeMarks} sourceLabel={`${language==="it"?"Originale":"Source"} (${focusedReviewJob.sourceLocale.toUpperCase()})`} targetLabel={`${editor.value!==initialReviewValue?(language==="it"?"Traduzione nell’editor":"Editor translation"):(language==="it"?"Traduzione salvata":"Saved translation")} (${focusedReviewJob.targetLocale.toUpperCase()})`}/>
                <div className="aca-ts-card aca-13c1-ai aca-13c2-review"><header className="aca-ts-head"><div><h3>{language==="it"?"Revisione IA contestuale":"Context-aware AI review"}</h3><p>{language==="it"?"Analisi del testo salvato; le richieste IA sono a consumo.":"Analyzes saved text; AI requests are metered."}</p></div>
                  {canApproveItem?<button type="button" className="aca-btn" disabled={Boolean(busyAction)||editor.value!==initialReviewValue||guideDraftDirty||guideDecisions.length>0} onClick={reviewStandardWithAi}>{busyAction==="standard-ai-review"?text("Analisi in corso…","Analyzing…"):reviewItem.aiReviewedAt?(language==="it"?"Riesegui analisi IA":"Rerun AI review"):(language==="it"?"Revisiona con IA":"Review with AI")}</button>:null}</header>
                  {editor.value!==initialReviewValue?<InfoCallout tone="orange">{language==="it"?"L’IA riguarda il testo salvato; le modifiche sono validate separatamente.":"AI refers to saved text; edits are validated separately."}</InfoCallout>:null}
                  <ContextReviewPanel item={reviewItem} language={language} embedded/>
                {!reviewItem.aiReviewedAt&&!reviewItem.aiReviewErrorMessage?<p className="aca-muted-small">{language==="it"?"Revisione IA non ancora eseguita.":"AI review not yet performed."}</p>:null}
                {reviewItem.aiReviewSuggestedTranslation?<div className="aca-review-suggestion aca-13c1-suggestion">
                  <h3>{language==="it"?"Traduzione suggerita dall’IA":"AI suggested translation"}</h3>
                  <ReviewPreview value={reviewItem.aiReviewSuggestedTranslation} language={language}/>
                  <ReviewDifference before={reviewItem.translatedValue??""} after={reviewItem.aiReviewSuggestedTranslation} language={language}/><div className="aca-actions">
                  {canApproveItem && readContextReview(reviewItem.aiReviewIssues)?.correction.state === "VALIDATED"?<button type="button" className="aca-btn aca-btn-primary" disabled={Boolean(busyAction)||readContextReview(reviewItem.aiReviewIssues)?.historical===true||!!reviewItem.aiReviewErrorMessage} onClick={()=>restoreReviewChoice(reviewItem.aiReviewSuggestedTranslation??"")}>{language==="it"?"Usa suggerimento IA":"Use AI suggestion"}</button>:null}
                  {canApproveItem?<button type="button" className="aca-btn" disabled={Boolean(busyAction)} onClick={()=>restoreReviewChoice(initialReviewValue)}>{text("Mantieni traduzione","Keep translation")}</button>:null}
                </div></div>:reviewItem.aiReviewedAt?<InfoCallout tone="blue">{text("Nessuna correzione validata disponibile. Puoi mantenere la traduzione o modificarla manualmente.","No validated correction available. You can keep or manually edit the translation.")}</InfoCallout>:null}</div>
                {manualRevision?<InfoCallout tone="blue">{language==="it"?"Revisione manuale di una traduzione precedente. La nuova versione va approvata e pubblicata separatamente; lo storico resta disponibile.":"Manual revision of a previous translation. The new version must be approved and published separately; history remains available."}</InfoCallout>:null}
                {canApproveItem?<div className="aca-review-editor">
                  <HtmlFormatRepairPanel key={reviewSelection+"|"+editor.value} source={reviewItem.sourceValue} value={editor.value} it={language==="it"} disabled={!!busyAction||guideDraftDirty||guideDecisions.length>0} onApply={value=>{if(!updateReviewValue(value))return;if(selectedThemeReview)checkThemeGlossary(value,null);else checkReviewValue(value,null);}}/>
                  <Field label={language==="it"?"Testo da approvare":"Text to approve"}><textarea ref={reviewTextArea} value={editor.value} disabled={Boolean(busyAction)||guideDraftDirty} onChange={event=>updateReviewValue(event.target.value)} style={{...inputStyle,minHeight:140,resize:"vertical"}}/></Field>
                  {protectedWarning?<InfoCallout tone="orange">{language==="it"?"Modifica bloccata: mantieni le variabili e i termini protetti presenti.":"Edit blocked: preserve existing variables and protected terms."}</InfoCallout>:null}
                  <div className="aca-actions"><ActionButton label={language==="it"?"Controlla testo attuale":"Check current text"} actionKey="check-review-value" busyAction={busyAction} onClick={()=>checkReviewValue()} disabled={!editor.value.trim()||guideDraftDirty}/>{currentStandardCheck?<span className="aca-muted-small" role="status">{language==="it"?"Controllo effettuato sul testo nell’editor; nessuna modifica salvata.":"Checked editor text; no changes saved."}</span>:null}</div>
                  {guidedPanel}
                  <p className="aca-muted-small">{language==="it"?"Modifica il testo mantenendo eventuali tag HTML, link e placeholder. Il salvataggio avviene solo premendo Approva.":"Edit text while preserving HTML tags, links and placeholders. Nothing is saved until you approve."}</p>
                  {editor.value!==initialReviewValue?<><ReviewPreview value={editor.value} language={language}/><ReviewDifference before={initialReviewValue} after={editor.value} language={language}/></>:null}
                  <Field label={language==="it"?"Nota di revisione (facoltativa)":"Review note (optional)"}><textarea value={editor.note} maxLength={5000} disabled={Boolean(busyAction)} onChange={event=>setReviewEditor({...editor,note:event.target.value})} style={{...inputStyle,minHeight:65,resize:"vertical"}}/></Field>
                  {editorDirty?<div className="aca-actions"><span className="aca-muted-small">{language==="it"?"Modifiche non salvate. Approva, annulla oppure conferma l’uscita.":"Unsaved changes. Approve, reset or confirm exit."}</span><button type="button" className="aca-btn" disabled={Boolean(busyAction)} onClick={discardReviewEdits}>{language==="it"?"Annulla modifiche":"Discard edits"}</button></div>:null}
                </div>:null}
                {reviewItem.approvedAt||reviewItem.publishedAt||reviewItem.humanReviewedAt?<div className="aca-review-history">
                  <h3>{language==="it"?"Storico":"History"}</h3>
                  {reviewItem.status==="REJECTED"&&reviewItem.approvedAt?<InfoCallout tone="orange">{language==="it"?"Approvazione revocata: testo e data conservati nello storico.":"Approval revoked: value and date retained in history."}</InfoCallout>:null}
                  {reviewItem.approvedValue!=null?<><strong>{language==="it"?"Testo approvato":"Approved text"}</strong><ReviewPreview value={reviewItem.approvedValue} language={language}/></>:null}
                  {reviewItem.approvedAt?<p>{text("Approvata","Approved")}: {formatDateTime(reviewItem.approvedAt)} · {reviewItem.humanReviewedAt?text("Revisione umana","Human review"):null} <OriginBadge actor={approvalActor(reviewItem)??"UNKNOWN"} language={language}/></p>:null}
                  <ManualExceptionHistory issues={reviewItem.validationIssues} language={language}/>
                  {reviewItem.humanReviewNote?<p>{reviewItem.humanReviewNote}</p>:null}
                  {reviewItem.publishedAt?<p>{text("Pubblicata","Published")}: {formatDateTime(reviewItem.publishedAt)} · <OriginBadge actor={publicationActor(reviewItem)??"UNKNOWN"} language={language}/></p>:null}
                </div>:null}
                <div className="aca-review-actionbar">
                  {canApproveItem?<div className={guideStatus.kind==="ready"?"aca-guided-ready":guideBlocksApproval?"aca-guided-notice":"aca-muted-small"} role="status">{approvalStatusMessage}</div>:null}
                  <div className="aca-actions">
                    {workspaceReady&&canDiscard("STANDARD",focusedReviewJob.status,reviewItem)?<ActionButton label={language==="it"?"Scarta proposta":"Discard proposal"} actionKey="reject-item" busyAction={busyAction} onClick={rejectItem} destructive/>:null}
                    {canRegenerateItem?<ActionButton label={language==="it"?"Rigenera":"Regenerate"} actionKey="regenerate-item" busyAction={busyAction} onClick={regenerateItem} disabled={editorDirty}/>:null}
                    {canApproveItem?<><ActionButton label={language==="it"?"Approva":"Approve"} actionKey="approve-item" busyAction={busyAction} onClick={approveItem} disabled={!editor.value.trim()||guideBlocksApproval}/><ActionButton label={language==="it"?"Approva e continua →":"Approve and continue →"} actionKey="approve-item" busyAction={busyAction} primary onClick={()=>void approveReview(true)} disabled={!editor.value.trim()||guideBlocksApproval}/></>:null}
                    {workspaceReady&&canArchive("STANDARD",focusedReviewJob.status)&&(["APPROVED","PUBLISHED"].includes(reviewItem.status)||reviewItem.status==="REJECTED"&&!reviewItem.approvedAt&&!reviewItem.publishedAt&&Boolean(reviewItem.translatedValue?.trim()))?<ActionButton label={language==="it"?"Riapri in revisione":"Reopen for review"} actionKey="reopen-review" busyAction={busyAction} onClick={reopenReview}/>:null}
                    {canPublishItem?<ActionButton label={language==="it"?"Pubblica su Shopify":"Publish to Shopify"} actionKey="publish-item" busyAction={busyAction} success onClick={publishItem}/>:null}
                    {reviewItem.status==="PUBLISHED"?<ActionButton label={uiTranslate("Verify on Shopify",language)} actionKey="verify-publication" busyAction={busyAction} onClick={()=>void verifyPublishedItem()}/>:null}
                  </div>
                  {canApproveItem?<p className="aca-muted-small">{language==="it"?"L'approvazione non pubblica su Shopify.":"Approval never publishes to Shopify."}</p>:null}
                </div>
                {reviewItem.status==="PUBLISHED"&&publicationVerificationItemId===reviewItem.id&&publicationVerification?<InfoCallout tone={publicationVerification.status==="VERIFIED"?"green":"orange"}><strong>{language==="it"?"Verifica Shopify":"Shopify verification"}: {publicationVerification.status}</strong><p>{publicationVerification.reason}</p>{publicationVerification.verifiedAt?<p>{formatDateTime(publicationVerification.verifiedAt)}</p>:null}</InfoCallout>:null}
              </div>:<EmptyState title={language==="it"?"Seleziona una traduzione":"Select a translation"} text={language==="it"?"Apri un elemento dalla coda per confrontare i testi.":"Open an item in the queue to compare text."}/>}
            </Card>
            </div>
          </div>
        ) : null}

        </>:null}

        {activeTab === "markets" ? (
          <div className="aca-column-stack aca-workspace-market aca-m13b-studio" data-market-view={marketView}>
            <MarketsLocalizationStudio language={language} view={marketView} snapshot={marketLocalization}
              locales={liveLocales} snapshotAt={marketSnapshotAt} syncAt={shopifySyncAt}
              loading={marketsLoading} error={marketsError} syncing={busyAction==="sync-shopify"} syncError={marketSyncError}/>
          </div>
        ) : null}

        {activeTab === "ai-core" ? (
          <div className="aca-layout-two">
            <Card title={uiTranslate("ACA AI Core — Integration Readiness", language)} subtitle="Preview-only integration contract. ACA Locale continues using its current translation adapters.">
              <div className="aca-column-stack">
                <InfoCallout tone="blue"><UiText value="ACA AI Core is NOT connected. This view makes no network request to an AI Core gateway, does not invoke a model, and does not save routing changes. Translation, review and fallback remain on the existing ACA Locale backend." /></InfoCallout>
                <div className="aca-stat-grid-3">
                  <MiniStat label={uiTranslate("Core connection", language)} value="NOT CONNECTED" />
                  <MiniStat label={uiTranslate("Routing mode", language)} value="LOCAL ONLY" />
                  <MiniStat label={uiTranslate("Core executions", language)} value="DISABLED" />
                </div>
                <h3 style={{ color: ACA.blue }}><UiText value="Routing contract preview" /></h3>
                <table className="aca-pricing-table"><thead><tr><th><UiText value="Stage" /></th><th><UiText value="Role" /></th><th><UiText value="Provider" /></th><th><UiText value="Model" /></th></tr></thead><tbody>
                  {aiCoreReadiness.routes.map((route, idx) => <tr key={`${route.stage}:${route.role}:${idx}`}><td>{route.stage}</td><td>{route.role}</td><td>{route.provider}</td><td>{route.model || "Not required / unspecified"}</td></tr>)}
                </tbody></table>
                <p className="aca-muted-small"><UiText value="This is a deterministic preview of the current Settings form. Unsaved model choices may appear here; they do not change saved job configuration." /></p>
                <p className="aca-muted-small"><UiText value="The future gateway will require server-side authentication, tenant isolation, auditable usage and bounded failover before any traffic is redirected." /></p>
              </div>
            </Card>
            <Card title={uiTranslate("Readiness Checks & Contract", language)} subtitle="An exportable, credential-free draft for the future ACA AI Core integration.">
              <div className="aca-column-stack">
                <div className="aca-actions">
                  <button type="button" className="aca-mini-action" onClick={() => {setSettingsSection("providers");setSettingsView("general");setActiveTab("settings"); }}><UiText value="Open provider settings" /></button>
                  <button type="button" className="aca-mini-action" onClick={() => setActiveTab("usage")}><UiText value="Inspect AI usage" /></button>
                </div>
                {aiCoreReadiness.findings.length ? aiCoreReadiness.findings.map((finding, idx) => (
                  <InfoCallout key={`${finding.code}:${idx}`} tone={finding.level === "WARNING" ? "orange" : "blue"}>{finding.level}: {finding.detail}</InfoCallout>
                )) : <InfoCallout tone="blue"><UiText value="Configured routes have no detected issues in the available snapshots. This does not establish that ACA AI Core is connected or safe to enable." /></InfoCallout>}
                <Field label="Routing contract JSON — read-only (copy manually)">
                  <textarea aria-label="ACA AI Core preview contract JSON" readOnly rows={13} spellCheck={false} value={JSON.stringify(aiCoreReadiness.contract, null, 2)} style={{ ...inputStyle, width: "100%", fontFamily: "monospace" }} />
                </Field>
                <p className="aca-muted-small"><UiText value="No secrets, prompts or Shopify shop identifiers are included. There is no gateway endpoint or live connection in this release." /></p>
              </div>
            </Card>
          </div>
        ) : null}

        {activeTab === "glossary" ? (
          <div className="aca-glossary-workspace" data-glossary-view={glossaryView}>
            {glossaryConfirmation ? <GlossaryConfirmDialog
              confirmation={glossaryConfirmation}
              language={language}
              disabled={Boolean(busyAction)}
              onCancel={() => setGlossaryConfirmation(null)}
              onConfirm={() => {
                if (busyAction) return;
                const confirm = glossaryConfirmation.confirm;
                setGlossaryConfirmation(null);
                void confirm();
              }}
            /> : null}
            {glossaryView==="keywords"?<KeywordStudio
              it={language==="it"} report={keywordReport} pending={keywordPending} disabled={!!busyAction}
              error={keywordError} search={keywordSearch} page={keywordPage} recommendationsOnly={keywordRecommendationsOnly}
              glossaryTerms={glossary?.entries.map(entry=>entry.sourceTerm)??null}
              onAnalyze={()=>void loadKeywordReport()} onSuggest={()=>void loadKeywordReport(true)}
              onSearch={value=>{setKeywordSearch(value);setKeywordPage(1)}}
              onFilter={only=>{setKeywordRecommendationsOnly(only);setKeywordPage(1)}}
              onPage={setKeywordPage} onCreate={row=>void draftKeyword(row)}
              formatDate={value=>formatDateTime(value)} formatCost={value=>moneyEstimate(value,language)}
            />:null}
            <div className="aca-layout-glossary">
              <div className="aca-glossary-editor"><Card
                title={editingGlossaryEntryId ? "Edit Glossary Term" : "Add Glossary Term"}
                subtitle="Define protected and mandatory terminology."
              >
                <div className="aca-column-stack">
                  <Field label={uiTranslate("Source term", language)}>
                    <input
                      value={glossaryDraft.sourceTerm}
                      onChange={(event) =>
                        setGlossaryDraft((current) => ({
                          ...current,
                          sourceTerm: event.target.value,
                        }))
                      }
                      placeholder={uiTranslate("Enter a term or phrase", language)}
                      style={inputStyle}
                    />
                  </Field>

                  <div className="aca-form-grid-2">
                    <Field label={uiTranslate("Rule type", language)}>
                      <select
                        value={glossaryDraft.ruleType}
                        onChange={(event) =>
                          setGlossaryDraft((current) => ({
                            ...current,
                            ruleType: event.target.value as GlossaryRuleType,
                            linguisticProfile: event.target.value==="PREFERRED_TRANSLATION" ? current.linguisticProfile :
                              {...current.linguisticProfile,mode:"EXACT",feature:"DEFAULT",targetVariants:[]},
                            targetTerm:
                              event.target.value === "DO_NOT_TRANSLATE"
                                ? ""
                                : current.targetTerm,
                          }))
                        }
                        style={inputStyle}
                      >
                        <option value="DO_NOT_TRANSLATE">{uiTranslate("Do not translate", language)}</option>
                        <option value="PREFERRED_TRANSLATION">{uiTranslate("Mandatory translation (legacy preferred)", language)}</option>
                        <option value="FORBIDDEN_TRANSLATION">{uiTranslate("Forbidden translation", language)}</option>
                      </select>
                    </Field>

                    <Field label={uiTranslate("Target locale", language)}>
                      <select value={glossaryDraft.targetLocale} style={inputStyle}
                        onChange={event=>setGlossaryDraft(current=>({...current,targetLocale:event.target.value,linguisticProfile:{...current.linguisticProfile,mode:"EXACT",feature:"DEFAULT",targetVariants:[]}}))}>
                        {Array.from(new Set(["*", ...glossaryLocales, glossaryDraft.targetLocale])).map(locale=>
                          <option key={locale} value={locale}>{glossaryLocaleName(locale)}</option>)}
                      </select>
                      {scannerLocalesError?<small><UiText value="Shopify locales unavailable; showing known locales." /></small>:null}
                    </Field>
                  </div>

                  <Field
                    label={
                      glossaryDraft.ruleType === "FORBIDDEN_TRANSLATION"
                        ? uiTranslate("Forbidden target term",language)
                        : uiTranslate("Target term",language)
                    }
                  >
                    <input
                      value={glossaryDraft.targetTerm}
                      disabled={glossaryDraft.ruleType === "DO_NOT_TRANSLATE"}
                      onChange={(event) =>
                        setGlossaryDraft((current) => ({
                          ...current,
                          targetTerm: event.target.value,
                        }))
                      }
                      placeholder={
                        glossaryDraft.ruleType === "DO_NOT_TRANSLATE"
                          ? uiTranslate("Not required",language)
                          : uiTranslate("Required for this rule",language)
                      }
                      style={{
                        ...inputStyle,
                        opacity: glossaryDraft.ruleType === "DO_NOT_TRANSLATE" ? 0.6 : 1,
                      }}
                    />
                  </Field>

                  <div className="aca-glossary-linguistics">
                    <h3 style={sectionHeadingStyle}><UiText value="Linguistic settings" /></h3>
                    <Field label={uiTranslate("Linguistic category",language)}>
                      <select style={inputStyle} value={glossaryDraft.linguisticProfile.category} onChange={event=>setGlossaryDraft(current=>({...current,linguisticProfile:{...current.linguisticProfile,category:event.target.value as GlossaryCategory}}))}>
                        {GLOSSARY_CATEGORIES.map(value=><option key={value} value={value}>{uiTranslate(`GLOSSARY_CATEGORY_${value}`,language)}</option>)}
                      </select>
                    </Field>
                    <Field label={uiTranslate("Source variants (one per line)",language)}>
                      <textarea style={{...inputStyle,minHeight:72,resize:"vertical"}} value={glossaryDraft.linguisticProfile.sourceVariants.join("\n")} placeholder={uiTranslate("Optional exact forms of the source phrase",language)}
                        onChange={event=>setGlossaryDraft(current=>({...current,linguisticProfile:{...current.linguisticProfile,sourceVariants:event.target.value.split("\n")}}))}/>
                    </Field>
                    {glossaryDraft.ruleType==="PREFERRED_TRANSLATION" && glossaryDraft.targetLocale!=="*" ? <>
                      <div className="aca-form-grid-2">
                        <Field label={uiTranslate("Application mode",language)}>
                          <select style={inputStyle} value={glossaryDraft.linguisticProfile.mode}
                            onChange={event=>setGlossaryDraft(current=>({...current,linguisticProfile:{...current.linguisticProfile,mode:event.target.value as GlossaryMode,targetVariants:event.target.value==="EXACT"?[]:current.linguisticProfile.targetVariants}}))}>
                            {GLOSSARY_MODES.map(value=><option key={value} value={value}>{uiTranslate(`GLOSSARY_MODE_${value}`,language)}</option>)}
                          </select>
                        </Field>
                        <Field label={uiTranslate("Language-specific guidance",language)}>
                          <select style={inputStyle} value={glossaryDraft.linguisticProfile.feature}
                            onChange={event=>setGlossaryDraft(current=>({...current,linguisticProfile:{...current.linguisticProfile,feature:event.target.value as GlossaryFeature}}))}>
                            {glossaryFeatures(glossaryDraft.targetLocale).map(value=><option key={value} value={value}>{uiTranslate(`GLOSSARY_FEATURE_${value}`,language)}</option>)}
                          </select>
                        </Field>
                      </div>
                      {glossaryDraft.linguisticProfile.feature!=="DEFAULT"?<p className="aca-muted-small">{uiTranslate(`GLOSSARY_HINT_${glossaryDraft.linguisticProfile.feature}`,language)}</p>:null}
                      {glossaryDraft.linguisticProfile.mode!=="EXACT"?<Field label={uiTranslate("Allowed target variants (one per line)",language)}>
                        <textarea style={{...inputStyle,minHeight:72,resize:"vertical"}} value={glossaryDraft.linguisticProfile.targetVariants.join("\n")} placeholder={uiTranslate("Add only approved alternative forms",language)}
                          onChange={event=>setGlossaryDraft(current=>({...current,linguisticProfile:{...current.linguisticProfile,targetVariants:event.target.value.split("\n")}}))}/>
                      </Field>:null}
                      <p className="aca-muted-small">{uiTranslate(`GLOSSARY_MODE_HELP_${glossaryDraft.linguisticProfile.mode}`,language)}</p>
                    </>:<p className="aca-muted-small"><UiText value="Protected, forbidden and all-language rules remain exact." /></p>}
                  </div>

                  <Field label={uiTranslate("Notes", language)}>
                    <textarea
                      value={glossaryDraft.notes}
                      onChange={(event) =>
                        setGlossaryDraft((current) => ({
                          ...current,
                          notes: event.target.value,
                        }))
                      }
                      style={{ ...inputStyle, minHeight: 88, resize: "vertical" }}
                      placeholder={uiTranslate("Brand, artisan terminology, cultural note…", language)}
                    />
                  </Field>

                  <div className="aca-glossary-checks">
                    <label>
                      <input
                        type="checkbox"
                        checked={glossaryDraft.caseSensitive}
                        onChange={(event) =>
                          setGlossaryDraft((current) => ({
                            ...current,
                            caseSensitive: event.target.checked,
                          }))
                        }
                      />
                      <UiText value="Case sensitive" />
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        checked={glossaryDraft.enabled}
                        onChange={(event) =>
                          setGlossaryDraft((current) => ({
                            ...current,
                            enabled: event.target.checked,
                          }))
                        }
                      />
                      <UiText value="Enabled" />
                    </label>
                  </div>

                  <div className="aca-actions">
                    <ActionButton
                      label={editingGlossaryEntryId ? "Save Changes" : "Add Term"}
                      actionKey="save-glossary-entry"
                      busyAction={busyAction}
                      onClick={saveGlossaryEntry}
                      primary
                    />
                    {editingGlossaryEntryId ? (
                      <button
                        type="button"
                        className="aca-action-button"
                        onClick={resetGlossaryForm}
                        style={{
                          border: `1px solid ${ACA.line}`,
                          background: ACA.white,
                          color: ACA.ink,
                        }}
                      >
                        <UiText value="Cancel" />
                      </button>
                    ) : null}
                  </div>
                </div>
              </Card></div>

              <div className="aca-glossary-playground"><Card title="Glossary playground" subtitle="Free terminology simulation and optional real translation. No Shopify writes.">
                <div className="aca-column-stack">
                  <Field label={uiTranslate("Source text",language)}>
                    <textarea style={{...inputStyle,minHeight:128,resize:"vertical"}} maxLength={10000} value={glossaryTestSource} disabled={busyAction==="test-glossary"||busyAction==="translate-glossary-preview"}
                      onChange={event=>{setGlossaryTestSource(event.target.value);setGlossaryPreview(null);setGlossaryRealPreview(null);}} />
                  </Field>
                  <Field label={uiTranslate("Target locale",language)}>
                    <select style={inputStyle} value={glossaryTestLocale} disabled={busyAction==="test-glossary"||busyAction==="translate-glossary-preview"} onChange={event=>{setGlossaryTestLocale(event.target.value);setGlossaryPreview(null);setGlossaryRealPreview(null);}}>
                      {glossaryLocales.filter(l=>l!=="*" && l.split("-")[0]!==glossary?.sourceLocale.split("-")[0]).map(locale=><option key={locale} value={locale}>{glossaryLocaleName(locale)}</option>)}
                    </select>
                  </Field>
                  <ActionButton label="Test glossary" actionKey="test-glossary" busyAction={busyAction} disabled={!glossaryTestSource.trim()||!glossary||Boolean(busyAction)||glossaryTestLocale.split("-")[0]===glossary?.sourceLocale.split("-")[0]} primary onClick={()=>void testGlossary()}/>
                  {glossaryPreview ? <>
                    <h3 style={sectionHeadingStyle}><UiText value="Matched rules" /></h3>
                    <div className="aca-glossary-result">
                      {glossaryPreview.selected.length===0?<UiText value="No matching rules" />:glossaryPreview.selected.map((match,i)=><div key={i}>
                        <strong>{match.text}</strong> · {glossaryLocaleName(match.rule.targetLocale)} · <GlossaryRuleBadge rule={match.rule.ruleType}/>
                        <div className="aca-muted-small">{match.rule.targetTerm??match.text} · {uiTranslate(`GLOSSARY_MODE_${match.rule.linguisticProfile?.mode??"EXACT"}`,language)}</div>
                        {match.rule.linguisticProfile?.targetVariants?.length?<div className="aca-muted-small">{uiTranslate("Allowed variants",language)}: {match.rule.linguisticProfile.targetVariants.join(" · ")}</div>:null}
                      </div>)}
                    </div>
                    <h3 style={sectionHeadingStyle}><UiText value="Terminology-only preview" /></h3>
                    <div className="aca-glossary-preview">{glossaryPreview.preview}</div>
                    {glossaryPreview.suppressed.length>0?<InfoCallout tone="blue"><UiText value="Overlapping or less specific rules not applied" />: {Array.from(new Set(glossaryPreview.suppressed.map(m=>m.rule.sourceTerm))).join(", ")}</InfoCallout>:null}
                    {glossaryPreview.conflicts.length>0?<InfoCallout tone="orange"><UiText value="Conflicting rules: automatic approval blocked" />: {Array.from(new Set(glossaryPreview.conflicts.map(m=>m.rule.sourceTerm))).join(", ")}</InfoCallout>:<Pill text={uiTranslate("No conflicts detected",language)} tone="green"/>}
                    <p className="aca-muted-small"><UiText value="Unmatched text is not translated in this preview." /> <UiText value="Flexible rules show the canonical example, not the final grammatical form." /></p>
                    <div className="aca-glossary-real-preview">
                      <h3 style={sectionHeadingStyle}><UiText value="Full translation preview" /> · {glossaryLocaleName(glossaryTestLocale)}</h3>
                      <p className="aca-muted-small"><UiText value="DeepL preview consumes provider quota. No jobs, approvals or Shopify writes." /></p>
                      <ActionButton label="Translate with DeepL" actionKey="translate-glossary-preview" busyAction={busyAction} disabled={Boolean(busyAction)||glossaryPreview.conflicts.length>0||glossaryTestSource.length>2000} onClick={()=>void testGlossaryTranslation()}/>
                      <p className="aca-muted-small">{glossaryTestSource.length}/2000 · <UiText value="Real translation character limit" /></p>
                      {glossaryRealPreview?<div className="aca-column-stack">
                        <div className="aca-glossary-preview">{glossaryRealPreview.text}</div>
                        <div className="aca-actions">
                          <Pill text={glossaryRealPreview.validation.errorCount?uiTranslate("Validation errors",language):glossaryRealPreview.validation.warningCount?uiTranslate("Human review required",language):uiTranslate("Validation passed",language)} tone={glossaryRealPreview.validation.errorCount||glossaryRealPreview.validation.warningCount?"orange":"green"}/>
                          <Pill text="DeepL" tone="blue"/>
                        </div>
                        <p className="aca-muted-small">{uiTranslate("Billed characters",language)}: {glossaryRealPreview.billedCharacters??"—"} · {uiTranslate("Estimated cost",language)}: {glossaryRealPreview.estimatedCostUsd===null?"—":`$${glossaryRealPreview.estimatedCostUsd.toFixed(6)}`}</p>
                        {!glossaryRealPreview.usageRecorded?<InfoCallout tone="orange"><UiText value="Usage update failed; the reserved event remains unknown." /></InfoCallout>:null}
                        {glossaryRealPreview.validation.issues.map((issue,i)=><div key={i} className="aca-muted-small">{uiTranslate(issue.code,language)}{issue.sourceTerm?` · ${issue.sourceTerm}`:""}{issue.expected?.length?` · ${issue.expected.join(" / ")}`:""}</div>)}
                      </div>:null}
                    </div>
                  </>:null}
                </div>
              </Card></div>
            </div>

            <div className="aca-glossary-rules"><Card
              title={glossary?.isDefault ? "Master Glossary" : glossary?.name ?? "Master Glossary"}
              subtitle={
                glossary
                  ? `${glossary.entries.filter(e=>e.enabled&&glossary.enabled).length} ${uiTranslate("active rules",language)} / ${glossary.entries.length} · ${uiTranslate("Source locale",language)}: ${glossaryLocaleName(glossary.sourceLocale)}`
                  : "Shop-specific terminology rules."
              }
            >
              <div className="aca-filter-row">
                <input
                  value={glossarySearch}
                  onChange={(event) => setGlossarySearch(event.target.value)}
                  placeholder={uiTranslate("Search source term, translation, note…", language)}
                  style={inputStyle}
                />
                <select
                  aria-label={uiTranslate("Target locale",language)} value={glossaryLocaleFilter}
                  onChange={(event) => setGlossaryLocaleFilter(event.target.value)}
                  style={inputStyle}
                >
                  <option value="ALL">{uiTranslate("All locales", language)}</option>
                  {Array.from(new Set(["*",...glossaryLocales])).map((locale) => (
                    <option key={locale} value={locale}>
                      {glossaryLocaleName(locale)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="aca-filter-row">
                <select aria-label={uiTranslate("Rule type",language)} style={inputStyle} value={glossaryRuleFilter} onChange={e=>setGlossaryRuleFilter(e.target.value)}>
                  <option value="ALL">{uiTranslate("All rule types",language)}</option>
                  <option value="DO_NOT_TRANSLATE">{uiTranslate("Do not translate",language)}</option>
                  <option value="PREFERRED_TRANSLATION">{uiTranslate("Mandatory translation (legacy preferred)",language)}</option>
                  <option value="FORBIDDEN_TRANSLATION">{uiTranslate("Forbidden translation",language)}</option>
                </select>
                <select aria-label={uiTranslate("State",language)} style={inputStyle} value={glossaryStatusFilter} onChange={e=>setGlossaryStatusFilter(e.target.value)}>
                  <option value="ALL">{uiTranslate("All statuses",language)}</option><option value="ENABLED">{uiTranslate("Enabled",language)}</option><option value="DISABLED">{uiTranslate("Disabled",language)}</option>
                </select>
              </div>
              <div className="aca-filter-row">
                <select aria-label={uiTranslate("Warnings",language)} style={inputStyle} value={glossaryWarningFilter} onChange={e=>setGlossaryWarningFilter(e.target.value)}>
                  <option value="ALL">{uiTranslate("Warnings",language)} · {uiTranslate("All",language)}</option>
                  <option value="WARNING">{uiTranslate("Any warning",language)}</option><option value="NONE">{uiTranslate("No warnings",language)}</option>
                </select>
                <span className="aca-muted-small"><UiText value="Scope: longest match, then specific locale." /></span>
              </div>
              <div className="aca-actions aca-glossary-toolbar">
                <button type="button" className="aca-btn aca-glossary-import" disabled={!glossary||Boolean(busyAction)}
                  onClick={()=>document.getElementById("glossary-csv-input")?.click()}><UiText value="Import CSV" /></button>
                <input id="glossary-csv-input" type="file" accept=".csv,text/csv" onChange={importGlossaryCsv} hidden />
                <ActionButton label="Export CSV" actionKey="export-glossary" busyAction={busyAction} disabled={!glossary} onClick={()=>exportGlossaryCsv()} />
                <ActionButton label="CSV template" actionKey="template-glossary" busyAction={busyAction} onClick={()=>exportGlossaryCsv(true)} />
                <ActionButton label="Refresh" actionKey="refresh-glossary" busyAction={busyAction} onClick={()=>void runAction("refresh-glossary",loadGlossary,uiTranslate("Glossary refreshed.",language))} />
              </div>
              {glossaryCsvPreview ? <div className="aca-column-stack aca-glossary-csv-preview">
                <h3 style={sectionHeadingStyle}><UiText value="CSV import preview" /></h3>
                <p>{glossaryCsvPreview.filter(r=>r.payload&&!r.existingId).length} <UiText value="new rules" /> · {glossaryCsvPreview.filter(r=>r.existingId).length} <UiText value="existing rules" /> · {glossaryCsvPreview.filter(r=>r.problem).length} <UiText value="invalid rows" /></p>
                <div className="aca-glossary-result">{glossaryCsvPreview.map(row=><div key={row.row}>#{row.row} · {row.problem?uiTranslate(row.problem,language):`${row.payload?.sourceTerm} → ${row.payload?.targetTerm??"—"} · ${row.payload?.targetLocale} · ${uiTranslate(row.existingId?"Existing rule":"New rule",language)}`}</div>)}</div>
                <label><input type="checkbox" checked={glossaryCsvUpdate} onChange={e=>setGlossaryCsvUpdate(e.target.checked)} disabled={Boolean(busyAction)} /> <UiText value="Update existing rules (otherwise skip)" /></label>
                <div className="aca-actions"><ActionButton label="Confirm import" actionKey="import-glossary" busyAction={busyAction} primary disabled={!glossaryCsvPreview.some(r=>r.payload&&(!r.existingId||glossaryCsvUpdate))} onClick={()=>void applyGlossaryCsv()}/>
                <ActionButton label="Cancel" actionKey="cancel-import" busyAction={busyAction} onClick={()=>setGlossaryCsvPreview(null)}/></div>
              </div>:null}
              {glossaryCsvReport.length>0?<InfoCallout tone="orange"><UiText value="CSV rows not saved" />: {glossaryCsvReport.join(" · ")}</InfoCallout>:null}
              {loadingGlossary ? (
                <p style={mutedTextStyle}><UiText value="Loading glossary…" /></p>
              ) : glossaryError ? (
                <p style={{ ...mutedTextStyle, color: ACA.danger }}>{glossaryError}</p>
              ) : filteredGlossaryEntries.length === 0 ? (
                <EmptyState
                  title={uiTranslate("No glossary terms found", language)}
                  text="Add a rule or change the search filters."
                />
              ) : (
                <div className="aca-item-table-wrap">
                  <table style={tableStyle}>
                    <thead>
                      <tr>
                        <th style={tableHeadCellStyle}><UiText value="Source" /></th>
                        <th style={tableHeadCellStyle}><UiText value="Locale" /></th>
                        <th style={tableHeadCellStyle}><UiText value="Target / Forbidden" /></th>
                        <th style={tableHeadCellStyle}><UiText value="Rule" /></th>
                        <th style={tableHeadCellStyle}><UiText value="State" /></th>
                        <th style={tableHeadCellStyle}><UiText value="Warnings" /></th>
                        <th style={tableHeadCellStyle}><UiText value="Actions" /></th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredGlossaryEntries.map((entry) => (
                        <tr key={entry.id}>
                          <td style={tableBodyCellStyle}>
                            <strong>{entry.sourceTerm}</strong>
                            {entry.notes ? (
                              <div className="aca-muted-small">{entry.notes}</div>
                            ) : null}
                            {entry.linguisticProfile?.sourceVariants?.length?<div className="aca-muted-small">{uiTranslate("Source variants",language)}: {entry.linguisticProfile.sourceVariants.join(" · ")}</div>:null}
                          </td>
                          <td style={tableBodyCellStyle}>
                            {glossaryLocaleName(entry.targetLocale)}
                          </td>
                          <td style={tableBodyCellStyle}>
                            {entry.ruleType === "DO_NOT_TRANSLATE"
                              ? uiTranslate("Keep source unchanged",language)
                              : entry.targetTerm ?? "—"}
                            {entry.linguisticProfile?.targetVariants?.length?<div className="aca-muted-small">{uiTranslate("Allowed variants",language)}: {entry.linguisticProfile.targetVariants.join(" · ")}</div>:null}
                          </td>
                          <td style={tableBodyCellStyle}>
                            <GlossaryRuleBadge rule={entry.ruleType} />
                            <div className="aca-muted-small">{uiTranslate(`GLOSSARY_CATEGORY_${entry.linguisticProfile?.category??"TERM"}`,language)} · {uiTranslate(`GLOSSARY_MODE_${entry.linguisticProfile?.mode??"EXACT"}`,language)}</div>
                            {entry.caseSensitive ? (
                              <div className="aca-muted-small"><UiText value="Case sensitive" /></div>
                            ) : null}
                          </td>
                          <td style={tableBodyCellStyle}>
                            <Pill
                              text={uiTranslate(entry.enabled&&glossary?.enabled ? "Enabled" : "Disabled",language)}
                              tone={entry.enabled&&glossary?.enabled ? "green" : "orange"}
                            />
                          </td>
                          <td style={tableBodyCellStyle}>{glossaryWarnings[entry.id]?<Pill text={uiTranslate(glossaryWarnings[entry.id]==="conflict"?"Possible conflicting rule":"Possible overlapping rule",language)} tone="orange"/>:"—"}</td>
                          <td style={tableBodyCellStyle}>
                            <div className="aca-glossary-actions">
                              <button
                                type="button"
                                className="aca-btn aca-glossary-row-button"
                                disabled={Boolean(busyAction)} onClick={() => editGlossaryEntry(entry)}
                              >
                                <UiText value="Edit" />
                              </button>
                              <button type="button" className="aca-btn aca-glossary-row-button" disabled={Boolean(busyAction)} onClick={()=>{editGlossaryEntry(entry);setEditingGlossaryEntryId(null);}}><UiText value="Duplicate" /></button>
                              <button
                                type="button"
                                className="aca-btn aca-glossary-row-button"
                                disabled={Boolean(busyAction)} onClick={() => void toggleGlossaryEntry(entry)}
                              >
                                <UiText value={entry.enabled ? "Disable" : "Enable"} />
                              </button>
                              <button
                                type="button"
                                className="aca-btn aca-glossary-row-button aca-glossary-row-danger"
                                disabled={Boolean(busyAction)} onClick={() => void deleteGlossaryEntry(entry)}
                              >
                                <UiText value="Delete" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card></div>
          </div>
        ) : null}

        {activeTab === "usage" ? (
          <div className="aca-system-workspace">
            <SystemHeading title={language === "it" ? "Consumi" : "Usage"} subtitle={language === "it" ? "Monitora utilizzo, costi stimati e copertura delle tariffe negli ultimi 30 giorni." : "Monitor usage, estimated costs and pricing coverage over the last 30 days."} />
            <div className="aca-actions" style={{ marginBottom: 18 }}>
              <ActionButton
                label={uiTranslate("Refresh Usage", language)}
                actionKey="refresh-usage"
                busyAction={busyAction}
                onClick={() => void runAction("refresh-usage", async () => { await Promise.all([loadUsage(), loadProviderQuota()]); }, "Usage refreshed.")}
              />
              <button type="button" className="aca-btn" onClick={openBudgetPricing}>{language === "it" ? "Configura tariffe" : "Configure pricing"}</button>
            </div>

            <Card title={language === "it" ? "Quote provider" : "Provider quotas"} subtitle={language === "it" ? "Quote dell’account provider, non solo di ACA Locale. Avvisi informativi, nessun blocco automatico." : "Provider account quotas, not ACA Locale alone. Advisory alerts, no automatic blocking."}>
              <div className="aca-actions" style={{ justifyContent: "flex-end" }}><button type="button" className="aca-btn" disabled={quotaLoading} onClick={() => void loadProviderQuota()}>{language === "it" ? "Aggiorna quote" : "Refresh quotas"}</button></div>
              {quotaLoading ? <p className="aca-muted-small">{language === "it" ? "Caricamento quote…" : "Loading quotas…"}</p> : quotaError ? <InfoCallout tone="orange">{language === "it" ? "Quote non disponibili. Riprova." : "Quotas unavailable. Try again."}</InfoCallout> : providerQuota ? <>
                <div className="aca-quota-grid">{[...providerQuota.providers].sort((a,b) => Number(b.provider === "deepl") - Number(a.provider === "deepl")).map(p => <div key={p.provider} className="aca-quota-card"><strong>{p.provider === "deepl" ? "DeepL" : p.provider.toUpperCase()}</strong>
                  <small>{p.status === "NOT_CONFIGURED" ? (language === "it" ? "Non configurato" : "Not configured") : (language === "it" ? "Configurato" : "Configured")}</small>
                  {p.quota && p.status === "OK" ? <>
                    <MiniStat label={language === "it" ? "Caratteri rilevati dall’API" : "API reported characters"} value={p.quota.used.toLocaleString(language)} />
                    <MiniStat label={language === "it" ? "Limite dichiarato dall’API" : "API reported limit"} value={p.quota.limit.toLocaleString(language)} />
                    <InfoCallout tone="orange">{language === "it" ? "Periodo della quota non verificato: residuo e percentuale a vita non determinabili. Consulta la dashboard DeepL." : "Quota period unverified: lifetime remaining and percentage cannot be determined. Check the DeepL dashboard."}</InfoCallout>
                  </> : <p className="aca-muted-small">{p.status === "NOT_CONFIGURED" ? (language === "it" ? "Nessuna quota da rilevare" : "No quota to retrieve") : p.status === "ERROR" ? (language === "it" ? "Quota non rilevabile" : "Quota request failed") : (language === "it" ? "Quota non disponibile tramite questa integrazione" : "Quota unavailable through this integration")}</p>}</div>)}</div>
                <p className="aca-muted-small">{language === "it" ? "Ultima rilevazione UTC" : "Last observed UTC"}: {new Date(providerQuota.observedAt).toLocaleString(language, { timeZone: "UTC" })} · {language === "it" ? "Cache fino a 60 secondi" : "Cache up to 60 seconds"}</p>
              </> : null}
            </Card>
            {loadingUsage ? (
              <p style={mutedTextStyle}><UiText value="Loading usage summary…" /></p>
            ) : usageError ? (
              <p style={{ ...mutedTextStyle, color: ACA.danger }}>{usageError}</p>
            ) : usageSummary ? (
              <>
                <div className="aca-system-kpis aca-system-usage-kpis">
                  <MiniStat label={language === "it" ? "Costo noto (30 gg)" : "Known cost (30 days)"} value={formatKnownUsageCost(usageSummary.totals)} />
                  <MiniStat label={language === "it" ? "Caratteri elaborati" : "Processed characters"} value={(usageSummary.totals?.billedCharacters ?? 0).toLocaleString()} />
                  <MiniStat label={uiTranslate("LLM input tokens", language)} value={(usageSummary.totals?.inputTokens ?? 0).toLocaleString()} />
                  <MiniStat label={uiTranslate("LLM output tokens", language)} value={(usageSummary.totals?.outputTokens ?? 0).toLocaleString()} />
                  <MiniStat label={uiTranslate("Provider calls", language)} value={String(usageSummary.totals?.events ?? 0)} />
                  <MiniStat label={uiTranslate("Successful", language)} value={String(usageSummary.totals?.successfulEvents ?? 0)} />
                  <MiniStat label={uiTranslate("Failed", language)} value={String(usageSummary.totals?.failedEvents ?? 0)} />
                  <MiniStat label={language === "it" ? "Chiamate senza prezzo" : "Unpriced calls"} value={String(usageSummary.totals?.unpricedEvents ?? 0)} />
                </div>
                {(usageHasUnpricedCosts(usageSummary.totals) || usageSummary.totals.usageUnknownEvents > 0) ? <InfoCallout tone="orange">{coverageMessage(usageSummary.totals.knownUsageUnpricedEvents, usageSummary.totals.usageUnknownEvents, language)}</InfoCallout> : null}
                <Card title={text("Costo e utilizzo per modello","Model cost and usage")} subtitle={text("Ultimi 30 giorni · traduzioni e revisioni distinte","Last 30 days · separate translation and review")}>
                  <ModelCostTable rows={usageSummary.modelObservations??[]} rules={catalogPricing?.rules} language={language}/>
                  <p className="aca-muted-small">{text("Le medie sono per singola chiamata riuscita con utilizzo noto; applicano le tariffe esatte attualmente configurate. Non sono fatture, non stimano retry o fallback. Latenza e qualità per chiamata non sono registrate nello storico.","Averages are per successful call with known usage, using exact current configured rates. They are not invoices and exclude retry/fallback forecasts. Per-call latency and quality are not recorded historically.")}</p>
                  <button type="button" className="aca-btn" onClick={openBudgetPricing}>{text("Aggiorna tariffe e storico modifiche","Update rates and view revision history")}</button>
                </Card>
                {(usageSummary.totals.backfilledEvents ?? 0) > 0 ? <p className="aca-muted-small">{language === "it" ? `${usageSummary.totals.backfilledEvents} eventi includono stime retroattive, non importi verificati in fattura.` : `${usageSummary.totals.backfilledEvents} events include retroactive estimates, not invoice-verified costs.`}</p> : null}
                <div className="aca-system-detail"><div className="aca-system-workspace">
                <Card title={uiTranslate("Usage by stage", language)}>
                <div className="aca-item-table-wrap">
                  <table style={tableStyle}>
                    <thead><tr>
                      <th style={tableHeadCellStyle}><UiText value="Stage" /></th><th style={tableHeadCellStyle}><UiText value="Events" /></th>
                      <th style={tableHeadCellStyle}><UiText value="Characters" /></th><th style={tableHeadCellStyle}><UiText value="Input tokens" /></th>
                      <th style={tableHeadCellStyle}><UiText value="Output tokens" /></th><th style={tableHeadCellStyle}><UiText value="Estimated cost" /></th>
                    </tr></thead>
                    <tbody>{(usageSummary.byStage ?? []).map((row) => (
                      <tr key={row.stage}>
                        <td style={tableBodyCellStyle}>{row.stage === "TRANSLATION" ? (language === "it" ? "Traduzione" : "Translation") : row.stage === "AI_REVIEW" ? (language === "it" ? "Revisione IA" : "AI review") : row.stage==="SEO_INTELLIGENCE"?text("SEO Advisor IA","AI SEO Advisor"):row.stage==="SEO_KEYWORD_STRATEGY"?text("Strategia keyword IA","AI keyword strategy"):row.stage==="SEO_OPTIMIZATION"?text("Ottimizzazione SEO IA","AI SEO optimization"):row.stage==="GLOSSARY_PREVIEW"?uiTranslate("Glossary test",language):row.stage}</td>
                        <td style={tableBodyCellStyle}>{row.events}</td>
                        <td style={tableBodyCellStyle}>{row.billedCharacters.toLocaleString()}</td>
                        <td style={tableBodyCellStyle}>{row.inputTokens.toLocaleString()}</td>
                        <td style={tableBodyCellStyle}>{row.outputTokens.toLocaleString()}</td>
                        <td style={tableBodyCellStyle}>{formatKnownUsageCost(row)}{row.unpricedEvents > 0 || row.usageUnknownEvents > 0 ? (language === "it" ? " · incompleto" : " · incomplete") : ""}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
                </Card>
                <Card title={uiTranslate("Usage by provider and model", language)}>
                <div className="aca-item-table-wrap">
                  <table style={tableStyle}>
                    <thead><tr>
                      <th style={tableHeadCellStyle}><UiText value="Provider" /></th><th style={tableHeadCellStyle}><UiText value="Model" /></th>
                      <th style={tableHeadCellStyle}><UiText value="Events" /></th><th style={tableHeadCellStyle}><UiText value="Characters" /></th>
                      <th style={tableHeadCellStyle}><UiText value="Input tokens" /></th><th style={tableHeadCellStyle}><UiText value="Output tokens" /></th>
                      <th style={tableHeadCellStyle}><UiText value="Estimated cost" /></th>
                    </tr></thead>
                    <tbody>{(usageSummary.byProvider ?? []).map((row) => (
                      <tr key={`${row.provider}-${row.model ?? "none"}`}>
                        <td style={tableBodyCellStyle}>{row.provider}</td>
                        <td style={tableBodyCellStyle}>{row.model ?? (row.provider === "DEEPL" ? "DeepL Translator" : "—")}</td>
                        <td style={tableBodyCellStyle}>{row.events}</td>
                        <td style={tableBodyCellStyle}>{row.billedCharacters.toLocaleString()}</td>
                        <td style={tableBodyCellStyle}>{row.inputTokens.toLocaleString()}</td>
                        <td style={tableBodyCellStyle}>{row.outputTokens.toLocaleString()}</td>
                        <td style={tableBodyCellStyle}>{formatKnownUsageCost(row)}{row.unpricedEvents > 0 || row.usageUnknownEvents > 0 ? (language === "it" ? " · incompleto" : " · incomplete") : ""}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>

                </Card></div>
                <div className="aca-system-workspace"><Card title={language === "it" ? "Copertura prezzi" : "Pricing coverage"} subtitle={language === "it" ? "Costi registrati negli ultimi 30 giorni." : "Recorded costs over the last 30 days."}>
                  <CostCoverage total={usageSummary.totals.events} priced={usageSummary.totals.costedEvents} incomplete={usageSummary.totals.unpricedEvents > 0 || usageSummary.totals.usageUnknownEvents > 0} />
                </Card>
                <Card title={language === "it" ? "Azioni rapide" : "Quick actions"}>
                  <div className="aca-column-stack">
                    <ActionButton label={uiTranslate("Refresh Usage", language)} actionKey="refresh-usage" busyAction={busyAction} onClick={() => void runAction("refresh-usage", async () => { await Promise.all([loadUsage(), loadProviderQuota()]); }, "Usage refreshed.")} primary />
                    <button type="button" className="aca-btn" onClick={openBudgetPricing}>{language === "it" ? "Configura tariffe" : "Configure pricing"}</button>
                  </div>
                </Card></div></div>
              </>
            ) : (
              <EmptyState title={uiTranslate("No usage data", language)} text="Usage events appear after translations or AI reviews are executed." />
            )}
          </div>
        ) : null}

        {activeTab === "settings" && settingsView==="general" ? (
          <div className="aca-system-workspace">
            <SystemHeading title={language === "it" ? "Impostazioni" : "Settings"} subtitle={language === "it" ? "Configura il negozio, i provider e la revisione delle traduzioni." : "Configure shop, providers and translation review."} />
            <div className="aca-13c1-tabs" role="group" aria-label={text("Sezioni impostazioni","Settings sections")}>
              {([["general",text("Generali","General")],["translation",text("Traduzione e IA","Translation & AI")],["safety",text("Sicurezza traduzioni","Translation safety")],["providers",text("Provider","Providers")],["themes",text("Temi Shopify","Shopify themes")],["integrations",text("Integrazioni","Integrations")]] as const).map(([id,label])=><button type="button" className={`aca-btn ${settingsSection===id?"aca-btn-primary":""}`} key={id} aria-pressed={settingsSection===id} onClick={()=>setSettingsSection(id)}>{label}</button>)}
            </div>
            {shopReviewError?<InfoCallout tone="orange">{shopReviewError}</InfoCallout>:null}
            {settingsSection==="integrations"&&<GscConnectionPanel it={language==="it"} read={apiCall} confirm={askProjectConfirmation}/>}
            <div hidden={settingsSection!=="general"}><Card title={text("Configurazione generale","General configuration")}>
              <div className="aca-form-grid-2" style={{ marginBottom: 16 }}>
                <Field label={language === "it" ? "Lingua interfaccia" : "Interface language"}>
                  <select value={language} onChange={event => changeUiLanguage(event.target.value as UiLanguage)} style={inputStyle}><option value="it">Italiano</option><option value="en">English</option></select>
                </Field>
                <MiniStat label={language === "it" ? "Fuso orario Shopify (sola lettura)" : "Shopify timezone (read-only)"} value={shopTimezone ?? "—"} />
              </div>
              <button type="button" className="aca-btn" disabled={shopReviewBusy} onClick={()=>void loadShopReviewSettings()}>{text("Aggiorna impostazioni negozio","Refresh shop settings")}</button>
              </Card></div>
              <div hidden={settingsSection!=="safety"}><Card title={text("Sicurezza traduzioni","Translation safety")}>
              {shopReviewBusy && !shopReviewSettings ? <p className="aca-muted-small">{language === "it" ? "Caricamento impostazioni…" : "Loading shop settings…"}</p> : null}
              {shopReviewSettings ? <>
                <div className="aca-system-kpis">
                  <MiniStat label={language === "it" ? "Traduzione automatica globale" : "Global auto translation"} value={shopReviewSettings.autoTranslate ? (language === "it" ? "Attiva" : "Enabled") : (language === "it" ? "Spenta" : "Disabled")} />
                  <MiniStat label={language === "it" ? "Pubblicazione automatica globale" : "Global auto publication"} value={shopReviewSettings.autoPublish ? (language === "it" ? "Attiva" : "Enabled") : (language === "it" ? "Spenta" : "Disabled")} />
                  <MiniStat label={language === "it" ? "Revisione IA globale" : "Global AI review"} value={shopReviewSettings.enableAiReview ? (language === "it" ? "Attiva" : "Enabled") : (language === "it" ? "Spenta" : "Disabled")} />
                </div>
                <label className="aca-system-check"><input type="checkbox" checked={shopReviewRequired} onChange={e => setShopReviewRequired(e.target.checked)} disabled={shopReviewBusy} />{language === "it" ? "Revisione umana obbligatoria" : "Require human review"}</label>
                <p className="aca-muted-small">{language === "it" ? "Per consentire l’approvazione rigorosa, prima salva il consenso esplicito in Automazioni con lo scheduler spento, poi disattiva la revisione umana obbligatoria. Per la pubblicazione protetta serve un consenso separato in Automazioni. Gli interruttori globali di traduzione e pubblicazione restano in sola lettura." : "To allow strict automatic approval, first save the explicit opt-in in Automations with scheduling disabled, then turn off mandatory human review. Protected Automatic publishing requires separate consent in Automations. Global translation and publication switches remain read-only."}</p>
                <button type="button" className="aca-btn" disabled={shopReviewBusy || shopReviewRequired === shopReviewSettings.requireHumanReview} onClick={() => void saveShopReviewSettings()}>{language === "it" ? "Salva revisione umana" : "Save human review"}</button>
              </> : null}
              <div className="aca-actions" style={{ marginTop: 12 }}>
                <button type="button" className="aca-mini-action" disabled={shopReviewBusy} onClick={() => void loadShopReviewSettings()}>{language === "it" ? "Aggiorna impostazioni negozio" : "Refresh shop settings"}</button>
                <button type="button" className="aca-mini-action" onClick={() => setActiveTab("automations")}>{language === "it" ? "Apri automazioni" : "Open automations"}</button>
              </div>
            </Card></div>
            <div hidden={settingsSection!=="themes"}>
            <Card title={language === "it" ? "Temi disponibili su Shopify" : "Available Shopify themes"}
              subtitle={language === "it" ? "Inventario in sola lettura dei temi, incluso il tema MAIN. La scansione dei contenuti rimane in Scansione negozio." : "Read-only Shopify theme inventory, including MAIN. Content auditing remains in Shop scanner."}>
            <div style={{ marginBottom: 16, border: "1px solid #cfd7e5", borderRadius: 12, padding: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                <div>
                  <strong>{language === "it" ? "Temi disponibili su Shopify" : "Shopify themes"}</strong>
                  <p style={{ margin: "5px 0 0", color: ACA.textSoft, fontSize: 12 }}>
                    {language === "it" ? "Legge nomi e ruoli dei temi, senza salvare dati. Richiede lo scope read_themes." : "Reads theme names and roles without saving data. Requires read_themes scope."}
                  </p>
                </div>
                <ActionButton
                  label={shopifyThemesLoading ? (language === "it" ? "Caricamento..." : "Loading...") : (language === "it" ? "Verifica temi" : "Check themes")}
                  actionKey="shopify-themes-inventory"
                  busyAction={shopifyThemesLoading ? "shopify-themes-inventory" : null}
                  onClick={loadShopifyThemeInventory}
                />
              </div>
              {shopifyThemesError ? <InfoCallout tone="orange">{shopifyThemesError}</InfoCallout> : null}
              {shopifyThemes?.access === "SCOPE_REQUIRED" ? (
                <InfoCallout tone="orange">
                  {language === "it"
                    ? "Permesso read_themes non presente nella sessione Shopify. L'inventario dei temi non è disponibile; nessun permesso è stato modificato. Aggiungere e autorizzare lo scope solo dopo la revisione della configurazione dell'app."
                    : "Shopify session does not include read_themes. Theme inventory is unavailable; permissions were not changed. Review app configuration before requesting the scope."}
                </InfoCallout>
              ) : null}
              {shopifyThemes?.access === "AVAILABLE" ? (
                <div style={{ marginTop: 12 }}>
                  <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                    <span style={{ color: ACA.textSoft, fontSize: 12 }}>
                      {language === "it" ? "Temi letti:" : "Themes found:"} {shopifyThemes.themes.length}
                    </span>
                    {shopifyThemes.shopifyAdminThemesUrl ? (
                      <a href={shopifyThemes.shopifyAdminThemesUrl} target="_blank" rel="noopener noreferrer"
                        style={{ color: ACA.blue, fontSize: 12, fontWeight: 700 }}>
                        {language === "it" ? "Gestisci temi in Shopify ↗" : "Manage themes in Shopify ↗"}
                      </a>
                    ) : null}
                  </div>
                  {shopifyThemes.truncated ? <InfoCallout tone="orange">{language === "it" ? "Elenco parziale: sono stati letti al massimo 50 temi." : "Partial list: up to 50 themes loaded."}</InfoCallout> : null}
                  <div style={{ overflowX: "auto", marginTop: 10 }}>
                    <table style={{ width: "100%", borderCollapse: "collapse" }}>
                      <thead><tr>
                        <th style={tableHeadCellStyle}>{language === "it" ? "Tema" : "Theme"}</th>
                        <th style={tableHeadCellStyle}>{language === "it" ? "Ruolo" : "Role"}</th>
                        <th style={tableHeadCellStyle}>{language === "it" ? "Ultimo aggiornamento" : "Last updated"}</th>
                      </tr></thead>
                      <tbody>{[...shopifyThemes.themes].sort((a,b) => Number(b.role === "MAIN") - Number(a.role === "MAIN")).map(theme => (
                        <tr key={theme.id}>
                          <td style={tableBodyCellStyle}><strong>{theme.name}</strong><div style={{ fontSize: 11, color: ACA.textSoft, overflowWrap: "anywhere" }}>{theme.id}</div></td>
                          <td style={tableBodyCellStyle}>{theme.role === "MAIN" ? <span className="aca-market-primary-badge">{language === "it" ? "Pubblicato (MAIN)" : "Published (MAIN)"}</span> : (theme.role==="UNPUBLISHED"?text("Non pubblicato","Unpublished"):theme.role)}</td>
                          <td style={tableBodyCellStyle}>{theme.updatedAt ? new Date(theme.updatedAt).toLocaleString(language === "it" ? "it-IT" : "en-US") : "—"}</td>
                        </tr>
                      ))}</tbody>
                    </table>
                  </div>
                </div>
              ) : null}
              <p style={{ margin: "12px 0 0", color: ACA.textSoft, fontSize: 12 }}>
                {language === "it"
                  ? "Inventario in sola lettura. Per i testi e la copertura apri Scansione negozio → Temi Shopify."
                  : "Read-only inventory. For text and coverage, open Shop scanner → Shopify themes."}
              </p>
            </div>
            </Card></div>
            <div hidden={settingsSection!=="providers"}><Card
              title={uiTranslate("AI Provider Management", language)}
              subtitle={language === "it" ? "Verifiche manuali delle connessioni e catalogo modelli; nessuna generazione IA." : "Manual credential checks and live model discovery; no AI generations or configuration changes."}
            >
              <div className="aca-column-stack">
                <div className="aca-actions">
                  <ActionButton label={uiTranslate("Check provider connections", language)} actionKey="ai-provider-health" busyAction={busyAction} onClick={() => void checkAiProviderConnections()} />
                  <ActionButton label={uiTranslate("Load model catalog", language)} actionKey="ai-model-catalog" busyAction={busyAction} onClick={() => void browseAiModels()} />
                </div>
                <p className="aca-muted-small"><UiText value="Checks contact provider metadata/usage endpoints and may make API requests, but do not generate billable text. Connection success does not guarantee model-specific access or remaining quota. API keys remain on the backend." /></p>
                {aiProviderHealthError ? <InfoCallout tone="orange"><UiText value="Provider check failed:" /> {aiProviderHealthError}</InfoCallout> : null}
                {aiProviderHealth ? (
                  <div>
                    <p className="aca-muted-small"><UiText value="Last checked:" /> {aiProviderHealthCheckedAt ? new Date(aiProviderHealthCheckedAt).toLocaleString() : "—"} <UiText value="(manual snapshot)" /></p>
                    <div className="aca-13c1-provider-grid">{aiProviderHealth.map(provider=><section className="aca-13c1-provider" key={provider.provider}>
                      <div className="aca-actions"><strong>{provider.provider.toUpperCase()}</strong><Pill tone={provider.status==="OK"?"green":"orange"} text={provider.status==="OK"?text("Connesso","Connected"):provider.status}/></div>
                      <p className="aca-muted-small">{text("Latenza","Latency")}: {provider.latencyMs===null?"—":`${provider.latencyMs} ms`}</p>
                      {provider.usage?<DeepLQuotaStudio used={provider.usage.characterCount} limit={provider.usage.characterLimit} language={language}/>:null}
                    </section>)}</div>
                  </div>
                ) : null}
                {aiModelCatalogError ? <InfoCallout tone="orange"><UiText value="Model catalog unavailable:" /> {aiModelCatalogError}</InfoCallout> : null}
                {aiModelCatalog ? (
                  <div className="aca-column-stack">
                    <p className="aca-muted-small"><UiText value="Catalog generated" /> {new Date(aiModelCatalog.generatedAt).toLocaleString()}<UiText value=". Provider catalog is cached for up to five minutes. Only models marked selectable can be chosen." /></p>
                    <div className="aca-actions">
                      <select aria-label={uiTranslate("Filter AI model provider", language)} style={{ ...inputStyle, maxWidth: 180 }} value={aiCatalogProviderFilter} onChange={(event) => setAiCatalogProviderFilter(event.target.value)}>
                        <option value="ALL">{uiTranslate("All providers", language)}</option>
                        {aiModelCatalog.providers.map((provider) => <option key={provider.provider} value={provider.provider}>{provider.provider.toUpperCase()}</option>)}
                      </select>
                      <input aria-label={uiTranslate("Search AI models", language)} placeholder={uiTranslate("Search model ID or name", language)} style={{ ...inputStyle, maxWidth: 270 }} value={aiCatalogSearch} onChange={(event) => setAiCatalogSearch(event.target.value)} />
                    </div>
                    <InfoCallout tone="blue">{text("Tariffe configurate in Consumi e budget (USD). Le medie si basano sui consumi misurati negli ultimi 30 giorni. In assenza di campioni viene mostrato solo il riferimento 1.000 token in ingresso + 1.000 in uscita (DeepL: 1.000 caratteri). Non è un prezzo fisso né una tariffa live del provider.","Rates configured in Usage and budget (USD). Averages use measured consumption over 30 days; without samples only the 1,000 input + 1,000 output token reference (DeepL: 1,000 characters) is shown. Not a fixed or live provider price.")}{catalogPricing?catalogPricing.version>0?text(" · Versione "," · Version ")+catalogPricing.version:text(" · Configurazione ambiente"," · Environment configuration"):text(" · Tariffe non disponibili"," · Rates unavailable")}</InfoCallout>
                    {aiModelCatalog.providers.filter((provider) => aiCatalogProviderFilter === "ALL" || provider.provider === aiCatalogProviderFilter).map((provider) => {
                      const models = provider.models.filter((model) => model.selectable && `${model.id} ${model.name}`.toLowerCase().includes(aiCatalogSearch.trim().toLowerCase()));
                      return (
                        <div key={provider.provider} style={{ border: `1px solid ${ACA.line}`, borderRadius: 8, padding: 10 }}>
                          <strong>{provider.provider.toUpperCase()} · {provider.status} · {provider.modelCount} <UiText value="reported" /></strong>
                          {provider.status !== "OK" ? <p className="aca-muted-small"><UiText value="Catalog not available for this provider." /></p> : null}
                          {provider.provider.toUpperCase() === "DEEPL" ? <div className="aca-13c4-catalog-row"><p className="aca-muted-small"><UiText value="DeepL requires no model ID." /></p><CatalogModelPrice rules={catalogPricing?.rules} provider={provider.provider} model="*" language={language} observations={usageSummary?.modelObservations}/></div> : null}
                          {models.length === 0 && provider.requiresModel && provider.status === "OK" ? <p className="aca-muted-small"><UiText value="No selectable models match the filter." /></p> : null}
                          {models.slice(0, 25).map((model) => (
                            <div key={model.id} className="aca-13c4-catalog-row">
                              <div className="aca-13c4-catalog-name"><strong>{model.name}</strong><div className="aca-muted-small">{model.id}</div></div><CatalogModelPrice rules={catalogPricing?.rules} provider={provider.provider} model={model.id} language={language} observations={usageSummary?.modelObservations}/>
                              <button type="button" className="aca-mini-action" disabled={!aiConfigurationLoaded || aiConfigurationLoading || Boolean(busyAction)} onClick={() => chooseAiCatalogModel(provider.provider, model.id, "translation")}><UiText value="Use for translation" /></button>
                              <button type="button" className="aca-mini-action" disabled={!aiConfigurationLoaded || aiConfigurationLoading || Boolean(busyAction)} onClick={() => chooseAiCatalogModel(provider.provider, model.id, "fallback")}><UiText value="Use as fallback" /></button>
                              <button type="button" className="aca-mini-action" disabled={!aiConfigurationLoaded || aiConfigurationLoading || Boolean(busyAction)} onClick={() => chooseAiCatalogModel(provider.provider, model.id, "review")}><UiText value="Use for review" /></button>
                            </div>
                          ))}
                          {models.length > 25 ? <p className="aca-muted-small"><UiText value="Showing the first 25 matches. Narrow the search to see more." /></p> : null}
                        </div>
                      );
                    })}
                    <InfoCallout tone="blue"><UiText value="Selecting a model only fills the Translation Engine or AI Review form. Press Save Configuration separately to update future jobs. Existing jobs are not changed." /></InfoCallout>
                  </div>
                ) : null}
              </div>
            </Card></div>
            <div hidden={settingsSection!=="translation"} className="aca-13c1-settings-stack"><Card
              title={uiTranslate("Translation Engine", language)}
              subtitle={language === "it" ? "Scegli il provider principale e il fallback dei nuovi lavori." : "Choose the primary translation provider and fallback used for future jobs."}
            >
              {aiConfigurationError ? <InfoCallout tone="orange">{aiConfigurationError}</InfoCallout> : null}
              <div className="aca-actions" style={{ marginBottom: 12 }}>
                <button type="button" className="aca-mini-action" disabled={aiConfigurationLoading || Boolean(busyAction)} onClick={() => void loadAiConfiguration()}>{language === "it" ? "Ricarica configurazione salvata" : "Reload saved configuration"}</button>
                {aiConfigurationLoading ? <span className="aca-muted-small">{language === "it" ? "Caricamento…" : "Loading…"}</span> : null}
              </div>
              <fieldset disabled={!aiConfigurationLoaded || aiConfigurationLoading || Boolean(busyAction)} className="aca-system-fieldset"><div className="aca-form-grid-2">
                <Field label={uiTranslate("Translation provider", language)}>
                  <select
                    value={aiConfiguration.translationProvider}
                    onChange={(event) =>
                      setAiConfiguration((current) => ({
                        ...current,
                        translationProvider: event.target.value,
                      }))
                    }
                    style={inputStyle}
                  >
                    <option value="DEEPL">DeepL</option>
                    <option value="OPENAI">OpenAI</option>
                    <option value="ANTHROPIC">Anthropic</option>
                    <option value="GOOGLE">Google</option>
                  </select>
                </Field>
                <Field label={uiTranslate("Translation model", language)}>
                  <input
                    value={aiConfiguration.translationModel}
                    disabled={aiConfiguration.translationProvider === "DEEPL"}
                    onChange={(event) =>
                      setAiConfiguration((current) => ({
                        ...current,
                        translationModel: event.target.value,
                      }))
                    }
                    placeholder={aiConfiguration.translationProvider === "DEEPL" ? "Not required for DeepL" : "provider:model or model id"}
                    style={{ ...inputStyle, opacity: aiConfiguration.translationProvider === "DEEPL" ? 0.6 : 1 }}
                  />
                </Field>
                <Field label={uiTranslate("Fallback provider", language)}>
                  <select
                    value={aiConfiguration.fallbackProvider}
                    onChange={(event) =>
                      setAiConfiguration((current) => ({
                        ...current,
                        fallbackProvider: event.target.value,
                      }))
                    }
                    style={inputStyle}
                  >
                    <option value="">{uiTranslate("No fallback", language)}</option>
                    <option value="OPENAI">OpenAI</option>
                    <option value="ANTHROPIC">Anthropic</option>
                    <option value="GOOGLE">Google</option>
                    <option value="DEEPL">DeepL</option>
                  </select>
                </Field>
                <Field label={uiTranslate("Fallback model", language)}>
                  <input
                    value={aiConfiguration.fallbackModel}
                    disabled={!aiConfiguration.fallbackProvider || aiConfiguration.fallbackProvider === "DEEPL"}
                    onChange={(event) =>
                      setAiConfiguration((current) => ({
                        ...current,
                        fallbackModel: event.target.value,
                      }))
                    }
                    style={{ ...inputStyle, opacity: !aiConfiguration.fallbackProvider || aiConfiguration.fallbackProvider === "DEEPL" ? 0.6 : 1 }}
                  />
                </Field>
              </div></fieldset>
            </Card>

            <Card
              title={uiTranslate("AI Review", language)}
              subtitle={language === "it" ? "Configura il revisore di qualità per i nuovi lavori." : "Configure the quality reviewer snapshotted when new jobs are created."}
            >
              <fieldset disabled={!aiConfigurationLoaded || aiConfigurationLoading || Boolean(busyAction)} className="aca-system-fieldset"><div className="aca-form-grid-2">
                <Field label={uiTranslate("Review provider", language)}>
                  <select
                    value={aiConfiguration.reviewProvider}
                    onChange={(event) =>
                      setAiConfiguration((current) => ({
                        ...current,
                        reviewProvider: event.target.value,
                      }))
                    }
                    style={inputStyle}
                  >
                    <option value="ANTHROPIC">Anthropic</option>
                    <option value="OPENAI">OpenAI</option>
                    <option value="GOOGLE">Google</option>
                  </select>
                </Field>
                <Field label={uiTranslate("Review model", language)}>
                  <input
                    value={aiConfiguration.reviewModel}
                    onChange={(event) =>
                      setAiConfiguration((current) => ({
                        ...current,
                        reviewModel: event.target.value,
                      }))
                    }
                    style={inputStyle}
                  />
                </Field>
              </div></fieldset>

              {shopReviewSettings?<>
                <div className="aca-13c2-settings-optins">
                  <label className="aca-13c1-switch"><span><strong>{text("Analisi IA automatica · Contenuti negozio","Automatic AI review · Store content")}</strong><small>{text("Analizza i nuovi contenuti negozio idonei. Ogni campo usa token del provider; nessuna modifica o pubblicazione automatica.","Reviews eligible new store content. Each field uses provider tokens; no automatic edits or publishing.")}</small></span><input type="checkbox" checked={shopAutoAiReview} onChange={e=>setShopAutoAiReview(e.target.checked)} disabled={shopReviewBusy}/></label>
                  <div className="aca-actions"><button type="button" className="aca-btn" disabled={shopReviewBusy || shopAutoAiReview === shopReviewSettings.enableAiReview} onClick={() => void saveShopAutoAiReview()}>{language === "it" ? "Salva revisione IA" : "Save AI review"}</button>
                </div>

                {([["enableThemeAiReview",text("Analisi IA automatica · Temi Shopify","Automatic AI review · Shopify themes"),text("Analizza i nuovi testi del tema dopo la traduzione; non modifica Shopify.","Reviews new theme text after translation; does not change Shopify.")],["aiReviewOnOpen",text("Analizza precedenti alla prima apertura","Review older proposals on first open"),text("Solo campi idonei senza analisi salvata, nelle categorie abilitate.","Only eligible fields without a saved analysis in enabled categories.")],["deeplQuotaFallback",text("Usa fallback al limite DeepL","Use fallback at DeepL quota limit"),text("Solo lavori standard manuali con fallback configurato. Disattivo: interrompe le richieste DeepL residue del lavoro. Le automazioni e i temi restano DeepL-only.","Only manual standard jobs with configured fallback. Off: stop remaining DeepL requests for the job. Automations and themes stay DeepL-only.")]] as const).map(([key,label,desc])=><label key={key} className="aca-13c1-switch"><span><strong>{label}</strong><small>{desc}</small></span><input type="checkbox" checked={shopReviewSettings[key]===true} disabled={shopReviewBusy} onChange={e=>void saveReviewStudioSwitch(key,e.target.checked)}/></label>)}
                <InfoCallout tone="blue">{text("I suggerimenti validati sono mostrati in Revisione. L’applicazione nell’editor è manuale; i consensi di approvazione e pubblicazione rimangono separati.","Validated suggestions appear in Review. Applying them to the editor is manual; approval and publication opt-ins remain separate.")}</InfoCallout>
                </div>
              </>:<p>{text("Impostazioni negozio non disponibili.","Shop settings unavailable.")}</p>}
              <div className="aca-actions" style={{ marginTop: 18 }}>
                <ActionButton
                  label={uiTranslate("Save Configuration", language)}
                  actionKey="save-ai-config"
                  busyAction={busyAction}
                  onClick={saveAiConfiguration}
                  disabled={!aiConfigurationLoaded || aiConfigurationLoading}
                  primary
                />
              </div>

              <div style={{ marginTop: 18 }}>
                <InfoCallout tone="blue">
                  <UiText value="Configuration changes affect only new jobs. Existing jobs keep their snapshotted provider and model history." />
                </InfoCallout>
              </div>
            </Card>
          </div></div>
        ) : null}
        {activeTab === "budget" ? (
          <div className="aca-system-workspace aca-budget-workspace">
            {budgetConfirmation ? <BudgetConfirmDialog confirmation={budgetConfirmation} language={language} onCancel={() => setBudgetConfirmation(null)} onConfirm={() => { const confirm = budgetConfirmation.confirm; setBudgetConfirmation(null); void confirm(); }} /> : null}
            <SystemHeading title="Budget" subtitle={language === "it" ? "Gestisci budget indicativo, tariffe versionate e avvisi sui costi." : "Manage advisory budget, versioned pricing and cost alerts."} />
            {aiBudgetError ? <InfoCallout tone="orange">{aiBudgetError}</InfoCallout> : null}
            {aiBudget && !aiBudgetError ? <>
              <div className="aca-system-kpis">
                <MiniStat label={language === "it" ? "Budget mensile (UTC)" : "Monthly budget (UTC)"} value={`$${aiBudget.monthlyBudgetUsd.toFixed(2)}`} />
                <MiniStat label={language === "it" ? "Spesa nota" : "Known spend"} value={knownBudgetCost(aiBudget)} />
                <MiniStat label={language === "it" ? "Utilizzo minimo" : "Minimum used"} value={aiBudget.percentOfBudget === null || (aiBudget.sampledEvents > 0 && aiBudget.sampledEvents === aiBudget.unpricedEvents) ? "—" : `${aiBudget.percentOfBudget}%`} />
                <MiniStat label={language === "it" ? "Eventi senza prezzo" : "Unpriced events"} value={String(aiBudget.unpricedEvents)} />
                <MiniStat label={language === "it" ? "Errori provider" : "Provider failures"} value={String(aiBudget.failedEvents)} />
                <MiniStat label={language === "it" ? "Avvisi" : "Alerts"} value={language === "it" ? "Solo in app" : "In-app only"} />
              </div>
              {aiBudget.incomplete ? <InfoCallout tone="orange">{language === "it" ? "Copertura costi incompleta: la spesa nota è un limite inferiore, non il totale effettivo." : "Incomplete cost coverage: known spend is a lower bound, not actual total."}</InfoCallout> : null}
            </> : null}
            <div className="aca-layout-two">
            <Card title={language === "it" ? "Budget IA mensile" : "Monthly AI budget"} subtitle={language === "it" ? "Budget mensile indicativo in USD (UTC). Non blocca traduzioni o chiamate IA." : "Monthly UTC advisory budget. No automatic restrictions on jobs."}>
              <div className="aca-column-stack">
                <p className="aca-muted-small"><UiText value="Budget month:" /> {aiBudget?.month ?? (language === "it" ? "Caricamento…" : "Loading…")} <UiText value="(UTC) · Version" /> {aiBudget?.version ?? 0}<UiText value=". USD. Enter 0 to disable budget alerts." /></p>
                <div className="aca-actions" style={{ alignItems: "end" }}>
                  <Field label={uiTranslate("Monthly AI budget (USD)", language)}>
                    <input aria-label={uiTranslate("Monthly AI advisory budget USD", language)} type="number" min="0" max="1000000" step="0.01" value={aiBudgetInput}
                      onChange={(event) => setAiBudgetInput(event.target.value)} style={{ ...inputStyle, maxWidth: 220 }} />
                  </Field>
                  <ActionButton label={uiTranslate("Save budget", language)} actionKey="save-ai-budget" primary busyAction={busyAction} disabled={!aiBudget || budgetRefreshing} onClick={() => void saveAiBudget()} />
                  <button type="button" className="aca-btn" disabled={budgetRefreshing || Boolean(busyAction)} onClick={async () => { setBudgetRefreshing(true); try { await Promise.all([loadAiBudget(), loadUsage()]); } finally { setBudgetRefreshing(false); } }}>{budgetRefreshing ? (language === "it" ? "Aggiornamento…" : "Refreshing…") : uiTranslate("Refresh", language)}</button>
                </div>
                {aiBudgetError ? <p role="alert" style={{ color: ACA.danger }}>{aiBudgetError}</p> : null}
                {aiBudget && !aiBudgetError ? <>
                  <div className="aca-stat-grid-3">
                    <MiniStat label={uiTranslate("Known estimated USD", language)} value={knownBudgetCost(aiBudget)} />
                    <MiniStat label={uiTranslate("Budget used (minimum)", language)} value={aiBudget.percentOfBudget === null || (aiBudget.sampledEvents > 0 && aiBudget.sampledEvents === aiBudget.unpricedEvents) ? "—" : `${aiBudget.percentOfBudget}%`} />
                    <MiniStat label={language === "it" ? "Budget residuo stimato" : "Estimated budget remaining"} value={aiBudget.incomplete || aiBudget.monthlyBudgetUsd === 0 ? "—" : `$${(aiBudget.monthlyBudgetUsd - aiBudget.estimatedCostUsd).toFixed(2)}`} />
                  </div>
                  {aiBudget.percentOfBudget !== null && (aiBudget.sampledEvents === 0 || aiBudget.sampledEvents > aiBudget.unpricedEvents) ? <ProgressBar value={aiBudget.percentOfBudget} label={language === "it" ? "Quota del budget indicativo (costi noti)" : "Share of advisory budget (known costs)"} /> : null}
                  {aiBudget.threshold !== "NOT_CONFIGURED" && aiBudget.threshold !== "BELOW_50" ? (
                    <InfoCallout tone="orange"><UiText value="Budget threshold reached:" /> {aiBudget.threshold === "OVER_100" ? "100%+" : aiBudget.threshold === "OVER_80" ? "80%+" : "50%+"} <UiText value="of the monthly limit based on known estimated costs." /></InfoCallout>
                  ) : null}
                  {(aiBudget.backfilledEvents ?? 0) > 0 ? <p className="aca-muted-small">{language === "it" ? `${aiBudget.backfilledEvents} eventi includono stime retroattive, non importi verificati in fattura.` : `${aiBudget.backfilledEvents} events include retroactive estimates, not invoice-verified costs.`}</p> : null}
                  {aiBudget.incomplete ? <InfoCallout tone="orange"><UiText value="Incomplete cost coverage:" /> {aiBudget.unpricedEvents} <UiText value="unpriced events," /> {aiBudget.unknownUsageEvents} <UiText value="unknown-usage events" />{aiBudget.truncated ? ", and more than 10,000 events" : ""}<UiText value=". Total spend may be higher than shown; do not treat the percentage as final." /></InfoCallout> : null}
                  <p className="aca-muted-small">{aiBudget.totalEvents} <UiText value="calls this month. Notifications are derived from recorded usage on every refresh; no email alerts and no automatic blocking." /></p>
                </> : <p className="aca-muted-small"><UiText value="Budget status not loaded." /></p>}
              </div>
            </Card>
            <Card title={language === "it" ? "Copertura costi e andamento" : "Cost coverage and trend"} subtitle={language === "it" ? "Copertura del mese UTC e costi noti giornalieri negli ultimi 30 giorni (periodi distinti)." : "UTC month coverage and daily known costs over the last 30 days (separate periods)."}>
              {aiBudget && !aiBudgetError ? <CostCoverage total={aiBudget.sampledEvents} priced={aiBudget.sampledEvents - aiBudget.unpricedEvents} incomplete={aiBudget.incomplete} /> : <p className="aca-muted-small">—</p>}
              {loadingUsage ? <p className="aca-muted-small">{language === "it" ? "Caricamento…" : "Loading…"}</p> : usageError ? <InfoCallout tone="orange">{usageError}</InfoCallout> : <DailyCostTrend daily={usageSummary?.daily ?? []} />}
            </Card>
            <Card title={language === "it" ? "Avvisi operativi" : "Operational alerts"} subtitle={language === "it" ? "Mese corrente UTC · soglie indicative 50%, 80%, 100%." : "Current UTC month · advisory thresholds 50%, 80%, 100%."}>
              <div className="aca-column-stack">
                {aiBudget && !aiBudgetError ? <>
                  <strong><UiText value="Operational alerts (current UTC month)" /></strong>
                  {(aiBudget.alerts ?? []).length ? (aiBudget.alerts ?? []).map((alert) => (
                    <div key={alert.code} role="status" style={{ border: "1px solid #e4d8b9", borderRadius: 8, padding: 10, marginBottom: 6 }}>
                      <strong>{budgetAlertText(alert, aiBudget, language).title}</strong>
                      <p className="aca-muted-small">{budgetAlertText(alert, aiBudget, language).detail}</p>
                    </div>
                  )) : <p className="aca-muted-small"><UiText value="No active operational alerts." /></p>}
                  <div className="aca-stat-grid-3">
                    <MiniStat label={uiTranslate("Recorded fallback events", language)} value={String(aiBudget.fallbackEvents ?? 0)} />
                    <MiniStat label={uiTranslate("Recent failures available", language)} value={String(aiBudget.recentFailures?.length ?? 0)} />
                    <MiniStat label={uiTranslate("Alerts delivery", language)} value={language === "it" ? "Solo in app" : "In-app only"} />
                  </div>
                </> : <p className="aca-muted-small"><UiText value="Budget status not loaded." /></p>}
              </div>
            </Card>
            <Card title={language === "it" ? "Affidabilità provider" : "Provider reliability"} subtitle={language === "it" ? "Mese corrente UTC · dati osservati." : "Current UTC month · observed data."}>
              <div className="aca-column-stack">
                {aiBudget && !aiBudgetError ? <>
                  <strong><UiText value="Recent provider errors (up to 30, current UTC month)" /></strong>
                  <p className="aca-muted-small"><UiText value="Error categories are classified server-side. Raw exception messages, prompts and credentials are never exposed in this table. Existing fallback policy remains unchanged." /></p>
                  <div style={{ overflowX: "auto" }}>
                    <table className="aca-pricing-table"><thead><tr><th><UiText value="Time (UTC)" /></th><th><UiText value="Provider" /></th><th><UiText value="Model" /></th><th><UiText value="Stage" /></th><th><UiText value="Category" /></th><th><UiText value="Fallback" /></th></tr></thead><tbody>
                      {(aiBudget.recentFailures ?? []).map((entry) => <tr key={entry.id}>
                        <td>{new Date(entry.createdAt).toLocaleString("en-GB", { timeZone: "UTC" })}</td>
                        <td>{entry.provider}</td><td>{entry.model ?? "—"}</td><td>{entry.stage==="SEO_INTELLIGENCE"?text("SEO Advisor IA","AI SEO Advisor"):entry.stage==="SEO_KEYWORD_STRATEGY"?text("Strategia keyword IA","AI keyword strategy"):entry.stage==="SEO_OPTIMIZATION"?text("Ottimizzazione SEO IA","AI SEO optimization"):entry.stage==="GLOSSARY_PREVIEW"?uiTranslate("Glossary test",language):entry.stage}</td><td>{entry.category}</td><td>{entry.fallback ? (language === "it" ? "Sì" : "Yes") : "No"}</td>
                      </tr>)}
                    </tbody></table>
                    {!aiBudget.recentFailures?.length ? <p className="aca-muted-small"><UiText value="No recorded provider failures this month." /></p> : null}
                    {aiBudget.failureHistoryTruncated ? <p className="aca-muted-small"><UiText value="Showing the latest 30 failed events." /></p> : null}
                  </div>
                  <div style={{ overflowX: "auto" }}>
                    <table className="aca-pricing-table"><thead><tr><th><UiText value="Provider" /></th><th><UiText value="Calls" /></th><th><UiText value="Failures" /></th><th><UiText value="Unpriced" /></th><th><UiText value="Known USD" /></th></tr></thead>
                      <tbody>{aiBudget.byProvider.map((entry) => <tr key={entry.provider}>
                        <td>{entry.provider}</td><td>{entry.events}</td><td>{entry.failed}</td><td>{entry.unpriced}</td><td>${entry.estimatedCostUsd.toFixed(6)}</td>
                      </tr>)}</tbody>
                    </table>
                    {!aiBudget.byProvider.length ? <p className="aca-muted-small"><UiText value="No recorded events this month." /></p> : null}
                  </div>
                  <strong><UiText value="Model reliability (up to 30 models)" /></strong>
                  <div style={{ overflowX: "auto" }}>
                    <table className="aca-pricing-table"><thead><tr><th><UiText value="Provider" /></th><th><UiText value="Model" /></th><th><UiText value="Calls" /></th><th><UiText value="Failures" /></th><th><UiText value="Known USD" /></th></tr></thead><tbody>
                      {aiBudget.byModel.map((entry) => <tr key={`${entry.provider}:${entry.model}`}><td>{entry.provider}</td><td>{entry.model}</td><td>{entry.events}</td><td>{entry.failed}</td><td>${entry.estimatedCostUsd.toFixed(6)}</td></tr>)}
                    </tbody></table>
                  </div>
                </> : <p className="aca-muted-small"><UiText value="Budget status not loaded." /></p>}
              </div>
            </Card>

            </div>
            <div id="aca-budget-pricing">
            <Card title={uiTranslate("Usage Pricing (USD)", language)} subtitle={language === "it" ? "Tariffe versionate in USD per milione di unità fatturabili; valgono solo per i nuovi eventi." : "Versioned rates per 1,000,000 billable units; applies only to future provider events."}>
              <div className="aca-column-stack">
                {pricingLoading ? <p className="aca-muted-small">{language === "it" ? "Caricamento tariffe…" : "Loading rates…"}</p> : null}
                <p className="aca-muted-small"><UiText value="Source:" /> {pricingLoaded ? pricingSource : "—"} <UiText value="· Version" /> {pricingVersion}<UiText value=". Enter the contractual USD rates for your own providers. No prices are imported automatically." /></p>
                <div className="aca-actions">
                  <button type="button" className="aca-btn" disabled={!pricingLoaded || pricingLoading} onClick={switchPricingEditor}>
                    {pricingAdvanced ? (language === "it" ? "Editor guidato" : "Use guided editor") : (language === "it" ? "Modifica JSON" : "Advanced: edit JSON")}
                  </button>
                  {!pricingAdvanced ? <button type="button" className="aca-btn" disabled={!pricingLoaded || pricingLoading} onClick={() => { setPricingRows((current) => [...current, { provider: "DEEPL", model: "*", charactersPerMillionUsd: "", inputPerMillionUsd: "", outputPerMillionUsd: "" }]); setPricingDirty(true); setPricingError(null); setPricingPreview(null); }}>{language === "it" ? "+ Aggiungi tariffa" : "+ Add rate"}</button> : null}
                </div>
                {pricingAdvanced ? (
                  <Field label="Pricing JSON: PROVIDER:model or PROVIDER:*">
                    <textarea aria-label="Versioned usage pricing JSON" value={pricingRulesText}
                      onChange={(event) => { setPricingRulesText(event.target.value); setPricingDirty(true); setPricingError(null); setPricingPreview(null); }}
                      rows={11} spellCheck={false} style={{ ...inputStyle, fontFamily: "monospace", width: "100%" }} />
                  </Field>
                ) : (
                  <div style={{ overflowX: "auto" }}>
                    <table className="aca-pricing-table">
                      <thead><tr><th><UiText value="Provider" /></th><th><UiText value="Model (* = all)" /></th><th><UiText value="Characters / 1M" /></th><th><UiText value="Input tokens / 1M" /></th><th><UiText value="Output tokens / 1M" /></th><th><UiText value="Action" /></th></tr></thead>
                      <tbody>
                        {pricingRows.map((row, index) => (
                          <tr key={index}>
                            <td><select aria-label={language === "it" ? `Provider tariffa ${index + 1}` : `Pricing provider ${index + 1}`} value={row.provider} onChange={(event) => editPricingRow(index, { provider: event.target.value })} style={inputStyle}>
                              {Array.from(new Set(["DEEPL", "OPENAI", "ANTHROPIC", "GOOGLE", "MISTRAL", row.provider])).map((provider) => <option key={provider} value={provider}>{provider}</option>)}
                            </select></td>
                            <td><input aria-label={language === "it" ? `Modello tariffa ${index + 1}` : `Pricing model ${index + 1}`} value={row.model} onChange={(event) => editPricingRow(index, { model: event.target.value })} style={inputStyle} placeholder={language === "it" ? "* o modello esatto" : "* or exact model"} /></td>
                            {(["charactersPerMillionUsd", "inputPerMillionUsd", "outputPerMillionUsd"] as const).map((key) => (
                              <td key={key}><input aria-label={`${key} row ${index + 1}`} type="number" min="0" max="100000" step="any" value={row[key]}
                                onChange={(event) => editPricingRow(index, { [key]: event.target.value })} style={{ ...inputStyle, minWidth: 100 }} placeholder="—" /></td>
                            ))}
                            <td><button type="button" className="aca-btn aca-budget-danger" disabled={Boolean(busyAction) || pricingLoading} aria-label={language === "it" ? `Rimuovi tariffa ${index + 1}` : `Remove pricing row ${index + 1}`} onClick={() => { setPricingRows((current) => current.filter((_, i) => i !== index)); setPricingDirty(true); setPricingError(null); setPricingPreview(null); }}><UiText value="Remove" /></button></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {!pricingRows.length ? <p className="aca-muted-small"><UiText value="No rates configured. Add a provider and model to start. Empty rate fields are not charged at zero." /></p> : null}
                  </div>
                )}
                <div className="aca-budget-rate-guide"><strong>{language === "it" ? "Come compilare le tariffe" : "How to enter rates"}</strong><p>{language === "it" ? "DeepL: indica il prezzo contrattuale in USD per 1 milione di caratteri; lascia vuoti i token se non applicabili. OpenAI / Anthropic: usa il modello esatto e i prezzi per 1 milione di token in ingresso e in uscita; lascia vuoti i caratteri se non applicabili." : "DeepL: enter the contractual USD price per million characters; leave tokens blank when not applicable. OpenAI / Anthropic: use the exact model and prices per million input and output tokens; leave characters blank when not applicable."}</p><p>{language === "it" ? "Esempio puramente illustrativo: 25 USD / 1M caratteri → inserisci 25. Non inserire prezzi inventati: usa le tariffe del tuo contratto. La simulazione non salva le tariffe né modifica lo storico." : "Illustrative example only: USD 25 per million characters → enter 25. Use your contractual rates, not invented prices. Simulation does not save rates or change history."}</p></div>
                <p className="aca-muted-small"><UiText value="Use * only when the same price applies to all models of a provider. Blank fields mean that rate is not configured. A numerical 0 is an explicit zero-dollar rate." /></p>
                {pricingError ? <p role="alert" style={{ color: ACA.danger }}>{localizePricingError(pricingError, language)}</p> : null}
                <div className="aca-actions">
                  <ActionButton label={language === "it" ? "Simula costi storici (senza salvare)" : "Preview historical usage (no save)"} actionKey="preview-usage-pricing" busyAction={busyAction} disabled={!pricingLoaded || pricingLoading} onClick={() => void previewPricing()} />
                  <ActionButton label={language === "it" ? "Salva nuova versione tariffe" : "Save new pricing version"} actionKey="save-usage-pricing" primary busyAction={busyAction} disabled={!pricingLoaded || pricingLoading} onClick={() => void savePricing()} />
                  <button className="aca-btn" type="button" disabled={pricingLoading || Boolean(busyAction)} onClick={() => void loadPricing()}>{pricingDirty ? (language === "it" ? "Annulla modifiche" : "Discard edits") : (language === "it" ? "Ricarica dati" : "Reload rates")}</button>
                  {pricingDirty ? <span className="aca-muted-small"><UiText value="Unsaved changes" /></span> : null}
                </div>
                {pricingPreview ? (
                  <div role="status" style={{ border: `1px solid ${ACA.line}`, padding: 12, borderRadius: 8 }}>
                    <strong><UiText value="30-day cost simulation — not saved" /></strong>
                    <p className="aca-muted-small"><UiText value="Previewed" /> {pricingPreview.sampledEvents} <UiText value="of" /> {pricingPreview.totalEvents} <UiText value="events. Priced:" /> {pricingPreview.costedEvents}<UiText value="; unpriced:" /> {pricingPreview.unpricedEvents}<UiText value="; usage unknown:" /> {pricingPreview.unknownUsageEvents}.</p>
                    <p style={{ fontWeight: 700 }}><UiText value="Simulated USD $" />{pricingPreview.estimatedCostUsd.toFixed(6)} {pricingPreview.complete ? (language === "it" ? "(completa per gli eventi osservati)" : "(complete for observed events)") : (language === "it" ? "(INCOMPLETA — non è una fattura)" : "(INCOMPLETE — not an invoice)")}</p>
                    <h4 style={{ marginTop: 12, color: ACA.blue }}><UiText value="Cost intelligence — simulated rates only" /></h4>
                    <div className="aca-actions">
                      <span className="aca-muted-small"><UiText value="Priced coverage:" /> {pricingPreview.costCoveragePercent?.toFixed(2) ?? "—"}<UiText value="% of recorded events" /></span>
                      <span className="aca-muted-small"><UiText value="30-day cost lower bound: $" />{pricingPreview.lowerBound30DayUsd?.toFixed(6) ?? pricingPreview.estimatedCostUsd.toFixed(6)}</span>
                    </div>
                    <p className="aca-muted-small">{pricingPreview.projected30DayUsd === null || pricingPreview.projected30DayUsd === undefined
                      ? (language === "it" ? "Previsione non disponibile: tariffe mancanti, consumi sconosciuti o storico parziale. Il costo noto è solo un limite inferiore." : "Forecast unavailable: some events have missing prices, unknown usage or truncated history. The known amount is only a lower bound.")
                      : (language === "it" ? `Ritmo osservato a 30 giorni: $${pricingPreview.projected30DayUsd.toFixed(6)}; proiezione indicativa del mese corrente: $${pricingPreview.projectedMonthUsd?.toFixed(6) ?? "—"}. Ipotizza la ripetizione del ritmo giornaliero degli ultimi 30 giorni; non è una previsione di fattura.` : `Observed 30-day run-rate: $${pricingPreview.projected30DayUsd.toFixed(6)}; illustrative current-month run-rate: $${pricingPreview.projectedMonthUsd?.toFixed(6) ?? "—"}. Assumes the last 30 days repeat daily; not an invoice forecast.`)}</p>
                    {aiBudget?.monthlyBudgetUsd ? (
                      <p className="aca-muted-small"><UiText value="Simulated share of the $" />{aiBudget.monthlyBudgetUsd.toFixed(2)} <UiText value="USD advisory monthly budget:" /> {(pricingPreview.estimatedCostUsd / aiBudget.monthlyBudgetUsd * 100).toFixed(2)}% {pricingPreview.complete ? (language === "it" ? "(confronto sui 30 giorni osservati)" : "(observed 30-day comparison)") : (language === "it" ? "(minimo — incompleto)" : "(minimum only — incomplete)")}<UiText value=". This does not change budget alerts." /></p>
                    ) : null}
                    {(pricingPreview.missingRateKeys?.length ?? 0) > 0 ? (
                      <div><strong><UiText value="Missing pricing entries" /></strong><p className="aca-muted-small"><UiText value="Configure contractual rates for these observed provider/model pairs. No automatic prices are imported." /></p>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{pricingPreview.missingRateKeys?.map((key) => <span key={key} style={{ border: `1px solid ${ACA.line}`, borderRadius: 6, padding: "4px 8px", fontSize: 12 }}>{key}</span>)}</div>
                        {pricingPreview.missingRateKeysTruncated ? <p className="aca-muted-small"><UiText value="Additional missing keys are not shown." /></p> : null}
                      </div>
                    ) : null}
                    {(pricingPreview.byProviderModel?.length ?? 0) > 0 ? (
                      <div style={{ overflowX: "auto", marginTop: 12 }}><table className="aca-pricing-table"><thead><tr><th><UiText value="Provider" /></th><th><UiText value="Model" /></th><th><UiText value="Stage" /></th><th><UiText value="Events" /></th><th><UiText value="Priced" /></th><th><UiText value="Unpriced" /></th><th><UiText value="Unknown usage" /></th><th><UiText value="Known USD" /></th></tr></thead>
                        <tbody>{pricingPreview.byProviderModel?.map((g, index) => <tr key={`${g.provider}:${g.model}:${g.stage}:${index}`}><td>{g.provider}</td><td>{g.model ?? "—"}</td><td>{g.stage}</td><td>{g.events}</td><td>{g.priced}</td><td>{g.unpriced}</td><td>{g.unknownUsage}</td><td>${g.estimatedCostUsd.toFixed(6)}</td></tr>)}</tbody></table>
                        {pricingPreview.groupsTruncated ? <p role="alert"><UiText value="Only the first 50 provider/model groups are displayed." /></p> : null}
                      </div>
                    ) : null}
                    {pricingPreview.truncated ? <p role="alert"><UiText value="More than 10,000 events in the period: this preview covers only the most recent 10,000." /></p> : null}
                    <p className="aca-muted-small"><UiText value="These rates are only simulated against recorded usage. Historical event costs and provider invoices are unchanged." /></p>
                  </div>
                ) : null}
                <p className="aca-muted-small"><UiText value="Historical cost snapshots remain unchanged. Recent revisions:" /> {pricingHistory.length ? pricingHistory.map((h) => `v${h.version}`).join(", ") : "none"}.</p>
              </div>
            </Card>

            </div>
          </div>
        ) : null}

      </main>

      <div className="aca-debug-toggle-wrap">
        <button
          type="button"
          className="aca-debug-toggle"
          onClick={() => setShowDebug((value) => !value)}
        >
          {uiTranslate(showDebug ? "Hide developer response" : "Show developer response", language)}
        </button>
      </div>

      {showDebug ? (
        <div className="aca-debug-panel">
          <div className="aca-actions" style={{marginBottom:8}}>
            <button type="button" className="aca-btn" disabled={lastResult===null} onClick={()=>void copyDebugJson()}>{language==="it"?"Copia JSON":"Copy JSON"}</button>
            <span className="aca-muted-small" role="status">{copyFeedback}</span>
          </div>
          <pre ref={debugPre} style={debugStyle}>
            {lastResult !== null
              ? JSON.stringify(lastResult, null, 2)
              : uiTranslate("No request executed yet.", language)}
          </pre>
        </div>
      ) : null}
        </div>
      </div>
    </div>
    </ContentPreviewProvider>
    </UiLanguageContext.Provider>
  );
}

function OverviewTab({
  jobs,
  reviewQueue,
  themeDrafts,
  totalReviewCount,
  publishedCount,
  usageSummary,
  loadingUsage,
  usageError,
  formatUsd,
  formatDateTime,
  statusBadge,
  onGoToJobs,
  onGoToReview,
  onGoToPublish,
  onGoToScanner,
  onSelectJob,
  onSelectReview,
  onSelectTheme,
}: {
  jobs: TranslationJob[];
  reviewQueue: Array<{ job: TranslationJob; item: JobItem }>;
  themeDrafts: Array<{ id: string; resourceGid: string; themeId: string; targetLocale: string; status: string; createdAt: string; selectedFields: Array<{ key: string; itemStatus?: string }> }>;
  totalReviewCount: number;
  publishedCount: number;
  usageSummary: UsageSummary | null;
  loadingUsage: boolean;
  usageError: string | null;
  formatUsd: (value?: number) => string;
  formatDateTime: (value?: string | null) => string;
  statusBadge: (status?: string) => ReactNode;
  onGoToJobs: () => void;
  onGoToReview: () => void;
  onGoToPublish: () => void;
  onGoToScanner: () => void;
  onSelectJob: (jobId: string) => void;
  onSelectReview: (jobId: string, itemId: string) => void;
  onSelectTheme: (draftId: string) => void;
}) {
  const language = useContext(UiLanguageContext);
  const it = language === "it";
  const [activityFilter, setActivityFilter] = useState<"ALL" | "JOB" | "THEME" | "REVIEW">("ALL");
  const activeJobs = jobs.filter(job => job.status === "QUEUED" || job.status === "RUNNING");
  const approvedStandard = jobs.flatMap(job => job.items ?? []).filter(item => item.status === "APPROVED").length;
  const approvedThemes = themeDrafts.reduce((sum, draft) => sum + draft.selectedFields.filter(field => field.itemStatus === "APPROVED").length, 0);
  const readyToPublish = approvedStandard + approvedThemes;
  const attentionJobs = jobs.filter(job => job.status === "FAILED" || job.status === "PARTIAL");
  const attentionItems = reviewQueue.slice(0, 3);
  const activities = [
    ...jobs.map(job => ({
      id: `job:${job.id}`, type: "JOB" as const, date: job.createdAt,
      title: it ? "Lavoro di traduzione" : "Translation job",
      description: `${job.sourceLocale.toUpperCase()} → ${job.targetLocale.toUpperCase()} · ${job.completedItems}/${job.totalItems} ${it ? "elementi" : "items"}`,
      status: job.status, action: () => onSelectJob(job.id),
    })),
    ...themeDrafts.map(draft => ({
      id: `theme:${draft.id}`, type: "THEME" as const, date: draft.createdAt,
      title: it ? "Bozza tema Shopify" : "Shopify theme draft",
      description: `${draft.targetLocale.toUpperCase()} · ${draft.selectedFields.length} ${it ? "campi" : "fields"} · ${draft.resourceGid.split("/").pop() ?? draft.themeId}`,
      status: draft.status, action: () => onSelectTheme(draft.id),
    })),
    ...reviewQueue.slice(0, 5).map(({ job, item }) => ({
      id: `review:${item.id}`, type: "REVIEW" as const, date: job.createdAt,
      title: item.field?.key ?? (it ? "Campo da revisionare" : "Field to review"),
      description: `${job.sourceLocale.toUpperCase()} → ${job.targetLocale.toUpperCase()} · ${it ? "Revisione" : "Review"}`,
      status: item.status, action: () => onSelectReview(job.id, item.id),
    })),
  ].filter(item => activityFilter === "ALL" || item.type === activityFilter)
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
    .slice(0, 7);

  const workflow = [
    { number: "01", name: it ? "Scansione" : "Scan", detail: it ? "Individua contenuti mancanti o da aggiornare." : "Find missing or outdated content.", count: it ? "Controlla Shopify" : "Inspect Shopify", action: it ? "Apri scanner" : "Open scanner", color: "green", onClick: onGoToScanner },
    { number: "02", name: it ? "Lavori" : "Jobs", detail: it ? "Organizza e gestisci le traduzioni." : "Organize and manage translations.", count: `${jobs.length} ${it ? "lavori caricati" : "loaded jobs"}`, action: it ? "Gestisci lavori" : "Manage jobs", color: "blue", onClick: onGoToJobs },
    { number: "03", name: it ? "Revisione" : "Review", detail: it ? "Verifica e approva i contenuti tradotti." : "Check and approve translations.", count: `${totalReviewCount} ${it ? "da esaminare" : "to review"}`, action: it ? "Apri revisione" : "Open review", color: "orange", onClick: onGoToReview },
    { number: "04", name: it ? "Pubblicazione" : "Publishing", detail: it ? "Pubblica singolarmente i campi approvati." : "Publish approved fields individually.", count: `${readyToPublish} ${it ? "approvati caricati" : "loaded approved"}`, action: it ? "Vai ai contenuti approvati" : "View approved fields", color: "green", onClick: onGoToPublish },
  ];

  return (
    <div className="aca-home-dashboard">
      <section className="aca-home-panel aca-home-workflow" aria-label={it ? "Workflow guidato" : "Guided workflow"}>
        <div className="aca-home-section-head">
          <span className="aca-home-section-symbol" aria-hidden="true">◈</span>
          <div>
            <h2>{it ? "Workflow guidato" : "Guided workflow"}</h2>
            <p>{it ? "Dalla scansione alla pubblicazione: quattro passaggi, un solo percorso." : "From scanning to publishing: four steps, one clear path."}</p>
          </div>
        </div>
        <div className="aca-home-steps">
          {workflow.map(step => (
            <div className={`aca-home-step aca-home-step--${step.color}`} key={step.number}>
              <div className="aca-home-step-top"><span className="aca-home-step-number">{step.number}</span><span className="aca-home-step-count">{step.count}</span></div>
              <h3>{step.name}</h3>
              <p>{step.detail}</p>
              <button type="button" className="aca-home-step-action" onClick={step.onClick}>{step.action}<span aria-hidden="true"> →</span></button>
            </div>
          ))}
        </div>
        <p className="aca-home-footnote">{it ? "Le azioni aprono gli strumenti esistenti. Nessuna traduzione viene pubblicata automaticamente." : "Actions open existing tools. No translation is published automatically."}</p>
      </section>

      <div className="aca-home-body">
        <section className="aca-home-panel aca-home-feed" aria-label={it ? "Attività recenti" : "Recent activity"}>
          <div className="aca-home-section-head aca-home-feed-head">
            <span className="aca-home-section-symbol aca-home-symbol-blue" aria-hidden="true">▤</span>
            <div className="aca-home-heading-flex"><h2>{it ? "Attività recenti" : "Recent activity"}</h2><p>{it ? "Lavori, bozze tema e revisioni, tutti nello stesso elenco." : "Jobs, theme drafts and reviews in one list."}</p></div>
            <select className="aca-home-filter" aria-label={it ? "Filtra attività" : "Filter activity"} value={activityFilter} onChange={event => setActivityFilter(event.target.value as typeof activityFilter)}>
              <option value="ALL">{it ? "Tutte le attività" : "All activity"}</option>
              <option value="JOB">{it ? "Lavori" : "Jobs"}</option>
              <option value="THEME">{it ? "Bozze tema" : "Theme drafts"}</option>
              <option value="REVIEW">{it ? "Revisioni" : "Reviews"}</option>
            </select>
          </div>
          {activities.length ? <div className="aca-home-activity-list">
            {activities.map(item => (
              <button type="button" key={item.id} className="aca-home-activity" onClick={item.action}>
                <span className={`aca-home-activity-icon aca-home-activity-icon--${item.type.toLowerCase()}`} aria-hidden="true">{item.type === "THEME" ? "◈" : item.type === "REVIEW" ? "✎" : "▤"}</span>
                <span className="aca-home-activity-info"><strong>{item.title}</strong><small>{item.description}</small><small>{formatDateTime(item.date)}</small></span>
                <span className="aca-home-activity-status">{statusBadge(item.status)}</span>
                <span className="aca-home-chevron" aria-hidden="true">›</span>
              </button>
            ))}
          </div> : <div className="aca-home-empty">{it ? "Nessuna attività per questo filtro." : "No activity for this filter."}</div>}
          <button type="button" className="aca-home-text-link" onClick={onGoToJobs}>{it ? "Apri tutti i lavori" : "Open all jobs"} →</button>
        </section>

        <div className="aca-home-side">
          <section className="aca-home-panel" aria-label={it ? "Centro di controllo" : "Control center"}>
            <div className="aca-home-section-head"><span className="aca-home-section-symbol aca-home-symbol-blue" aria-hidden="true">▥</span><div><h2>{it ? "Centro di controllo" : "Control center"}</h2><p>{it ? "Numeri della vista attualmente caricata." : "Numbers from currently loaded data."}</p></div></div>
            <div className="aca-home-metrics">
              <div><small>{it ? "Lavori attivi" : "Active jobs"}</small><strong>{activeJobs.length}</strong></div>
              <div><small>{it ? "Da revisionare" : "To review"}</small><strong>{totalReviewCount}</strong></div>
              <div><small>{it ? "Pubblicati (caricati)" : "Published (loaded)"}</small><strong>{publishedCount}</strong></div>
              <div><small>{it ? "Lavori con problemi" : "Jobs with issues"}</small><strong>{attentionJobs.length}</strong></div>
            </div>
            <div className="aca-home-usage-heading">{it ? "Consumi · ultimi 30 giorni" : "Usage · last 30 days"}</div>
            {loadingUsage ? <p className="aca-home-inline-note">{it ? "Caricamento consumi..." : "Loading usage..."}</p> : usageError ? <p className="aca-home-inline-note" role="alert">{usageError}</p> : usageSummary ? <>
              <div className="aca-home-usage-metrics">
                <div><small>{it ? "Costo stimato" : "Estimated cost"}</small><strong>{usageSummary.totals?.events && !usageSummary.totals.costedEvents ? "—" : formatUsd(usageSummary.totals?.estimatedCostMicrousd)}</strong></div>
                <div><small>{it ? "Caratteri" : "Characters"}</small><strong>{(usageSummary.totals?.billedCharacters ?? 0).toLocaleString(language)}</strong></div>
                <div><small>{it ? "Token LLM" : "LLM tokens"}</small><strong>{((usageSummary.totals?.inputTokens ?? 0) + (usageSummary.totals?.outputTokens ?? 0)).toLocaleString(language)}</strong></div>
              </div>
              {usageHasUnpricedCosts(usageSummary.totals) ? <p className="aca-home-inline-note aca-home-warning">{it ? "Stima incompleta: alcune operazioni non hanno ancora un prezzo configurato." : "Incomplete estimate: some operations have no configured price."}</p> : null}
            </> : <p className="aca-home-inline-note">{it ? "Nessun consumo disponibile." : "No usage data available."}</p>}
          </section>

          <section className="aca-home-panel" aria-label={it ? "Richiede attenzione" : "Needs attention"}>
            <div className="aca-home-section-head"><span className="aca-home-section-symbol aca-home-symbol-orange" aria-hidden="true">!</span><div><h2>{it ? "Richiede attenzione" : "Needs attention"}</h2><p>{it ? "Elementi su cui puoi intervenire subito." : "Items you can act on now."}</p></div></div>
            {attentionJobs.length === 0 && attentionItems.length === 0 ? <p className="aca-home-inline-note">{it ? "Nessuna criticità nella vista caricata." : "No issues in the loaded view."}</p> : <div className="aca-home-attention-list">
              {attentionJobs.slice(0, 2).map(job => <button key={job.id} type="button" onClick={() => onSelectJob(job.id)}><span className="aca-home-alert-dot" aria-hidden="true">!</span><span><strong>{it ? "Lavoro da controllare" : "Job needs attention"}</strong><small>{job.sourceLocale.toUpperCase()} → {job.targetLocale.toUpperCase()} · {job.status}</small></span><span aria-hidden="true">›</span></button>)}
              {attentionItems.map(({ job, item }) => <button key={item.id} type="button" onClick={() => onSelectReview(job.id, item.id)}><span className="aca-home-alert-dot aca-home-alert-dot--info" aria-hidden="true">i</span><span><strong>{item.field?.key ?? (it ? "Traduzione da revisionare" : "Translation to review")}</strong><small>{job.sourceLocale.toUpperCase()} → {job.targetLocale.toUpperCase()} · {it ? "Da revisionare" : "Needs review"}</small></span><span aria-hidden="true">›</span></button>)}
            </div>}
            {totalReviewCount > 0 ? <button className="aca-home-text-link" type="button" onClick={onGoToReview}>{it ? "Apri la coda di revisione" : "Open review queue"} →</button> : null}
          </section>
        </div>
      </div>
    </div>
  );
}

function HeaderStat({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="aca-header-stat" style={{ borderTopColor: color }}>
      <div className="aca-header-stat-label"><UiText value={label} /></div>
      <div className="aca-header-stat-value" style={{ color }}>{value}</div>
    </div>
  );
}

function QuickAction({ title, text, color, onClick }: { title: string; text: string; color: string; onClick: () => void }) {
  return (
    <button type="button" className="aca-quick-action" onClick={onClick} style={{ borderTopColor: color }}>
      <strong><UiText value={title} /></strong>
      <span><UiText value={text} /></span>
    </button>
  );
}

function JobListItem({
  job,
  selected,
  statusBadge,
  formatDateTime,
  onClick,
}: {
  job: TranslationJob;
  selected: boolean;
  statusBadge: (status?: string) => ReactNode;
  formatDateTime: (value?: string | null) => string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`aca-job-row ${selected ? "aca-job-row-active" : ""}`}
    >
      <div className="aca-job-row-top">
        <strong>{job.id}</strong>
        {statusBadge(job.status)}
      </div>
      <div className="aca-job-meta">
        <span>{job.sourceLocale} → {job.targetLocale}</span>
        <OriginBadge actor={jobCreationOrigin(job.origin,job.automationKey)} language={useContext(UiLanguageContext)}/>
        <span>{job.provider ?? "—"}{job.model ? ` · ${job.model}` : ""}</span>
        <span>{job.completedItems}/{job.totalItems} <UiText value="completed ·" /> {job.failedItems} failed</span>
        <span>{formatDateTime(job.createdAt)}</span>
      </div>
    </button>
  );
}

function SystemHeading({ title, subtitle }: { title: string; subtitle: string }) {
  return <header className="aca-system-heading"><h1>{title}</h1><p>{subtitle}</p></header>;
}
function knownBudgetCost(budget: AiBudgetSummary) {
  return formatKnownUsageCost({ events: budget.sampledEvents, costedEvents: budget.sampledEvents - budget.unpricedEvents, estimatedCostMicrousd: Math.round(budget.estimatedCostUsd * 1_000_000) });
}
function CostCoverage({ total, priced, incomplete }: { total: number; priced: number; incomplete: boolean }) {
  const it = useContext(UiLanguageContext) === "it";
  const percent = total > 0 ? Math.max(0, Math.min(100, Math.round(priced / total * 100))) : 0;
  return <div className="aca-column-stack">
    <div className="aca-system-coverage">
      <div className="aca-system-ring" style={{ background: `conic-gradient(#18896d 0% ${percent}%, #e8dfce ${percent}% 100%)` }}><strong>{total ? `${percent}%` : "—"}</strong></div>
      <div><p>{it ? "Con costo registrato" : "With recorded cost"}: {priced}</p><p>{it ? "Senza costo registrato" : "Without recorded cost"}: {Math.max(0, total - priced)}</p><p>{it ? "Eventi osservati" : "Observed events"}: {total}</p></div>
    </div>
    <p className="aca-muted-small">{incomplete ? (it ? "Copertura incompleta; non equivale alla spesa reale." : "Incomplete coverage; not actual spend.") : (it ? "Costi stimati, non fatture dei provider." : "Estimated costs, not provider invoices.")}</p>
  </div>;
}
function DailyCostTrend({ daily }: { daily: Array<UsageTotals & { date: string }> }) {
  const it = useContext(UiLanguageContext) === "it";
  const sorted = [...daily].sort((a,b) => a.date.localeCompare(b.date));
  const max = Math.max(1, ...sorted.map(d => d.estimatedCostMicrousd));
  return <div className="aca-column-stack">
    <strong>{it ? "Costi noti per giorno (UTC)" : "Known costs by day (UTC)"}</strong>
    {!sorted.length ? <p className="aca-muted-small">{it ? "Nessun dato giornaliero." : "No daily data."}</p> : <div className="aca-system-trend">
      {sorted.map(d => <div key={d.date} className="aca-system-trend-row"><span>{d.date}</span><div className="aca-system-trend-track"><div style={{width: `${Math.max(0, d.estimatedCostMicrousd / max * 100)}%`}} /></div><span>{d.costedEvents ? formatUsageUsd(d.estimatedCostMicrousd) : "—"}{d.unpricedEvents || d.usageUnknownEvents ? " *" : ""}</span></div>)}
    </div>}
    <p className="aca-muted-small">{it ? "* Giorno con dati incompleti. — Nessun costo noto. Non è un confronto con il budget del mese." : "* Incomplete day. — No known cost. Not a comparison with the monthly budget."}</p>
  </div>;
}

function JobLifecycleBadge({summary,it}:{summary:ReturnType<typeof jobLifecycle>;it:boolean}){
  return <span className={`aca-jx-badge aca-jx-badge-${summary.state.toLowerCase()}`}>{lifecycleLabel(summary.state,it)}</span>;
}
function JobLifecycleProgress({summary,it}:{summary:ReturnType<typeof jobLifecycle>;it:boolean}){
  const values=[{id:"pending",label:it?"In attesa":"Pending",n:summary.pending},{id:"review",label:it?"Da revisionare":"To review",n:summary.review},{id:"approved",label:it?"Da pubblicare":"To publish",n:summary.approved},{id:"published",label:it?"Pubblicati":"Published",n:summary.published},{id:"discarded",label:it?"Scartati / rifiutati":"Discarded / rejected",n:summary.discarded},{id:"failed",label:it?"Da verificare":"Needs attention",n:summary.failed}];
  return <div className="aca-jx-progress"><div className="aca-jx-progress-head"><strong>{summary.verified?`${summary.processed}/${summary.total} ${it?"campi elaborati":"fields processed"}`:`${summary.total} ${it?"campi · stato da verificare":"fields · status unknown"}`}</strong>{summary.verified?<span>{Math.round(100*(summary.processed??0)/summary.total)}%</span>:null}</div>
    {summary.verified?<><div className="aca-jx-track" aria-hidden="true">{values.map(v=><span key={v.id} className={`aca-jx-segment-${v.id}`} style={{width:`${100*(v.n??0)/summary.total}%`}}/>)}</div><div className="aca-jx-progress-labels">{values.filter(v=>v.n).map(v=><span key={v.id}><i className={`aca-jx-segment-${v.id}`}/>{v.n} {v.label}</span>)}</div></>:null}
  </div>;
}

function Card({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <section className="aca-card">
      <div className="aca-card-heading">
        <h2><UiText value={title} /></h2>
        {subtitle ? <p><UiText value={subtitle} /></p> : null}
      </div>
      {children}
    </section>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="aca-field">
      <span><UiText value={label} /></span>
      {children}
    </label>
  );
}

function MiniStat({
  label,
  value,
  valueNode,
}: {
  label: string;
  value?: string;
  valueNode?: ReactNode;
}) {
  return (
    <div className="aca-mini-stat">
      <div><UiText value={label} /></div>
      <strong>{valueNode ?? value ?? "—"}</strong>
    </div>
  );
}

function ProgressBar({ value, label }: { value: number; label: string }) {
  return (
    <div style={{ margin: "18px 0" }}>
      <div className="aca-progress-label">
        <span><UiText value={label} /></span>
        <strong>{value}%</strong>
      </div>
      <div className="aca-progress-track">
        <div className="aca-progress-fill" style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
      </div>
    </div>
  );
}

function ContextReviewBadge({ item, language }: {item: JobItem; language: UiLanguage}) {
  const summary = contextualReviewSummary(item.aiReviewIssues);
  if (!summary) return item.aiReviewedAt ? <div className="aca-muted-small">{language === "it" ? "Revisione precedente" : "Legacy review"}</div> : null;
  return <div style={{ marginTop: 5 }}><Pill tone={summary.needsReview ? "orange" : "green"} text={summary.needsReview ? (language === "it" ? "Verifica umana" : "Human check") : (language === "it" ? "Contesto verificato" : "Context checked")} /> {summary.total > 0 ? <span className="aca-muted-small">{summary.compliant}/{summary.total}</span> : null}</div>;
}

function moneyEstimate(n:number,language:UiLanguage){return new Intl.NumberFormat(language==="it"?"it-IT":"en-US",{style:"currency",currency:"USD",minimumFractionDigits:2,maximumFractionDigits:8}).format(n);}
function ModelCostTable({rows,rules,language}:{rows:ModelObservation[];rules:unknown;language:UiLanguage}){
  const it=language==="it", [filter,setFilter]=useState("ALL"),[calls,setCalls]=useState(100);
  const scoped=rows.filter(r=>filter==="ALL"||r.stage===filter);
  const fmt=(n:number|null)=>n===null?"—":moneyEstimate(n,language);
  const num=(n:number|null)=>n===null?"—":Math.round(n).toLocaleString(language);
  return <div className="aca-column-stack"><div className="aca-actions"><select aria-label={it?"Tipo operazione":"Operation"} value={filter} onChange={e=>setFilter(e.target.value)}><option value="ALL">{it?"Tutte le operazioni":"All operations"}</option><option value="TRANSLATION">{it?"Traduzioni":"Translations"}</option><option value="AI_REVIEW">{it?"Revisioni IA":"AI reviews"}</option><option value="GLOSSARY_PREVIEW">{it?"Test glossario e keyword":"Glossary & keyword tests"}</option><option value="SEO_INTELLIGENCE">{it?"SEO Advisor IA":"AI SEO Advisor"}</option><option value="SEO_KEYWORD_STRATEGY">{it?"Strategia keyword IA":"AI keyword strategy"}</option><option value="SEO_OPTIMIZATION">{it?"Ottimizzazione SEO IA":"AI SEO optimization"}</option></select><label>{it?"Simula chiamate":"Forecast calls"} <input aria-label={it?"Numero di chiamate":"Number of calls"} type="number" min={1} max={100000} value={calls} onChange={e=>setCalls(Math.max(1,Math.min(100000,Math.floor(Number(e.target.value)||1))))}/></label></div>
    <div className="aca-13c5-model-table"><table><thead><tr>{(it?["Modello / operazione","Campioni noti / riuscite","Token medi IN / OUT","Caratteri medi","Costo medio storico*","Stima attuale / chiamata","Previsione lotto"]:["Model / operation","Known samples / success","Mean IN / OUT tokens","Mean characters","Historical mean cost*","Current estimate / call","Batch forecast"]).map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{scoped.map(r=>{const estimate=observedModelCost(r,rules);return <tr key={JSON.stringify([r.provider,r.model,r.stage])}><td><strong>{r.provider} {r.model??""}</strong><small style={{display:"block"}}>{r.stage==="TRANSLATION"?(it?"Traduzione":"Translation"):r.stage==="AI_REVIEW"?(it?"Revisione IA":"AI review"):r.stage==="SEO_INTELLIGENCE"?(it?"SEO Advisor IA":"AI SEO Advisor"):r.stage==="SEO_KEYWORD_STRATEGY"?(it?"Strategia keyword IA":"AI keyword strategy"):r.stage==="SEO_OPTIMIZATION"?(it?"Ottimizzazione SEO IA":"AI SEO optimization"):(it?"Test glossario/keyword":"Glossary/keyword test")}</small></td><td>{r.samples} / {r.successes}<small style={{display:"block"}}>{r.calls} {it?"chiamate":"calls"}</small></td><td>{num(r.meanInput)} / {num(r.meanOutput)}</td><td>{num(r.meanCharacters)}</td><td>{fmt(r.historicalMeanUsd)}<small style={{display:"block"}}>{r.pricedSamples} {it?"prezzati":"priced"}</small></td><td>{fmt(estimate)}</td><td>{fmt(estimate===null?null:estimate*calls)}</td></tr>})}</tbody></table></div>
    {!scoped.length?<p>{it?"Nessun consumo registrato per questa operazione.":"No recorded usage for this operation."}</p>:null}
    <p className="aca-muted-small">{it?"* Stima salvata all’epoca della chiamata (solo campioni prezzati); — = dato o tariffa non reperibile.":"* Estimate saved at call time (priced samples only); — = missing data or rate."}</p></div>;
}
function CatalogModelPrice({rules,provider,model,language,observations}:{rules:unknown;provider:string;model:string;language:UiLanguage;observations?:ModelObservation[]}){
  const price=catalogPrice(rules,provider,model);
  const it=language==="it", money=(n:number)=>moneyEstimate(n,language);
  const rows=(observations??[]).filter(r=>r.provider===provider.toUpperCase()&&(r.model??"*")===model&&["TRANSLATION","AI_REVIEW"].includes(r.stage));
  return <div className="aca-13c4-catalog-price">{price?<><strong>{it?"Riferimento":"Reference"}: {money(price.estimatedUsd)}</strong><small>{price.kind==="tokens"?`${it?"Ingresso":"Input"} ${money(price.input)} · ${it?"Uscita":"Output"} ${money(price.output)} / 1M token`:`${money(price.rate)} / 1M ${it?"caratteri":"characters"}`}</small></>:<span className="aca-muted-small">{it?"Prezzo non reperibile":"Price unavailable"}</span>}
    {rows.length?rows.map(r=>{const cost=observedModelCost(r,rules);return <small key={r.stage}>{r.stage==="TRANSLATION"?(it?"Traduzione":"Translation"):(it?"Revisione IA":"AI review")}: {cost===null?"—":money(cost)} · {r.samples} {it?"campioni":"samples"}</small>}):<small>{it?"Nessun campione storico":"No historical samples"}</small>}</div>;
}
function AiReviewOverview({language,score,provider,model,reviewedAt,automatic,complete,occurrences,analyzed,proposedScore}:{language:UiLanguage;score?:number|null;provider?:string|null;model?:string|null;reviewedAt?:string|null;automatic?:boolean;complete?:boolean;occurrences?:number;analyzed?:number;proposedScore?:number|null}) {
  const it=language==="it";
  const valid=typeof score==="number"&&Number.isFinite(score)&&score>=0&&score<=100;
  const reviewedDate=reviewedAt?new Date(reviewedAt):null;
  const reviewDateLabel=reviewedDate&&!Number.isNaN(reviewedDate.getTime())?reviewedDate.toLocaleString(it?"it-IT":"en-GB"):"—";
  return <div className="aca-13c2-overview">
    <div className="aca-13c2-score"><small>{it?"Qualità stimata IA":"AI quality estimate"}</small><strong>{valid?score:"—"}<small>{valid?"/100":""}</small></strong>{valid?<progress max={100} value={score!} aria-label={it?"Punteggio qualità stimata":"Estimated quality score"}/>:null}{proposedScore!=null?<small>{it?"Proposta":"Proposal"}: {proposedScore}/100</small>:null}</div>
    <div className="aca-13c2-meta"><div className="aca-actions"><Pill tone={complete===false?"orange":"green"} text={complete===false?(it?"Analisi parziale":"Partial analysis"):automatic?(it?"Analisi automatica":"Automatic analysis"):(it?"Analisi completata":"Analysis completed")}/></div><strong>{provider??"IA"}{model?" · "+model:""}</strong><small className="aca-13c4-saved-review">{it?"Ultima revisione IA":"Last AI review"}: <strong>{reviewDateLabel}</strong></small>{reviewDateLabel!=="—"?<small>{it?"Analisi salvata nel database":"Review saved in database"}</small>:null}{occurrences!==undefined?<small>{occurrences===0?(it?"Nessuna occorrenza del glossario da analizzare":"No glossary occurrences to analyze"):`${analyzed??0}/${occurrences} ${it?"occorrenze del glossario analizzate":"glossary occurrences analyzed"}`}</small>:null}</div>
  </div>;
}
function AiReviewIssues({issues,language}:{issues:{code:string;severity:string;message:string}[];language:UiLanguage}){
  const it=language==="it";
  const labels:Record<string,string>={NATURALNESS:"Naturalezza",GRAMMAR:"Grammatica",MEANING:"Significato",GLOSSARY:"Glossario",TERMINOLOGY:"Terminologia",ACCURACY:"Accuratezza",STYLE:"Stile",FLUENCY:"Scorrevolezza",CONSISTENCY:"Coerenza"};
  if(!issues.length)return <InfoCallout tone="green">{it?"L’analisi non ha segnalato criticità linguistiche. L’approvazione resta separata.":"The review reported no linguistic issues. Approval remains separate."}</InfoCallout>;
  return <div className="aca-13c2-issues"><strong>{it?"Osservazioni IA":"AI observations"} ({issues.length})</strong>{issues.map((issue,i)=><div className="aca-13c2-issue" data-severity={issue.severity} key={i}><div className="aca-13c2-issue-head"><Pill tone={issue.severity==="INFO"?"blue":"orange"} text={it?(issue.severity==="WARNING"?"Attenzione":issue.severity==="ERROR"?"Errore":issue.severity==="INFO"?"Nota":issue.severity):issue.severity}/><strong>{it?labels[issue.code]??issue.code.replace(/_/g," "):issue.code.replace(/_/g," ")}</strong></div><p>{issue.message}</p></div>)}</div>;
}

function ContextReviewPanel({ item, language, embedded=false }: {item: JobItem; language: UiLanguage;embedded?:boolean}) {
  const it = language === "it";
  const report = readContextReview(item.aiReviewIssues);
  const old = legacyReviewIssues(item.aiReviewIssues);
  const roles: Record<string, string> = { NOUN: "Sostantivo", ADJECTIVE: "Aggettivo", VERB: "Verbo", ADVERB: "Avverbio", PROPER_NAME: "Nome proprio", IDIOM: "Espressione idiomatica", OTHER: "Altro", UNKNOWN: "Incerto" };
  const labels: Record<string, string> = {
    COMPLIANT: "Forma compatibile", CONTEXT_MISMATCH: "Contesto non corretto", UNLISTED_FORM: "Variante non autorizzata",
    MISSING: "Traduzione mancante", FORBIDDEN: "Forma vietata", AMBIGUOUS: "Contesto incerto",
  };
  const roleLabel = (v: string) => it ? roles[v] ?? v : v.toLowerCase().replace(/_/g, " ");
  if (!report && !item.aiReviewedAt && !item.aiReviewErrorMessage) return null;
  return <div className="aca-column-stack" style={embedded?{gap:12,overflowWrap:"anywhere"}:{border:"1px solid #d4d9e1",borderRadius:10,padding:14,marginTop:10,overflowWrap:"anywhere"}}>
    {!embedded?<h3 style={sectionHeadingStyle}>{it ? "Revisione IA contestuale" : "Contextual AI review"}</h3>:null}
    {item.aiReviewedAt?<AiReviewOverview language={language} score={item.aiReviewScore} provider={item.aiReviewProvider} model={item.aiReviewModel} reviewedAt={item.aiReviewedAt} complete={report?.context.complete} occurrences={report?.context.totalOccurrences} analyzed={report?.context.rows.length} proposedScore={report?.correction.score}/>:null}
    {report?.historical?<InfoCallout tone="orange">{it?"Analisi precedente salvata: riguarda una versione diversa del testo. Le osservazioni restano consultabili.":"Previous saved review: it refers to a different text version. Observations remain available."}</InfoCallout>:null}
    {item.aiReviewErrorMessage ? <InfoCallout tone="orange">{item.aiReviewErrorMessage === "AI_REVIEW_IN_PROGRESS" ? (it ? "Revisione IA in corso. Ricarica il lavoro dopo il completamento." : "AI review in progress. Refresh the job after completion.") : (it ? "Revisione IA non completata. Riprova dal lavoro." : "AI review not completed. Retry from Jobs.")}</InfoCallout> : null}
    {!report ? (item.aiReviewedAt ? <p className="aca-muted-small">{it ? "Revisione precedente: nessuna analisi contestuale salvata." : "Previous review: no saved context analysis."}</p> : null) : <>
      {!embedded?<div className="aca-stat-grid-3">
        <MiniStat label={it ? "Qualità iniziale (stima IA)" : "Initial quality (AI estimate)"} value={item.aiReviewScore == null ? "—" : `${item.aiReviewScore}/100`} />
        <MiniStat label={it ? "Qualità proposta (stima IA)" : "Proposed quality (AI estimate)"} value={report.correction.score == null ? "—" : `${report.correction.score}/100`} />
        <MiniStat label={it ? "Occorrenze analizzate" : "Analyzed occurrences"} value={`${report.context.rows.length}/${report.context.totalOccurrences}`} />
      </div>:null}
      <ContextReviewBadge item={item} language={language} />
      {report.context.totalOccurrences === 0 && report.context.complete ? <p className="aca-muted-small">{it ? "Nessuna regola del glossario applicabile. Verifiche linguistiche generali eseguite." : "No applicable glossary rule. General linguistic checks performed."}</p> : null}
      {!report.context.complete ? <InfoCallout tone="orange">{it ? "Analisi incompleta: nessun esito automatico positivo. Verifica le occorrenze manualmente." : "Incomplete analysis: no automatic positive outcome. Check occurrences manually."}</InfoCallout> : null}
      {report.context.rows.map(row => <div key={row.id} style={{ border: "1px solid #d4d9e1", borderRadius: 8, padding: 12 }}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <strong>{row.sourceMatch} → {row.targetForm ?? "—"}</strong>
          <Pill tone={row.verdict === "COMPLIANT" ? "green" : "orange"} text={it ? labels[row.verdict] ?? row.verdict : row.verdict.toLowerCase().replace(/_/g, " ")} />
        </div>
        <p className="aca-muted-small">{it ? "Contesto sorgente" : "Source context"}: {row.excerpt}</p>
        <p className="aca-muted-small">{it ? "Ruolo grammaticale" : "Grammar role"}: {roleLabel(row.sourceRole)} → {roleLabel(row.targetRole)}</p>
        <p className="aca-muted-small">{it ? "Forme ammesse" : "Allowed forms"}: {row.allowedForms.join(" · ") || "—"}</p>
        <p style={{ margin: "6px 0 0", fontSize: 13 }}>{row.explanation}</p>
      </div>)}
      {report.correction.state === "VALIDATED" && !report.historical ? <InfoCallout tone="green">{it ? "Proposta verificata dal validatore tecnico. Il punteggio è una stima IA, non una seconda revisione. Serve l’approvazione umana." : "Proposal checked by the technical validator. The score is an AI estimate, not a second review. Human approval is required."}</InfoCallout> : null}
      {report.correction.state === "BLOCKED" ? <InfoCallout tone="orange">{it ? "Proposta bloccata dal validatore tecnico; non può essere copiata nell’editor." : "Proposal blocked by the technical validator; cannot be copied to the editor."}</InfoCallout> : null}
      {report.correction.issues.map((issue,index) => <p key={index} className="aca-muted-small">{issue.code}: {issue.message}</p>)}
    </>}
    {embedded?(report?.context.complete||report?.issues.length||old.length>0?<AiReviewIssues issues={report?.issues??old} language={language}/>:null): (report?.issues ?? old).map((issue,index) => <div key={index} className="aca-muted-small"><strong>{issue.severity} · {issue.code}</strong> — {issue.message}</div>)}
  </div>;
}

function reviewResourceLabel(type: string | undefined, language: UiLanguage) {
  const category=themeCategoryDetails[type??""];if(category)return language==="it"?category.it:category.en;
  const labels: Record<string,[string,string]> = {PRODUCT:["Prodotto","Product"],COLLECTION:["Collezione","Collection"],PAGE:["Pagina","Page"],BLOG:["Blog","Blog"],ARTICLE:["Articolo","Article"],ONLINE_STORE_THEME_JSON_TEMPLATE:["Tema Shopify","Shopify theme"],METAOBJECT:["Metaoggetto","Metaobject"]};
  return labels[type??""]?.[language==="it"?0:1] ?? type ?? (language==="it"?"Risorsa":"Resource");
}
function reviewResourceTitle(item: JobItem, language: UiLanguage) {
  const title = item.field?.resource?.fields?.[0]?.sourceValue;
  return title ? reviewExcerpt(title,100) : item.field?.key==="title" ? reviewExcerpt(item.sourceValue,100) : reviewResourceLabel(item.field?.resource?.resourceType,language);
}
function DeepLQuotaStudio({used,limit,language}:{used:number;limit:number;language:UiLanguage}){
  const valid=Number.isFinite(used)&&Number.isFinite(limit)&&used>=0&&limit>0;
  if(!valid)return <p>{language==="it"?"Quota non verificata":"Quota unverified"}</p>;
  const pct=used/limit*100;
  const format=(n:number)=>n.toLocaleString(language==="it"?"it-IT":"en-US");
  return <div className="aca-13c1-quota"><strong>{format(used)} / {format(limit)} {language==="it"?"caratteri":"characters"}</strong>
    <div className="aca-13c1-meter" role="progressbar" aria-label="DeepL" aria-valuenow={Math.min(100,pct)} aria-valuemin={0} aria-valuemax={100}><span style={{width:Math.min(100,pct)+"%",background:pct>=100?"#b84536":pct>=80?"#e99b46":"#25a789"}}/></div>
    <span>{format(Math.max(0,limit-used))} {language==="it"?"disponibili":"remaining"} · {pct.toFixed(1)}%</span>
    {pct>=80?<InfoCallout tone="orange">{pct>=100?(language==="it"?"Limite raggiunto: verifica il piano e i limiti DeepL.":"Limit reached: verify plan and DeepL limits."):pct>=90?(language==="it"?"Quota quasi esaurita.":"Quota almost exhausted."):(language==="it"?"Quota in esaurimento.":"Quota running low.")}</InfoCallout>:null}
    <small>{language==="it"?"Periodo e piano non verificabili dal solo contatore.":"Billing period and plan cannot be determined from this counter."} <a href="https://www.deepl.com/account/summary" target="_blank" rel="noopener noreferrer">{language==="it"?"Verifica piano DeepL ↗":"Check DeepL plan ↗"}</a></small>
  </div>;
}
function ReviewPreview({value,language,showCode=false,marks=[],side="source",onMark}: {value:string;language:UiLanguage;showCode?:boolean;marks?:ReviewGlossaryMark[];side?:"source"|"target";onMark?:(rule:ReviewGlossaryMark)=>void}) {
  const renderText=(value:string)=>{
    const spans=reviewTextSpans(value,marks,side); let at=0;
    const elements:ReactNode[]=[];
    for(const span of spans){elements.push(value.slice(at,span.start));elements.push(<mark key={span.start} className={`aca-ry-mark aca-ry-${span.kind}`} title={span.rule?span.rule.sourceTerm+" → "+span.rule.targetForms.join(" / "):(language==="it"?"Variabile protetta":"Protected variable")}>{span.rule&&onMark?<button type="button" onClick={()=>onMark(span.rule!)}>{span.text}</button>:span.text}</mark>);at=span.end;}
    elements.push(value.slice(at));return elements;
  };
  const nodes=useMemo(()=>parseReviewPreview(value),[value]);
  const renderNode=(node:PreviewNode,index:number):ReactNode=>{
    if(typeof node==="string")return onMark?renderText(node):node;
    if(node.tag==="img")return <span key={index} className="aca-review-image-placeholder">{language==="it"?"[Immagine non caricata]":"[Image not loaded]"}</span>;
    if(node.tag==="br"||node.tag==="hr")return createElement(node.tag,{key:index});
    // Links are intentionally inert; the actual URL stays in the source-code view.
    return createElement(node.tag==="a"?"span":node.tag,{key:index,className:node.tag==="a"?"aca-review-inert-link":undefined},node.children.map(renderNode));
  };
  if(showCode||nodes===null)return <div className="aca-review-preview">
    {!showCode&&nodes===null?<p className="aca-muted-small">{language==="it"?"Markup non supportato dall’anteprima sicura: mostro il sorgente.":"Markup not supported by safe preview: showing source."}</p>:null}
    <pre>{value||"—"}</pre>
  </div>;
  return <div className="aca-review-preview aca-review-formatted">{value?nodes.map(renderNode):"—"}</div>;
}
function ManualExceptionHistory({issues,language}:{issues:unknown;language:UiLanguage}){
  const entries=Array.isArray(issues)?issues.filter(i=>i&&i.code==="GLOSSARY_MANUAL_EXCEPTION"&&i.manualException):[];
  if(!entries.length)return null;
  return <details className="aca-review-technical"><summary>{language==="it"?"Eccezioni terminologiche registrate":"Recorded terminology exceptions"} ({entries.reduce((n,i)=>n+(Number(i.manualException.count)||0),0)})</summary>
    {entries.map((i,index)=><div key={index}><strong>{String(i.sourceTerm??"")} → {String(i.targetTerm??"")} · {Number(i.manualException.count)||0}</strong>
      {Array.isArray(i.manualException.decisions)?i.manualException.decisions.map((d:any,j:number)=><p key={j}>{d.all?(language==="it"?"Intera regola: ":"Whole rule: "):""}{String(d.reason??"")}</p>):null}
    </div>)}
  </details>;
}
function ReviewComparison({language,source,target,sourceLabel,targetLabel,marks=[]}: {language:UiLanguage;source:string;target:string;sourceLabel:string;targetLabel:string;marks?:ReviewGlossaryMark[]}) {
  const [code,setCode]=useState(false);
  const [highlight,setHighlight]=useState(true);
  const [ruleId,setRuleId]=useState<string|null>(null);
  const rule=marks.find(r=>r.id===ruleId);
  return <div className="aca-review-comparison">
    <div className="aca-review-comparison-heading"><h3>{language==="it"?"Confronto testi":"Compare text"}</h3>
      <div className="aca-review-view-switch" role="group" aria-label={language==="it"?"Vista contenuto":"Content view"}>
        <button type="button" className={`aca-btn ${!code?"aca-btn-primary":""}`} aria-pressed={!code} onClick={()=>setCode(false)}>{language==="it"?"Anteprima":"Preview"}</button>
        <button type="button" className={`aca-btn ${code?"aca-btn-primary":""}`} aria-pressed={code} onClick={()=>setCode(true)}>{language==="it"?"Codice":"Code"}</button>
      </div>
    </div>
    {!code?<div className="aca-ry-legend"><label><input type="checkbox" checked={highlight} onChange={e=>setHighlight(e.target.checked)}/> {language==="it"?"Evidenzia glossario":"Highlight glossary"}</label>{highlight?<><span className="aca-ry-source">{language==="it"?"Originale":"Source"}</span><span className="aca-ry-allowed">{language==="it"?"Forma ammessa":"Allowed form"}</span><span className="aca-ry-context">{language==="it"?"Da valutare":"Check context"}</span><span className="aca-ry-forbidden">{language==="it"?"Vietata":"Forbidden"}</span><span className="aca-ry-protected">{language==="it"?"Protetta":"Protected"}</span></>:null}</div>:null}
    {rule&&!code&&highlight?<div className="aca-ry-rule" role="status"><strong>{rule.sourceTerm}</strong> → {rule.targetForms.join(" / ")||"—"} · {rule.ruleType}<button type="button" className="aca-btn" onClick={()=>setRuleId(null)}>{language==="it"?"Chiudi":"Close"}</button></div>:null}
    <div className="aca-two-column aca-ry-compare"><div className="aca-field"><span>{sourceLabel}</span><ReviewPreview value={source} language={language} showCode={code} marks={highlight?marks:[]} side="source" onMark={r=>setRuleId(r.id)}/></div><div className="aca-field"><span>{targetLabel}</span><ReviewPreview value={target} language={language} showCode={code} marks={highlight?marks:[]} side="target" onMark={r=>setRuleId(r.id)}/></div></div>
  </div>;
}
function ReviewDifference({before,after,language}:{before:string;after:string;language:UiLanguage}) {
  if(before===after)return null;
  const diff=changedSpan(before,after);
  return <details className="aca-review-technical"><summary>{language==="it"?"Mostra differenza rispetto al testo precedente":"Show difference from previous text"}</summary>
    <div className="aca-review-diff"><span>{diff.prefix}</span>{diff.removed?<del>{diff.removed}</del>:null}{diff.changed?<ins>{diff.changed}</ins>:null}<span>{diff.suffix}</span></div>
  </details>;
}
type ReviewConfirmation={title:string;text:string;action:string;destructive?:boolean;confirm:()=>Promise<void>};
function ReviewConfirmDialog({confirmation,language,onCancel,onConfirm}:{confirmation:ReviewConfirmation;language:UiLanguage;onCancel:()=>void;onConfirm:()=>void}) {
  const ref=useRef<HTMLDialogElement>(null);
  const submitted=useRef(false);
  useEffect(()=>{
    const dialog=ref.current, previous=document.activeElement;
    if(dialog&&!dialog.open)dialog.showModal();
    return()=>{if(dialog?.open)dialog.close();if(previous instanceof HTMLElement&&previous.isConnected)previous.focus();};
  },[]);
  return <dialog ref={ref} className="aca-budget-dialog aca-glossary-dialog aca-review-dialog" aria-labelledby="aca-review-confirm-title" aria-describedby="aca-review-confirm-text" onCancel={event=>{event.preventDefault();onCancel();}}>
    <h2 id="aca-review-confirm-title">{confirmation.title}</h2><p id="aca-review-confirm-text">{confirmation.text}</p>
    <div className="aca-actions aca-budget-dialog-actions">
      <button type="button" autoFocus className="aca-btn" onClick={onCancel}>{language==="it"?"Annulla":"Cancel"}</button>
      <button type="button" className={`aca-btn ${confirmation.destructive?"aca-glossary-confirm-danger":"aca-btn-primary"}`} onClick={()=>{if(submitted.current)return;submitted.current=true;onConfirm();}}>{confirmation.action}</button>
    </div>
  </dialog>;
}

function ReadOnlyBlock({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: "green";
}) {
  return (
    <div className="aca-field">
      <span><UiText value={label} /></span>
      <div
        className="aca-readonly"
        style={accent === "green" ? { borderColor: "#A9DDCC", background: ACA.greenSoft } : undefined}
      >
        {value}
      </div>
    </div>
  );
}

function EmptyState({ title, text }: { title: string; text: string }) {
  return (
    <div className="aca-empty">
      <strong><UiText value={title} /></strong>
      <p><UiText value={text} /></p>
    </div>
  );
}

function Pill({ text, tone }: { text: string; tone: "blue" | "green" | "orange" }) {
  const styleMap = {
    blue: { background: ACA.blueSoft, color: ACA.blue },
    green: { background: ACA.greenSoft, color: ACA.green },
    orange: { background: ACA.orangeSoft, color: ACA.warning },
  };
  return <span className="aca-pill" style={styleMap[tone]}>{text}</span>;
}

function GlossaryRuleBadge({ rule }: { rule: GlossaryRuleType }) {
  const map: Record<GlossaryRuleType, { label: string; bg: string; fg: string }> = {
    DO_NOT_TRANSLATE: { label: "Keep", bg: ACA.blueSoft, fg: ACA.blue },
    PREFERRED_TRANSLATION: { label: "Required", bg: ACA.greenSoft, fg: ACA.success },
    FORBIDDEN_TRANSLATION: { label: "Forbid", bg: "#FDEAEA", fg: ACA.danger },
  };
  const value = map[rule];

  return (
    <span
      className="aca-pill"
      style={{ background: value.bg, color: value.fg }}
    >
      <UiText value={value.label} />
    </span>
  );
}

type GlossaryConfirmation =
  | { kind: "translate"; characters: number; localeLabel: string; confirm: () => Promise<void> }
  | { kind: "delete"; sourceTerm: string; confirm: () => Promise<void> };

function GlossaryConfirmDialog({ confirmation, language, disabled, onCancel, onConfirm }: {
  confirmation: GlossaryConfirmation;
  language: "it" | "en";
  disabled: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const submitted = useRef(false);
  useEffect(() => {
    const node = dialog.current;
    const previousFocus = document.activeElement;
    if (node && !node.open) node.showModal();
    return () => {
      if (node?.open) node.close();
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, []);
  const it = language === "it";
  return <dialog ref={dialog} className="aca-budget-dialog aca-glossary-dialog" aria-labelledby="aca-glossary-confirm-title" aria-describedby="aca-glossary-confirm-text"
    onCancel={event => { event.preventDefault(); onCancel(); }}>
    <h2 id="aca-glossary-confirm-title">{confirmation.kind === "translate" ? (it ? "Traduzione con DeepL" : "Translate with DeepL") : (it ? "Elimina termine" : "Delete term")}</h2>
    <div id="aca-glossary-confirm-text">
      {confirmation.kind === "translate" ? <>
        <div className="aca-glossary-confirm-summary"><strong>{confirmation.localeLabel}</strong><span>{confirmation.characters} {it ? "caratteri sorgente" : "source characters"}</span></div>
        <p>{it ? "La prova utilizza la quota DeepL e potrebbe avere un costo. Non crea lavori e non pubblica nulla su Shopify." : "This test uses the DeepL quota and may incur a cost. It creates no jobs and publishes nothing to Shopify."}</p>
      </> : <>
        <div className="aca-glossary-confirm-summary"><strong>{confirmation.sourceTerm}</strong></div>
        <p>{it ? "Vuoi rimuovere questa regola dal glossario? Le traduzioni già pubblicate non saranno modificate." : "Remove this glossary rule? Previously published translations will not be changed."}</p>
      </>}
    </div>
    <div className="aca-actions aca-budget-dialog-actions">
      <button type="button" className="aca-btn" autoFocus onClick={onCancel}>{it ? "Annulla" : "Cancel"}</button>
      <button type="button" className={`aca-btn ${confirmation.kind === "delete" ? "aca-glossary-confirm-danger" : "aca-glossary-confirm-primary"}`} disabled={disabled}
        onClick={() => { if (submitted.current || disabled) return; submitted.current = true; onConfirm(); }}>
        {confirmation.kind === "translate" ? (it ? "Traduci con DeepL" : "Translate with DeepL") : (it ? "Elimina termine" : "Delete term")}
      </button>
    </div>
  </dialog>;
}

type BudgetConfirmation = { kind: "budget"; amount: number; confirm: () => Promise<void> } | { kind: "pricing"; confirm: () => Promise<void> };

function BudgetConfirmDialog({ confirmation, language, onCancel, onConfirm }: { confirmation: BudgetConfirmation; language: "it" | "en"; onCancel: () => void; onConfirm: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    if (node && !node.open) node.showModal();
    return () => { if (node?.open) node.close(); };
  }, []);
  const it = language === "it";
  return <dialog ref={dialog} className="aca-budget-dialog" aria-labelledby="aca-budget-confirm-title" aria-describedby="aca-budget-confirm-text" onCancel={event => { event.preventDefault(); onCancel(); }}>
    <h2 id="aca-budget-confirm-title">{confirmation.kind === "budget" ? (it ? "Conferma budget mensile" : "Confirm monthly budget") : (it ? "Conferma nuova versione tariffe" : "Confirm new pricing version")}</h2>
    <p id="aca-budget-confirm-text">{confirmation.kind === "budget" ? (it ? `Salvare il budget indicativo di $${confirmation.amount.toFixed(2)}? Non blocca traduzioni o chiamate IA.` : `Save the advisory budget of $${confirmation.amount.toFixed(2)}? It does not stop translations or AI calls.`) : (it ? "Le nuove tariffe in USD valgono solo per gli eventi futuri. I costi storici restano invariati." : "New USD rates apply only to future events. Historical costs remain unchanged.")}</p>
    <div className="aca-actions aca-budget-dialog-actions"><button type="button" className="aca-btn" autoFocus onClick={onCancel}>{it ? "Annulla" : "Cancel"}</button><button type="button" className="aca-btn aca-budget-primary" onClick={onConfirm}>{it ? "Conferma salvataggio" : "Confirm save"}</button></div>
  </dialog>;
}

function budgetAlertText(alert: NonNullable<AiBudgetSummary["alerts"]>[number], budget: AiBudgetSummary, language: "it" | "en") {
  if (language === "en") return { title: `${alert.severity}: ${alert.title}`, detail: alert.detail };
  const severity = alert.severity === "CRITICAL" ? "Critico" : alert.severity === "INFO" ? "Informazione" : "Attenzione";
  switch (alert.code) {
    case "INCOMPLETE_COST_COVERAGE": return { title: `${severity}: copertura costi IA incompleta`, detail: `${coverageMessage(budget.knownUsageUnpricedEvents, budget.unknownUsageEvents, "it")} (${budget.unpricedEvents} eventi senza costo registrato.) La spesa nota e la quota di budget sono stime minime.${budget.truncated ? " Il report copre solo una parte degli eventi." : ""}` };
    case "PROVIDER_FAILURES": return { title: `${severity}: chiamate provider fallite`, detail: `${budget.failedEvents} chiamate fallite nel mese corrente. Consulta lo storico degli errori.` };
    case "FALLBACK_OBSERVED": return { title: `${severity}: utilizzo provider alternativo`, detail: `${budget.fallbackEvents ?? 0} eventi con fallback nel mese corrente. La configurazione non è stata modificata.` };
    case "BUDGET_OVER_50": case "BUDGET_OVER_80": case "BUDGET_OVER_100": return { title: `${severity}: soglia budget raggiunta`, detail: `I costi stimati noti hanno raggiunto la soglia del ${alert.code.split("_").at(-1)}%. Nessun blocco automatico attivo.` };
    default: return { title: `${severity}: avviso operativo`, detail: `Codice: ${alert.code}. ${alert.detail}` };
  }
}

function InfoCallout({
  children,
  tone,
  style,
}: {
  children: ReactNode;
  tone: "blue" | "green" | "orange";
  style?: CSSProperties;
}) {
  const toneMap = {
    blue: { background: ACA.blueSoft, border: "#CAD9FF", color: ACA.blue },
    green: { background: ACA.greenSoft, border: "#BFE6D9", color: ACA.success },
    orange: { background: ACA.orangeSoft, border: "#FFD3A7", color: ACA.warning },
  };
  const selected = toneMap[tone];

  return (
    <div
      style={{
        ...style,
        padding: 14,
        borderRadius: 14,
        background: selected.background,
        border: `1px solid ${selected.border}`,
        color: selected.color,
        lineHeight: 1.55,
        fontSize: 13,
      }}
    >
      {children}
    </div>
  );
}

function ActionButton({
  label,
  actionKey,
  busyAction,
  onClick,
  primary,
  destructive,
  success,
  disabled = false,
}: {
  label: string;
  actionKey: string;
  busyAction: string | null;
  onClick: () => void;
  primary?: boolean;
  destructive?: boolean;
  success?: boolean;
  disabled?: boolean;
}) {
  const isBusy = busyAction === actionKey;

  let background = ACA.white;
  let color = ACA.ink;
  let border = `1px solid ${ACA.line}`;

  if (primary) {
    background = ACA.blue;
    color = ACA.white;
    border = "1px solid transparent";
  }

  if (destructive) {
    background = "#FFF1F1";
    color = ACA.danger;
    border = "1px solid #F2C6C6";
  }

  if (success) {
    background = ACA.green;
    color = ACA.white;
    border = "1px solid transparent";
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || Boolean(busyAction)}
      className="aca-action-button"
      style={{
        border,
        background,
        color,
        opacity: disabled || (busyAction && !isBusy) ? 0.62 : 1,
      }}
    >
      <UiText value={isBusy ? `${label}…` : label} />
    </button>
  );
}

const mutedTextStyle: CSSProperties = {
  margin: 0,
  color: ACA.textSoft,
  lineHeight: 1.6,
};

const sectionHeadingStyle: CSSProperties = {
  margin: "0 0 10px",
  color: ACA.ink,
  fontSize: 15,
  fontWeight: 800,
};

const inputStyle: CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  borderRadius: 12,
  border: `1px solid ${ACA.line}`,
  background: ACA.white,
  padding: "11px 12px",
  fontSize: 14,
  fontFamily: "inherit",
  color: ACA.ink,
  outline: "none",
};

const tableStyle: CSSProperties = {
  width: "100%",
  borderCollapse: "separate",
  borderSpacing: 0,
  minWidth: 720,
};

const tableHeadCellStyle: CSSProperties = {
  textAlign: "left",
  padding: "11px 12px",
  background: ACA.cream,
  color: ACA.ink,
  fontSize: 12,
  fontWeight: 800,
  borderBottom: `1px solid ${ACA.line}`,
};

const tableBodyCellStyle: CSSProperties = {
  padding: "11px 12px",
  fontSize: 12,
  borderBottom: `1px solid ${ACA.line}`,
  background: ACA.white,
  verticalAlign: "top",
};

const debugStyle: CSSProperties = {
  margin: 0,
  whiteSpace: "pre-wrap",
  wordBreak: "break-word",
  fontSize: 12,
  lineHeight: 1.6,
  color: "#EAF2FF",
  background: "#102657",
  padding: 18,
  borderRadius: 16,
  overflowX: "auto",
};

const responsiveCss = `

  /* R4.8A.11E.1 — modern ACA Automation Center; presentation only. */
  .aca-automation-v2 { gap:18px; }
  .aca-automation-v2 .aca-automation-new-hero { position:relative; isolation:isolate; overflow:hidden; padding:24px 28px; min-height:132px; border:1px solid #d6e5f5; border-radius:20px; background:linear-gradient(112deg,#ffffff 0%,#f2f8ff 60%,#e8f4f3 100%); align-items:center; }
  .aca-automation-new-hero::after { content:''; position:absolute; z-index:-1; right:-70px; bottom:-110px; height:270px; width:350px; border-radius:50%; border:40px solid rgba(32,137,187,.07); transform:rotate(-25deg); }
  .aca-automation-v2 .aca-automation-eyebrow { font-size:10px; font-weight:850; letter-spacing:1.6px; color:#3773ad; }
  .aca-automation-v2 .aca-automation-new-hero h1 { margin:7px 0 8px; font-size:clamp(23px,2.4vw,36px); letter-spacing:-.7px; color:#0a316a; }
  .aca-automation-v2 .aca-automation-new-hero p { font-size:13px; max-width:650px; }
  .aca-automation-v2 .aca-automation-pill { display:inline-flex; align-items:center; gap:9px; white-space:nowrap; padding:11px 15px; border:1px solid #e8c8a9; border-radius:100px; background:#fff6eb; color:#854c19; font-weight:800; font-size:12px; }
  .aca-automation-v2 .aca-automation-pill.is-on { background:#e4f7ed; color:#12613a; border-color:#b9e7ce; }
  .aca-automation-v2 .aca-automation-dot { width:9px; height:9px; background:currentColor; border-radius:50%; }
  .aca-automation-stepper { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); align-items:stretch; gap:8px; padding:8px; background:#fff; border:1px solid #dbe5ed; border-radius:17px; box-shadow:0 6px 24px rgba(11,54,112,.04); }
  .aca-automation-stepper button,.aca-automation-stepper-static { display:flex; align-items:center; gap:9px; text-align:left; color:#183d77; font-size:12px; font-weight:800; border:0; border-radius:11px; background:transparent; padding:10px 12px; cursor:pointer; }
  .aca-automation-stepper-static { color:#71809a; cursor:default; }
  .aca-automation-stepper span { display:grid; place-items:center; min-width:28px; height:28px; padding:0 4px; background:#edf4ff; color:#0d59b0; border:1px solid #d3e2fa; border-radius:50%; font-size:11px; }
  .aca-automation-stepper button.is-current { background:#e9f2ff; }
  .aca-automation-stepper button.is-current span { background:#1252ab; color:white; }
  .aca-automation-v2 .aca-automation-nav { padding:2px 0; gap:8px; }
  .aca-automation-v2 .aca-automation-nav > button { padding:11px 14px; border-radius:11px; }
  .aca-automation-nav-count { margin-left:6px; border-radius:100px; background:#e7f2fe; padding:3px 6px; color:#1751a6; font-size:10px; }
  .aca-automation-safety-warning { border:1px solid #efb969; background:linear-gradient(110deg,#fff8eb,#fffcf6); border-radius:12px; padding:16px; margin:15px 0; color:#724a16; }
  .aca-automation-safety-warning strong { display:block; font-size:14px; margin-bottom:6px; }
  .aca-automation-safety-warning p { font-size:12px; line-height:1.55; margin:0 0 11px; }
  .aca-automation-safety-warning .aca-btn { background:white; border:1px solid #eccb94; }
  .aca-automation-feedback { display:flex; align-items:flex-start; gap:16px; padding:21px 22px; background:linear-gradient(110deg,#f0fbf4,#f8fffc); border:1px solid #c6e8d2; border-radius:17px; position:relative; box-shadow:0 6px 25px rgba(15,86,60,.04); }
  .aca-automation-feedback.is-queued { background:linear-gradient(110deg,#eff6ff,#f9fcff); border-color:#c8def9; }
  .aca-automation-feedback.is-simulated { background:#f7f9ff; border-color:#dbe5fb; }
  .aca-automation-feedback.is-error { display:block; background:#fff5ee; border-color:#f5c8ae; }
  .aca-automation-feedback-icon { display:grid; place-items:center; flex:0 0 38px; height:38px; background:#1b9a5c; color:white; border-radius:50%; font-size:23px; font-weight:900; }
  .aca-automation-feedback.is-queued .aca-automation-feedback-icon { background:#185fc2; }
  .aca-automation-feedback-copy { flex:1; min-width:0; }
  .aca-automation-feedback h2 { font-size:17px; margin:0 0 5px; color:#123966; }
  .aca-automation-feedback p { color:#48647b; font-size:12px; margin:0 0 11px; }
  .aca-automation-feedback-facts,.aca-automation-feedback-actions { display:flex; flex-wrap:wrap; gap:9px; align-items:center; }
  .aca-automation-feedback-facts { margin-bottom:13px; }
  .aca-automation-feedback-facts span { background:#fff; border:1px solid #d5e8dc; border-radius:9px; padding:7px 10px; color:#5f7284; font-size:11px; }
  .aca-automation-feedback-facts b { color:#1b436b; }
  .aca-automation-feedback-close { background:transparent; border:0; color:#516a7b; font-size:22px; cursor:pointer; padding:0 5px; }
  .aca-automation-v2 .aca-automation-panel { padding:23px; gap:17px; border-radius:18px; box-shadow:0 8px 26px rgba(20,54,100,.045); }
  .aca-automation-v2 .aca-automation-panel h2 { font-size:17px; letter-spacing:-.2px; }
  .aca-automation-v2 .aca-automation-choice { padding:13px 15px; border-radius:11px; gap:12px; font-size:12px; }
  .aca-automation-v2 .aca-automation-choice:has(input:checked) { background:#eff5ff; border-color:#8eb8f5; color:#0b4c9f; font-weight:750; }
  .aca-automation-v2 .aca-automation-types label:has(input:checked) { background:#eaf3ff; border-color:#90b8eb; }
  .aca-automation-deepl-limits { padding:17px; border-radius:13px; border:1px solid #cfddf1; background:linear-gradient(115deg,#f6f9ff,#fff); }
  .aca-automation-limit-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:15px; }
  .aca-automation-limit-grid label { display:flex; flex-direction:column; gap:5px; font-size:12px; font-weight:750; color:#173b70; }
  .aca-automation-limit-grid small {font-size:10px;color:#7a8a9e;font-weight:500;}
  .aca-automation-deepl-limits p {font-size:11px;color:#62768b;line-height:1.55;margin:13px 0 0;}
  .aca-automation-v2 input[type='number'] { padding:10px 12px; border-radius:9px; border:1px solid #cad7e7; max-width:220px; width:100%; background:#fff; }
  @media(max-width:480px) { .aca-automation-limit-grid {grid-template-columns:1fr;} }
  .aca-automation-run-list { display:flex; flex-direction:column; gap:10px; }
  .aca-automation-run-card { border:1px solid #dce5ef; border-radius:13px; background:#fcfdff; padding:16px; }
  .aca-automation-run-card-top,.aca-automation-log-head { display:flex; justify-content:space-between; gap:12px; align-items:center; }
  .aca-automation-run-card-top strong { font-size:13px; color:#14396b; }
  .aca-automation-run-meta { display:flex; gap:10px; flex-wrap:wrap; margin:12px 0 7px; color:#60758a; font-size:11px; }
  .aca-automation-run-meta span:not(:last-child)::after { content:' ·'; padding-left:8px; }
  .aca-automation-run-state { font-size:10px; font-weight:800; border-radius:50px; padding:5px 9px; background:#ebf3ff; color:#1859a8; }
  .aca-automation-run-state.state-success { background:#e1f6e8; color:#16723e; }
  .aca-automation-run-state.state-failed { background:#fff0e8; color:#a03d17; }
  .aca-automation-run-id { font-size:11px; color:#677e93; overflow-wrap:anywhere; margin:7px 0; }
  .aca-automation-run-id code { font-size:11px; color:#134a8e; }
  .aca-automation-run-id button { margin-left:7px; background:transparent; color:#155bae; border:0; text-decoration:underline; cursor:pointer; }
  .aca-automation-run-error { color:#a03d17; font-size:11px; }
  .aca-automation-run-actions { display:flex; flex-wrap:wrap; align-items:center; gap:9px; margin-top:12px; }
  .aca-automation-run-actions>span { font-size:11px; color:#718194; }
  .aca-automation-log-filters { display:flex; flex-wrap:wrap; gap:6px; }
  .aca-automation-log-filters button { padding:8px 11px; border:1px solid #d7e2ee; background:#fff; border-radius:9px; cursor:pointer; color:#47617d; font-size:11px; font-weight:700; }
  .aca-automation-log-filters button.is-selected { color:#fff; background:#155ab4; border-color:#155ab4; }
  .aca-automation-next-steps { border:1px solid #d5e6f9; background:#f2f8ff; border-radius:13px; padding:15px; }
  .aca-automation-next-steps strong { color:#153d76; font-size:13px; }
  .aca-automation-next-steps p { color:#516980; font-size:12px; }
  .aca-automation-v2 button:focus-visible { outline:3px solid #f1a64a; outline-offset:2px; }
  @media(max-width:800px) { .aca-automation-stepper {grid-template-columns:repeat(2,minmax(0,1fr));} .aca-automation-v2 .aca-automation-new-hero {flex-direction:column;align-items:flex-start;padding:20px;} .aca-automation-feedback {padding:16px;} }
  @media(max-width:480px) { .aca-automation-stepper {grid-template-columns:1fr 1fr;} .aca-automation-stepper button,.aca-automation-stepper-static {font-size:10px;padding:8px;} .aca-automation-feedback-icon {display:none;} .aca-automation-log-head {align-items:flex-start;flex-direction:column;} }
  /* R4.8A.11B: genuinely separate, read-only automation workspaces. */
  .aca-automation-v2 .aca-automation-hero-metrics { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:14px; }
  .aca-automation-v2 .aca-automation-hero-metrics .aca-automation-metric { min-height:130px; gap:7px; padding:22px; background:linear-gradient(145deg,#fff,#fbfbfb); }
  .aca-automation-v2 .aca-automation-hero-metrics .aca-automation-metric--worker { background:linear-gradient(145deg,#fff,#eaf7ef); }
  .aca-automation-v2 .aca-automation-metric small { color:${ACA.textSoft}; line-height:1.55; }
  .aca-automation-v2 .aca-automation-summary-row { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:12px 0; border-bottom:1px solid ${ACA.line}; font-size:12px; }
  .aca-automation-v2 .aca-automation-summary-row span { color:${ACA.textSoft}; }
  .aca-automation-v2 .aca-automation-summary-row strong { text-align:right; color:${ACA.ink}; overflow-wrap:anywhere; }
  .aca-automation-v2 .aca-automation-steps { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:8px; }
  .aca-automation-v2 .aca-automation-steps > div { background:#fff; border:1px solid ${ACA.line}; border-radius:12px; padding:13px 10px; text-align:center; display:flex; flex-direction:column; align-items:center; gap:6px; min-width:0; }
  .aca-automation-v2 .aca-automation-steps b { display:grid; place-items:center; width:34px; height:34px; border-radius:50%; color:${ACA.blue}; background:${ACA.blueSoft}; }
  .aca-automation-v2 .aca-automation-steps .is-live b { color:#fff; background:#178e5f; }
  .aca-automation-v2 .aca-automation-steps strong { font-size:12px; }
  .aca-automation-v2 .aca-automation-steps small { font-size:11px; line-height:1.45; color:${ACA.textSoft}; }
  .aca-automation-v2 .aca-automation-actions-inline { display:flex; flex-wrap:wrap; gap:8px; }
  .aca-automation-v2 .aca-automation-guide { padding:13px 14px; border:1px solid #d5e5fb; border-radius:11px; background:${ACA.blueSoft}; color:${ACA.ink}; font-size:12px; line-height:1.6; }
  .aca-automation-v2 .aca-automation-actions-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:11px; }
  .aca-automation-v2 .aca-automation-action { display:flex; flex-direction:column; text-align:left; gap:8px; padding:18px; border-radius:12px; border:1px solid ${ACA.line}; background:#fff; color:${ACA.blue}; cursor:pointer; font:inherit; }
  .aca-automation-v2 .aca-automation-action:hover { border-color:${ACA.blue}; background:${ACA.blueSoft}; }
  .aca-automation-v2 .aca-automation-action:focus-visible { outline:3px solid ${ACA.orange}; outline-offset:2px; }
  .aca-automation-v2 .aca-automation-action strong { font-size:14px; }
  .aca-automation-v2 .aca-automation-action span { color:${ACA.textSoft}; font-size:12px; line-height:1.5; }
  .aca-automation-v2 .aca-automation-toggle-preview { display:flex; gap:12px; align-items:flex-start; border:1px solid ${ACA.line}; border-radius:12px; padding:15px; font-size:12px; cursor:pointer; }
  .aca-automation-v2 .aca-automation-toggle-preview span { display:flex; flex-direction:column; gap:6px; }
  .aca-automation-v2 .aca-automation-toggle-preview small { color:${ACA.textSoft}; line-height:1.5; }
  .aca-automation-v2 .aca-automation-panel > button { align-self:flex-start; }
  @media(max-width:1050px) { .aca-automation-v2 .aca-automation-hero-metrics { grid-template-columns:repeat(2,minmax(0,1fr)); } }
  @media(max-width:750px) { .aca-automation-v2 .aca-automation-hero-metrics, .aca-automation-v2 .aca-automation-actions-grid { grid-template-columns:1fr; } .aca-automation-v2 .aca-automation-steps { grid-template-columns:repeat(2,minmax(0,1fr)); } }
  @media(max-width:440px) { .aca-automation-v2 .aca-automation-steps { grid-template-columns:1fr 1fr; } }
  /* R4.8A.10 Automation Center: dedicated screen, no background operations. */
  .aca-automation-center { display: flex; flex-direction: column; gap: 15px; }
  .aca-automation-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 18px; }
  .aca-automation-header h1 { margin: 0 0 5px; font-size: clamp(20px,2.1vw,28px); color: ${ACA.blue}; }
  .aca-automation-header p, .aca-automation-sub { margin: 0; color: ${ACA.textSoft}; font-size: 12px; line-height: 1.6; }
  .aca-automation-status { display: flex; flex-direction: column; gap: 6px; min-width: 235px; max-width: 360px; border: 1px solid #f1d5a9; border-radius: 14px; padding: 14px; background: ${ACA.orangeSoft}; }
  .aca-automation-status strong { color: #854e11; font-size: 13px; }
  .aca-automation-status small { font-size: 11px; line-height: 1.45; color: #80674d; }
  .aca-automation-nav { display: flex; gap: 7px; flex-wrap: wrap; align-items: center; }
  .aca-automation-refresh { margin-left: auto; }
  .aca-automation-metrics { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); gap: 12px; }
  .aca-automation-metric { display: flex; flex-direction: column; gap: 11px; background: white; border: 1px solid ${ACA.line}; border-radius: 14px; padding: 16px; }
  .aca-automation-metric span { color: ${ACA.textSoft}; font-size: 12px; }
  .aca-automation-metric strong { font-size: 27px; color: ${ACA.blue}; }
  .aca-automation-main { display: grid; grid-template-columns: minmax(0, 0.96fr) minmax(0,1.2fr); gap: 15px; align-items: start; }
  .aca-automation-panel { display: flex; flex-direction: column; gap: 14px; padding: 18px; border-radius: 16px; border: 1px solid ${ACA.line}; background: #fff; box-shadow: ${ACA.shadow}; min-width: 0; }
  .aca-automation-panel h2 { margin: 0; font-size: 17px; color: ${ACA.blue}; }
  .aca-automation-right { display: flex; flex-direction: column; gap: 15px; min-width: 0; }
  .aca-automation-fieldset { display: flex; flex-direction: column; gap: 9px; margin: 0; padding: 10px 0; border: 0; border-bottom: 1px solid ${ACA.line}; }
  .aca-automation-fieldset legend { font-weight: 800; font-size: 12px; color: ${ACA.ink}; padding: 0 0 5px; }
  .aca-automation-choice { display: flex; gap: 9px; align-items: center; padding: 9px; border: 1px solid ${ACA.line}; border-radius: 9px; font-size: 12px; cursor: pointer; }
  .aca-automation-types { display: flex; flex-wrap: wrap; gap: 8px; padding: 5px 0; }
  .aca-automation-types label { display: inline-flex; gap: 5px; align-items: center; padding: 7px 9px; background: ${ACA.cream}; border: 1px solid ${ACA.line}; border-radius: 9px; font-size: 11px; }
  .aca-automation-field { display: flex; flex-direction: column; gap: 8px; font-size: 12px; }
  .aca-automation-select { padding: 11px; border-radius: 10px; background: white; border: 1px solid ${ACA.line}; color: ${ACA.ink}; }
  .aca-automation-safety { display: flex; flex-wrap: wrap; gap: 8px; }
  .aca-automation-safety strong { background: ${ACA.greenSoft}; color: #196c4c; font-size: 11px; border-radius: 9px; padding: 9px; }
  .aca-automation-save { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; font-size: 11px; color: ${ACA.textSoft}; }
  .aca-automation-save button:disabled { opacity: .6; cursor: not-allowed; }
  .aca-automation-panel-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
  .aca-automation-empty { padding: 25px 15px; text-align: center; border: 1px dashed ${ACA.line}; background: ${ACA.cream}; border-radius: 12px; color: ${ACA.textSoft}; font-size: 12px; line-height: 1.5; }
  .aca-automation-failures { display: flex; flex-direction: column; gap: 7px; }
  .aca-automation-failures > div { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; border-bottom: 1px solid ${ACA.line}; padding: 8px 0; font-size: 11px; }
  .aca-automation-failures span { overflow-wrap: anywhere; }
  .aca-automation-failures small { color: ${ACA.textSoft}; margin-left: auto; }
  .aca-automation-flow { background: ${ACA.blueSoft}; }
  .aca-automation-flow > div { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); gap: 7px; }
  .aca-automation-flow > div span { text-align: center; display: flex; justify-content: center; align-items: center; min-height: 68px; background: white; border: 1px solid ${ACA.line}; border-radius: 11px; padding: 8px; font-weight: 800; font-size: 11px; }
  .aca-automation-disclaimer { margin: 0; color: ${ACA.textSoft}; font-size: 11px; }
  @media (max-width: 1100px) { .aca-automation-main { grid-template-columns: 1fr; } }
  @media (max-width: 750px) { .aca-automation-header { flex-direction: column; } .aca-automation-metrics { grid-template-columns: repeat(2,minmax(0,1fr)); } .aca-automation-refresh { margin-left: 0; } .aca-automation-flow > div { grid-template-columns: repeat(2,minmax(0,1fr)); } }

  .aca-app-shell {
    min-height: 100vh;
    width: 100%;
    box-sizing: border-box;
    background: ${ACA.cream};
    color: ${ACA.ink};
    padding: 18px 22px 36px;
    font-family: Syne, Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  }

  .aca-app-topline {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    height: 5px;
    overflow: hidden;
    border-radius: 999px;
    margin-bottom: 14px;
  }

  .aca-header-tools { display: flex; align-items: flex-end; gap: 14px; flex-wrap: wrap; justify-content: flex-end; min-width: 0; }
  .aca-language-picker { display: flex; flex-direction: column; gap: 5px; font-weight: 700; font-size: 11px; color: ${ACA.blue}; white-space: nowrap; }
  .aca-language-picker select { min-height: 36px; padding: 7px 10px; border: 1px solid ${ACA.line}; border-radius: 9px; background: #fff; color: ${ACA.ink}; font-size: 12px; }
  .aca-language-picker select:focus-visible { outline: 3px solid ${ACA.orange}; outline-offset: 2px; }
  .aca-header {
    display: grid;
    grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
    gap: 24px;
    align-items: center;
    padding: 22px 24px;
    background: ${ACA.white};
    border: 1px solid ${ACA.line};
    border-radius: 20px;
    box-shadow: ${ACA.shadow};
  }

  .aca-brand-block {
    display: flex;
    align-items: center;
    gap: 22px;
    min-width: 0;
  }

  .aca-logo-wrap {
    flex: 0 0 auto;
    padding: 8px 14px;
    border-radius: 14px;
    background: ${ACA.cream};
    border: 1px solid ${ACA.line};
  }

  .aca-logo {
    display: block;
    width: 210px;
    max-width: 100%;
    height: auto;
  }

  .aca-eyebrow {
    display: inline-flex;
    align-items: center;
    padding: 5px 9px;
    margin-bottom: 7px;
    border-radius: 999px;
    background: ${ACA.blueSoft};
    color: ${ACA.blue};
    font-size: 11px;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 1px;
  }

  .aca-title {
    margin: 0;
    color: ${ACA.blue};
    font-size: clamp(25px, 2.3vw, 34px);
    line-height: 1.08;
    font-weight: 800;
  }

  .aca-subtitle {
    margin: 9px 0 0;
    max-width: 720px;
    color: ${ACA.textSoft};
    font-size: 13px;
    line-height: 1.55;
  }

  .aca-header-stats {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 10px;
  }

  .aca-header-stat {
    padding: 14px 12px;
    border-radius: 14px;
    border-top: 4px solid ${ACA.blue};
    background: ${ACA.cream};
    min-width: 0;
  }

  .aca-header-stat-label {
    color: ${ACA.textSoft};
    font-size: 11px;
    font-weight: 700;
  }

  .aca-header-stat-value {
    margin-top: 5px;
    font-size: 25px;
    line-height: 1;
    font-weight: 800;
  }

  .aca-grouped-navigation {
    position: sticky;
    top: 0;
    z-index: 5;
    display: flex;
    align-items: stretch;
    gap: 0;
    margin: 14px 0 18px;
    padding: 9px 10px;
    overflow-x: auto;
    border: 1px solid ${ACA.line};
    border-radius: 16px;
    background: rgba(245, 243, 233, 0.96);
    backdrop-filter: blur(10px);
    scrollbar-width: thin;
  }
  .aca-nav-group {
    display: flex;
    flex: 0 0 auto;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
    padding: 0 13px;
    border-right: 1px solid ${ACA.line};
  }
  .aca-nav-group:first-child { padding-left: 0; }
  .aca-nav-group:last-child { padding-right: 0; border-right: 0; }
  .aca-nav-group-title {
    padding: 0 9px;
    color: ${ACA.textSoft};
    font-size: 10px;
    font-weight: 800;
    line-height: 16px;
    letter-spacing: 0.02em;
  }
  .aca-nav-group-links { display: flex; align-items: center; gap: 5px; }
  .aca-grouped-navigation .aca-tab { min-height: 37px; padding: 7px 10px; }
  .aca-grouped-navigation .aca-tab-active {
    background: ${ACA.blue};
    border-color: ${ACA.blue};
    color: ${ACA.white};
    box-shadow: 0 4px 11px rgba(19,60,153,0.16);
  }
  .aca-grouped-navigation .aca-tab-active .aca-tab-count { background: ${ACA.orangeSoft}; color: ${ACA.warning}; }
  @media (max-width: 760px) {
    .aca-grouped-navigation { padding: 8px; margin: 10px 0 14px; }
    .aca-nav-group { padding: 0 9px; }
    .aca-nav-group-title { font-size: 10px; }
    .aca-grouped-navigation .aca-tab { padding: 7px 9px; }
  }

  .aca-tabs {
    position: sticky;
    top: 0;
    z-index: 5;
    display: flex;
    gap: 7px;
    margin: 14px 0 18px;
    padding: 7px;
    overflow-x: auto;
    border: 1px solid ${ACA.line};
    border-radius: 16px;
    background: rgba(245, 243, 233, 0.94);
    backdrop-filter: blur(10px);
  }

  .aca-tab {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    min-height: 38px;
    padding: 8px 13px;
    border: 1px solid transparent;
    border-radius: 11px;
    background: transparent;
    color: ${ACA.textSoft};
    font-family: inherit;
    font-size: 12px;
    font-weight: 800;
    cursor: pointer;
    white-space: nowrap;
  }

  .aca-tab:hover { background: ${ACA.white}; color: ${ACA.blue}; }
  .aca-tab-active {
    background: ${ACA.white};
    color: ${ACA.blue};
    border-color: ${ACA.line};
    box-shadow: 0 5px 14px rgba(19,60,153,0.08);
  }

  .aca-tab-short { display: none; }
  .aca-tab-count {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 19px;
    height: 19px;
    padding: 0 5px;
    border-radius: 999px;
    background: ${ACA.orangeSoft};
    color: ${ACA.warning};
    font-size: 10px;
  }

  .aca-main { width: 100%; }
  .aca-review-filters { display: grid; grid-template-columns: 1.5fr 1fr 1fr 1fr; gap: 8px; }
  .aca-workspace-toolbar { display:flex; flex-wrap:wrap; align-items:center; gap:12px; margin:4px 0 16px; }
  .aca-workspace-tag { font-size:11px; font-weight:700; color:#526478; background:#edf0f5; border-radius:6px; padding:4px 8px; }
  .aca-workspace-secondary { color:#526478; }
  .aca-workspace-group-toggle { display:flex; align-items:center; gap:8px; font-size:12px; margin:8px 0; }
  .aca-workspace-group-title { color:#233b6e; font-weight:700; font-size:12px; overflow-wrap:anywhere; padding:9px 5px 5px; }
  .aca-workspace-event { padding:8px 0; border-bottom:1px solid #e3e5e9; overflow-wrap:anywhere; font-size:12px; }
  .aca-review-choice { display: flex; align-items: center; gap: 9px; min-width: 0; }
  .aca-review-choice > input { width: 17px; height: 17px; flex: none; accent-color: ${ACA.blue}; }
  .aca-review-selection-spacer { width: 17px; flex: 0 0 17px; }
  .aca-review-choice > button { flex: 1; min-width: 0; }
  .aca-pricing-table { width: 100%; border-collapse: collapse; font-size: 12px; }
  .aca-pricing-table th, .aca-pricing-table td { padding: 7px 6px; border-bottom: 1px solid ${ACA.line}; text-align: left; vertical-align: middle; }
  .aca-pricing-table th { white-space: nowrap; }
  .aca-pricing-table input { width: 100%; box-sizing: border-box; }
  .aca-mini-action { border: 1px solid ${ACA.line}; border-radius: 8px; background: white; padding: 7px 10px; font: inherit; font-size: 11px; cursor: pointer; }
  .aca-mini-action:disabled { opacity: 0.5; cursor: not-allowed; }
  @media (max-width: 900px) { .aca-review-filters { grid-template-columns: 1fr 1fr; } }

  .aca-quota-grid { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(100%,240px),1fr)); gap: 12px; align-items: start; }
  .aca-quota-card { display: grid; gap: 10px; padding: 14px; border: 1px solid #deded8; border-radius: 12px; min-width: 0; }
  .aca-column-stack { display: grid; gap: 18px; align-content: start; }
  .aca-system-workspace { display: grid; gap: 18px; min-width: 0; }
  .aca-system-heading { padding: 18px 22px; background: linear-gradient(120deg,#f9f6ec,#eef5fa); border: 1px solid #e1e4e9; border-radius: 14px; }
  .aca-system-heading h1 { margin: 0 0 6px; color: #133c99; font-size: 30px; }
  .aca-system-heading p { margin: 0; color: #53647b; }
  .aca-system-kpis { display: grid; grid-template-columns: repeat(auto-fit,minmax(150px,1fr)); gap: 10px; }
  .aca-system-kpis .aca-mini-stat { background: white; padding: 16px; }
  .aca-system-kpis .aca-mini-stat > strong { color: #133c99; font-size: 21px; line-height: 1.3; }
  .aca-system-kpis .aca-mini-stat > div { font-size: 12px; }
  .aca-system-usage-kpis { grid-template-columns: repeat(auto-fit,minmax(130px,1fr)); }
  .aca-system-workspace .aca-card { align-self: start; }
  .aca-system-workspace .aca-actions { flex-wrap: wrap; }
  .aca-budget-workspace .aca-btn, .aca-budget-workspace .aca-action-button, .aca-budget-dialog .aca-btn { min-height: 40px; padding: 9px 14px; border-radius: 10px; font-size: 12px; font-weight: 800; }
  .aca-budget-workspace .aca-btn { color: ${ACA.ink}; }
  .aca-budget-workspace .aca-budget-danger { color: ${ACA.danger}; border-color: #F2C6C6; background: #FFF1F1; }
  .aca-budget-workspace .aca-budget-danger:hover:not(:disabled) { background: #FCE1E1; }
  .aca-budget-rate-guide { border: 1px solid #dbe5f4; border-radius: 10px; background: #f3f7ff; padding: 14px; font-size: 12px; line-height: 1.55; }
  .aca-budget-rate-guide p { margin: 6px 0 0; }
  .aca-budget-dialog { box-sizing: border-box; width: min(460px, calc(100% - 32px)); padding: 24px; border: 1px solid ${ACA.line}; border-radius: 16px; background: ${ACA.white}; color: ${ACA.ink}; box-shadow: 0 18px 55px rgba(20,40,80,.22); }
  .aca-budget-dialog::backdrop { background: rgba(15,28,49,.48); }
  .aca-budget-dialog h2 { margin: 0 0 12px; color: ${ACA.blue}; font-size: 20px; }
  .aca-budget-dialog p { line-height: 1.6; margin: 0 0 22px; }
  .aca-budget-dialog-actions { justify-content: flex-end; flex-wrap: wrap; }
  .aca-budget-dialog .aca-budget-primary { background: ${ACA.blue}; border-color: ${ACA.blue}; color: white; }
  .aca-budget-dialog .aca-budget-primary:hover:not(:disabled) { background: #204fb3; color: white; }
  .aca-glossary-dialog .aca-glossary-confirm-summary { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; overflow-wrap: anywhere; background: ${ACA.blueSoft}; border-radius: 10px; padding: 12px; margin-bottom: 14px; }
  .aca-glossary-dialog .aca-glossary-confirm-summary span { color: ${ACA.ink}; font-size: 12px; }
  .aca-glossary-dialog .aca-glossary-confirm-primary { color: white; background: ${ACA.blue}; border-color: ${ACA.blue}; }
  .aca-glossary-dialog .aca-glossary-confirm-primary:hover:not(:disabled) { background: #204fb3; color: white; }
  .aca-glossary-dialog .aca-glossary-confirm-danger { color: white; background: ${ACA.danger}; border-color: ${ACA.danger}; }
  .aca-glossary-dialog .aca-glossary-confirm-danger:hover:not(:disabled) { background: #953737; color: white; }

  @media (max-width: 760px) { .aca-system-kpis { grid-template-columns: repeat(2,minmax(0,1fr)); } .aca-system-kpis .aca-mini-stat > strong { font-size: 18px; } }

  .aca-system-detail { display: grid; grid-template-columns: minmax(0,2fr) minmax(0,1fr); gap: 18px; align-items: start; }
  .aca-system-detail > *, .aca-system-workspace .aca-card { min-width: 0; }
  .aca-system-fieldset { border: 0; padding: 0; margin: 0; min-width: 0; }
  .aca-system-fieldset:disabled { opacity: .7; }
  .aca-system-check { display: flex; align-items: center; gap: 10px; margin: 16px 0 8px; font-weight: 700; }
  .aca-system-coverage { display: flex; flex-wrap: wrap; align-items: center; gap: 16px; }
  .aca-system-ring { display: grid; place-items: center; border-radius: 50%; width: 100px; height: 100px; flex: 0 0 100px; }
  .aca-system-ring strong { background: white; border-radius: 50%; width: 76px; height: 76px; display: grid; place-items: center; color: #133c99; }
  .aca-system-trend { display: grid; gap: 6px; max-height: 360px; overflow: auto; }
  .aca-system-trend-row { display: grid; grid-template-columns: 90px minmax(40px,1fr) 100px; gap: 8px; align-items: center; font-size: 12px; }
  .aca-system-trend-track { background: #e8edf5; border-radius: 4px; height: 8px; }
  .aca-system-trend-track > div { background: #245bb5; height: 8px; border-radius: 4px; }
  #aca-budget-pricing { scroll-margin-top: 20px; min-width: 0; }
  @media (max-width: 900px) { .aca-system-detail { grid-template-columns: 1fr; } }
  .aca-layout-two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px; }
  .aca-layout-jobs { display: grid; grid-template-columns: minmax(390px, 0.92fr) minmax(560px, 1.45fr); gap: 18px; }
  .aca-layout-review { display: grid; grid-template-columns: minmax(320px, 0.72fr) minmax(600px, 1.55fr); gap: 18px; }
  .aca-glossary-workspace { display:grid; gap:18px; min-width:0; }
  .aca-layout-glossary { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:18px; }
  .aca-glossary-workspace .aca-card { min-width:0; }
  .aca-glossary-workspace .aca-btn, .aca-glossary-workspace .aca-action-button { min-height:40px; padding:9px 14px; border-radius:10px; font-size:12px; font-weight:800; }
  .aca-glossary-workspace .aca-glossary-import { background:${ACA.green}; color:white; border-color:transparent; }
  .aca-glossary-workspace .aca-glossary-import:hover:not(:disabled) { background:${ACA.success}; }
  .aca-glossary-workspace .aca-item-table-wrap { overflow:auto; }
  .aca-glossary-toolbar { margin: 14px 0; }
  .aca-glossary-linguistics { display:grid; gap:12px; padding:14px; border:1px solid ${ACA.line}; border-radius:12px; }
  .aca-glossary-real-preview { display:grid; gap:12px; border-top:1px solid ${ACA.line}; padding-top:16px; }
  .aca-glossary-preview { background:${ACA.greenSoft}; padding:12px; border-radius:10px; white-space:pre-wrap; overflow-wrap:anywhere; }
  .aca-glossary-result { max-height:240px; overflow:auto; display:grid; gap:8px; overflow-wrap:anywhere; }
  .aca-glossary-csv-preview { border:1px solid ${ACA.line}; border-radius:12px; padding:14px; margin-bottom:14px; }
  .aca-glossary-actions button:disabled { opacity:.5; cursor:not-allowed; }

  .aca-overview-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px; }

  .aca-card {
    min-width: 0;
    padding: 19px;
    background: ${ACA.white};
    border: 1px solid ${ACA.line};
    border-radius: 18px;
    box-shadow: ${ACA.shadow};
  }

  .aca-card-heading { margin-bottom: 15px; }
  .aca-card-heading h2 { margin: 0; color: ${ACA.blue}; font-size: 19px; line-height: 1.2; font-weight: 800; }
  .aca-card-heading p { margin: 5px 0 0; color: ${ACA.textSoft}; font-size: 12.5px; line-height: 1.5; }

  .aca-form-grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
  .aca-form-grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .aca-two-column { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .aca-stat-grid-4 { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
  .aca-stat-grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }

  .aca-field { display: grid; gap: 7px; min-width: 0; }
  .aca-field > span { color: ${ACA.ink}; font-size: 12px; font-weight: 800; }
  .aca-field-action { display: flex; align-items: end; }

  /* R4.8A.8: guided scanner layout; other tabs retain their prior styles. */
  .aca-scan-journey { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; padding: 9px; margin-bottom: 16px; background: ${ACA.white}; border: 1px solid ${ACA.line}; border-radius: 16px; }
  .aca-scan-journey-item { border: 1px solid transparent; background: transparent; padding: 12px 10px; min-width: 0; border-radius: 12px; color: ${ACA.ink}; display: flex; align-items: center; gap: 11px; text-align: left; cursor: pointer; }
  .aca-scan-journey-item:hover, .aca-scan-journey-item:focus-visible { border-color: ${ACA.blue}; outline-offset: 2px; }
  .aca-scan-journey-item.is-current { color: white; background: ${ACA.blue}; }
  .aca-scan-journey-number { display: flex; flex: 0 0 30px; width: 30px; height: 30px; border-radius: 50%; align-items: center; justify-content: center; color: ${ACA.blue}; background: #e5e9f1; font-weight: 900; }
  .aca-scan-journey-item.is-current .aca-scan-journey-number { background: white; }
  .aca-scan-journey-item strong, .aca-scan-journey-item small { display: block; }
  .aca-scan-journey-item strong { font-size: 13px; }
  .aca-scan-journey-item small { font-size: 10px; margin-top: 3px; opacity: .8; }
  .aca-scan-intro { display: flex; gap: 16px; align-items: center; margin: 3px 4px 16px; }
  .aca-scan-intro h2 { margin: 0 0 4px; color: ${ACA.blue}; font-size: 23px; }
  .aca-scan-intro p { margin: 0; color: ${ACA.textSoft}; font-size: 13px; }
  .aca-scan-intro-icon { display: grid; place-items: center; height: 46px; width: 46px; border-radius: 13px; background: #e9f0fd; font-size: 30px; color: ${ACA.blue}; }
  .aca-scanner-workspace .aca-card { min-width: 0; }
  .aca-scanner-workspace .aca-scanner-controls > .aca-field:nth-child(1) { order: 3; }
  .aca-scanner-workspace .aca-scanner-controls > .aca-field:nth-child(2) { order: 1; }
  .aca-scanner-workspace .aca-scanner-controls > .aca-field:nth-child(3) { order: 2; }
  .aca-scan-scope { margin-top: 18px; border-top: 1px solid ${ACA.line}; padding-top: 15px; display: grid; gap: 9px; }
  .aca-scan-scope h3 { font-size: 13px; color: ${ACA.ink}; margin: 0 0 2px; }
  .aca-scan-scope-choice { display: flex; width: 100%; gap: 12px; align-items: center; text-align: left; padding: 12px; border: 1px solid ${ACA.line}; border-radius: 10px; background: ${ACA.white}; color: ${ACA.ink}; cursor: pointer; }
  .aca-scan-scope-choice.is-selected { border-color: #b7cafa; background: #eef3ff; }
  .aca-scan-scope-choice strong, .aca-scan-scope-choice small { display: block; }
  .aca-scan-scope-choice strong { font-size: 13px; }
  .aca-scan-scope-choice small { font-size: 11px; margin-top: 3px; color: ${ACA.textSoft}; }
  .aca-scan-radio { flex: 0 0 20px; width: 20px; height: 20px; border: 2px solid ${ACA.blue}; border-radius: 50%; display: grid; place-items: center; font-size: 13px; line-height: 1; }
  .aca-scan-product-input { display: grid; gap: 10px; padding: 4px 8px 8px 32px; }
  .aca-scan-submit { margin-top: 16px; display: flex; align-items: center; flex-wrap: wrap; gap: 12px; }
  .aca-scan-submit > span { font-size: 11px; color: ${ACA.textSoft}; max-width: 370px; }
  .aca-availability {display:grid; gap:12px; min-width:0; color:${ACA.ink}; background:#f6f9ff; border:1px solid #d5e0f4; border-radius:14px; padding:16px; margin:14px 0; font-size:13px; line-height:1.55; overflow-wrap:anywhere}
  .aca-availability-head,.aca-resource-links,.aca-availability-list > div {display:flex; align-items:center; gap:8px; flex-wrap:wrap; min-width:0}
  .aca-availability-head,.aca-availability-list > div {justify-content:space-between}
  .aca-availability-head strong {font-size:17px; color:${ACA.blue}}
  .aca-availability progress {display:block; width:100%; height:9px; margin-top:5px; accent-color:#188565}
  .aca-availability-list {max-height:300px; overflow:auto; background:white; border:1px solid #dbe3ee; border-radius:10px}
  .aca-availability-list > div {padding:12px; border-bottom:1px solid #e4e9f1}
  .aca-availability-list > div:last-child {border-bottom:none}
  .aca-resource-links {margin:4px 0; white-space:normal}
  .aca-resource-links small {flex-basis:100%;color:#526179}
  .aca-resource-links .aca-btn {text-decoration:none; min-height:32px; font-size:12px; padding:6px 10px; white-space:normal}
  .aca-availability .aca-btn[aria-pressed=true],.aca-availability .aca-btn-primary {background:${ACA.blue};color:white}
  .aca-planner-kpis {display:grid;grid-template-columns:repeat(auto-fit,minmax(112px,1fr));gap:8px}
  .aca-planner-kpis > div {background:white;border:1px solid #dbe3ee;border-radius:10px;padding:10px;display:grid;gap:4px}
  .aca-planner-kpis small,.aca-planner-message small,.aca-planner-batch small {color:${ACA.textSoft};font-size:12px}
  .aca-planner-kpis b {font-size:22px;color:${ACA.blue}}
  .aca-planner-track {display:flex;overflow:hidden;height:10px;background:#dbe3ee;border-radius:10px;margin:6px 0}
  .aca-planner-legend,.aca-planner-row-metrics {display:flex;flex-wrap:wrap;gap:5px 14px;font-size:12px}
  .aca-planner-message,.aca-planner-batch {display:grid;gap:8px;border:1px solid #d5e0f4;background:white;border-radius:10px;padding:12px}
  .aca-planner-message[data-ready=true] {background:#e8f5ee;border-color:#a9d8bd}
  .aca-planner-message small[role=alert] {color:#925016}
  .aca-planner-resources {max-height:430px}
  .aca-planner-row-main {display:grid;gap:6px;min-width:0;flex:1 1 270px}
  .aca-planner-row-metrics span {background:#f6f7fa;padding:3px 7px;border-radius:5px}
  .aca-planner-bucket {justify-self:start;background:#e8f5ee;color:#166447;border-radius:12px;padding:2px 9px;font-size:11px;font-weight:700}
  .aca-planner-bucket[data-bucket=needsWork] {background:#e7efff;color:#193e91}
  .aca-planner-bucket[data-bucket=assignedOnly] {background:#fff2dc;color:#945b18}
  .aca-planner-bucket[data-bucket=noText] {background:#f0f1f3;color:#526179}
  .aca-planner-technical summary {cursor:pointer;font-weight:700;color:${ACA.blue};margin:10px 0}
  .aca-planner-technical small {display:block;margin-bottom:8px;color:${ACA.textSoft}}
  .aca-planner-choice {display:flex;align-items:center;gap:9px;padding:10px;border:1px solid #dbe3ee;border-radius:8px;cursor:pointer}
  .aca-planner-choice input {accent-color:${ACA.blue};width:18px;height:18px}
  .aca-planner-batch {margin:12px 0}
  .aca-scan-next { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; padding: 15px 18px; border: 1px solid ${ACA.line}; border-radius: 14px; background: ${ACA.white}; margin-top: 16px; margin-bottom: 16px; }
  .aca-scan-next strong { color: ${ACA.blue}; }
  .aca-scan-next span { color: ${ACA.textSoft}; font-size: 12px; flex: 1 1 260px; }
  @media (max-width: 760px) { .aca-scan-journey { grid-template-columns: repeat(2, minmax(0, 1fr)); } .aca-scan-journey-item { padding: 9px 6px; } .aca-scan-intro h2 { font-size: 19px; } .aca-scan-product-input { padding-left: 0; } }

  /* Scanner: reserve the same label and control tracks even with a theme hint. */
  .aca-scanner-controls { align-items: start; }
  .aca-scanner-controls .aca-field { grid-template-rows: 18px 44px auto; align-content: start; row-gap: 7px; }
  .aca-scanner-controls .aca-field > span { line-height: 18px; }
  .aca-scanner-controls .aca-field > input,
  .aca-scanner-controls .aca-field > select { height: 44px; min-height: 44px; }
  .aca-scanner-environment-hint { font-size: 11px; color: ${ACA.textSoft}; margin-top: 0; line-height: 1.4; }

  /* Shopify theme scanner: fixed action column, readable GIDs and numeric alignment. */
  .aca-theme-coverage-table { width: 100%; min-width: 860px; border-collapse: collapse; table-layout: fixed; }
  .aca-theme-coverage-table th:first-child,
  .aca-theme-coverage-table td:first-child { width: 48%; text-align: left; }
  .aca-theme-coverage-table th:nth-child(n+2):nth-child(-n+5),
  .aca-theme-coverage-table td:nth-child(n+2):nth-child(-n+5) { width: 9%; text-align: center; vertical-align: middle; }
  .aca-theme-coverage-table .aca-theme-count-cell { text-align: center; font-variant-numeric: tabular-nums; padding-left: 8px; padding-right: 8px; }
  .aca-scanner-load-notices { display: grid; gap: 8px; margin-top: 10px; }
  .aca-scanner-refresh-actions { display: flex; flex-wrap: wrap; gap: 8px; }
  .aca-theme-coverage-table th:last-child,
  .aca-theme-coverage-table td:last-child { width: 16%; text-align: center; vertical-align: middle; }
  .aca-theme-resource-id { display: block; font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; word-break: break-word; }
  .aca-theme-coverage-table .aca-theme-explore-cell { text-align: center; vertical-align: middle; }
  .aca-theme-coverage-table th.aca-theme-explore-cell { padding-inline: 8px; }
  .aca-theme-coverage-table td.aca-theme-explore-cell { padding-inline: 8px; }
  .aca-theme-field-card { padding: 14px; border: 1px solid #dfe5ef; border-radius: 12px; min-width: 0; background: #fff; display: grid; gap: 12px; }
  .aca-theme-field-translated { border-left: 4px solid #239477; }
  .aca-theme-field-outdated { border-left: 4px solid #d59228; }
  .aca-theme-field-missing { border-left: 4px solid #9faabd; }
  .aca-theme-field-top { display: flex; gap: 12px; align-items: flex-start; flex-wrap: wrap; }
  .aca-theme-field-select { display: inline-flex; gap: 5px; align-items: center; font-size: 12px; flex-shrink: 0; min-height: 28px; }
  .aca-theme-field-identity { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; flex: 1; min-width: 180px; }
  .aca-theme-field-key { font-size: 13px; overflow-wrap: anywhere; min-width: 0; }
  .aca-theme-field-status { font-weight: 700; font-size: 11px; padding: 4px 9px; border-radius: 20px; background: #eef1f6; color: #536176; white-space: nowrap; }
  .aca-theme-field-status-translated { background: #e6f5ee; color: #137553; }
  .aca-theme-field-status-outdated { background: #fff2d8; color: #925e0d; }
  .aca-theme-field-status-missing { background: #eef1f6; color: #58667c; }
  .aca-theme-field-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .aca-theme-field-content { background: #f7f9fc; border: 1px solid #edf0f5; padding: 12px; border-radius: 9px; min-width: 0; }
  .aca-theme-field-content > strong { display: block; font-size: 11px; margin-bottom: 8px; }
  .aca-theme-field-content > pre { white-space: pre-wrap; overflow-wrap: anywhere; font-family: inherit; font-size: 12px; margin: 0; line-height: 1.6; }
  .aca-theme-field-note { font-size: 11px; color: #506078; background: #eff5fc; border-radius: 8px; padding: 9px 11px; }
  .aca-theme-field-note-warning { background: #fff4e1; color: #805711; }
  .aca-theme-field-technical { font-size: 11px; color: #617087; overflow-wrap: anywhere; }
  .aca-theme-field-technical summary { cursor: pointer; font-weight: 700; }
  .aca-theme-field-technical > div { margin-top: 6px; }
  @media (max-width: 740px) { .aca-theme-field-grid { grid-template-columns: minmax(0, 1fr); } }
  .aca-theme-explore-action { display: flex; justify-content: center; align-items: center; }
  .aca-theme-explore-action .aca-action-button { min-width: 125px; justify-content: center; white-space: nowrap; }
  .aca-theme-draft-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
  .aca-theme-draft-actions > .aca-btn,
  .aca-theme-draft-actions > .aca-action-button { min-height: 40px; }

  /* Shared button treatment: Jobs, International SEO, Operations and Markets. */
  .aca-btn {
    display: inline-flex;
    justify-content: center;
    align-items: center;
    gap: 8px;
    min-height: 38px;
    max-width: 100%;
    padding: 9px 14px;
    border: 1px solid ${ACA.line};
    border-radius: 10px;
    background: ${ACA.white};
    color: ${ACA.blue};
    font: inherit;
    font-size: 12px;
    font-weight: 800;
    line-height: 1.25;
    text-align: center;
    cursor: pointer;
    box-shadow: 0 2px 5px rgba(20, 51, 100, 0.04);
    transition: background-color 150ms ease, border-color 150ms ease, box-shadow 150ms ease;
  }
  .aca-btn:hover:not(:disabled) { background: ${ACA.blueSoft}; border-color: #AFC1E5; box-shadow: 0 3px 10px rgba(20, 51, 100, 0.1); }
  .aca-btn:focus-visible { outline: 3px solid ${ACA.orange}; outline-offset: 2px; }
  .aca-btn:disabled { opacity: 0.55; cursor: not-allowed; box-shadow: none; }

  /* International SEO: responsive, readable audit table. */
  .aca-seo-table-wrap {
    overflow-x: auto;
    max-width: 100%;
    margin-top: 14px;
    border: 1px solid ${ACA.line};
    border-radius: 13px;
    background: ${ACA.white};
  }
  .aca-seo-table-wrap:focus-visible { outline: 3px solid ${ACA.orange}; outline-offset: 2px; }
  .aca-seo-table { width: 100%; min-width: 560px; border-collapse: separate; border-spacing: 0; font-size: 12px; }
  .aca-seo-table th {
    padding: 12px 13px;
    background: ${ACA.cream};
    color: ${ACA.textSoft};
    font-size: 10px;
    font-weight: 800;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    text-align: left;
    white-space: nowrap;
    border-bottom: 1px solid ${ACA.line};
  }
  .aca-seo-table td { padding: 13px; vertical-align: middle; border-bottom: 1px solid ${ACA.line}; color: ${ACA.ink}; line-height: 1.45; }
  .aca-seo-table tbody tr:last-child td { border-bottom: 0; }
  .aca-seo-table tbody tr:nth-child(even) { background: #FBFAF6; }
  .aca-seo-table tbody tr:hover { background: ${ACA.blueSoft}; }
  .aca-seo-locale { display: inline-flex; align-items: center; min-width: 30px; justify-content: center; padding: 5px 8px; border-radius: 8px; color: ${ACA.blue}; background: ${ACA.blueSoft}; font-weight: 800; }
  .aca-seo-resource { color: ${ACA.textSoft}; font-size: 11px; font-weight: 700; }
  .aca-seo-field { font-weight: 800; overflow-wrap: anywhere; }
  .aca-seo-status { display: inline-flex; align-items: center; justify-content: center; padding: 5px 9px; border-radius: 999px; font-size: 10px; font-weight: 800; white-space: nowrap; }
  .aca-seo-status--pass { background: ${ACA.greenSoft}; color: ${ACA.success}; }
  .aca-seo-status--review { background: ${ACA.orangeSoft}; color: ${ACA.warning}; }
  .aca-seo-status--error { background: #FDECEC; color: ${ACA.danger}; }
  .aca-seo-length { font-weight: 800; font-variant-numeric: tabular-nums; }
  .aca-seo-notes { color: ${ACA.textSoft}; min-width: 170px; }

  /* Markets & Localization: bounded tables, readable countries and locale states. */
  .aca-markets-table-wrap, .aca-market-locales-wrap {
    max-width: 100%; overflow-x: auto; margin-top: 12px;
    border: 1px solid ${ACA.line}; border-radius: 13px; background: ${ACA.white};
  }
  .aca-markets-table-wrap:focus-visible, .aca-market-locales-wrap:focus-visible { outline: 3px solid ${ACA.orange}; outline-offset: 2px; }
  .aca-markets-table, .aca-market-locales-table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 12px; }
  .aca-markets-table { min-width: 960px; table-layout: fixed; }
  .aca-markets-table th:nth-child(1) { width: 16%; }
  .aca-markets-table th:nth-child(2) { width: 9%; }
  .aca-markets-table th:nth-child(3) { width: 23%; }
  .aca-markets-table th:nth-child(4) { width: 10%; }
  .aca-markets-table th:nth-child(5) { width: 10%; }
  .aca-markets-table th:nth-child(6) { width: 10%; }
  .aca-markets-table th:nth-child(7) { width: 12%; }
  .aca-markets-table th:nth-child(8) { width: 10%; }
  .aca-market-locales-table { min-width: 480px; }
  .aca-markets-table th, .aca-market-locales-table th {
    padding: 12px; text-align: left; vertical-align: top;
    background: ${ACA.cream}; color: ${ACA.textSoft};
    font-size: 10px; font-weight: 800; text-transform: uppercase;
    letter-spacing: 0.04em; line-height: 1.5; border-bottom: 1px solid ${ACA.line};
  }
  .aca-markets-table td, .aca-market-locales-table td {
    padding: 13px 12px; vertical-align: top; color: ${ACA.ink};
    border-bottom: 1px solid ${ACA.line}; line-height: 1.5; overflow-wrap: anywhere;
  }
  .aca-markets-table tbody tr:last-child td, .aca-market-locales-table tbody tr:last-child td { border-bottom: 0; }
  .aca-markets-table tbody tr:nth-child(even), .aca-market-locales-table tbody tr:nth-child(even) { background: #FBFAF6; }
  .aca-markets-table tbody tr:hover, .aca-market-locales-table tbody tr:hover { background: ${ACA.blueSoft}; }
  .aca-market-name strong { display: block; color: ${ACA.blue}; font-size: 12px; }
  .aca-market-name .aca-muted-small { margin-top: 5px; line-height: 1.5; }
  .aca-market-status, .aca-market-primary-badge {
    display: inline-flex; align-items: center; border-radius: 999px; padding: 5px 9px;
    font-size: 10px; font-weight: 800; white-space: nowrap;
    background: ${ACA.blueSoft}; color: ${ACA.blue};
  }
  .aca-market-status--active { background: ${ACA.greenSoft}; color: ${ACA.success}; }
  .aca-market-status--inactive { background: ${ACA.cream}; color: ${ACA.textSoft}; }
  .aca-market-primary-badge { background: ${ACA.orangeSoft}; color: ${ACA.warning}; }
  .aca-market-countries { overflow-wrap: anywhere; }
  .aca-market-country-details summary { cursor: pointer; color: ${ACA.ink}; }
  .aca-market-country-details summary:focus-visible { outline: 2px solid ${ACA.orange}; outline-offset: 3px; }
  .aca-market-country-more { display: inline-block; color: ${ACA.blue}; font-size: 11px; font-weight: 800; }
  .aca-market-country-full { padding: 10px; margin-top: 9px; background: ${ACA.cream}; border-radius: 9px; color: ${ACA.textSoft}; font-size: 11px; }
  .aca-market-muted { color: ${ACA.textSoft}; }
  .aca-market-jobs-count { color: ${ACA.blue}; }
  .aca-market-urls a { color: ${ACA.blue}; overflow-wrap: anywhere; }

  /* Operations: readable provider result cards instead of raw inline paragraphs. */
  .aca-ops-provider-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 250px), 1fr)); gap: 10px; margin-top: 12px; }
  .aca-ops-provider-card { padding: 14px; border: 1px solid ${ACA.line}; border-radius: 13px; background: ${ACA.cream}; }
  .aca-ops-provider-heading { display: flex; justify-content: space-between; gap: 10px; align-items: center; }
  .aca-ops-provider-heading > strong { color: ${ACA.blue}; font-size: 13px; }
  .aca-ops-provider-state { padding: 5px 9px; border-radius: 999px; font-size: 10px; font-weight: 800; background: ${ACA.blueSoft}; color: ${ACA.blue}; }
  .aca-ops-provider-state--healthy { background: ${ACA.greenSoft}; color: ${ACA.success}; }
  .aca-ops-provider-state--recovered { background: ${ACA.orangeSoft}; color: ${ACA.warning}; }
  .aca-ops-provider-state--degraded { background: #FDECEC; color: ${ACA.danger}; }
  .aca-ops-provider-counts { display: flex; gap: 16px; flex-wrap: wrap; margin-top: 12px; color: ${ACA.textSoft}; font-size: 11px; }
  .aca-ops-provider-counts strong { color: ${ACA.ink}; font-size: 15px; }
  .aca-ops-provider-dates { display: grid; gap: 4px; margin-top: 10px; color: ${ACA.textSoft}; font-size: 10.5px; line-height: 1.5; }

  .aca-actions { display: flex; gap: 9px; flex-wrap: wrap; align-items: center; }
  .aca-glossary-checks { display: flex; gap: 18px; flex-wrap: wrap; color: ${ACA.ink}; font-size: 12px; font-weight: 700; }
  .aca-glossary-checks label { display: inline-flex; gap: 7px; align-items: center; }
  .aca-file-button { display: inline-flex; align-items: center; min-height: 38px; padding: 9px 13px; border-radius: 11px; border: 1px solid transparent; background: ${ACA.green}; color: ${ACA.white}; font-size: 12px; font-weight: 800; cursor: pointer; }
  .aca-file-button input { display: none; }
  .aca-glossary-actions { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
  .aca-glossary-workspace .aca-glossary-actions .aca-glossary-row-button { min-height: 34px; padding: 7px 10px; border-radius: 9px; font-size: 12px; font-weight: 800; white-space: nowrap; text-decoration: none; }
  .aca-glossary-actions .aca-glossary-row-danger { color: ${ACA.danger}; background: #FFF1F1; border-color: #F2C6C6; }
  .aca-glossary-actions .aca-glossary-row-danger:hover:not(:disabled) { background: #FFE6E6; border-color: #E4AAAA; color: ${ACA.danger}; }

  .aca-action-button {
    min-height: 38px;
    padding: 9px 13px;
    border-radius: 11px;
    font-family: inherit;
    font-size: 12px;
    font-weight: 800;
    cursor: pointer;
  }

  .aca-action-button { transition: filter 140ms ease, transform 140ms ease, box-shadow 140ms ease; }
  .aca-action-button:not(:disabled):hover { filter: brightness(0.94); transform: translateY(-1px); box-shadow: 0 3px 8px rgba(19,60,153,0.12); }
  .aca-action-button:focus-visible { outline: 3px solid ${ACA.green}; outline-offset: 3px; }
  .aca-action-button:disabled { cursor: not-allowed; }

  /* R4.8A.9 - Guided Jobs. Scoped to Jobs; no mutations in layout. */
  .aca-guided-jobs { display: grid; gap: 16px; }
  .aca-guided-jobs .aca-btn-primary { background: ${ACA.blue}; border-color: ${ACA.blue}; color: #fff; }
  .aca-guided-jobs-stepper { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; padding: 8px; border: 1px solid ${ACA.line}; background: #fff; border-radius: 17px; }
  .aca-guided-jobs-stage { min-width: 0; display: flex; align-items: center; gap: 10px; text-align: left; background: transparent; border: 0; border-radius: 12px; padding: 11px; color: ${ACA.ink}; cursor: pointer; font-family: inherit; }
  .aca-guided-jobs-stage-number { display: grid; place-items: center; flex: 0 0 28px; height: 28px; background: #eef1f7; border-radius: 50%; font-weight: 850; }
  .aca-guided-jobs-stage strong, .aca-guided-jobs-stage small { display: block; }
  .aca-guided-jobs-stage small { color: ${ACA.textSoft}; margin-top: 2px; }
  .aca-guided-jobs-stage-active { background: ${ACA.blue}; color: #fff; }
  .aca-guided-jobs-stage-active small { color: #dce8ff; }
  .aca-guided-jobs-stage-active .aca-guided-jobs-stage-number { background: #fff; color: ${ACA.blue}; }
  .aca-guided-jobs-heading h1 { margin: 0; font-size: clamp(20px, 2.2vw, 29px); color: ${ACA.blue}; }
  .aca-guided-jobs-heading p { color: ${ACA.textSoft}; margin: 6px 0 0; font-size: 13px; }
  .aca-guided-jobs-kpis { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); gap: 12px; }
  .aca-guided-jobs-kpis > div { border: 1px solid ${ACA.line}; border-radius: 15px; background: #fff; padding: 15px; display: grid; gap: 3px; }
  .aca-guided-jobs-kpis span { color: ${ACA.ink}; font-weight: 750; font-size: 12px; }
  .aca-guided-jobs-kpis strong { color: ${ACA.blue}; font-size: 25px; }
  .aca-guided-jobs-kpis small { color: ${ACA.textSoft}; font-size: 10px; }
  .aca-guided-jobs-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 9px; }
  .aca-guided-jobs-count { color: ${ACA.textSoft}; margin-left: auto; font-size: 11px; }
  .aca-guided-jobs-tabs { display: inline-flex; gap: 5px; background: #fff; border: 1px solid ${ACA.line}; border-radius: 12px; padding: 4px; }
  .aca-guided-jobs-tabs button { font: inherit; font-size: 11px; cursor: pointer; color: ${ACA.blue}; background: transparent; border: 0; padding: 8px 11px; border-radius: 9px; font-weight: 750; }
  .aca-guided-jobs-tabs button.active { background: ${ACA.blue}; color: #fff; }
  .aca-guided-jobs-main { grid-template-columns: minmax(340px,1.05fr) minmax(430px,1.1fr); align-items: start; }
  .aca-guided-create-note { background: ${ACA.blueSoft}; border: 1px solid ${ACA.line}; padding: 10px; border-radius: 11px; font-size: 12px; }
  .aca-guided-job-row { display: grid; grid-template-columns: auto minmax(0,1fr) auto; gap: 12px; align-items: center; padding: 12px; border: 1px solid ${ACA.line}; border-radius: 13px; background: #fff; }
  .aca-guided-job-row-active { border-color: ${ACA.blue}; background: #f5f8ff; box-shadow: inset 0 0 0 1px ${ACA.blue}; }
  .aca-guided-job-leading { color: ${ACA.blue}; font-size: 21px; background: #eef3fd; padding: 10px; border-radius: 12px; }
  .aca-guided-job-body { min-width: 0; display: grid; gap: 6px; }
  .aca-guided-job-body > strong { overflow-wrap: anywhere; font-size: 12px; }
  .aca-guided-job-meta, .aca-guided-job-progress-label { color: ${ACA.textSoft}; font-size: 11px; }
  .aca-guided-job-row-actions { display: grid; justify-items: end; gap: 7px; }
  .aca-guided-jobs-pagination { display: flex; align-items: center; justify-content: flex-end; gap: 8px; margin-top: 12px; color: ${ACA.textSoft}; font-size: 11px; }
  .aca-guided-jobs-automation { background: #fff; border: 1px solid ${ACA.line}; border-radius: 14px; padding: 12px; }
  .aca-guided-jobs-automation > summary, .aca-guided-technical > summary { cursor: pointer; color: ${ACA.blue}; font-weight: 800; }
  .aca-guided-jobs-automation > summary span { margin-left: 9px; color: ${ACA.textSoft}; font-weight: 500; font-size: 11px; }
  .aca-guided-jobs-automation > .aca-card { border: 0; box-shadow: none; padding: 12px 0 0; }
  .aca-guided-detail-identity { padding: 12px; border: 1px solid ${ACA.line}; border-radius: 13px; margin-bottom: 12px; }
  .aca-guided-detail-identity h3 { margin: 5px 0; color: ${ACA.blue}; overflow-wrap: anywhere; }
  .aca-guided-detail-identity > span:last-child { color: ${ACA.textSoft}; font-size: 12px; }
  .aca-guided-detail-progress { margin: 16px 0; }
  .aca-guided-next-action { display: grid; gap: 8px; background: #fff7e9; border: 1px solid #f2dfbe; border-radius: 13px; padding: 14px; margin: 18px 0; }
  .aca-guided-next-action p { margin: 0; color: ${ACA.textSoft}; font-size: 12px; }
  .aca-guided-next-action .aca-btn { justify-self: start; }
  .aca-guided-technical { margin-top: 14px; padding: 12px; border: 1px solid ${ACA.line}; border-radius: 11px; overflow-wrap: anywhere; }
  .aca-guided-technical > div { font-size: 11px; color: ${ACA.textSoft}; margin-top: 10px; }
  .aca-guided-jobs .aca-job-list { max-height: 740px; overflow-x: hidden; }
  .aca-guided-jobs .aca-unified-theme-job { grid-template-columns: minmax(0,1fr); gap: 8px; }
  .aca-guided-jobs .aca-unified-theme-heading { max-width: 100%; }
  @media (max-width: 1180px) { .aca-guided-jobs-main { grid-template-columns: 1fr; } }
  @media (max-width: 760px) { .aca-guided-jobs-kpis { grid-template-columns: repeat(2,minmax(0,1fr)); } .aca-guided-jobs-stepper { grid-template-columns: repeat(2,minmax(0,1fr)); } .aca-guided-job-row { grid-template-columns: minmax(0,1fr); } .aca-guided-job-leading { display: none; } .aca-guided-job-row-actions { display: flex; flex-wrap: wrap; justify-content: flex-start; } .aca-guided-jobs-count { margin-left: 0; } }

  .aca-filter-row { display: grid; grid-template-columns: 1.5fr 0.8fr; gap: 10px; margin-bottom: 12px; }
  .aca-job-list { display: grid; gap: 9px; max-height: 590px; overflow: auto; padding-right: 3px; }
  .aca-unified-job-actions { margin-bottom: 12px; }
  .aca-unified-job-summary { display: flex; flex-wrap: wrap; gap: 10px 20px; font-size: 12px; color: ${ACA.textSoft}; margin: 8px 0 15px; }
  .aca-unified-job-origin { display: block; font-size: 11px; color: ${ACA.blue}; font-weight: 800; margin-bottom: 5px; }
  .aca-unified-job-entry { border: 1px solid ${ACA.line}; border-radius: 12px; padding: 8px; background: #fff; }
  .aca-unified-theme-job { border: 1px solid ${ACA.line}; border-radius: 12px; padding: 13px; display: grid; gap: 10px; background: #fff; }
  .aca-unified-theme-job-active { border: 2px solid ${ACA.blue}; }
  .aca-unified-theme-heading { display: grid; gap: 3px; position: relative; padding: 0 90px 0 0; background: transparent; border: 0; text-align: left; color: ${ACA.ink}; cursor: pointer; min-width: 0; }
  .aca-unified-theme-heading strong, .aca-unified-theme-meta, .aca-unified-theme-details { overflow-wrap: anywhere; }
  .aca-unified-theme-status { position: absolute; right: 0; top: 0; font-size: 10px; font-weight: 800; color: #17684d; background: #e8f7ef; padding: 5px 8px; border-radius: 999px; }
  .aca-unified-theme-meta { font-size: 12px; color: ${ACA.textSoft}; }
  .aca-unified-theme-progress { height: 7px; background: #e4e9f1; overflow: hidden; border-radius: 20px; }
  .aca-unified-theme-progress > div { height: 100%; background: ${ACA.green}; }
  .aca-unified-theme-details { border-top: 1px solid ${ACA.line}; display: grid; gap: 8px; padding-top: 10px; font-size: 12px; }
  .aca-unified-theme-field { border-top: 1px solid ${ACA.line}; padding-top: 7px; }
  .aca-unified-theme-job .aca-actions { flex-wrap: wrap; }

  .aca-job-row {
    display: block;
    width: 100%;
    text-align: left;
    padding: 13px;
    border: 1px solid ${ACA.line};
    border-radius: 14px;
    background: ${ACA.white};
    color: ${ACA.ink};
    font-family: inherit;
    cursor: pointer;
  }
  .aca-job-row:hover { border-color: #B6C7F2; background: #FBFCFF; }
  .aca-job-row-active { border: 2px solid ${ACA.orange}; background: #FFF9F3; }
  .aca-job-row-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .aca-job-row-top strong { font-size: 12px; word-break: break-all; }
  .aca-job-meta { display: grid; gap: 4px; margin-top: 9px; color: ${ACA.textSoft}; font-size: 11.5px; }

  .aca-mini-stat {
    min-width: 0;
    padding: 12px;
    border: 1px solid ${ACA.line};
    border-radius: 13px;
    background: ${ACA.cream};
  }
  .aca-mini-stat > div { margin-bottom: 6px; color: ${ACA.textSoft}; font-size: 10.5px; }
  .aca-mini-stat > strong { display: block; color: ${ACA.ink}; font-size: 12.5px; line-height: 1.45; word-break: break-word; }

  .aca-progress-label { display: flex; justify-content: space-between; gap: 12px; margin-bottom: 7px; color: ${ACA.textSoft}; font-size: 11px; }
  .aca-progress-track { height: 9px; overflow: hidden; border-radius: 999px; background: #E6E1D6; }
  .aca-progress-fill { height: 100%; border-radius: 999px; background: linear-gradient(90deg, ${ACA.blue} 0%, ${ACA.orange} 50%, ${ACA.green} 100%); transition: width 220ms ease; }

  .aca-item-table-wrap { overflow-x: auto; border: 1px solid ${ACA.line}; border-radius: 13px; }
  .aca-review-list { display: grid; gap: 8px; max-height: 660px; min-width: 0; overflow-y: auto; overflow-x: hidden; }
  .aca-review-row {
    width: 100%;
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 12px;
    text-align: left;
    border: 1px solid ${ACA.line};
    border-radius: 13px;
    background: ${ACA.white};
    color: ${ACA.ink};
    font-family: inherit;
    cursor: pointer;
  }
  .aca-review-row > div:first-child { flex: 1 1 0; min-width: 0; }
  .aca-review-row > div:last-child { flex: 0 0 auto; max-width: 35%; }
  .aca-review-row .aca-muted-small, .aca-review-field-name { overflow-wrap: anywhere; word-break: break-word; }
  .aca-review-field-name { display: block; font-size: 12px; line-height: 1.4; }
  .aca-review-row-status { min-width: 0; }
  .aca-review-row:hover { border-color: #B6C7F2; }
  .aca-review-row-active { border: 2px solid ${ACA.green}; background: ${ACA.greenSoft}; }
  .aca-muted-small { color: ${ACA.textSoft}; font-size: 10.5px; line-height: 1.45; margin-top: 3px; }

  .aca-layout-review.aca-review-studio { grid-template-columns:minmax(0,1fr); align-items:start; }
  .aca-ry-list,.aca-ry-detail { display:grid; gap:16px; min-width:0; }
  .aca-ry-list[hidden],.aca-ry-detail[hidden]{display:none!important;}
  .aca-ry-toolbar,.aca-ry-legend,.aca-ry-rule{display:flex;align-items:center;gap:10px;flex-wrap:wrap;}
  .aca-ry-toolbar{justify-content:space-between;}
  .aca-ry-legend>span,.aca-ry-mark{border-radius:4px;padding:2px 5px;color:inherit;}
  .aca-ry-mark button{font:inherit;background:none;border:0;color:inherit;padding:0;cursor:pointer;text-decoration:underline;text-decoration-style:dotted;}
  .aca-ry-source{background:#fff0b8;} .aca-ry-allowed{background:#d9f4e7;} .aca-ry-context{background:#ffe5c4;} .aca-ry-forbidden{background:#fbd8d8;} .aca-ry-protected{background:#dce8fd;font-weight:600;}
  .aca-ry-rule{padding:10px;border:1px solid ${ACA.line};border-radius:10px;background:${ACA.blueSoft};}
  .aca-ry-compare > div:first-child .aca-review-preview{background:#fff;}
  .aca-ry-compare > div:last-child .aca-review-preview{background:#f0f8f4;}
  .aca-review-studio .aca-ry-list .aca-review-list{max-height:none;overflow:visible;}
  .aca-review-studio .aca-ry-list .aca-review-filters{grid-template-columns:repeat(auto-fit,minmax(180px,1fr));}
  .aca-review-studio > * { min-width:0; }
  .aca-review-overview { grid-column:1/-1; display:grid; gap:14px; padding:4px 0 0; }
  .aca-review-overview-head { display:flex; justify-content:space-between; align-items:center; gap:12px; }
  .aca-review-overview-head h2 { color: ${ACA.blue}; margin:0 0 5px; font-size:22px; }
  .aca-review-overview-head p { margin:0; color:${ACA.textSoft}; font-size:13px; }
  .aca-review-kpis { display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr)); gap:12px; }
  .aca-review-kpi { display:grid; gap:8px; padding:16px; text-align:left; font:inherit; border:1px solid ${ACA.line}; border-radius:14px; background:white; color:${ACA.ink}; cursor:pointer; }
  .aca-review-kpi strong { font-size:27px; color:${ACA.blue}; line-height:1; }
  .aca-review-kpi span { font-size:12px; font-weight:700; }
  .aca-review-kpi small { color:${ACA.textSoft}; font-size:11px; }
  .aca-review-kpi-active { border-color:${ACA.blue}; background:${ACA.blueSoft}; box-shadow:inset 0 0 0 1px ${ACA.blue}; }
  .aca-review-filter-set { border:0; margin:0; padding:0; min-width:0; display:grid; gap:10px; }
  .aca-review-studio .aca-review-filters { grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; }
  .aca-review-studio .aca-review-filters select, .aca-review-search { min-width:0; width:100%; }
  .aca-review-count-row { display:flex; flex-wrap:wrap; gap:6px 16px; font-size:11px; color:${ACA.textSoft}; margin:16px 0 10px; }
  .aca-review-batch { margin:10px 0 14px; padding:10px; border:1px solid ${ACA.line}; border-radius:10px; background:#F8FAFC; }
  .aca-review-batch p { margin:8px 0 0; }
  .aca-review-studio .aca-review-list { max-height:680px; padding-right:2px; }
  .aca-review-row-preview { color:${ACA.ink}; font-size:12px; line-height:1.45; margin:5px 0 3px; overflow-wrap:anywhere; }
  .aca-review-studio .aca-review-row-active { border:1px solid ${ACA.blue}; box-shadow:inset 0 0 0 1px ${ACA.blue}; background:${ACA.blueSoft}; }
  .aca-review-studio .aca-review-row-status { text-align:right; }
  .aca-review-studio .aca-review-row > div:last-child { max-width:42%; }
  .aca-review-pagination { justify-content:space-between; margin-top:14px; }
  .aca-review-detail-nav { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px; margin-bottom:12px; }
  .aca-review-identity { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; padding:14px; border:1px solid ${ACA.line}; border-radius:12px; }
  .aca-review-identity > div { min-width:0; overflow-wrap:anywhere; }
  .aca-review-identity h3 { margin:5px 0; color:${ACA.blue}; font-size:19px; line-height:1.3; }
  .aca-review-identity > div > span:last-child { font-size:12px; color:${ACA.textSoft}; }
  .aca-review-technical { padding:10px 12px; border:1px solid ${ACA.line}; border-radius:10px; overflow-wrap:anywhere; font-size:12px; }
  .aca-review-technical summary { cursor:pointer; font-weight:700; color:${ACA.blue}; }
  .aca-review-technical > div, .aca-review-technical > p { margin-top:8px; }
  .aca-review-quality .aca-mini-stat { background:#F6F8FD; }
  .aca-review-quality .aca-mini-stat strong { font-size:20px; color:${ACA.blue}; }
  .aca-review-comparison { display:grid; gap:12px; }
  .aca-review-comparison-heading { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px; }
  .aca-review-comparison-heading h3, .aca-review-suggestion h3, .aca-review-history h3 { margin:0; font-size:15px; color:${ACA.blue}; }
  .aca-review-view-switch { display:flex; gap:5px; }
  .aca-review-preview { min-width:0; min-height:110px; max-height:400px; overflow:auto; overflow-wrap:anywhere; padding:14px; border:1px solid ${ACA.line}; border-radius:12px; background:#FAFAF8; color:${ACA.ink}; font-size:14px; line-height:1.6; }
  .aca-review-preview pre { white-space:pre-wrap; overflow-wrap:anywhere; font-size:12px; margin:0; }
  .aca-review-formatted { white-space:pre-wrap; }
  .aca-review-formatted p { margin:0 0 10px; }
  .aca-review-formatted h1,.aca-review-formatted h2,.aca-review-formatted h3,.aca-review-formatted h4 { font-size:16px; line-height:1.4; margin:0 0 8px; }
  .aca-review-formatted ul,.aca-review-formatted ol { margin:5px 0; padding-left:20px; }
  .aca-review-formatted table { border-collapse:collapse; max-width:100%; }
  .aca-review-formatted td,.aca-review-formatted th { border:1px solid ${ACA.line}; padding:5px; }
  .aca-review-inert-link { color:${ACA.blue}; text-decoration:underline; }
  .aca-review-image-placeholder { color:${ACA.textSoft}; font-style:italic; }
  .aca-review-suggestion,.aca-review-editor,.aca-review-history { display:grid; gap:10px; border:1px solid ${ACA.line}; border-radius:13px; padding:14px; }
  .aca-review-suggestion { background:#F2F7FC; border-color:#CCD9F0; }
  .aca-review-suggestion > button { justify-self:start; }
  .aca-review-editor > p,.aca-review-history p { margin:0; font-size:12px; overflow-wrap:anywhere; }
  .aca-review-diff { white-space:pre-wrap; overflow-wrap:anywhere; line-height:1.6; max-height:220px; overflow:auto; }
  .aca-review-diff del { background:#FDE6E5; color:#941E20; }
  .aca-review-diff ins { background:#DFF5E9; color:#17684D; text-decoration:none; }
  .aca-guided-review { display:grid; gap:13px; border:1px solid #c8d6ed; border-radius:12px; background:#f7faff; padding:14px; }
  .aca-guided-review h3 { margin:0; color:${ACA.blue}; font-size:15px; }
  .aca-guided-review .aca-stat-grid-3 > div { background:#fff; border:1px solid ${ACA.line}; padding:10px; border-radius:9px; display:grid; gap:5px; }
  .aca-guided-review .aca-stat-grid-3 strong { font-size:20px; color:${ACA.blue}; }
  .aca-guided-review small { color:#52657b; font-size:11px; }
  .aca-guided-rule { padding:12px; display:grid; gap:8px; border-radius:9px; background:#e9f0fc; overflow-wrap:anywhere; }
  .aca-guided-rule p { margin:0; font-size:12px; }
  .aca-guided-columns { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; }
  .aca-guided-columns > div { display:grid; gap:8px; align-content:start; min-width:0; }
  .aca-guided-passage { background:#fff; border:1px solid ${ACA.line}; border-radius:9px; padding:12px; min-height:80px; white-space:pre-wrap; overflow-wrap:anywhere; line-height:1.55; }
  .aca-guided-passage mark { background:#ffe5a0; color:#34270b; border-radius:3px; padding:1px 2px; }
  .aca-guided-input { width:100%; min-width:0; border:1px solid ${ACA.line}; background:#fff; color:#152b45; border-radius:8px; padding:9px; font:inherit; }
  .aca-guided-progress { height:6px; border-radius:9px; overflow:hidden; background:#d9e3f2; }
  .aca-guided-progress span { height:100%; background:#239e80; display:block; transition:width .15s ease; }
  .aca-guided-notice { background:#fff4d8; border:1px solid #f1d69b; border-radius:8px; padding:10px; color:#785117; }
  .aca-guided-actions { display:flex; gap:8px; align-items:center; flex-wrap:wrap; position:sticky; bottom:0; z-index:2; background:#f7faff; padding:9px 0; border-top:1px solid ${ACA.line}; }
  .aca-guided-ready { background:#e7f6ed; color:#17684d; border:1px solid #b9dfcd; border-radius:9px; padding:12px; }
  .aca-guided-notice small,.aca-guided-ready small {display:block;margin-top:4px;}
  .aca-smart-group {display:grid;gap:10px;padding:14px;background:#fff;border:1px solid ${ACA.line};border-radius:11px;min-width:0;}
  .aca-smart-group.is-expanded {border-color:#7997cc;}
  .aca-smart-badge {font-size:12px;font-weight:700;color:#80540a;background:#fff0d0;padding:5px 10px;border-radius:20px;white-space:nowrap;}
  .aca-smart-badge.is-resolved {color:#17684d;background:#e1f3ea;}
  .aca-smart-detail {display:grid;gap:9px;padding-top:12px;border-top:1px solid ${ACA.line};}
  .aca-smart-filters {display:flex;flex-wrap:wrap;gap:6px;}
  .aca-smart-filters button[aria-pressed=true] {border-color:#315f9e;background:#e8f0fc;color:#153a85;}
  .aca-smart-results {max-height:180px;overflow:auto;display:grid;gap:5px;padding:2px;}
  .aca-smart-result {text-align:left;overflow-wrap:anywhere;white-space:pre-wrap;padding:9px;background:#fff;border:1px solid ${ACA.line};border-radius:7px;color:inherit;font:inherit;cursor:pointer;}
  .aca-smart-result.is-selected {background:#e8f0fc;border-color:#315f9e;}
  .aca-smart-result:disabled {cursor:default;}
  .aca-smart-result mark {background:#ffe5a0;color:#34270b;}
  .aca-smart-confirm {display:grid;gap:9px;border:1px solid #e6c374;background:#fffaf0;border-radius:11px;padding:14px;}
  .aca-smart-confirm label {display:grid;gap:5px;line-height:1.5;}
  .aca-smart-confirm label:has(input[type=checkbox]) {display:flex;align-items:flex-start;}
  .aca-smart-reason {display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:6px;}
  @media(max-width:900px){.aca-guided-columns{grid-template-columns:1fr;}}
  .aca-review-actionbar { border-top:1px solid ${ACA.line}; padding:14px 0 0; display:grid; gap:7px; }
  .aca-review-actionbar .aca-actions { justify-content:flex-end; }
  .aca-review-feedback { background:${ACA.greenSoft}; color:${ACA.success}; padding:12px; border-radius:9px; font-weight:700; font-size:12px; margin-bottom:12px; }
  .aca-review-dialog p { white-space:pre-wrap; overflow-wrap:anywhere; }
  @media(max-width:1180px) { .aca-review-studio { grid-template-columns:1fr; } }
  @media(max-width:720px) { .aca-review-kpis { grid-template-columns:repeat(2,minmax(0,1fr)); } .aca-review-studio .aca-two-column,.aca-review-studio .aca-stat-grid-3 { grid-template-columns:1fr; } .aca-review-studio .aca-review-row > div:last-child { max-width:44%; } }
  .aca-readonly {
    min-height: 120px;
    padding: 13px;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    border: 1px solid ${ACA.line};
    border-radius: 13px;
    background: ${ACA.cream};
    color: ${ACA.ink};
    font-size: 12.5px;
    line-height: 1.6;
  }

  .aca-published-note { display: inline-flex; align-items: center; padding: 8px 11px; border-radius: 999px; background: ${ACA.greenSoft}; color: ${ACA.success}; font-size: 11px; font-weight: 800; }


  /* R4.8A.7: guided overview. Scoped to the homepage; other tabs retain their styles. */
  .aca-home-dashboard { display: grid; gap: 18px; min-width: 0; }
  .aca-home-panel { min-width: 0; padding: 20px; border: 1px solid ${ACA.line}; border-radius: 18px; background: ${ACA.white}; box-shadow: ${ACA.shadow}; }
  .aca-home-section-head { display: flex; align-items: flex-start; gap: 12px; margin-bottom: 17px; min-width: 0; }
  .aca-home-section-head h2 { margin: 0; font-size: 19px; line-height: 1.3; color: ${ACA.blue}; font-weight: 800; }
  .aca-home-section-head p { margin: 4px 0 0; color: ${ACA.textSoft}; font-size: 12px; line-height: 1.5; }
  .aca-home-section-symbol { flex: 0 0 39px; display: grid; place-items: center; width: 39px; height: 39px; border-radius: 12px; background: ${ACA.greenSoft}; color: ${ACA.success}; font-size: 23px; font-weight: 800; }
  .aca-home-symbol-blue { background: ${ACA.blueSoft}; color: ${ACA.blue}; }
  .aca-home-symbol-orange { background: ${ACA.orangeSoft}; color: ${ACA.warning}; }
  .aca-home-steps { display: grid; grid-template-columns: repeat(4, minmax(0,1fr)); gap: 14px; }
  .aca-home-step { min-width: 0; display: flex; flex-direction: column; min-height: 204px; padding: 16px; border: 1px solid ${ACA.line}; border-radius: 15px; background: #FBFAF7; }
  .aca-home-step--green { --step-color: ${ACA.green}; --step-soft: ${ACA.greenSoft}; }
  .aca-home-step--blue { --step-color: ${ACA.blue}; --step-soft: ${ACA.blueSoft}; }
  .aca-home-step--orange { --step-color: ${ACA.orange}; --step-soft: ${ACA.orangeSoft}; }
  .aca-home-step-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 7px; }
  .aca-home-step-number { display: grid; place-items: center; flex: 0 0 33px; width: 33px; height: 33px; background: var(--step-soft); color: var(--step-color); border-radius: 10px; font-size: 12px; font-weight: 900; }
  .aca-home-step-count { font-size: 10px; color: ${ACA.ink}; text-align: right; background: var(--step-soft); padding: 6px 8px; border-radius: 999px; overflow-wrap: anywhere; }
  .aca-home-step h3 { margin: 15px 0 5px; font-size: 16px; color: ${ACA.ink}; }
  .aca-home-step p { margin: 0 0 16px; color: ${ACA.textSoft}; font-size: 12px; line-height: 1.5; }
  .aca-home-step-action { display: block; width: 100%; margin-top: auto; min-height: 39px; padding: 8px 10px; border: 0; border-radius: 9px; background: var(--step-color); color: #fff; font: inherit; font-size: 11px; font-weight: 800; cursor: pointer; }
  .aca-home-step-action:hover { filter: brightness(0.9); }
  .aca-home-dashboard button:focus-visible, .aca-home-dashboard select:focus-visible { outline: 3px solid ${ACA.orange}; outline-offset: 3px; }
  .aca-home-footnote { margin: 13px 0 0; color: ${ACA.textSoft}; font-size: 10.5px; }
  .aca-home-body { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: 18px; align-items: start; }
  .aca-home-side { display: grid; gap: 18px; min-width: 0; }
  .aca-home-heading-flex { min-width: 0; flex: 1; }
  .aca-home-feed-head { align-items: center; }
  .aca-home-filter { min-width: 135px; max-width: 170px; padding: 9px; border: 1px solid ${ACA.line}; border-radius: 10px; color: ${ACA.ink}; font: inherit; font-size: 11px; background: #fff; }
  .aca-home-activity-list { display: grid; }
  .aca-home-activity { display: flex; align-items: center; gap: 12px; width: 100%; padding: 12px 3px; border: 0; border-bottom: 1px solid ${ACA.line}; text-align: left; background: transparent; color: ${ACA.ink}; font: inherit; cursor: pointer; }
  .aca-home-activity:hover, .aca-home-attention-list button:hover { background: ${ACA.blueSoft}; }
  .aca-home-activity-icon { display: grid; flex: 0 0 35px; place-items: center; width: 35px; height: 35px; border-radius: 10px; color: ${ACA.blue}; background: ${ACA.blueSoft}; font-size: 18px; }
  .aca-home-activity-icon--theme { color: #7555A5; background: #F2ECFC; }
  .aca-home-activity-icon--review { color: ${ACA.warning}; background: ${ACA.orangeSoft}; }
  .aca-home-activity-info { flex: 1; min-width: 0; display: grid; gap: 4px; }
  .aca-home-activity-info strong { overflow-wrap: anywhere; font-size: 12px; line-height: 1.35; }
  .aca-home-activity-info small { overflow-wrap: anywhere; font-size: 10.5px; color: ${ACA.textSoft}; }
  .aca-home-activity-status { flex: 0 0 auto; }
  .aca-home-chevron { color: ${ACA.blue}; font-size: 22px; }
  .aca-home-empty { padding: 25px 10px; color: ${ACA.textSoft}; font-size: 12px; }
  .aca-home-text-link { border: 0; background: transparent; padding: 14px 0 0; color: ${ACA.blue}; font: inherit; font-weight: 800; font-size: 11px; cursor: pointer; text-align: left; }
  .aca-home-metrics { display: grid; grid-template-columns: repeat(4, minmax(0,1fr)); gap: 8px; }
  .aca-home-metrics > div, .aca-home-usage-metrics > div { min-width: 0; border-radius: 11px; padding: 12px; background: ${ACA.cream}; }
  .aca-home-metrics small, .aca-home-usage-metrics small { display: block; font-size: 10px; line-height: 1.45; color: ${ACA.textSoft}; }
  .aca-home-metrics strong { display: block; margin-top: 6px; color: ${ACA.blue}; font-size: 23px; font-weight: 800; }
  .aca-home-metrics > div:nth-child(2) strong { color: ${ACA.success}; }
  .aca-home-metrics > div:nth-child(4) strong { color: ${ACA.warning}; }
  .aca-home-usage-heading { margin: 18px 0 8px; font-size: 12px; font-weight: 800; color: ${ACA.ink}; }
  .aca-home-usage-metrics { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 8px; }
  .aca-home-usage-metrics strong { display: block; margin-top: 5px; color: ${ACA.ink}; font-size: 14px; overflow-wrap: anywhere; }
  .aca-home-inline-note { margin: 10px 0 0; font-size: 11px; color: ${ACA.textSoft}; line-height: 1.5; }
  .aca-home-warning { color: ${ACA.warning}; }
  .aca-home-attention-list { display: grid; }
  .aca-home-attention-list button { display: flex; width: 100%; align-items: center; gap: 10px; text-align: left; padding: 11px 2px; border: 0; border-bottom: 1px solid ${ACA.line}; background: transparent; color: ${ACA.ink}; cursor: pointer; font: inherit; }
  .aca-home-attention-list button > span:nth-child(2) { flex: 1; min-width: 0; display: grid; gap: 4px; }
  .aca-home-attention-list strong { font-size: 11px; overflow-wrap: anywhere; }
  .aca-home-attention-list small { font-size: 10px; color: ${ACA.textSoft}; }
  .aca-home-alert-dot { display: grid; place-items: center; flex: 0 0 27px; height: 27px; border-radius: 9px; color: ${ACA.danger}; background: #FEF0EF; font-size: 14px; font-weight: 900; }
  .aca-home-alert-dot--info { color: ${ACA.blue}; background: ${ACA.blueSoft}; }
  @media(max-width: 1220px) { .aca-home-steps { grid-template-columns: repeat(2,minmax(0,1fr)); } .aca-home-body { grid-template-columns: 1fr; } }
  @media(max-width: 700px) { .aca-home-steps { grid-template-columns: 1fr; } .aca-home-metrics { grid-template-columns: repeat(2,minmax(0,1fr)); } .aca-home-feed-head { flex-wrap: wrap; } .aca-home-filter { width: 100%; max-width: none; } .aca-home-usage-metrics { grid-template-columns: 1fr; } .aca-home-activity-status { max-width: 32%; } }

  .aca-quick-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
  .aca-quick-action {
    min-height: 118px;
    padding: 14px;
    text-align: left;
    border: 1px solid ${ACA.line};
    border-top: 4px solid ${ACA.blue};
    border-radius: 14px;
    background: ${ACA.cream};
    color: ${ACA.ink};
    font-family: inherit;
    cursor: pointer;
  }
  .aca-quick-action strong { display: block; font-size: 13px; margin-bottom: 7px; }
  .aca-quick-action span { color: ${ACA.textSoft}; font-size: 11px; line-height: 1.5; }

  .aca-overview-job-list { display: grid; gap: 8px; }
  .aca-overview-job {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    width: 100%;
    padding: 11px 0;
    text-align: left;
    border: 0;
    border-bottom: 1px solid ${ACA.line};
    background: transparent;
    color: ${ACA.ink};
    font-family: inherit;
    cursor: pointer;
  }
  .aca-overview-job:last-child { border-bottom: 0; }

  .aca-language-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9px; }
  .aca-language-card { padding: 12px; border: 1px solid ${ACA.line}; border-radius: 13px; background: ${ACA.cream}; }
  .aca-pill { display: inline-flex; margin-right: 5px; padding: 4px 7px; border-radius: 999px; font-size: 9.5px; font-weight: 800; }

  .aca-empty { padding: 25px 16px; text-align: center; border: 1px dashed ${ACA.line}; border-radius: 14px; background: ${ACA.cream}; }
  .aca-empty strong { display: block; color: ${ACA.ink}; font-size: 13px; }
  .aca-empty p { margin: 5px auto 0; max-width: 520px; color: ${ACA.textSoft}; font-size: 11.5px; line-height: 1.55; }

  .aca-debug-toggle-wrap { display: flex; justify-content: flex-end; margin-top: 14px; }
  .aca-debug-toggle { border: 0; background: transparent; color: ${ACA.textSoft}; font-family: inherit; font-size: 10px; cursor: pointer; text-decoration: underline; }
  .aca-debug-panel { margin-top: 8px; padding: 14px; border-radius: 16px; background: ${ACA.white}; border: 1px solid ${ACA.line}; }

  @media (max-width: 1180px) {
    .aca-header { grid-template-columns: 1fr; }
    .aca-header-stats { grid-template-columns: repeat(4, 1fr); }
    .aca-layout-jobs, .aca-layout-review, .aca-layout-glossary, .aca-overview-grid { grid-template-columns: 1fr; }
    .aca-layout-two { grid-template-columns: 1fr; }
  }

  @media (max-width: 760px) {
    .aca-app-shell { padding: 10px 10px 24px; }
    .aca-header { padding: 16px; }
    .aca-brand-block { align-items: flex-start; gap: 12px; }
    .aca-logo-wrap { padding: 6px 9px; }
    .aca-logo { width: 120px; }
    .aca-subtitle { display: none; }
    .aca-header-tools { justify-content: flex-start; }
    .aca-header-stats { grid-template-columns: repeat(2, 1fr); flex: 1 1 250px; }
    .aca-tab-label { display: none; }
    .aca-tab-short { display: inline; }
    .aca-form-grid-3, .aca-form-grid-2, .aca-two-column, .aca-stat-grid-4, .aca-stat-grid-3, .aca-quick-grid { grid-template-columns: 1fr; }
    .aca-filter-row { grid-template-columns: 1fr; }
    .aca-language-grid { grid-template-columns: 1fr; }
  }
`;

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
