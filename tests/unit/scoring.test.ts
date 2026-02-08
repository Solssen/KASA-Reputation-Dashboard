import { ListingStatus, Platform, SnapshotSource } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { computeHotelScore } from "@/lib/scoring";

function makeListing(params: {
  platform: Platform;
  reviewCount: number;
  ratingRaw: number;
  ratingScale: number;
  source?: SnapshotSource;
}) {
  return {
    id: `${params.platform}-id`,
    hotelId: "hotel-id",
    platform: params.platform,
    listingUrl: null,
    confidence: null,
    status: "ACTIVE" as ListingStatus,
    locked: false,
    platformListingId: null,
    createdAt: new Date("2026-02-01T00:00:00.000Z"),
    updatedAt: new Date("2026-02-01T00:00:00.000Z"),
    lastResolvedAt: null,
    lastScrapedAt: null,
    resolveErrorCode: null,
    resolveErrorText: null,
    scrapeErrorCode: null,
    scrapeErrorText: null,
    snapshots: [
      {
        id: `${params.platform}-snapshot`,
        listingId: `${params.platform}-id`,
        capturedAt: new Date("2026-02-01T00:00:00.000Z"),
        avgRatingRaw: params.ratingRaw,
        ratingScale: params.ratingScale,
        avgRating010: (params.ratingRaw / params.ratingScale) * 10,
        reviewCount: params.reviewCount,
        source: params.source ?? "VERIFIED_FROM_REVIEWS",
        evidenceUrl: null,
        evidenceSnippet: null,
      },
    ],
  };
}

describe("computeHotelScore", () => {
  it("uses review-count weighted average across channels", () => {
    const listings = [
      makeListing({
        platform: "GOOGLE_MAPS",
        reviewCount: 1000,
        ratingRaw: 4.5,
        ratingScale: 5,
      }),
      makeListing({
        platform: "BOOKING",
        reviewCount: 100,
        ratingRaw: 8,
        ratingScale: 10,
      }),
    ];

    const result = computeHotelScore(listings);

    // (9.0*1000 + 8.0*100) / 1100 = 8.909...
    expect(result.score010).toBeCloseTo(8.909, 3);
    expect(result.totalReviewCount).toBe(1100);
  });
});
