#!/usr/bin/env bash
# Read-only; no provider / Shopify mutation.
set -Eeuo pipefail
docker exec -i aca-locale-postgres sh -ec '
  export PGPASSWORD="$POSTGRES_PASSWORD"
  exec psql -X -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1
' <<'SQL'
BEGIN TRANSACTION READ ONLY;
\pset pager off
\echo === 12U: BOZZE PER TEMA, LINGUA E CATEGORIA ===
SELECT d."themeId",d."targetLocale",d."resourceType",COUNT(DISTINCT d.id) AS drafts,
 COUNT(f) AS fields,
 COUNT(f) FILTER (WHERE COALESCE(f->>'itemStatus','PENDING')='PENDING') AS pending,
 COUNT(f) FILTER (WHERE f->>'itemStatus' IN ('NEEDS_REVIEW','VALIDATION_FAILED')) AS review,
 COUNT(f) FILTER (WHERE f->>'itemStatus'='APPROVED') AS approved,
 COUNT(f) FILTER (WHERE f->>'itemStatus'='PUBLISHED') AS published,
 COUNT(f) FILTER (WHERE f->'aiReview' IS NOT NULL AND COALESCE(f->'aiReview'->>'revision','')=COALESCE(f->>'reviewRevision','')) AS ai_reviews
FROM "ThemeTranslationDraft" d CROSS JOIN LATERAL jsonb_array_elements(d."selectedFields"::jsonb) f
GROUP BY 1,2,3 ORDER BY 1,2,3;
\echo === CAMPI DUPLICATI (ATTESO: 0 RIGHE) ===
SELECT d.id,d."resourceType",f->>'key' AS field,COUNT(*) AS copies
FROM "ThemeTranslationDraft" d CROSS JOIN LATERAL jsonb_array_elements(d."selectedFields"::jsonb) f
GROUP BY 1,2,3 HAVING COUNT(*)>1;
\echo === RIEPILOGO DATI PROTETTI ===
SELECT (SELECT COUNT(*) FROM "GlossaryEntry") AS glossary_entries,
 (SELECT COUNT(*) FROM "TranslationJobItem" WHERE "publishedAt" IS NOT NULL) AS published_standard,
 (SELECT COUNT(*) FROM "TranslationUsageEvent") AS usage_events,
 (SELECT COUNT(*) FROM "TranslationWorkspaceEvent") AS workspace_audit;
\echo === AUTOMAZIONI ===
SELECT p.enabled,p."autoApprove",p."autoPublish",s."requireHumanReview",s."enableAiReview"
FROM "AutomationPolicy" p JOIN "ShopSettings" s ON p."shopId"=s."shopId";
\echo === SCANSIONE TEMA: VERIFICA REALE DA INTERFACCIA ===
\echo Questo QA verifica solo il database. Selezionare tema e lingua, scansionare e controllare le categorie e la diagnostica nell'app.
COMMIT;
SQL
