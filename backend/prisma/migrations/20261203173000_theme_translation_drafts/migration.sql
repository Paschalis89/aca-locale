-- R4.7B: inert Shopify theme translation draft selections; never queued.
CREATE TABLE "ThemeTranslationDraft" (
  "id" TEXT NOT NULL,
  "shopId" TEXT NOT NULL,
  "themeId" TEXT NOT NULL,
  "resourceGid" TEXT NOT NULL,
  "resourceType" TEXT NOT NULL,
  "sourceLocale" TEXT NOT NULL DEFAULT 'it',
  "targetLocale" TEXT NOT NULL,
  "selectedFields" JSONB NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'DRAFT',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ThemeTranslationDraft_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ThemeTranslationDraft_shopId_targetLocale_resourceGid_key"
  ON "ThemeTranslationDraft"("shopId", "targetLocale", "resourceGid");
CREATE INDEX "ThemeTranslationDraft_shopId_themeId_createdAt_idx"
  ON "ThemeTranslationDraft"("shopId", "themeId", "createdAt");
ALTER TABLE "ThemeTranslationDraft" ADD CONSTRAINT "ThemeTranslationDraft_shopId_fkey"
  FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;
