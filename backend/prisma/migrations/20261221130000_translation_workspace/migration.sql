-- Additive local workspace history, with no change to translation or publication state.
CREATE TABLE "TranslationWorkspaceEvent" (
    "id" SERIAL NOT NULL,
    "shopId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "workId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "field" TEXT,
    "actorId" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TranslationWorkspaceEvent_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "TranslationWorkspaceEvent_kind_check" CHECK ("kind" IN ('STANDARD','THEME')),
    CONSTRAINT "TranslationWorkspaceEvent_action_check" CHECK ("action" IN ('ARCHIVE','RESTORE','DISCARD')),
    CONSTRAINT "TranslationWorkspaceEvent_field_check" CHECK (("action" = 'DISCARD') = ("field" IS NOT NULL)),
    CONSTRAINT "TranslationWorkspaceEvent_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "TranslationWorkspaceEvent_shopId_kind_workId_id_idx" ON "TranslationWorkspaceEvent"("shopId","kind","workId","id");
CREATE INDEX "TranslationWorkspaceEvent_shopId_id_idx" ON "TranslationWorkspaceEvent"("shopId","id");
