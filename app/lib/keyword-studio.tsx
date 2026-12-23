import { ScanLoading } from "./scan-loading";
import "./keyword-studio.css";

export type KeywordRow = { term: string; occurrences: number; fields: number; reason?: string };
export type KeywordReport = {
  sourceLocale: string;
  storeFields: number;
  totalStoreFields: number;
  themeFields: number;
  themeDrafts: number;
  observedAt: string;
  candidates: KeywordRow[];
  recommendations?: KeywordRow[];
  provider?: string | null;
  model?: string | null;
  usageRecorded?: boolean;
  validResponse?: boolean;
  estimatedCostUsd?: number | null;
};

type Props = {
  it: boolean;
  report: KeywordReport | null;
  pending: "local" | "ai" | null;
  disabled: boolean;
  error: string | null;
  search: string;
  page: number;
  recommendationsOnly: boolean;
  glossaryTerms: readonly string[] | null;
  onAnalyze: () => void;
  onSuggest: () => void;
  onSearch: (value: string) => void;
  onFilter: (only: boolean) => void;
  onPage: (page: number) => void;
  onCreate: (row: KeywordRow) => void;
  formatDate: (value: string) => string;
  formatCost: (value: number) => string;
};

const normalize = (value: string) => value.normalize("NFC").trim().toLocaleLowerCase();
const pageSize = 12;

