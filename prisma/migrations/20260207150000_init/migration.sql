-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Platform" AS ENUM ('GOOGLE_MAPS', 'BOOKING', 'TRIPADVISOR', 'EXPEDIA', 'AIRBNB');

-- CreateEnum
CREATE TYPE "ListingStatus" AS ENUM ('PENDING_RESOLVE', 'RESOLVED', 'NEEDS_HUMAN_REVIEW', 'LOCKED', 'SCRAPE_FAILED', 'ACTIVE');

-- CreateEnum
CREATE TYPE "SnapshotSource" AS ENUM ('PROVISIONAL_SEARCH', 'VERIFIED_FROM_REVIEWS');

-- CreateTable
CREATE TABLE "Hotel" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "state" TEXT,
    "website" TEXT,
    "nameNormalized" TEXT NOT NULL,
    "cityNormalized" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Hotel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Group" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Group_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GroupHotel" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "hotelId" TEXT NOT NULL,

    CONSTRAINT "GroupHotel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Listing" (
    "id" TEXT NOT NULL,
    "hotelId" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "listingUrl" TEXT,
    "confidence" DOUBLE PRECISION,
    "status" "ListingStatus" NOT NULL DEFAULT 'PENDING_RESOLVE',
    "locked" BOOLEAN NOT NULL DEFAULT false,
    "platformListingId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Listing_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ListingCandidate" (
    "id" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "candidateUrl" TEXT NOT NULL,
    "rank" INTEGER NOT NULL,
    "score" DOUBLE PRECISION,
    "evidenceUrl" TEXT,
    "evidenceText" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ListingCandidate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Review" (
    "id" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "platformReviewId" TEXT,
    "dedupeKey" TEXT NOT NULL,
    "reviewDate" TIMESTAMP(3),
    "ratingRaw" DOUBLE PRECISION,
    "ratingScale" INTEGER,
    "text" TEXT,
    "language" TEXT,
    "rawJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Review_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ListingSnapshot" (
    "id" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "capturedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "avgRatingRaw" DOUBLE PRECISION,
    "ratingScale" INTEGER,
    "avgRating010" DOUBLE PRECISION,
    "reviewCount" INTEGER,
    "source" "SnapshotSource" NOT NULL,
    "evidenceUrl" TEXT,
    "evidenceSnippet" TEXT,

    CONSTRAINT "ListingSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ThemeSummary" (
    "id" TEXT NOT NULL,
    "cacheKey" TEXT NOT NULL,
    "hotelId" TEXT,
    "groupId" TEXT,
    "platform" "Platform",
    "rangeStart" TIMESTAMP(3) NOT NULL,
    "rangeEnd" TIMESTAMP(3) NOT NULL,
    "summaryText" TEXT NOT NULL,
    "reviewCount" INTEGER NOT NULL,
    "sampleSize" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ThemeSummary_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QueueJob" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "payload" JSONB,
    "result" JSONB,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QueueJob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Hotel_cityNormalized_idx" ON "Hotel"("cityNormalized");

-- CreateIndex
CREATE UNIQUE INDEX "Hotel_nameNormalized_cityNormalized_key" ON "Hotel"("nameNormalized", "cityNormalized");

-- CreateIndex
CREATE UNIQUE INDEX "Group_name_key" ON "Group"("name");

-- CreateIndex
CREATE INDEX "GroupHotel_hotelId_idx" ON "GroupHotel"("hotelId");

-- CreateIndex
CREATE UNIQUE INDEX "GroupHotel_groupId_hotelId_key" ON "GroupHotel"("groupId", "hotelId");

-- CreateIndex
CREATE INDEX "Listing_status_idx" ON "Listing"("status");

-- CreateIndex
CREATE INDEX "Listing_locked_idx" ON "Listing"("locked");

-- CreateIndex
CREATE UNIQUE INDEX "Listing_hotelId_platform_key" ON "Listing"("hotelId", "platform");

-- CreateIndex
CREATE INDEX "ListingCandidate_listingId_rank_idx" ON "ListingCandidate"("listingId", "rank");

-- CreateIndex
CREATE INDEX "Review_listingId_reviewDate_idx" ON "Review"("listingId", "reviewDate");

-- CreateIndex
CREATE UNIQUE INDEX "Review_listingId_dedupeKey_key" ON "Review"("listingId", "dedupeKey");

-- CreateIndex
CREATE INDEX "ListingSnapshot_listingId_capturedAt_idx" ON "ListingSnapshot"("listingId", "capturedAt");

-- CreateIndex
CREATE INDEX "ListingSnapshot_source_idx" ON "ListingSnapshot"("source");

-- CreateIndex
CREATE UNIQUE INDEX "ThemeSummary_cacheKey_key" ON "ThemeSummary"("cacheKey");

-- CreateIndex
CREATE INDEX "ThemeSummary_hotelId_idx" ON "ThemeSummary"("hotelId");

-- CreateIndex
CREATE INDEX "ThemeSummary_groupId_idx" ON "ThemeSummary"("groupId");

-- CreateIndex
CREATE INDEX "ThemeSummary_createdAt_idx" ON "ThemeSummary"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "QueueJob_jobId_key" ON "QueueJob"("jobId");

-- CreateIndex
CREATE INDEX "QueueJob_status_createdAt_idx" ON "QueueJob"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "GroupHotel" ADD CONSTRAINT "GroupHotel_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupHotel" ADD CONSTRAINT "GroupHotel_hotelId_fkey" FOREIGN KEY ("hotelId") REFERENCES "Hotel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Listing" ADD CONSTRAINT "Listing_hotelId_fkey" FOREIGN KEY ("hotelId") REFERENCES "Hotel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ListingCandidate" ADD CONSTRAINT "ListingCandidate_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Review" ADD CONSTRAINT "Review_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ListingSnapshot" ADD CONSTRAINT "ListingSnapshot_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ThemeSummary" ADD CONSTRAINT "ThemeSummary_hotelId_fkey" FOREIGN KEY ("hotelId") REFERENCES "Hotel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ThemeSummary" ADD CONSTRAINT "ThemeSummary_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE CASCADE ON UPDATE CASCADE;

