-- CreateTable
CREATE TABLE "GscConnection" (
    "shopId" TEXT NOT NULL,
    "refreshCipher" TEXT NOT NULL,
    "properties" JSONB NOT NULL,
    "property" TEXT,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "nextSyncAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GscConnection_pkey" PRIMARY KEY ("shopId")
);

-- CreateTable
CREATE TABLE "GscOAuthAttempt" (
    "ticketHash" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "stateHash" TEXT,
    "proofHash" TEXT,
    "verifierCipher" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'CREATED',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GscOAuthAttempt_pkey" PRIMARY KEY ("ticketHash")
);

-- CreateTable
CREATE TABLE "GscReport" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "property" TEXT NOT NULL,
    "filters" JSONB NOT NULL,
    "status" TEXT NOT NULL,
    "origin" TEXT NOT NULL,
    "report" JSONB,
    "errorCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "GscReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GscDay" (
    "shopId" TEXT NOT NULL,
    "property" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "metrics" JSONB NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GscDay_pkey" PRIMARY KEY ("shopId","property","day")
);

-- CreateTable
CREATE TABLE "GscInspection" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "property" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "result" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GscInspection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GscResourceLink" (
    "shopId" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "locale" TEXT NOT NULL,
    "urls" JSONB NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GscResourceLink_pkey" PRIMARY KEY ("shopId","resourceId","locale")
);

-- CreateIndex
CREATE INDEX "GscConnection_enabled_nextSyncAt_idx" ON "GscConnection"("enabled", "nextSyncAt");

-- CreateIndex
CREATE UNIQUE INDEX "GscOAuthAttempt_stateHash_key" ON "GscOAuthAttempt"("stateHash");

-- CreateIndex
CREATE INDEX "GscOAuthAttempt_shopId_createdAt_idx" ON "GscOAuthAttempt"("shopId", "createdAt");

-- CreateIndex
CREATE INDEX "GscReport_shopId_property_createdAt_idx" ON "GscReport"("shopId", "property", "createdAt");

-- CreateIndex
CREATE INDEX "GscReport_shopId_status_createdAt_idx" ON "GscReport"("shopId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "GscInspection_shopId_property_url_createdAt_idx" ON "GscInspection"("shopId", "property", "url", "createdAt");

-- AddForeignKey
ALTER TABLE "GscConnection" ADD CONSTRAINT "GscConnection_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GscOAuthAttempt" ADD CONSTRAINT "GscOAuthAttempt_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GscReport" ADD CONSTRAINT "GscReport_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GscDay" ADD CONSTRAINT "GscDay_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GscInspection" ADD CONSTRAINT "GscInspection_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GscResourceLink" ADD CONSTRAINT "GscResourceLink_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;
