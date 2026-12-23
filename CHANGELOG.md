## R4.8A.13D.4.1 — International SEO visual polish

- One SEO heading and integrated language toolbar/navigation; explain saved scan date ranges and the distinction between Admin data and password-protected public-page audits.
- Full-width action-plan cards, separate analysis and recommended action blocks, localized history labels; retain the responsive two-column cluster/opportunity section.
- Frontend only; no new dependencies, migrations, provider calls, or change to workflow and publication.

## R4.8A.13D.4 — International Keyword & SEO Strategy Studio

- Local keyword mapping per exact resource, target language, country and optional registered Shopify market; manually approved primary, secondary, variant and long-tail keywords, classified by intent.
- Local literal coverage and potential repetition/primary overlap checks; distinguish uncheckable texts and bounded sample from actual search metrics.
- Explicit billable AI strategy runs with persisted proposals, topics, content opportunities, priority, model, date and measured token/cost ledger. Rate-limited and replay-protected.
- Adopt a current whole report only after confirmation, or edit individual mappings manually with optimistic revision checks. The SEO advisor optionally uses a selected approved keyword context, without overriding glossary or validation.
- Two additive PostgreSQL tables and one usage-stage enum value. No new dependencies, scopes, Shopify mutations, job creation, automatic approvals or publishing.

## R4.8A.13D.1 — International SEO Studio

- Redesign the read-only local SEO workspace into Overview, Content by resource and SEO Draft Checker.
- Separate translation priorities, editorial checks, optional localized handles and non-evaluated empty source fields. Keep invalid recorded handles visible.
- Group fields by exact resource type and GID with filter-aware pagination and sibling field selection. Flag repeated current SEO titles/descriptions across comparable distinct resources as potential duplicates within the recorded sample.
- Show a recorded date range, bounded sample warning, local editorial guidance and illustrative search result preview; keep exact review/proposal navigation and existing on-demand Shopify links.
- No new provider calls, migrations, translation jobs, writes, SEO score, or live/indexing claims.

## R4.8A.13C.5.3 — Missing Theme Field Recovery and Last Scan Restore

- Distinguish a missing Shopify field key from source drift, unavailable resources and ambiguous targets. Search only within the exact theme/resource and require explicit, freshly verified relinking or field-only archiving.
- Preserve saved translations, previous approvals/publications and paid AI observations. A relink becomes a new human review with a fresh source digest; no automatic translation or publication.
- Restore the latest manual Store and Theme scan summaries per authenticated shop, including scope and timestamp, from one additive web SQLite migration. Re-read details and publication checks from their existing authoritative sources.
- Preserve the previous scan if a refresh fails; clearly mark historical or partial summaries. No PostgreSQL migration, new dependencies or automatic provider call.

## R4.8A.13C.5.2 — Durable Theme Translation and Targeted Source Refresh

- Persist manual theme batches in PostgreSQL and execute them through BullMQ independently of the browser session.
- Confirm the exact pending field plan and DeepL character estimate; verify fresh Shopify data and quota before paid requests. Pause after the active field, resume eligible fields only; isolate uncertain provider outcomes without automatic replay.
- Reopen approved/published proposals using signed, targeted Shopify verification. Preserve historical approval and AI analysis; changed source requires new review. No automatic publication.
- Add an isolated PostgreSQL + Redis regression test and one additive migration.

## R4.8A.13C.5.1 — Keyword Studio Polish

- Separate analysis actions, scope information, summary cards, provider cost and the searchable, paginated results table.
- Reuse the shared ScanLoading indicator during local or consented AI analysis, lock duplicate requests and keep the previous results until completion.
- Localize failure and rate-limit notices; preserve the existing server limits, confirmation, manual glossary creation and usage accounting.
- Frontend-only; no schema, backend logic or dependency changes.

## R4.8A.13C.5 — Measured Model Costs, Targeted Reopening and Keyword Discovery

- Compare measured per-model translation and review usage, forecasts from exact configured tariffs, and historical estimates without additional provider calls.
- Distinguish source drift from glossary validation changes; signed, single-field Shopify recheck on reopening refreshes local digest evidence and preserves approval history.
- Glossary and Keywords: bounded local corpus frequencies, optional consent-gated AI recommendations and explicit glossary save.
- No new dependencies, migrations, automatic publication, or automatic price assumptions.

