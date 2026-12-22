#!/usr/bin/env bash
# Read-only report: local theme jobs, field proposals and duplicate checks; no Shopify/DeepL calls.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
docker exec -i aca-locale-postgres sh -ec '
  export PGPASSWORD="$POSTGRES_PASSWORD"
  exec psql -X -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1
' <<'SQL'
BEGIN TRANSACTION READ ONLY;
\pset pager off
\echo === QA-12W: THEME JOBS BY EXACT THEME AND TARGET LANGUAGE ===
SELECT "themeId","targetLocale","resourceType",COUNT(*) AS jobs,
       SUM(jsonb_array_length("selectedFields"::jsonb)) AS fields
FROM "ThemeTranslationDraft"
GROUP BY 1,2,3 ORDER BY 1,2,3;
\echo === THEME FIELD PROPOSAL STATUS (ACA, NOT LIVE SHOPIFY COVERAGE) ===
SELECT d."themeId",d."targetLocale",COALESCE(f->>'itemStatus','PENDING') AS status,COUNT(*) AS fields
FROM "ThemeTranslationDraft" d
CROSS JOIN LATERAL jsonb_array_elements(d."selectedFields"::jsonb) f
GROUP BY 1,2,3 ORDER BY 1,2,3;
\echo === DUPLICATE CANONICAL DRAFTS (EXPECTED ZERO ROWS) ===
SELECT "shopId","themeId","targetLocale","resourceGid",COUNT(*) AS duplicates
FROM "ThemeTranslationDraft"
GROUP BY 1,2,3,4 HAVING COUNT(*)>1;
\echo === DUPLICATE FIELD KEYS IN THE SAME DRAFT (EXPECTED ZERO ROWS) ===
SELECT d.id,d."targetLocale",f->>'key' AS field_key,COUNT(*) AS duplicates
FROM "ThemeTranslationDraft" d
CROSS JOIN LATERAL jsonb_array_elements(d."selectedFields"::jsonb) f
GROUP BY 1,2,3 HAVING COUNT(*)>1;
\echo === DRAFT FIELD LIMIT (EXPECTED ZERO ROWS) ===
SELECT id,jsonb_array_length("selectedFields"::jsonb) AS fields
FROM "ThemeTranslationDraft" WHERE jsonb_array_length("selectedFields"::jsonb)>1000;
\echo === PROTECTED STOCK ===
SELECT (SELECT COUNT(*) FROM "GlossaryEntry") AS glossary_entries,
       (SELECT COUNT(*) FROM "TranslationJobItem" WHERE status='PUBLISHED') AS standard_published,
       (SELECT COUNT(*) FROM "ThemeTranslationDraft" d
         CROSS JOIN LATERAL jsonb_array_elements(d."selectedFields"::jsonb) f
         WHERE f->>'itemStatus'='PUBLISHED') AS theme_published,
       (SELECT COUNT(*) FROM "TranslationUsageEvent") AS usage_events;
\echo === AUTOMATION AND HUMAN REVIEW ===
SELECT p.enabled,p."autoApprove",p."autoPublish",s."requireHumanReview",s."enableAiReview"
FROM "AutomationPolicy" p JOIN "ShopSettings" s ON p."shopId"=s."shopId";
COMMIT;
SQL
