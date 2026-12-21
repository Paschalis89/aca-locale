import { useEffect, useRef, useState } from "react";
import { useLoaderData } from "react-router";
import {
  adminDestination,
  resourceIdentity,
  type Destination,
} from "./resource-destinations";
import { reviewFieldTitle } from "./review-studio";

type Read = (
  url: string,
  options?: RequestInit,
  debug?: boolean,
) => Promise<any>;
type Shared = { it: boolean; read: Read };
type Category = "available" | "uri" | "assigned" | "translated" | "empty";
type Report = {
  counts: Record<Category, number>;
  textTotal: number;
  translatedText: number;
  group: Category | "all";
  type: string;
  locale: string;
  product: string | null;
  page: number;
  pages: number;
  fields: Array<{
    id: string;
    key: string;
    category: Category;
    title: string | null;
    gid: string;
    status: string;
  }>;
};

export function ResourceLinks({
  gid,
  themeId,
  locale,
  it,
  read,
}: Shared & { gid?: string; themeId?: string | null; locale: string }) {
  const { shop } = useLoaderData<{ shop: string }>();
  const id = themeId ? "gid://shopify/OnlineStoreTheme/" + themeId : gid;
  const admin = adminDestination(shop, id);
  const theme = resourceIdentity(id)?.theme;
  const [results, setResults] = useState<{
    key: string;
    links?: Destination[];
    error?: boolean;
  } | null>(null);
  const key = JSON.stringify([shop, id, locale]);
  const current = results?.key === key ? results : null;
  const sequence = useRef(0);
  if (!id || !admin)
    return (
      <small>{it ? "Collegamento non disponibile" : "Link unavailable"}</small>
    );
  async function load() {
    const seq = ++sequence.current;
    setResults({ key });
    try {
      const data = await read(
        "/api/shopify/resource-links?" +
          new URLSearchParams({ gid: id!, locale }),
        {},
        false,
      );
      if (!Array.isArray(data.links)) throw new Error();
      if (seq === sequence.current) setResults({ key, links: data.links });
    } catch {
      if (seq === sequence.current) setResults({ key, error: true });
    }
  }
  return (
    <div
      className="aca-resource-links"
      onClick={(event) => event.stopPropagation()}
    >
      <a
        className="aca-btn"
        href={admin}
        target="_blank"
        rel="noopener noreferrer"
      >
        {theme
          ? it
            ? "Apri editor tema"
            : "Open theme editor"
          : it
            ? "Apri in Shopify"
            : "Open in Shopify"}{" "}
        ↗
      </a>
      {!theme &&
        (current?.links ? (
          <>
            {current.links.map((link) => (
              <a
                key={link.url}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="aca-btn"
                title={link.url}
              >
                {it ? "Anteprima" : "Preview"} {link.locale.toUpperCase()}
                {current.links!.filter((l) => l.locale === link.locale).length >
                1
                  ? " · " + link.url.split("/").slice(2, 4).join("/")
                  : ""}{" "}
                ↗
              </a>
            ))}
            <small>
              {current.links.some((link) => link.locale === locale)
                ? it
                  ? "Sito pubblico · Le bozze restano in ACA. La visibilità dipende dal mercato."
                  : "Public store · Drafts stay in ACA. Visibility depends on the market."
                : it
                  ? "Anteprima pubblica non disponibile per la lingua selezionata."
                  : "No public preview for the selected language."}
            </small>
          </>
        ) : (
          <button
            className="aca-btn"
            type="button"
            disabled={!!current && !current.error}
            onClick={load}
          >
            {current?.error
              ? it
                ? "Riprova anteprima"
                : "Retry preview"
              : current
                ? "…"
                : it
                  ? "Anteprima negozio"
                  : "Store preview"}
          </button>
        ))}
    </div>
  );
}

