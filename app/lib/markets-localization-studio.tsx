import { useState } from "react";
import type { LocalizationMarketRow, ShopifyLocaleSnapshot, summarizeLocalization } from "./market-localization";
import { displayName, filterLocales, localeCounts, localeStatus, type LocaleFilter } from "./markets-studio-domain";
import "./markets-localization-studio.css";
type Language = "it" | "en";
type Copy = (it: string, en: string) => string;

export function MarketActions({language, loading, syncing, disabled, refresh, sync}: {
  language: Language; loading: boolean; syncing: boolean; disabled: boolean; refresh:()=>void; sync:()=>void;
}) {
  const t: Copy = (it,en)=>language==="it"?it:en;
  return <div className="aca-m13b-actions">
    <button type="button" className="aca-btn" disabled={disabled||loading||syncing} onClick={refresh}>{loading&&!syncing?t("Aggiornamento…","Refreshing…"):t("Aggiorna dati","Refresh data")}</button>
    <button type="button" className="aca-btn aca-btn-primary" disabled={disabled||loading||syncing} onClick={sync}>{syncing?t("Sincronizzazione…","Syncing…"):t("Sincronizza ACA","Sync ACA")}</button>
  </div>;
}
function MarketCard({row,language}: {row:LocalizationMarketRow;language:Language}) {
  const t:Copy=(it,en)=>language==="it"?it:en;
  const status = row.status==="ACTIVE"?t("Attivo","Active"):row.status==="INACTIVE"?t("Non attivo","Inactive"):row.status==="DRAFT"?t("Bozza","Draft"):row.status==="UNKNOWN"?t("Non rilevato","Unknown"):row.status;
  const countries = row.countryCodes.map(code=>displayName(code,language,"region"));
  return <article className="aca-m13b-market-card">
    <div className="aca-m13b-market-head">
      <div><h3>{row.name}</h3><span className="aca-m13b-muted">{row.hasWebPresence?t("Presenza web rilevata","Web presence returned"):t("Nessuna presenza web dedicata restituita","No dedicated web presence returned")}</span></div>
      <span className={`aca-m13b-badge ${row.status==="ACTIVE"?"is-green":""}`}>{status}</span>
    </div>
    <div className="aca-m13b-market-overview">
      <div><span className="aca-m13b-muted">{t("Paesi rilevati","Countries returned")}</span><strong>{countries.length ? `${countries.length}${row.regionsTruncated?"+":""}` : "—"}</strong></div>
      <div><span className="aca-m13b-muted">{t("Lingue presenza web","Web presence languages")}</span><div className="aca-m13b-chips">{row.locales.length?row.locales.map(code=><span className="aca-m13b-chip" key={code}>{code.toUpperCase()}</span>):<span>{t("Non rilevate","Not returned")}</span>}</div></div>
      <div><span className="aca-m13b-muted">{t("Indirizzi web restituiti","Web URLs returned")}</span><strong>{row.rootUrls.length || "—"}</strong></div>
    </div>
    <details className="aca-m13b-details">
      <summary>{t("Dettagli mercato","Market details")}</summary>
      <div className="aca-m13b-detail-body">
        <h4>{t("Paesi e regioni","Countries and regions")}</h4>
        <p>{countries.length?countries.join(", "):t("Paesi non restituiti.","Countries not returned.")}</p>
        {!!row.regionNames.length&&<p className="aca-m13b-muted">{t("Condizioni Shopify","Shopify conditions")}: {row.regionNames.join(", ")}</p>}
        {row.regionsTruncated&&<p className="aca-m13b-notice">{t("Elenco parziale: Shopify segnala altre regioni.","Partial list: Shopify reports additional regions.")}</p>}
        <h4>{t("Lingue della presenza web","Web presence languages")}</h4>
        <div className="aca-m13b-chips">{row.locales.map(code=><span key={code} className={`aca-m13b-badge ${row.publishedLocales.includes(code)?"is-green":row.unpublishedLocales.includes(code)?"is-amber":""}`}>{displayName(code,language,"language")} · {row.publishedLocales.includes(code)?t("Pubblicata","Published"):row.unpublishedLocales.includes(code)?t("Non pubblicata","Unpublished"):t("Stato non rilevato","Unknown status")}</span>)}</div>
        {!row.locales.length&&<p>{t("Nessuna lingua restituita; la disponibilità sul dominio principale non è esclusa.","No languages returned; availability on the primary domain is not ruled out.")}</p>}
        <h4>{t("Indirizzi Shopify","Shopify URLs")}</h4>
        {row.rootUrls.length?<ul className="aca-m13b-urls">{row.rootUrls.map(url=><li key={url}><a href={url} target="_blank" rel="noopener noreferrer">{url} ↗</a></li>)}</ul>:<p>{t("Nessun indirizzo restituito.","No URLs returned.")}</p>}
        <div className="aca-m13b-notice"><strong>{t("Lavori ACA per lingua","ACA jobs by language")}: {row.jobCount} · {row.completedJobCount} {t("completati","completed")}</strong><p>{t("Corrispondenza per lingua, non per mercato. I conteggi possono sovrapporsi e non misurano le traduzioni pubblicate.","Language match only, not market-specific. Counts may overlap and do not measure published translations.")}</p></div>
      </div>
    </details>
  </article>;
}
export function MarketsLocalizationStudio({language,view,snapshot,locales,snapshotAt,syncAt,loading,error,syncing,syncError}:{
  language:Language;view:"markets"|"languages";snapshot:ReturnType<typeof summarizeLocalization>|null;
  locales:ShopifyLocaleSnapshot[]|null;snapshotAt:string|null;syncAt:string|null;
  loading:boolean;error:string|null;syncing:boolean;syncError:string|null;
}) {
  const t:Copy=(it,en)=>language==="it"?it:en;
  const [query,setQuery]=useState("");
  const [filter,setFilter]=useState<LocaleFilter>("all");
  const counts=localeCounts(locales??[]);
  const rows=filterLocales(locales??[],query,filter,language);
  const time=(value:string)=>new Date(value).toLocaleString(language==="it"?"it-IT":"en-GB");
  return <section className="aca-m13b-content" aria-busy={loading||syncing}>
    <div className="aca-m13b-sync">
      <div><strong>{t("Dati Shopify in tempo reale","Live Shopify data")}</strong><p>{t("Aggiorna dati legge Shopify. Sincronizza ACA aggiorna la configurazione interna e riconcilia le sottoscrizioni webhook dei metaoggetti; non modifica mercati, lingue o traduzioni.","Refresh reads Shopify. Sync ACA updates internal configuration and reconciles metaobject webhook subscriptions; it does not change markets, languages or translations.")}</p></div>
      <div className="aca-m13b-timestamps" role="status"><span>{t("Ultima lettura","Last read")}: <strong>{snapshotAt?time(snapshotAt):"—"}</strong></span><span>{t("Ultima sincronizzazione in questa sessione","Last sync in this session")}: <strong>{syncAt?time(syncAt):"—"}</strong></span></div>
    </div>
    {syncError&&<div role="alert" className="aca-m13b-notice is-error">{t("Sincronizzazione non completata. Alcuni passaggi potrebbero essere già stati eseguiti: riprova o consulta la risposta sviluppatore.","Sync not completed. Some steps may already have run: retry or inspect the developer response.")}</div>}
    {error&&<div role="alert" className="aca-m13b-notice is-error">{t("Lettura Shopify non riuscita. Riprova con Aggiorna dati.","Shopify read failed. Try Refresh data again.")}</div>}
    {loading||syncing?<div className="aca-m13b-panel aca-m13b-empty" role="status"><span className="aca-m13b-spinner" aria-hidden="true"/><strong>{syncing?t("Sincronizzazione configurazione…","Syncing configuration…"):t("Lettura mercati e lingue…","Reading markets and languages…")}</strong></div>:snapshot&&locales?<><div className="aca-m13b-metrics">
      {[
        [t("Mercati rilevati","Markets returned"),snapshot.marketCount,""],
        [t("Con presenza web","With web presence"),snapshot.marketsWithWebPresence,""],
        [t("Lingue pubblicate","Published languages"),`${counts.published} / ${locales.length}`,"is-green"],
        [t("Lingue non pubblicate","Unpublished languages"),counts.unpublished,"is-amber"]
      ].map(([label,value,tone])=><div key={label} className={`aca-m13b-metric ${tone}`}><span>{label}</span><strong>{value}</strong></div>)}
    </div>
    {view==="markets"?<div className="aca-market-detail aca-m13b-panel">
      <div className="aca-m13b-heading"><h2>{t("Mercati Shopify","Shopify markets")}</h2><span className="aca-m13b-muted">{snapshot.marketCount} {t("rilevati","returned")}</span></div>
      <div className="aca-m13b-list">{snapshot.rows.map(row=><MarketCard key={row.id} row={row} language={language}/>)}</div>
      {!snapshot.rows.length&&<div className="aca-m13b-empty">{t("Nessun mercato restituito da Shopify.","No markets returned by Shopify.")}</div>}
      <p className="aca-m13b-muted">{t("I mercati senza presenza web dedicata possono usare il dominio principale. I dati dei paesi e i lavori ACA non misurano la copertura delle traduzioni. La lettura corrente restituisce fino a 50 mercati e 10 presenze web per mercato.","Markets without dedicated web presence may use the primary domain. Country data and ACA jobs do not measure translation coverage. The current query returns up to 50 markets and 10 web presences per market.")}</p>
      {snapshot.jobsWithoutVerifiableMarketMapping>0&&<p className="aca-m13b-muted">{t("Lavori senza associazione verificabile alle lingue delle presenze web","Jobs without verifiable web-presence locale mapping")}: {snapshot.jobsWithoutVerifiableMarketMapping}</p>}
    </div>:<div className="aca-market-language-detail aca-m13b-panel">
      <div className="aca-m13b-heading"><h2>{t("Lingue del negozio","Store languages")}</h2><span className="aca-m13b-muted">{locales.length} {t("configurate","configured")}{counts.unknown>0?` · ${counts.unknown} ${t("stato non rilevato","unknown status")}`:""}</span></div>
      <div className="aca-m13b-filters"><label>{t("Cerca lingua","Find language")}<input value={query} onChange={event=>setQuery(event.target.value)} placeholder={t("Nome o codice lingua","Language name or code")}/></label><label>{t("Stato","Status")}<select className="aca-m13b-locale-filter" value={filter} onChange={event=>setFilter(event.target.value as LocaleFilter)}><option value="all">{t("Tutte","All")}</option><option value="published">{t("Pubblicate","Published")}</option><option value="unpublished">{t("Non pubblicate","Unpublished")}</option><option value="unknown">{t("Stato non rilevato","Unknown status")}</option></select></label></div>
      <div className="aca-m13b-table-wrap" role="region" aria-label={t("Lingue Shopify","Shopify languages")} tabIndex={0}><table className="aca-m13b-table"><thead><tr><th scope="col">{t("Lingua","Language")}</th><th scope="col">{t("Codice","Code")}</th><th scope="col">{t("Pubblicazione","Publication")}</th><th scope="col">{t("Ruolo","Role")}</th></tr></thead><tbody>
      {rows.map(item=><tr key={item.locale}><td><strong>{displayName(item.locale,language,"language",item.name)}</strong></td><td><span className="aca-m13b-chip">{item.locale}</span></td><td><span className={`aca-m13b-badge ${localeStatus(item)==="published"?"is-green":""}`}>{localeStatus(item)==="published"?t("Pubblicata","Published"):localeStatus(item)==="unpublished"?t("Non pubblicata","Unpublished"):t("Non rilevato","Unknown")}</span></td><td>{item.primary===true?<span className="aca-m13b-badge is-blue">{t("Principale","Primary")}</span>:item.primary===false?t("Secondaria","Secondary"):"—"}</td></tr>)}
      </tbody></table></div>
      {!rows.length&&<div className="aca-m13b-empty">{t("Nessuna lingua nei risultati.","No languages in the results.")}</div>}
      <p className="aca-m13b-muted">{t("Pubblicata indica che la lingua è abilitata in Shopify, non che tutti i contenuti siano tradotti. Usa Scansione negozio per verificare la copertura.","Published means the language is enabled in Shopify, not that all content is translated. Use Store scan to verify coverage.")}</p>
    </div>}</>:!error?<div className="aca-m13b-panel aca-m13b-empty">{t("Aggiorna dati per leggere mercati e lingue da Shopify.","Refresh data to read markets and languages from Shopify.")}</div>:null}
  </section>;
}
