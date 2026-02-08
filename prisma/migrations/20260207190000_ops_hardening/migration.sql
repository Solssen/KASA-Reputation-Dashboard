-- AlterTable
ALTER TABLE "Listing"
ADD COLUMN "lastResolvedAt" TIMESTAMP(3),
ADD COLUMN "lastScrapedAt" TIMESTAMP(3),
ADD COLUMN "resolveErrorCode" TEXT,
ADD COLUMN "resolveErrorText" TEXT,
ADD COLUMN "scrapeErrorCode" TEXT,
ADD COLUMN "scrapeErrorText" TEXT;

-- AlterTable
ALTER TABLE "QueueJob"
ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "maxAttempts" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN "errorCode" TEXT,
ADD COLUMN "startedAt" TIMESTAMP(3),
ADD COLUMN "completedAt" TIMESTAMP(3),
ADD COLUMN "nextRetryAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "ScrapeRun" (
    "id" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "runId" TEXT,
    "datasetId" TEXT,
    "actorBuildId" TEXT,
    "status" TEXT NOT NULL,
    "errorCode" TEXT,
    "errorText" TEXT,
    "input" JSONB,
    "outputCount" INTEGER,
    "rawRun" JSONB,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScrapeRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Listing_lastResolvedAt_idx" ON "Listing"("lastResolvedAt");

-- CreateIndex
CREATE INDEX "Listing_lastScrapedAt_idx" ON "Listing"("lastScrapedAt");

-- CreateIndex
CREATE INDEX "ScrapeRun_listingId_startedAt_idx" ON "ScrapeRun"("listingId", "startedAt");

-- CreateIndex
CREATE INDEX "ScrapeRun_status_startedAt_idx" ON "ScrapeRun"("status", "startedAt");

-- AddForeignKey
ALTER TABLE "ScrapeRun" ADD CONSTRAINT "ScrapeRun_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

