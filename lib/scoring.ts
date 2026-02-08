import { Listing, ListingSnapshot, Platform, SnapshotSource } from "@prisma/client";
import { ratingTo010 } from "@/lib/normalize";

type ListingWithSnapshots = Listing & { snapshots: ListingSnapshot[] };

export type PlatformScoreBreakdown = {
  platform: Platform;
  rating010: number | null;
  reviewCount: number;
  source: SnapshotSource | null;
  snapshotId: string | null;
};

function pickPreferredSnapshot(snapshots: ListingSnapshot[]) {
  const ordered = [...snapshots].sort((a, b) => b.capturedAt.getTime() - a.capturedAt.getTime());
  const verified = ordered.find((item) => item.source === "VERIFIED_FROM_REVIEWS");
  return verified ?? ordered[0] ?? null;
}

export function computeHotelScore(listings: ListingWithSnapshots[]) {
  const breakdown: PlatformScoreBreakdown[] = [];

  let weightedScoreTotal = 0;
  let totalWeight = 0;

  for (const listing of listings) {
    const snapshot = pickPreferredSnapshot(listing.snapshots);
    const rating010 = snapshot ? ratingTo010(snapshot.avgRatingRaw, snapshot.ratingScale) : null;
    const reviewCount = snapshot?.reviewCount ?? 0;

    if (rating010 !== null && reviewCount > 0) {
      const weight = reviewCount;
      weightedScoreTotal += rating010 * weight;
      totalWeight += weight;
    }

    breakdown.push({
      platform: listing.platform,
      rating010,
      reviewCount,
      source: snapshot?.source ?? null,
      snapshotId: snapshot?.id ?? null,
    });
  }

  return {
    score010: totalWeight > 0 ? Number((weightedScoreTotal / totalWeight).toFixed(3)) : null,
    totalReviewCount: breakdown.reduce((sum, item) => sum + item.reviewCount, 0),
    breakdown,
  };
}

export function computeGroupScore(hotels: Array<{ listings: ListingWithSnapshots[] }>) {
  let scoreWeightTotal = 0;
  let weightedScoreSum = 0;

  for (const hotel of hotels) {
    const hotelScore = computeHotelScore(hotel.listings);
    if (hotelScore.score010 !== null && hotelScore.totalReviewCount > 0) {
      const weight = hotelScore.totalReviewCount;
      weightedScoreSum += hotelScore.score010 * weight;
      scoreWeightTotal += weight;
    }
  }

  return scoreWeightTotal > 0 ? Number((weightedScoreSum / scoreWeightTotal).toFixed(3)) : null;
}