export function useAvailability(scope: string | null, read: Read) {
  const [revision, setRevision] = useState(0);
  const [filter, setFilter] = useState({ scope, group: "all", page: 1 });
  const { group, page } =
    filter.scope === scope ? filter : { group: "all", page: 1 };
  const key = JSON.stringify([scope, revision, group, page]);
  const [state, setState] = useState<{
    key: string;
    report?: Report;
    error?: boolean;
  } | null>(null);
  const reader = useRef(read);
  useEffect(() => {
    reader.current = read;
  });
  useEffect(() => {
    setState(null);
    if (!scope) return;
    const controller = new AbortController();
    const params = new URLSearchParams(scope);
    params.set("page", String(page));
    params.set("group", group);
    const timer = setTimeout(() => {
      void reader
        .current(
          "/api/backend/translation-availability?" + params,
          { signal: controller.signal },
          false,
        )
        .then((result: Report) => {
          if (controller.signal.aborted) return;
          if (
            !result.counts ||
            result.locale !== params.get("locale") ||
            result.type !== params.get("type") ||
            result.product !== params.get("product") ||
            result.group !== group ||
            !Array.isArray(result.fields)
          )
            throw new Error();
          setState({ key, report: result });
        })
        .catch(() => {
          if (!controller.signal.aborted) setState({ key, error: true });
        });
    }, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [scope, key, group, page]);
  return {
    report: state?.key === key ? state.report : undefined,
    error: state?.key === key && state.error,
    refresh: () => setRevision((n) => n + 1),
    choose: (group: string, page = 1) => setFilter({ scope, group, page }),
  };
}

export function Availability({
  state,
  it,
  read,
  prepare,
  limit,
}: Shared & {
  state: ReturnType<typeof useAvailability>;
  prepare?: () => void;
  limit?: number;
}) {
  const { report: r, error, refresh, choose } = state;
  if (!r)
    return (
      <div role="status" className="aca-availability">
        {error ? (
          <>
            {it
              ? "Disponibilità non verificata. Controlla la lingua e aggiorna."
              : "Availability unknown. Check the language and refresh."}
            <button type="button" className="aca-btn" onClick={refresh}>
              {it ? "Riprova" : "Retry"}
            </button>
          </>
        ) : it ? (
          "Controllo dei campi in corso…"
        ) : (
          "Checking fields…"
        )}
      </div>
    );
  const labels = it
    ? {
        available: "Disponibili",
        assigned: "Già assegnati",
        uri: "URL esclusi",
        empty: "Sorgente vuota",
        translated: "Tradotti",
      }
    : {
        available: "Available",
        assigned: "Already assigned",
        uri: "Excluded URLs",
        empty: "Empty source",
        translated: "Translated",
      };
  const reasons = it
    ? {
        available: "Pronto per la traduzione",
        assigned: "Già presente in un lavoro per lo stesso testo",
        uri: "Indirizzo web escluso dalla traduzione",
        empty: "Nessun testo sorgente",
        translated: "Tradotto",
      }
    : {
        available: "Ready for translation",
        assigned: "Already in a job for the same text",
        uri: "URL excluded from translation",
        empty: "Empty source",
        translated: "Translated",
      };
  const c = r.counts;
  const pending = c.available + c.uri + c.assigned;
  return (
    <section
      className="aca-availability"
      aria-label={it ? "Disponibilità per i lavori" : "Job availability"}
    >
      <div className="aca-availability-head">
        <strong role="status">
          {c.available}{" "}
          {it
            ? c.available === 1
              ? "campo disponibile"
              : "campi disponibili"
            : "available fields"}
          {c.uri > 0
            ? " · " +
              c.uri +
              " " +
              (it
                ? c.uri === 1
                  ? "URL escluso"
                  : "URL esclusi"
                : "excluded URLs")
            : ""}
        </strong>
        <button type="button" className="aca-btn" onClick={refresh}>
          {it ? "Aggiorna disponibilità" : "Refresh availability"}
        </button>
      </div>
      {r.product && (
        <span>
          {it ? "Solo prodotto" : "Only product"} #{r.product.split("/").pop()}
        </span>
      )}
      {r.textTotal > 0 ? (
        <div>
          {it ? "Copertura dei testi" : "Text coverage"}{" "}
          <b>
            {r.translatedText}/{r.textTotal} ·{" "}
            {Math.floor((100 * r.translatedText) / r.textTotal)}%
          </b>
          <progress
            value={r.translatedText}
            max={r.textTotal}
            aria-label={it ? "Testi tradotti" : "Translated texts"}
          />
        </div>
      ) : (
        <span>
          {it
            ? "Nessun testo da valutare nei dati di scansione."
            : "No text to evaluate in the scan data."}
        </span>
      )}
      <div>
        {it ? "Campi mancanti o da aggiornare" : "Missing or outdated fields"} ·{" "}
        <b>{pending}</b>
        {c.uri > 0 && (
          <div>
            {it
              ? "Gli URL non vengono tradotti nei lavori standard. Aumentare il limite non li include."
              : "Standard jobs skip URLs regardless of the item limit."}
          </div>
        )}
        {c.assigned > 0 && (
          <div>
            {it
              ? "I campi già assegnati restano nel lavoro esistente per evitare duplicati."
              : "Assigned fields stay in their existing jobs to avoid duplicates."}
          </div>
        )}
        {c.available > 0 &&
          limit !== undefined &&
          Number.isInteger(limit) &&
          limit > 0 &&
          limit <= 500 && (
            <div>
              {it ? "Nel prossimo lavoro" : "Next job"} ·{" "}
              <b>
                {Math.min(limit, c.available)} / {c.available}
              </b>
            </div>
          )}
      </div>
      <div className="aca-resource-links">
        {(Object.keys(labels) as Category[]).map((k) => (
          <button
            type="button"
            className="aca-btn"
            key={k}
            aria-pressed={r.group === k}
            disabled={!c[k] && r.group !== k}
            onClick={() => choose(r.group === k ? "all" : k)}
          >
            {labels[k]} · {c[k]}
          </button>
        ))}
      </div>
      {r.group !== "all" && (
        <button type="button" className="aca-btn" onClick={() => choose("all")}>
          {it
            ? "Mostra tutti i mancanti e da aggiornare"
            : "Show all missing and outdated"}
        </button>
      )}
      {r.fields.length > 0 && (
        <div className="aca-availability-list" key={r.group + r.page}>
          {r.fields.map((f) => (
            <div key={f.id}>
              <div>
                <b>{f.title || "#" + f.gid.split("/").pop()}</b>
                <br />
                {f.key === "handle"
                  ? "URL"
                  : reviewFieldTitle(f.key, it ? "it" : "en")}{" "}
                · {reasons[f.category]}
                {f.status === "OUTDATED"
                  ? it
                    ? " · Da aggiornare"
                    : " · Outdated"
                  : ""}
              </div>
              <ResourceLinks
                gid={f.gid}
                it={it}
                locale={r.locale}
                read={read}
              />
            </div>
          ))}
        </div>
      )}
      {r.pages > 1 && (
        <div className="aca-resource-links">
          <button
            type="button"
            className="aca-btn"
            disabled={r.page <= 1}
            onClick={() => choose(r.group, r.page - 1)}
          >
            {it ? "Precedente" : "Previous"}
          </button>
          {r.page} / {r.pages}
          <button
            type="button"
            className="aca-btn"
            disabled={r.page >= r.pages}
            onClick={() => choose(r.group, r.page + 1)}
          >
            {it ? "Successiva" : "Next"}
          </button>
        </div>
      )}
      {prepare && c.available > 0 && (
        <button
          type="button"
          className="aca-btn aca-btn-primary"
          onClick={prepare}
        >
          {it ? "Prepara lavoro" : "Prepare job"} →
        </button>
      )}
    </section>
  );
}
