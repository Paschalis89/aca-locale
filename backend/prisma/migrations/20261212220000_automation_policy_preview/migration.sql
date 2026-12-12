-- R4.8A.11C: inert merchant configuration and manual read-only simulation history.
CREATE TABLE "AutomationPolicy" (
  "id" TEXT NOT NULL, "shopId" TEXT NOT NULL, "scope" TEXT NOT NULL DEFAULT 'SELECTED',
  "resourceTypes" JSONB NOT NULL, "mode" TEXT NOT NULL DEFAULT 'DETECT',
  "intervalHours" INTEGER NOT NULL DEFAULT 6, "enabled" BOOLEAN NOT NULL DEFAULT false,
  "autoApprove" BOOLEAN NOT NULL DEFAULT false, "autoPublish" BOOLEAN NOT NULL DEFAULT false,
  "targetLocale" TEXT NOT NULL DEFAULT 'en',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AutomationPolicy_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AutomationPolicy_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AutomationPolicy_safe_mode" CHECK ("mode" = 'DETECT' AND "enabled" = false AND "autoApprove" = false AND "autoPublish" = false),
  CONSTRAINT "AutomationPolicy_interval" CHECK ("intervalHours" IN (6,12,24)),
  CONSTRAINT "AutomationPolicy_scope" CHECK ("scope" IN ('ALL','SELECTED'))
);
CREATE UNIQUE INDEX "AutomationPolicy_shopId_key" ON "AutomationPolicy"("shopId");
CREATE TABLE "AutomationSimulation" (
  "id" TEXT NOT NULL, "shopId" TEXT NOT NULL, "scope" TEXT NOT NULL,
  "resourceTypes" JSONB NOT NULL, "targetLocale" TEXT NOT NULL,
  "inspectedEvents" INTEGER NOT NULL, "matchingEvents" INTEGER NOT NULL,
  "truncated" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AutomationSimulation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AutomationSimulation_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "AutomationSimulation_shopId_createdAt_idx" ON "AutomationSimulation"("shopId", "createdAt");
