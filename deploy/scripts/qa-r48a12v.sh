#!/usr/bin/env bash
# Read-only report from the production PostgreSQL container; no Node on host.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
docker exec -i aca-locale-postgres sh -ec '
  export PGPASSWORD="$POSTGRES_PASSWORD"
  exec psql -X -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1
' <<'SQL'
BEGIN TRANSACTION READ ONLY;
\pset pager off
\echo === QA-12V: SCANNED CONTENT AND CURRENT PROPOSALS ===
WITH claims AS (
 SELECT j."shopId", j."targetLocale", i."fieldId", i."sourceDigest",
        COUNT(*) AS active_proposals,
        BOOL_OR(i.status='APPROVED') AS approved,
        BOOL_OR(i.status IN ('VALIDATED','NEEDS_REVIEW')) AS review
 FROM "TranslationJobItem" i JOIN "TranslationJob" j ON j.id=i."jobId"
 WHERE i.status IN ('PENDING','GENERATING','GENERATED','VALIDATED','NEEDS_REVIEW','APPROVED')
 GROUP BY 1,2,3,4
), fields AS (
 SELECT r."shopId", r."resourceType", r.id AS rid, ts."targetLocale", f.type, ts.status,
        COALESCE(c.active_proposals,0) AS active_proposals, c.approved, c.review
 FROM "TranslationState" ts JOIN "TranslationField" f ON f.id=ts."fieldId"
 JOIN "TranslationResource" r ON r.id=f."resourceId" JOIN "Shop" s ON s.id=r."shopId"
 LEFT JOIN claims c ON c."shopId"=r."shopId" AND c."fieldId"=f.id
     AND c."sourceDigest"=f."sourceDigest" AND c."targetLocale"=ts."targetLocale"
 WHERE f."deletedAt" IS NULL AND r."deletedAt" IS NULL AND f."sourceLocale"=s."sourceLocale"
), resource_totals AS (
 SELECT "shopId","resourceType","targetLocale",rid,
   COUNT(*) AS fields,
   COUNT(*) FILTER(WHERE type<>'URI' AND status<>'EMPTY_SOURCE') AS texts,
   COUNT(*) FILTER(WHERE type<>'URI' AND status='TRANSLATED') AS translated,
   COUNT(*) FILTER(WHERE type='URI' AND status IN ('MISSING','OUTDATED')) AS excluded,
   COUNT(*) FILTER(WHERE type<>'URI' AND status IN ('MISSING','OUTDATED') AND active_proposals=0) AS available,
   COUNT(*) FILTER(WHERE type<>'URI' AND status IN ('MISSING','OUTDATED') AND active_proposals>0) AS assigned,
   COUNT(*) FILTER(WHERE type<>'URI' AND active_proposals>0) AS active_fields,
   COUNT(*) FILTER(WHERE type<>'URI' AND active_proposals>1) AS duplicate_fields,
   COUNT(*) FILTER(WHERE type<>'URI' AND approved) AS approved,
   COUNT(*) FILTER(WHERE type<>'URI' AND NOT approved AND review) AS review
 FROM fields GROUP BY 1,2,3,4
)
SELECT "resourceType","targetLocale",COUNT(*) AS contents,SUM(fields) AS scan_fields,
       SUM(texts) AS text_fields,SUM(translated) AS translated_texts,
       SUM(assigned) AS assigned_missing_texts,SUM(available) AS new_fields,SUM(excluded) AS excluded_urls,
       COUNT(*) FILTER(WHERE available>0) AS contents_need_new,
       SUM(review) AS review_fields,SUM(approved) AS approved_fields,SUM(duplicate_fields) AS duplicate_fields
FROM resource_totals GROUP BY "shopId","resourceType","targetLocale" ORDER BY "resourceType","targetLocale";

\echo === ACTIVE DUPLICATES (IDENTICAL CURRENT SOURCE; DO NOT DELETE AUTOMATICALLY) ===
SELECT r."resourceType", j."targetLocale", f.id AS field_id, f.key, COUNT(*) AS proposals,
       STRING_AGG(i.id, ', ' ORDER BY i.id) AS item_ids
FROM "TranslationJobItem" i JOIN "TranslationJob" j ON j.id=i."jobId"
JOIN "TranslationField" f ON f.id=i."fieldId" JOIN "TranslationResource" r ON r.id=f."resourceId"
JOIN "Shop" s ON s.id=r."shopId"
WHERE j."shopId"=r."shopId" AND i."sourceDigest"=f."sourceDigest"
 AND f."deletedAt" IS NULL AND r."deletedAt" IS NULL AND f.type<>'URI'
 AND f."sourceLocale"=s."sourceLocale"
 AND i.status IN ('PENDING','GENERATING','GENERATED','VALIDATED','NEEDS_REVIEW','APPROVED')
GROUP BY r."shopId", r."resourceType",j."targetLocale",f.id,f.key HAVING COUNT(*)>1
ORDER BY proposals DESC, field_id;
\echo === AUTOMAZIONI E REVISIONE ===
SELECT p.enabled,p."autoApprove",p."autoPublish",s."requireHumanReview",s."enableAiReview"
FROM "AutomationPolicy" p JOIN "ShopSettings" s ON p."shopId"=s."shopId";
\echo === QA UI: verificare selezione contenuti, campi e filtri, senza avviare traduzioni non desiderate ===
COMMIT;
SQL
