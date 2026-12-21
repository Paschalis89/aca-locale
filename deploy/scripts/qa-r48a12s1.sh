#!/usr/bin/env bash
# Read-only report: no translation text or reviewer details.
set -Eeuo pipefail
docker exec -i aca-locale-postgres sh -ec '
 export PGPASSWORD="$POSTGRES_PASSWORD"
 exec psql -X -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1
' <<'SQL'
BEGIN TRANSACTION READ ONLY;
\pset pager off
\echo === MIGRAZIONE E VINCOLI ===
SELECT migration_name, finished_at, rolled_back_at FROM "_prisma_migrations"
WHERE migration_name = '20261221170000_workspace_revision_constraints';
SELECT conname, convalidated, pg_get_constraintdef(oid) AS definition
FROM pg_constraint WHERE conrelid = '"TranslationWorkspaceEvent"'::regclass
AND conname IN ('TranslationWorkspaceEvent_action_check','TranslationWorkspaceEvent_field_check')
ORDER BY conname;
\echo === STORICO RIAPERTURE STANDARD ===
SELECT e.id,e.kind,e.action,e."workId",e.field AS new_item,i.status,i."regeneratedFromItemId",e."createdAt"
FROM "TranslationWorkspaceEvent" e LEFT JOIN "TranslationJobItem" i ON i.id=e.field
WHERE e.action='REVISE' ORDER BY e.id DESC LIMIT 10;
\echo === PUBBLICAZIONI E GLOSSARIO ===
SELECT (SELECT COUNT(*) FROM "TranslationJobItem" WHERE "publishedAt" IS NOT NULL) AS published,
       (SELECT COUNT(*) FROM "GlossaryEntry") AS glossary_entries;
\echo === AUTOMAZIONI ===
SELECT p.enabled,p."autoApprove",p."autoPublish",s."requireHumanReview",s."enableAiReview"
FROM "AutomationPolicy" p JOIN "ShopSettings" s ON s."shopId"=p."shopId";
COMMIT;
SQL