export function KeywordStudio({
  it, report, pending, disabled, error, search, page, recommendationsOnly,
  glossaryTerms, onAnalyze, onSuggest, onSearch, onFilter, onPage, onCreate, formatDate, formatCost,
}: Props) {
  const t = (italian: string, english: string) => it ? italian : english;
  const number = (value: number) => value.toLocaleString(it ? "it-IT" : "en-GB");
  const recommendations = report?.recommendations ?? [];
  const recommended = new Map(recommendations.map(row => [normalize(row.term), row]));
  const glossarySet = new Set((glossaryTerms ?? []).map(normalize));
  const hasRecommendations = report?.recommendations !== undefined;
  const rows = (recommendationsOnly && hasRecommendations ? recommendations : report?.candidates ?? [])
    .filter(row => normalize(row.term).includes(normalize(search)));
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const currentPage = Math.max(1, Math.min(page, totalPages));
  const pageRows = rows.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const locked = disabled || pending !== null;
  const metrics = report ? [
    { label: t("Campi negozio", "Store fields"), value: number(report.storeFields), detail: t("Su ", "Of ") + number(report.totalStoreFields) + t(" campi disponibili", " available fields") },
    { label: t("Campi tema", "Theme fields"), value: number(report.themeFields), detail: number(report.themeDrafts) + t(" bozze analizzate", " drafts analyzed") },
    { label: t("Keyword rilevate", "Keywords found"), value: number(report.candidates.length), detail: t("Termini e frasi ricorrenti", "Recurring words and phrases") },
    { label: t("Consigliate dall’IA", "AI recommendations"), value: hasRecommendations && report.validResponse !== false ? number(recommendations.length) : "—", detail: hasRecommendations ? t("Ultima analisi IA", "Latest AI analysis") : t("Analisi facoltativa", "Optional analysis") },
  ] : [];
  return <div className="aca-keyword-studio">
    <section className="aca-card aca-keyword-overview">
      <div className="aca-keyword-heading">
        <div className="aca-card-heading">
          <h2>{t("Ricerca keyword", "Keyword research")}</h2>
          <p>{t("Trova i termini ricorrenti nei contenuti già rilevati da ACA Locale.", "Find recurring terms in content already observed by ACA Locale.")}</p>
        </div>
        <div className="aca-keyword-actions">
          <button type="button" className="aca-btn" disabled={locked} onClick={onAnalyze}>
            {pending === "local" ? t("Analisi locale in corso…", "Analyzing local content…") : t("Analizza contenuti locali", "Analyze local content")}
          </button>
          <button type="button" className="aca-btn aca-btn-primary" disabled={locked || !report?.candidates.length} onClick={onSuggest}>
            {pending === "ai" ? t("Analisi IA in corso…", "AI analysis in progress…") : t("Suggerimenti IA", "AI suggestions")}
          </button>
        </div>
      </div>
      <div className="aca-keyword-notice">
        <strong>{t("Frequenza locale", "Local frequency")}</strong>
        <p>{t("Il conteggio locale è gratuito e misura i testi campionati, non il volume di ricerca Google. I suggerimenti IA sono facoltativi e a consumo.", "Local counting is free and measures sampled content, not Google search volume. AI suggestions are optional and metered.")}</p>
      </div>
      {pending && <ScanLoading it={it}
        title={pending === "ai" ? t("Ricerca suggerimenti IA in corso…", "Generating AI recommendations…") : t("Analisi dei contenuti locali in corso…", "Analyzing local content…")}
        detail={pending === "ai" ? t("Il modello sta valutando le keyword. Attendi il risultato; nessuna regola viene salvata automaticamente.", "The model is assessing the keywords. Wait for the result; no rules are saved automatically.") : t("Conteggio dei termini nei contenuti già campionati, senza chiamate IA.", "Counting terms in already sampled content, without AI calls.")}/>}
      {error && <div className="aca-keyword-notice aca-keyword-warning" role="alert">
        <strong>{t("Analisi non completata", "Analysis not completed")}</strong>
        <p>{error}</p>
        {report && <p>{t("I risultati precedenti restano disponibili.", "Previous results remain available.")}</p>}
      </div>}
      {report ? <>
        <div className="aca-keyword-metrics">
          {metrics.map(metric => <div key={metric.label} className="aca-keyword-stat">
            <span>{metric.label}</span><strong>{metric.value}</strong><small>{metric.detail}</small>
          </div>)}
        </div>
        <div className="aca-keyword-sample">
          <span>{t("Ultimo campione", "Latest sample")}: <strong>{formatDate(report.observedAt)}</strong></span>
          <details>
            <summary>{t("Limiti del campione", "Sample limits")}</summary>
            <p>{t("Massimo 1.000 campi negozio e 500 campi da 100 bozze tema; primi 2.000 caratteri per campo. Il campione non rappresenta l’intero negozio.", "Up to 1,000 store fields and 500 fields from 100 theme drafts; first 2,000 characters per field. The sample is not exhaustive.")}</p>
          </details>
        </div>
        {report.provider && <div className="aca-keyword-ai-meta">
          <div className="aca-keyword-ai-model">
            <span className="aca-keyword-pill" data-tone={report.validResponse === false ? "warning" : "blue"}>{report.validResponse === false ? t("Risposta IA non valida", "Invalid AI response") : t("Analisi IA", "AI analysis")}</span>
            <strong>{report.provider}{report.model ? " · " + report.model : ""}</strong>
          </div>
          <div className="aca-keyword-cost">
            <span>{t("Costo stimato", "Estimated cost")}</span>
            <strong>{report.estimatedCostUsd == null ? t("Non reperibile", "Unavailable") : formatCost(report.estimatedCostUsd)}</strong>
          </div>
          {report.usageRecorded === false && <small className="aca-keyword-usage-warning">{t("Consumo non confermato", "Usage not confirmed")}</small>}
        </div>}
      </> : !pending && <div className="aca-keyword-empty">
        <strong>{t("Nessuna analisi effettuata", "No analysis yet")}</strong>
        <p>{t("Avvia il conteggio locale per visualizzare le keyword ricorrenti.", "Run the local count to view recurring keywords.")}</p>
      </div>}
    </section>
    {report && <section className="aca-card aca-keyword-results" aria-busy={pending !== null}>
      <div className="aca-keyword-heading">
        <div className="aca-card-heading">
          <h2>{pending ? t("Risultati precedenti", "Previous results") : t("Risultati keyword", "Keyword results")}</h2>
          <p>{number(rows.length)} {t("risultati nei filtri", "matching results")}</p>
        </div>
        <div className="aca-keyword-filters">
          <input type="search" aria-label={t("Cerca keyword", "Search keywords")} placeholder={t("Cerca keyword…", "Search keywords…")} value={search} onChange={event => onSearch(event.target.value)} />
          <div className="aca-keyword-segments" role="group" aria-label={t("Filtro risultati", "Results filter")}>
            <button type="button" aria-pressed={!recommendationsOnly || !hasRecommendations} onClick={() => onFilter(false)}>{t("Tutte", "All")} ({number(report.candidates.length)})</button>
            {hasRecommendations && <button type="button" aria-pressed={recommendationsOnly} onClick={() => onFilter(true)}>{t("Consigliate dall’IA", "AI recommendations")} ({number(recommendations.length)})</button>}
          </div>
        </div>
      </div>
      {rows.length ? <>
        <div className="aca-keyword-table-wrap" tabIndex={0} role="region" aria-label={t("Tabella keyword", "Keyword table")}>
          <table className="aca-keyword-table">
            <thead><tr>
              <th scope="col">{t("Keyword", "Keyword")}</th>
              <th scope="col">{t("Occorrenze", "Occurrences")}</th>
              <th scope="col">{t("Campi", "Fields")}</th>
              <th scope="col">{t("Glossario", "Glossary")}</th>
            </tr></thead>
            <tbody className="aca-13c5-keyword-list">
              {pageRows.map(row => {
                const recommendation = recommended.get(normalize(row.term));
                const exists = glossarySet.has(normalize(row.term));
                const reason = recommendation?.reason ?? row.reason;
                return <tr className="aca-13c5-keyword-row" key={row.term}>
                  <td><div className="aca-keyword-term"><strong>{row.term}</strong>{recommendation && !recommendationsOnly && <span className="aca-keyword-pill" data-tone="blue">{t("Consigliata IA", "AI recommended")}</span>}</div>
                    {reason && <p className="aca-keyword-reason">{reason}</p>}
                  </td>
                  <td className="aca-keyword-number">{number(row.occurrences)}</td>
                  <td className="aca-keyword-number">{number(row.fields)}</td>
                  <td>{exists ? <span className="aca-keyword-pill" data-tone="green">{t("Nel glossario", "In glossary")}</span> : <button className="aca-btn" type="button" disabled={locked || glossaryTerms === null} onClick={() => onCreate(row)}>{t("Crea regola", "Create rule")}</button>}</td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>
        <div className="aca-keyword-pagination">
          <span>{number((currentPage - 1) * pageSize + 1)}–{number(Math.min(currentPage * pageSize, rows.length))} {t("di", "of")} {number(rows.length)} {t("risultati", "results")}</span>
          <div className="aca-keyword-page-controls">
            <button className="aca-btn" type="button" disabled={currentPage <= 1} onClick={() => onPage(currentPage - 1)}>{t("Precedente", "Previous")}</button>
            <span>{currentPage} / {totalPages}</span>
            <button className="aca-btn" type="button" disabled={currentPage >= totalPages} onClick={() => onPage(currentPage + 1)}>{t("Successiva", "Next")}</button>
          </div>
        </div>
      </> : <div className="aca-keyword-empty">
        <strong>{t("Nessuna keyword in questi risultati", "No matching keywords")}</strong>
        <p>{search ? t("Prova a cambiare il termine di ricerca.", "Try changing the search term.") : t("Seleziona un altro filtro o aggiorna l’analisi locale.", "Choose another filter or refresh the local analysis.")}</p>
      </div>}
    </section>}
  </div>;
}

// Backend rate limits remain authoritative; do not auto-retry a paid call.
export function keywordFailureMessage(error: unknown, it: boolean): string {
  const err = error as { message?: unknown; responseData?: { code?: unknown; message?: unknown } } | undefined;
  const message = [err?.message, err?.responseData?.code, err?.responseData?.message].filter(value => typeof value === "string").join(" ");
  if (message.includes("KEYWORD_AI_RATE_LIMIT")) return it
    ? "Frequenza massima raggiunta: una richiesta IA al minuto e dieci in 24 ore, condivise con le anteprime IA del glossario. Attendi prima di riprovare."
    : "Rate limit reached: one AI request per minute and ten in 24 hours, shared with AI glossary previews. Wait before retrying.";
  if (/configure an ai review provider|ai provider not configured/i.test(message)) return it
    ? "Configura un provider e un modello di revisione IA in Impostazioni."
    : "Configure an AI review provider and model in Settings.";
  if (/keyword ai request failed|keyword intelligence unavailable|HTTP 502|HTTP 504/i.test(message)) return it
    ? "Servizio temporaneamente non disponibile. Non è stato eseguito alcun tentativo automatico."
    : "Service temporarily unavailable. No automatic retry was made.";
  return it ? "Non è stato possibile completare l’analisi. Controlla la connessione o riprova manualmente." : "Could not complete the analysis. Check the connection or retry manually.";
}