## R4.8A.12X.1 — Storefront Preview in Jobs and Archive

- Reuse the full-width store preview disclosure in the unified Jobs workspace and Archive; preserve equal-size actions and support refresh even when no public URL is returned.
- Return a localized, read-only explanation when Shopify does not provide a verifiable selected-language URL. Keep any available original-language link; never create a guessed URL or publish a resource.
- No changes to data, jobs, archive status, Shopify publication, automation, paid provider calls, dependencies or migrations.

## R4.8A.12X — Unified Jobs Workspace

- Full-width shared list for store and theme jobs, a separate detail view, common filters by type, locale, creation origin and editorial state, and a single new-work entry point.
- Read-only shop-scoped resource title summaries for all standard jobs (not just recently hydrated details); group detail fields by exact resource identity, show Shopify links once per resource, preserve explicit field focus from Scan.
- Distinguish processing from editorial lifecycle: translated/processed fields, review, approved, published, rejected/discarded, failed and pending. Do not mark a work concluded just because translation execution completed.
- Keep existing creation, QA product scope, DeepL next-field, retry/resume/cancel, contextual AI review, archive/restore and manual approval/publication paths. No change to payment, automation, provider or Shopify write behavior.
- Add lifecycle, resource summarization and navigation contract coverage; no new dependencies or database migrations.

## R4.8A.12W.1 — Theme Studio Refinement

- Keep theme translations directly under the store scanner; move file inventory, parent/nested audit and the global explorer into Settings → Developer diagnostics (read-only). Diagnostic filters are independent of operational store scans.
- Compact field rows and localized resource labels; readable HTML excerpts instead of raw markup, technical identities only under disclosure. Preserve all exact IDs and source text.
- Consistent row actions, neutral empty comparison panel, selection counter plus existing guarded job creation and exact-job navigation.
- Compare bounded SHA-256 source signatures for selected-theme categories and the direct parent, without adding parent fields to operational coverage. Missing/incomplete evidence stays unverified; exact matches are not proof of Shopify resource identity.
- No new dependencies, migrations, paid provider calls, publication behavior or database changes.

## R4.8A.12W — Theme Translation Workspace

- Resource-first full-width theme details with six scoped categories, category coverage, localized field groups and filtered text search.
- Compare bounded Shopify source and recorded translation using the existing safe white/green language cards; keep Shopify and ACA statuses separate, display grammatical variants and source placeholders without rewriting them.
- Explicit create or append to the existing canonical theme draft: 50 eligible fields per request, existing server validation and 1000-field cap unchanged. No translation or publication is triggered.
- Open the exact associated theme job and optionally focus its exact field key; authenticated single-draft read fallback outside the recent list. Job actions still apply to the entire draft.
- Existing in-memory scan cache, safety rules, theme identity, review, archive and published translations preserved. No new dependencies or database migrations.

## R4.8A.12V.4 — Translation Comparison Polish

- Distinct bordered original and recorded-translation panels with localized language labels and flags.
- Show a preview/code selector only when supported HTML can be compared; retain safe escaped fallback for unsupported or truncated HTML.
- Presentation only; no API, data, job, translation or publication changes.

## R4.8A.12V.2 – Scanner Workspace Refinement

## R4.8A.12V.3 — Scanner Usability & Translation Inspector
- Keep the theme translation workspace mounted during app navigation; cache up to six completed theme/locale scans in memory.
- Use localized, indeterminate loading inside the scan, detail and preview panels.
- Add readable field details, safe original/recorded Shopify comparison and exact current/historical ACA job links; focus the job item without creating another proposal.
- Clarify store content labels; exclude metaobjects from new manual scans and translation jobs without deleting historical or technical records.
- No migration, automatic approval or publication changes.

