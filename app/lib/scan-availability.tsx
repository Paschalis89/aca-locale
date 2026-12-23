import { ScanLoading } from "./scan-loading";
import { useEffect, useId, useRef, useState } from "react";
import { useLoaderData } from "react-router";
import {
  adminDestination,
  resourceIdentity,
  groupStorePreviews,
  previewLanguageName,
  previewUnavailableMessage,
  type Destination,
} from "./resource-destinations";
import { reviewFieldTitle } from "./review-studio";

type Read = (
  url: string,
  options?: RequestInit,
  debug?: boolean,
) => Promise<any>;
type Shared = { it: boolean; read: Read };
type Category = "available" | "uri" | "assigned" | "translated" | "empty" | "excluded";
type Stage = "processing" | "review" | "approved";
type Group = Category | Stage | "resources" | "all" | "duplicates" | "resource-fields" | "resources-needs-work" | "resources-assigned" | "resources-complete" | "resources-no-text";
type Metrics = Record<Category | Stage | "translatedText" | "publishedByAca" | "textTotal" | "revisionOfTranslated" | "duplicates", number>;
export type ExistingClaim = { id: string; jobId: string; status: string };
export type Report = {
  counts: Record<Exclude<Category,"excluded">, number>&{excluded?:number};
  textTotal: number;
  translatedText: number;
  group: Group;
  type: string;
  source: string;
  locale: string;
  product: string | null;
  resource?: string | null;
  page: number;
  pages: number;
  planner: { metrics: Metrics; resources: { total: number; needsWork: number; assignedOnly: number; complete: number; noText: number } };
  fields: Array<{ id: string; key: string; type: string; category: Category; stage: Stage | null; title: string | null; gid: string;
    status: string; claims: ExistingClaim[]; duplicate: boolean }>;
  resources: Array<Metrics & { gid: string; title: string | null; bucket: "needsWork" | "assignedOnly" | "complete" | "noText" }>;
};

export function ResourceLinks({
  gid,
  themeId,
  locale,
  it,
  read,
  compact = false,
}: Shared & { gid?: string; themeId?: string | null; locale: string; compact?: boolean }) {
  const { shop } = useLoaderData<{ shop: string }>();
  const id = themeId ? "gid://shopify/OnlineStoreTheme/" + themeId : gid;
  const admin = adminDestination(shop, id);
  const theme = resourceIdentity(id)?.theme;
  const [results, setResults] = useState<{
    key: string;
    links?: Destination[];
    reason?: string | null;
    error?: boolean;
  } | null>(null);
  const key = JSON.stringify([shop, id, locale]);
  const current = results?.key === key ? results : null;
  const sequence = useRef(0);
  const panelId = useId();
  const previewButton = useRef<HTMLButtonElement>(null);
  const [previewKey,setPreviewKey] = useState<string|null>(null);
  const previewOpen=previewKey===key;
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
      if (seq === sequence.current) setResults({ key, links: data.links, reason: typeof data.reason === "string" ? data.reason : null });
    } catch {
      if (seq === sequence.current) setResults({ key, error: true });
    }
  }
  // Store results and job details keep the two actions in place. Only their disclosure
  // opens below; fresh links still come from the same authenticated read endpoint.
  if(compact&&!theme){
    const groups=groupStorePreviews(current?.links??[],id);
    const loading=!!current&&!current.links&&!current.error;
    const toggle=()=>{
      if(previewOpen){setPreviewKey(null);return;}
      setPreviewKey(key);
      if(!current||current.error)void load();
    };
    return <div className="aca-resource-links aca-sc-resource-links" onClick={event=>event.stopPropagation()}>
      <div className="aca-sc-resource-actions">
        <a className="aca-btn" href={admin} target="_blank" rel="noopener noreferrer">{it?"Apri in Shopify":"Open in Shopify"} ↗</a>
        <button type="button" className="aca-btn" ref={previewButton} aria-expanded={previewOpen} aria-controls={panelId} onClick={toggle}>
          {it?"Anteprima negozio":"Store preview"} <span aria-hidden="true">{previewOpen?"⌃":"⌄"}</span>
        </button>
      </div>
      {previewOpen&&<div id={panelId} className="aca-sc-preview-panel">
        <div className="aca-sc-preview-head"><strong>{it?"Anteprime pubbliche":"Public previews"}</strong>
          <div className="aca-sc-preview-controls"><button type="button" className="aca-btn" disabled={loading} onClick={()=>void load()}>{it?"Aggiorna":"Refresh"}</button>
          <button type="button" className="aca-btn" onClick={()=>{setPreviewKey(null);previewButton.current?.focus()}}>{it?"Chiudi":"Close"} ⌃</button></div></div>
        {current?.error?<p role="alert">{it?"Impossibile caricare le anteprime. Premi Aggiorna per riprovare.":"Could not load previews. Press Refresh to retry."}</p>:
          loading||!current?<ScanLoading it={it} title={it?"Caricamento anteprime…":"Loading previews…"}/>:
          <>
            {groups.length>0&&<div className="aca-sc-preview-groups">{groups.map(group=><div className="aca-sc-preview-language" key={group.locale}>
              <div><b>{previewLanguageName(group.locale,it)}</b><small>{group.locale===locale?(it?"Lingua selezionata":"Selected language"):(it?"Lingua originale":"Original language")}</small></div>
              {group.links.map(link=><a className="aca-sc-preview-link" key={link.url} href={link.url} title={link.url} target="_blank" rel="noopener noreferrer">
                <span>{link.label}</span><span aria-hidden="true">↗</span></a>)}
            </div>)}</div>}
            {!groups.some(group=>group.locale===locale)&&<p role="status" className="aca-sc-preview-unavailable">{previewUnavailableMessage(current.reason,it)}</p>}
            <small>{it?"I diversi indirizzi possono appartenere a mercati differenti. I link mostrano il negozio pubblico, non le bozze ACA.":"Different addresses may belong to different markets. Links open the public store, not ACA drafts."}</small>
          </>}
      </div>}
    </div>;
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
                : previewUnavailableMessage(current.reason,it)}
            </small>
            <button type="button" className="aca-btn" onClick={()=>void load()}>{it?"Aggiorna anteprima":"Refresh preview"}</button>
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

