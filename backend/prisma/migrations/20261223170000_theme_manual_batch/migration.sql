-- Additive migration. Existing drafts and published translations remain untouched.
CREATE TABLE "ThemeManualBatch" (
    "id" TEXT NOT NULL,
    "draftId" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "plan" JSONB NOT NULL,
    "total" INTEGER NOT NULL,
    "completed" INTEGER NOT NULL DEFAULT 0,
    "estimatedCharacters" INTEGER NOT NULL,
    "billedCharacters" INTEGER NOT NULL DEFAULT 0,
    "quotaUsed" BIGINT NOT NULL,
    "quotaLimit" BIGINT NOT NULL,
    "pauseRequested" BOOLEAN NOT NULL DEFAULT false,
    "currentKey" TEXT,
    "phase" TEXT,
    "errorCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "finishedAt" TIMESTAMP(3),
    CONSTRAINT "ThemeManualBatch_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ThemeManualBatch_draftId_fkey" FOREIGN KEY ("draftId") REFERENCES "ThemeTranslationDraft"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ThemeManualBatch_draftId_key" ON "ThemeManualBatch"("draftId");
CREATE INDEX "ThemeManualBatch_state_updatedAt_idx" ON "ThemeManualBatch"("state", "updatedAt");