- Store preview disclosure spans the entire resource row; language groups use responsive columns and keep existing links and actions intact.
- Compact single-page store scan configuration with explicit product-only scope cards, conditional ID field, and existing matching-scan results and safeguards.
- Theme scanner has three separate tools (theme translations, file inventory, global explorer). Mounted tool state persists when switching between them; scoped scan controls, six categories and results follow a full-width vertical flow. Distinguish not-yet-scanned from empty or partial results.
- Frontend-only layout changes. No new endpoints, dependencies, migrations, translation or publication behavior.

## R4.8A.12V.1 – Store Content Preview Polish

- Consistent store content row and field action buttons, with a shared size for Shopify Admin, storefront preview and field expansion.
- Expand public storefront links beneath the existing actions, grouped by source/selected language; retain real market-specific URLs and explicit missing-link, loading and retry states. No changes to Shopify lookups, translations, backend or database.

## R4.8A.12V – Store Content Studio

- Full-width store scanner with language and content controls above the results; no empty result panel before a matching scan completes.
- Resource-level counts, exclusive server-side bucket filters, paged field details, Shopify links and access to exact existing review/job claims.
- Multi-content selection across pages, explicit paid-work confirmation, bounded jobs (100 resources / 500 fields), exact validated resource GIDs inside existing tenant and locale lock; no broad fallback, URI inclusion or duplicate active snapshots.
- Keep single-product QA and existing general job creation, Theme Translation Studio and technical file inspection (moved under Themes), colors and sidebar. No database migration or changes to automation/publication policy.

## R4.8A.12U – Navigation Workspace and theme catalog repair

- Persistent ACA-branded sidebar, contextual tabs, responsive layout and a separate Publications workspace; group Usage/Budget and Settings/AI Core without replacing existing operations.
- Read-only paginated Shopify category catalog scoped to the exact selected theme and locale, with batched details, draft eligibility and explicit partial/unknown diagnostics.
- Separate direct parent field count from recognized category coverage; do not treat an empty or incomplete catalog as a fully translated theme.
- Preserve workflow safety, audit, glossary, billing, approval and publication behavior. No dependencies or database migrations.

## R4.8A.12T – Theme Translation Studio

- Separate store content and theme workspaces; selected-theme/locale nested Shopify scan, six category cards, coverage limited to recognized and fetched resources, excluded and assigned fields.
- Create or append up to 50 new fields to a canonical draft, with fresh source digests, no duplicated keys, no automatic translation/publication and no overwrite of published history.
- All six supported theme resource identities share the existing DeepL, guided glossary review, manual revision and individual verified Shopify publication flow.
- Optional per-field contextual AI review using the configured reviewer and current glossary, metered usage and validated suggestions that require explicit human adoption and approval.
- Application-only deployment: compare compiled artifact hashes instead of incompatible Docker manifest/platform image IDs; read-only QA and verified backup.

## R4.8A.12S.1 — Standard revision audit constraint hotfix (2026-12-21)
- Additive migration permitting STANDARD REVISE events with a field identifier, preserving all existing workspace constraints and history. Fixes potential HTTP 500 when reopening an approved or published standard translation. No application logic, glossary, automatic approval or Shopify publication changes.
- Real database regression covers approved and published articles, audit, duplicate protection and malformed events.

## R4.8A.12S — Smart Glossary Review (2026-12-21)
- Revisione per gruppo con riepilogo mancanze, eccezioni e stato di approvazione; analisi delle occorrenze facoltativa, decisioni singole, per gruppo e per tutti i gruppi ammissibili. Il nuovo pacchetto di decisioni viene verificato subito dal backend, anche in caso di annullamento; il gruppo successivo si apre dopo il controllo riuscito.
- Suggerimenti di passaggio solo da struttura HTML compatibile, con ricerca, evidenziazione e scelta esplicita nella traduzione; nessuna corrispondenza semantica inventata. Prima verifica gratuita all'apertura di un elemento in revisione.
- Mantiene la barriera di approvazione durante richieste, fallimenti e difformità; spiega il conteggio residuo e gli errori non derogabili. Nessuna modifica alle regole, alle eccezioni storiche, alle automazioni o alla pubblicazione. Nessuna migrazione o nuova dipendenza.