export function useAvailability(scope: string | null, read: Read, defaultGroup: Group = "resources") {
  const [revision, setRevision] = useState(0);
  const [filter, setFilter] = useState({ scope, group: defaultGroup as string, page: 1 });
  const { group, page } =
    filter.scope === scope ? filter : { group: defaultGroup, page: 1 };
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
            !result.counts || !result.planner?.metrics || !result.planner?.resources ||
            !Array.isArray(result.resources) ||
            result.locale !== params.get("locale") ||
            result.type !== params.get("type") ||
            result.product !== params.get("product") ||
            (result.resource ?? null) !== params.get("resource") ||
            result.source === result.locale ||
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
  state, it, read, prepare, openClaim,
}: Shared & {
  state: ReturnType<typeof useAvailability>;
  prepare?: () => void;
  openClaim: (claim: ExistingClaim) => void;
}) {
  const { report: r, error, refresh, choose } = state;
  if (!r) return <div role="status" className="aca-availability">
    {error ? <>{it ? "Disponibilità non verificata. Controlla la lingua e aggiorna." : "Availability unknown. Check the language and refresh."}
      <button type="button" className="aca-btn" onClick={refresh}>{it ? "Riprova" : "Retry"}</button></>
      : <ScanLoading it={it} title={it?"Controllo dei campi in corso…":"Checking fields…"}/>}
  </div>;
  const c = r.counts, m = r.planner.metrics, totals = r.planner.resources;
  const covered = r.textTotal ? Math.floor(100 * r.translatedText / r.textTotal) : 0;
  const bucketLabels = it ? { needsWork:"Da tradurre", assignedOnly:"Lavori già presenti", complete:"Completo", noText:"Nessun testo" }
    : { needsWork:"Needs translation", assignedOnly:"Existing jobs", complete:"Complete", noText:"No text" };
  const labels = it ? { available:"Nuovi", assigned:"Già assegnati (mancanti)", uri:"URL esclusi", translated:"Tradotti (tutti)", empty:"Sorgente vuota",
    processing:"In elaborazione", review:"Da revisionare", approved:"Approvati", duplicates:"Duplicati attivi", resources:"Per contenuto", all:"Mancanti / da aggiornare" }
    : { available:"New", assigned:"Assigned (missing)", uri:"Excluded URLs", translated:"Translated (all)", empty:"Empty source",
      processing:"Processing", review:"To review", approved:"Approved", duplicates:"Active duplicates", resources:"By content", all:"Missing / outdated" };
  const reasons = it ? { available:"Pronto per la traduzione", assigned:"Proposta già esistente", uri:"URL escluso", empty:"Nessun testo sorgente", translated:"Traduzione registrata",excluded:"Campo tecnico o non supportato" }
    : { available:"Ready for translation", assigned:"Existing proposal", uri:"URL excluded", empty:"No source text", translated:"Recorded translation",excluded:"Technical or unsupported field" };
  const tabs: { key: keyof typeof labels; count: number }[] = [
    {key:"resources",count:totals.total}, {key:"available",count:c.available}, {key:"assigned",count:c.assigned},
    {key:"processing",count:m.processing}, {key:"review",count:m.review}, {key:"approved",count:m.approved},
    {key:"translated",count:c.translated}, {key:"uri",count:c.uri}, {key:"empty",count:c.empty},
    ...(m.duplicates ? [{key:"duplicates" as const,count:m.duplicates}] : []),
  ];
  return <section className="aca-availability" aria-label={it ? "Disponibilità per i lavori" : "Job availability"}>
    <div className="aca-availability-head">
      <strong role="status">{c.available} {it ? "nuovi campi da tradurre" : "new fields to translate"}</strong>
      <button type="button" className="aca-btn" onClick={refresh}>{it?"Aggiorna disponibilità":"Refresh availability"}</button>
    </div>
    <div className="aca-muted-small">{r.source.toUpperCase()} → {r.locale.toUpperCase()} · {it?"Dati di scansione registrati + stato attuale dei lavori":"Recorded scan data + current work status"}
      {r.product ? " · #" + r.product.split("/").pop() : ""}</div>
    <div className="aca-planner-kpis">
      {([[it?"Contenuti censiti":"Scanned content records",totals.total],
         [it?"Con nuovi campi":"With new fields",totals.needsWork],
         [it?"Solo lavori esistenti":"Existing work only",totals.assignedOnly],
         [it?"Completi":"Complete",totals.complete],
         [it?"Senza testi":"No text",totals.noText]] as const).map(([label,value]) => <div key={label}><small>{label}</small><b>{value}</b></div>)}
    </div>
    {r.textTotal > 0 ? <div>
      {it?"Copertura dei testi":"Text coverage"} <b>{r.translatedText}/{r.textTotal} · {covered}%</b>
      <div className="aca-planner-track" role="img" aria-label={`${r.translatedText} / ${r.textTotal}`}>
        <span style={{width:`${100*r.translatedText/r.textTotal}%`,background:"#188565"}}/>
        <span style={{width:`${100*c.assigned/r.textTotal}%`,background:"#d9a14b"}}/>
        <span style={{width:`${100*c.available/r.textTotal}%`,background:"#214eae"}}/>
      </div>
      <div className="aca-planner-legend"><span>{it?"Tradotti":"Translated"} <b>{r.translatedText}</b></span><span>{it?"Già assegnati":"Assigned"} <b>{c.assigned}</b></span><span>{it?"Nuovi":"New"} <b>{c.available}</b></span></div>
    </div> : <span>{it?"Nessun testo traducibile nei dati di scansione.":"No translatable text in scan data."}</span>}
    <div className="aca-planner-message" data-ready={c.available===0}>
      <strong>{c.available ? (it ? `${c.available} campi pronti per un nuovo lavoro` : `${c.available} fields ready for new work`)
        : c.assigned || m.revisionOfTranslated ? (it?"Nessun nuovo lavoro necessario: apri le proposte esistenti.":"No new work needed: open existing proposals.")
        : !r.textTotal ? (it?"Nessun testo da tradurre nei dati disponibili.":"No text to translate in available data.")
        : (it?"Tutti i campi testuali sono tradotti.":"All text fields are translated.")}</strong>
      <small>{it?`Testi mancanti: ${c.available+c.assigned}. URL mancanti esclusi: ${c.uri}. Sorgenti vuote: ${c.empty}.`:
        `Missing/outdated texts: ${c.available+c.assigned}. Missing excluded URLs: ${c.uri}. Empty sources: ${c.empty}.`}</small>
      {!!c.excluded&&<small>{c.excluded} {it?"campi tecnici o non supportati esclusi":"technical or unsupported fields excluded"}</small>}
      {m.revisionOfTranslated > 0 && <small>{it?`${m.revisionOfTranslated} testi già tradotti hanno una nuova proposta aperta (non inclusi nei mancanti).`:
        `${m.revisionOfTranslated} translated texts have an open revision (not included in missing fields).`}</small>}
      {m.duplicates > 0 && <small role="alert">{it?`Attenzione: ${m.duplicates} campi hanno più proposte attive per la stessa sorgente. Nessun nuovo duplicato ammesso; apri Duplicati attivi per verificare.`:
        `${m.duplicates} fields have multiple active proposals for the same source. New duplicates are blocked; inspect Active duplicates.`}</small>}
    </div>
    <div className="aca-resource-links">
      {tabs.map(({key,count})=><button type="button" className="aca-btn" key={key} aria-pressed={r.group===key}
        disabled={!count && r.group!==key && key!=="resources"} onClick={()=>choose(key)}>{labels[key]} · {count}</button>)}
    </div>
    {r.group==="resources" && r.resources.length>0 && <div className="aca-availability-list aca-planner-resources" key={r.group+r.page}>
      {r.resources.map(resource=><div key={resource.gid}>
        <div className="aca-planner-row-main"><b>{resource.title || "#"+resource.gid.split("/").pop()}</b>
          <span className="aca-planner-bucket" data-bucket={resource.bucket}>{bucketLabels[resource.bucket]}</span>
          <div className="aca-planner-row-metrics">
            <span>{it?"Tradotti":"Translated"} <b>{resource.translatedText}/{resource.textTotal}</b></span>
            <span>{it?"Nuovi":"New"} <b>{resource.available}</b></span>
            <span>{it?"In elaborazione":"Processing"} <b>{resource.processing}</b></span>
            <span>{it?"Da revisionare":"Review"} <b>{resource.review}</b></span>
            <span>{it?"Approvati":"Approved"} <b>{resource.approved}</b></span>
            <span>{it?"Pubblicazioni ACA*":"ACA publications*"} <b>{resource.publishedByAca}</b></span>
            <span>{it?"URL esclusi":"Excluded URLs"} <b>{resource.uri}</b></span>
            {resource.empty>0 && <span>{it?"Vuoti":"Empty"} <b>{resource.empty}</b></span>}
          </div>
        </div>
        <ResourceLinks gid={resource.gid} it={it} locale={r.locale} read={read}/>
      </div>)}
    </div>}
    {r.group==="resources" && r.resources.length>0 && <small>{it?"* Campi tradotti con una pubblicazione ACA registrata per la stessa sorgente. Non è una verifica live di Shopify. I contenuti conteggiati hanno almeno un campo censito. Le revisioni dei testi già tradotti si sovrappongono alla copertura. Per campo si conta lo stato più avanzato.":"* Translated fields with an ACA publication recorded for the same source. Not a live Shopify check. Counted resources have at least one scanned field. Revisions of translated texts overlap coverage. Each field is counted by its most advanced active status."}</small>}
    {r.group!=="resources" && r.fields.length>0 && <div className="aca-availability-list" key={r.group+r.page}>
      {r.fields.map(f=><div key={f.id}>
        <div className="aca-planner-row-main"><b>{f.title||"#"+f.gid.split("/").pop()}</b>
          <div>{f.key==="handle"?"URL":reviewFieldTitle(f.key,it?"it":"en")} · {reasons[f.category]}{f.status==="OUTDATED"?(it?" · Da aggiornare":" · Outdated"):""}</div>
          {f.claims.length>0 && <div className="aca-resource-links">{f.claims.map((claim,index)=><button type="button" className="aca-btn" key={claim.id} onClick={()=>openClaim(claim)}>
            {claim.status==="APPROVED"?(it?"Apri approvazione":"Open approval"):
              ["VALIDATED","NEEDS_REVIEW"].includes(claim.status)?(it?"Apri revisione":"Open review"):(it?"Apri lavoro":"Open job")}
            {f.claims.length>1?` #${index+1}`:""} →
          </button>)}</div>}
        </div>
        <ResourceLinks gid={f.gid} it={it} locale={r.locale} read={read}/>
      </div>)}
    </div>}
    {r.pages>1 && <div className="aca-resource-links">
      <button type="button" className="aca-btn" disabled={r.page<=1} onClick={()=>choose(r.group,r.page-1)}>{it?"Precedente":"Previous"}</button>
      {r.page} / {r.pages}
      <button type="button" className="aca-btn" disabled={r.page>=r.pages} onClick={()=>choose(r.group,r.page+1)}>{it?"Successiva":"Next"}</button>
    </div>}
    {prepare && c.available>0 && <button type="button" className="aca-btn aca-btn-primary" onClick={prepare}>{it?"Prepara nuovo lavoro":"Prepare new job"} · {c.available} →</button>}
    {c.available===0 && (c.assigned>0 || m.revisionOfTranslated>0) && r.group!== (c.assigned?"assigned":m.review?"review":m.approved?"approved":"processing") &&
      <button type="button" className="aca-btn aca-btn-primary" onClick={()=>choose(c.assigned?"assigned":m.review?"review":m.approved?"approved":"processing")}>{it?"Vedi proposte esistenti":"View existing proposals"} →</button>}
  </section>;
}