## R4.8A.12R — Guided Glossary Review & Manual Exceptions (2026-12-21)
- Revisione guidata di occorrenze e passaggi, correzioni esplicite del testo e controllo gratuito sul candidato effettivo, per lavori standard e tema.
- Eccezioni motivate per singola occorrenza o gruppo terminologico, limitate alle mancanze effettive e al testo/regole verificati; storico nell'esito di validazione. Controlli tecnici, termini protetti e vietati rimangono invariati.
- Approvazione manuale separata dalla pubblicazione; rivalidazione delle eccezioni prima di pubblicare. Nessuna eccezione nelle automazioni, migrazione, nuova dipendenza o modifica retroattiva.

## R4.8A.12Q — Review Validation & Developer Diagnostics (2026-12-21)
- Validazione terminologica sul testo visibile, incluse frasi con markup inline e spazi HTML codificati. Le regole esatte, le varianti esplicite, i confini delle parole e i controlli strutturali restano obbligatori.
- Diagnostica con occorrenze richieste, rilevate e mancanti effettive; riferimenti numerici HTML non confusi con numeri del contenuto.
- Controllo del testo corrente in revisione standard senza scritture, costi, approvazione o pubblicazione; risultato dell'approvazione umana aggiornato sul valore effettivo.
- Copia del JSON sviluppatore con feedback, anche in iframe. Nessuna riscrittura retroattiva di storico, migrazione o modifica alle automazioni.

## R4.8A.12P — Smart Scan & Job Planner (2026-12-21)
- Conteggi distinti per contenuto e campo: nuovi testi, assegnati, revisioni, approvati, pubblicazioni ACA registrate e URL esclusi; dettaglio per contenuto e collegamenti alle proposte esatte.
- Creazione guidata: solo campi disponibili, lotto automatico fino a 500 o quantità personalizzata; disponibilità ricaricata dopo la creazione.
- Medesima ammissione per flussi manuali, programmati e webhook sotto lock transazionale shop/lingua con rilettura ReadCommitted. Segnalazione di eventuali duplicati attivi preesistenti, senza cancellazioni.
- Nessuna migrazione o nuova dipendenza; nessuna modifica automatica alle traduzioni, al glossario o alle impostazioni.

## R4.8A.12O — Theme Revision & Glossary Check (2026-12-21)
- Check saved theme source and candidate against the current glossary without paid calls or writes.
- Reopen approved/published theme fields with bounded version history, edit, revalidate, approve or cancel the open revision. Other fields and live content are unchanged.
- Single-field explicit publication checks source, revision and expected prior global value; a durable claim prevents concurrent edits/repeated uncertain writes and requires verified Shopify readback.
- No migration, automatic approval, automatic publication, or retroactive glossary updates.

## R4.8A.12N — Operations Studio & revision lifecycle

- Dashboard operativo con anomalie registrate, contatori, cronologia provider e collegamenti a Lavori, Eventi, Consumi.
- Riapertura manuale delle traduzioni standard approvate o pubblicate: nuova proposta locale da approvare; storico conservato, approvazione precedente revocata se non pubblicata.
- Protezione della versione sorgente e della traduzione globale registrata su Shopify prima di sostituirla. Nessuna pubblicazione al momento della riapertura.
- Correzione del controllo baseline nello script di deploy 12M. Nessuna migrazione o nuova dipendenza.

## R4.8A.12M — International SEO Studio

- Analisi editoriale dei campi SEO salvati dall'ultima scansione, per lingua, con copertura, filtri e priorità.
- Dettaglio del contenuto e collegamenti Shopify; confronto originale, traduzione registrata e proposta disponibile, con accesso alla revisione esatta.
- Simulazione locale di titolo e descrizione e anteprima indicativa del risultato di ricerca, senza scritture, costi IA o pubblicazione.
- Limite esplicito di 2.000 campi per lingua; non è un audit di indicizzazione, hreflang o ranking. Nessuna migrazione o nuova dipendenza.

## R4.8A.12L — Jobs & Review Lifecycle Management

- Archivio reversibile per lavori standard conclusi e bozze tema non in elaborazione. Le traduzioni e le code restano inalterate.
- Scarto auditato delle proposte non approvate e non pubblicate; storico e possibilità di rigenerare una proposta standard conservati.
- Contatori reali e azioni mirate per revisione, pubblicazione e storico; dettagli coerenti con i filtri. Raggruppamento della revisione per contenuto e lingua nella pagina corrente.
- Migrazione additiva del registro locale `TranslationWorkspaceEvent`; nessuna nuova dipendenza o modifica alla pubblicazione Shopify.

## R4.8A.12K — Disponibilità dei campi e collegamenti Shopify

- Scansione e Lavori distinguono testi disponibili, assegnati, URL esclusi, sorgenti vuote e traduzioni esistenti. I conteggi seguono il negozio, la lingua e il prodotto selezionati.
- Dettaglio paginato con titoli, motivi e copertura dei testi separata dalla copertura della scansione.
- Collegamenti alle risorse in Scansione, Lavori e Revisione. L'anteprima del negozio usa i dati pubblici di Shopify e le lingue dei mercati attivi. Per i temi è disponibile l'editor.
- Nessuna migrazione o nuova dipendenza. Approvazione, pubblicazione e automazioni conservano le protezioni esistenti.

## R4.8A.12J — Translation Review Studio

- Redesign the unified editorial queue with filtered database counts, priority sorting, readable synchronized resource titles and exact job/item navigation.
- Compare generated, original, suggested and approved values with a bounded inert HTML preview, source view and changed-span comparison. No source or Shopify content is rewritten by the preview.
- Keep technical validation, linguistic AI estimates and glossary findings distinct; show saved approval/publication audit facts in history.
- Use an explicit edit-and-approve workflow, optional notes, approve-and-continue and conservative page-scoped batch approval. Theme proposals remain read-only.
- Separate manual publication with in-app confirmation and existing Shopify read-back. Preserve all server-side validation, approval, automation and publication policies.
- No new dependencies, migrations, provider calls or configuration changes on deployment.

## R4.8A.12I — Context-Aware AI Review

- Analyze source meaning and grammatical role per server-selected glossary occurrence, including language-specific approved forms, compound adjectives and uncertain contexts.
- Preserve exact, protected and forbidden rules; bound context reports to 40 occurrences per field and require human verification for incomplete or contextual results.
- Allow review of correctable lexical-only errors; do not send structurally unsafe content to AI for repair. Revalidate suggested corrections and keep the original draft unchanged.
- Show contextual findings, original and estimated proposal scores in Jobs and Review; copy validated proposals into the manual editor without approval or publication.
- Reuse the configured reviewer and AI_REVIEW usage ledger; expose an explicit automatic-review setting for new standard jobs, including scheduled DeepL jobs. No configuration is enabled by deployment.
- No database migration. Versioned review reports reuse the existing JSON field; historical arrays remain readable. Preserve and strengthen strict approval safeguards.

## R4.8A.12H — Glossary confirmation dialogs

- Replace browser-native DeepL test and rule deletion confirmations with accessible in-app dialogs.
- Keep explicit provider consent, existing API calls, cancellation, busy guards and destructive confirmation unchanged.

## R4.8A.12G — Intelligent multilingual glossary

- Add localized language profiles, lexical categories, explicit source aliases, approved target forms and exact/variants/contextual modes.
- Preserve exact existing rules; contextual rules always require human review. English compound boundary validation does not rewrite punctuation globally.
- Add an optional authenticated DeepL full-text preview with explicit consent, bounded rate, usage accounting and deterministic validation; no jobs or Shopify writes.
- Round-trip language profiles in CSV while preserving existing profiles during legacy imports.
- Additive schema migration only; no automatic configuration or publication changes.

## R4.8A.12F — Glossary action buttons

- Style edit, duplicate, enable/disable and delete as compact shared buttons with a distinct destructive variant.
- Preserve all handlers, confirmations, disabled states, glossary rules and automation behavior.

## R4.8A.12E — Intelligent glossary workspace

- Deterministic longest-match terminology resolution, structural protection, conflict detection and occurrence-aware validation.
- Free authenticated terminology preview, localized controls, rule filters and reviewed CSV import/export.
- Strict Shopify automatic publication revalidates current glossary rules before write authorization.
- No migration, automatic configuration changes, provider quota changes, or retroactive publication. Legacy preferred rules remain mandatory.

## R4.8A.11G — Protected Shopify automatic publication

- Separate publication opt-in epoch; existing 11F approvals and published items are untouched.
- Strict DeepL scanner jobs only, missing targets only, fresh source and exact approval audit; live Shopify checks and a single write permit.
- Per-item claim and publication decisions, bounded read retries, read-only reconciliation of ambiguous writes, and stop control.
- No automatic overwrite of known translations; Shopify source digest does not protect against a concurrent external target edit.
- Default OFF. No live Shopify writes at deployment; browser/production QA required before activation.

## R4.8A.12D — Provider quota accuracy

- Show API counters separately; suppress unverified remaining quota and thresholds.
- Compact provider cards, configuration status and localized timestamps.

## R4.8A.12C - Provider Usage & Cost Intelligence

- Read-only DeepL account quota with advisory 50/80/90/100% thresholds; explicit unavailable states for other providers.
- Separate unknown usage from known unpriced events, label retroactive cost estimates, localize usage and guided pricing errors.
- No database migrations, pricing writes, new scheduler or automatic enforcement.

## R4.8A.12B - Budget UX Polish

- Replace browser confirmations for advisory budget and versioned rates with accessible styled dialogs.
- Localize operational alert codes, save feedback and pricing guidance; unify budget actions.
- Keep API version guards, historical costs, advisory-only budget and automation settings unchanged.

# ACA Locale — Project Changelog

This file tracks **ACA Locale project** milestones, not upstream Shopify/NestJS template release notes. For exact source changes and dates use `git log --oneline --decorate`.

## R4.8A.12A — System workspaces restyle

- Separate Usage, Budget and Settings in the existing embedded dashboard; preserve versioned rates, historical preview, advisory budget and real usage snapshots.
- Show missing cost coverage as incomplete, with a daily known-cost trend and separate current-month UTC advisory budget.
- Read actual saved provider settings instead of deriving the form from job history.
- Expose only the existing mandatory human-review switch via a tenant-authenticated, guarded settings endpoint; keep global automation/publication switches read-only. Recheck the merchant guard during strict approval. No new migration or automatic publication.
- Manual browser and production QA pending; no dependency or Shopify scope changes.

## Unreleased — documentation and repository maintenance

- Remove generated TypeScript build cache from Git tracking (`0ada7b1`).
- Consolidate obsolete 10G patch instructions into maintained project documentation.
- Replace generic framework-template README files with ACA-specific guidance.
- Preserve all database migrations, live deploy/recovery scripts and security regression tests.

## 2026-11-24 — UI polish and interface localization

- Jobs and International SEO button/table improvements.
- Markets & Localization and Operations dashboard presentation improvements.
- Italian/English interface switch, UI dictionary and corresponding frontend contract tests (`b2986bc`).

## 2026-11 — Release candidate and operational readiness

- RC security/resilience unit coverage for tenant isolation and webhook retry scenarios (`07da390`).
- Isolated PostgreSQL restore drill, Shopify session backup integrity checks and rollback image preflight.
- Production acceptance, read-only operational snapshot and authenticated Operations dashboard.
- **Release status:** these tests do not by themselves certify a complete real cross-shop, Shopify-session-restoration or executed rollback E2E scenario. Mark unverified gates explicitly.

## 2026-11 — Translation automation reliability (10G)

- Bounded translation/review/publication retry stages, recovery behavior, throttling and queue resilience tests.
- Schema/migration: `backend/prisma/migrations/20261113222623_add_translation_automation_recovery/`.
- Historical apply guides (`APPLY-10G.md`, `README-10G.md`, `README-10G-FIX.md`) are retired. Their full contents remain in prior Git commits. Do **not** re-run their migration instructions against production.

## Upstream template history

The previous `CHANGELOG.md` recorded Shopify React Router / Remix template changes rather than ACA Locale releases. The original file remains retrievable from Git history at revision `0ada7b1` and earlier. Review upstream dependency release notes separately when upgrading dependencies.
