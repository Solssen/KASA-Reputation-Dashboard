import crypto from "node:crypto";
import { Listing, Platform, Prisma } from "@prisma/client";
import { runApifyActor } from "@/lib/apify";
import { buildApifyInput } from "@/lib/apify-input";
import { AppFailure, classifyApifyError } from "@/lib/failure";
import { logError, logInfo, logWarn } from "@/lib/logger";
import { normalizeComparable, normalizeText, ratingTo010 } from "@/lib/normalize";
import { normalizePlatformUrl } from "@/lib/platform-url";
import { prisma } from "@/lib/prisma";
import { extractReviewTextFromRawObject } from "@/lib/review-text";

const PLATFORM_DEFAULT_SCALE: Record<Platform, number> = {
  GOOGLE_MAPS: 5,
  BOOKING: 10,
  TRIPADVISOR: 5,
  EXPEDIA: 5,
  AIRBNB: 5,
};

const APIFY_ACTOR_BY_PLATFORM: Record<Platform, string> = {
  GOOGLE_MAPS: "compass/google-maps-reviews-scraper",
  AIRBNB: "tri_angle/airbnb-reviews-scraper",
  BOOKING: "voyager/booking-reviews-scraper",
  TRIPADVISOR: "maxcopell/tripadvisor-reviews",
  EXPEDIA: "memo23/expedia-scraper",
};

const MAX_REVIEWS_PER_SCRAPE: Record<Platform, number> = {
  GOOGLE_MAPS: 3000,
  AIRBNB: 1500,
  BOOKING: 2000,
  TRIPADVISOR: 1500,
  EXPEDIA: 1500,
};

function toDate(value: unknown): Date | null {
  if (!value) {
    return null;
  }

  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function parseNumberLoose(value: unknown): number | null {
  if (value === null || value === undefined) {
    return null;
  }

  const text = String(value).trim().replace(",", ".");
  if (!text) {
    return null;
  }

  const match = text.match(/-?\d+(?:\.\d+)?/);
  if (!match) {
    return null;
  }

  const parsed = Number.parseFloat(match[0]);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseCountLoose(value: unknown): number | null {
  if (value === null || value === undefined) {
    return null;
  }

  const text = String(value).trim().replace(/,/g, "").toLowerCase();
  if (!text) {
    return null;
  }

  const match = text.match(/(-?\d+(?:\.\d+)?)([km])?/i);
  if (!match) {
    return null;
  }

  const base = Number.parseFloat(match[1]);
  if (!Number.isFinite(base)) {
    return null;
  }

  const suffix = match[2]?.toLowerCase();
  const multiplier = suffix === "k" ? 1_000 : suffix === "m" ? 1_000_000 : 1;
  const parsed = Math.round(base * multiplier);
  return parsed >= 0 ? parsed : null;
}

function parseRatio(value: unknown): { ratingRaw: number; ratingScale: number } | null {
  if (value === null || value === undefined) {
    return null;
  }

  const text = String(value).trim().replace(",", ".");
  const match = text.match(/(-?\d+(?:\.\d+)?)\s*\/\s*(-?\d+(?:\.\d+)?)/);
  if (!match) {
    return null;
  }

  const ratingRaw = Number.parseFloat(match[1]);
  const ratingScale = Number.parseFloat(match[2]);
  if (!Number.isFinite(ratingRaw) || !Number.isFinite(ratingScale) || ratingScale <= 0) {
    return null;
  }

  return { ratingRaw, ratingScale };
}

function parseHeadlineAggregateFromRaw(rawJson: Prisma.JsonValue | null, platform: Platform) {
  if (!rawJson || typeof rawJson !== "object" || Array.isArray(rawJson)) {
    return null;
  }

  const raw = rawJson as Record<string, unknown>;
  const defaultScale = PLATFORM_DEFAULT_SCALE[platform];

  const ratingCandidates = [
    raw.totalScore,
    raw.averageRating,
    raw.avgRating,
    raw.overallRating,
    raw.headlineRating,
    raw.rating,
    raw.score,
  ];
  const scaleCandidates = [raw.ratingScale, raw.maxRating, raw.scale, raw.outOf, raw.bestRating];
  const countCandidates = [
    raw.reviewsCount,
    raw.reviewCount,
    raw.totalReviews,
    raw.totalReviewCount,
    raw.numberOfReviews,
    raw.user_ratings_total,
    raw.ratingsCount,
    raw.ratingCount,
  ];

  let ratingRaw: number | null = null;
  let ratingScale = defaultScale;

  for (const candidate of ratingCandidates) {
    const ratio = parseRatio(candidate);
    if (ratio) {
      ratingRaw = ratio.ratingRaw;
      ratingScale = Math.round(ratio.ratingScale);
      break;
    }
  }

  if (ratingRaw === null) {
    ratingRaw = ratingCandidates.map((candidate) => parseNumberLoose(candidate)).find((value) => value !== null) ?? null;
    const explicitScale =
      scaleCandidates.map((candidate) => parseNumberLoose(candidate)).find((value) => value !== null) ?? null;
    if (explicitScale !== null) {
      ratingScale = Math.round(explicitScale);
    }
  }

  const reviewCount = countCandidates.map((candidate) => parseCountLoose(candidate)).find((value) => value !== null) ?? null;

  if (ratingRaw === null || !Number.isFinite(ratingRaw) || ratingScale <= 0 || reviewCount === null || reviewCount <= 0) {
    return null;
  }

  if (ratingRaw < 0 || ratingRaw > ratingScale * 2) {
    return null;
  }

  return {
    ratingRaw,
    ratingScale,
    reviewCount,
  };
}

function parseRatingFieldsFromRaw(raw: Record<string, unknown>, platform: Platform) {
  const defaultScale = PLATFORM_DEFAULT_SCALE[platform];
  const ratingCandidates = [raw.rating, raw.score, raw.stars, raw.overallRating, raw.hotelRating];
  const scaleCandidates = [raw.ratingScale, raw.scale, raw.maxRating, raw.outOf, raw.bestRating];

  for (const candidate of ratingCandidates) {
    const ratio = parseRatio(candidate);
    if (ratio) {
      return {
        ratingRaw: ratio.ratingRaw,
        ratingScale: Math.round(ratio.ratingScale),
      };
    }
  }

  const ratingRaw = ratingCandidates.map((candidate) => parseNumberLoose(candidate)).find((value) => value !== null) ?? null;
  const explicitScale =
    scaleCandidates.map((candidate) => parseNumberLoose(candidate)).find((value) => value !== null) ?? null;

  if (ratingRaw === null) {
    return {
      ratingRaw: null,
      ratingScale: explicitScale !== null ? Math.round(explicitScale) : defaultScale,
    };
  }

  const ratingScale = explicitScale !== null ? Math.round(explicitScale) : defaultScale;
  return { ratingRaw, ratingScale };
}

function parseRatingFromStoredReview(params: {
  ratingRaw: number | null;
  ratingScale: number | null;
  rawJson: Prisma.JsonValue | null;
  platform: Platform;
}) {
  if (params.rawJson && typeof params.rawJson === "object" && !Array.isArray(params.rawJson)) {
    const parsed = parseRatingFieldsFromRaw(params.rawJson as Record<string, unknown>, params.platform);
    if (parsed.ratingRaw !== null && parsed.ratingScale > 0) {
      return parsed;
    }
  }

  if (params.ratingRaw !== null) {
    return {
      ratingRaw: params.ratingRaw,
      ratingScale: params.ratingScale ?? PLATFORM_DEFAULT_SCALE[params.platform],
    };
  }

  return {
    ratingRaw: null,
    ratingScale: params.ratingScale ?? PLATFORM_DEFAULT_SCALE[params.platform],
  };
}

function firstTruthyString(candidates: unknown[]) {
  for (const value of candidates) {
    const text = normalizeText(value);
    if (text) {
      return text;
    }
  }
  return null;
}

function getNestedObjectValue(object: Record<string, unknown>, key: string) {
  const value = object[key];
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function extractReviewFields(raw: Record<string, unknown>, listing: Pick<Listing, "id" | "platform">) {
  const userObject = getNestedObjectValue(raw, "user");
  const reviewerObject = getNestedObjectValue(raw, "reviewer");

  const platformReviewId = firstTruthyString([
    raw.reviewId,
    raw.review_id,
    raw.id,
    raw.uuid,
    raw.uid,
    raw.reviewsId,
    raw.reviewUuid,
  ]);

  const text = extractReviewTextFromRawObject(raw);
  const title = firstTruthyString([raw.reviewTitle, raw.title, raw.headline, raw.subject]);
  const rating = parseRatingFieldsFromRaw(raw, listing.platform);
  const reviewDate = toDate(
    raw.publishedAtDate ??
      raw.date ??
      raw.reviewDate ??
      raw.publishedAt ??
      raw.published_at ??
      raw.createdAt ??
      raw.created_at ??
      raw.timestamp ??
      raw.datePublished,
  );
  const language = firstTruthyString([raw.language, raw.lang, raw.locale]);
  const reviewerName = firstTruthyString([
    raw.userName,
    raw.authorName,
    raw.author,
    raw.reviewerName,
    raw.username,
    userObject?.name,
    userObject?.fullName,
    userObject?.username,
    reviewerObject?.name,
    reviewerObject?.fullName,
    reviewerObject?.username,
  ]);
  const permalink = firstTruthyString([raw.reviewUrl, raw.url, raw.link, raw.permalink]);

  const dedupeKey =
    platformReviewId ??
    crypto
      .createHash("sha256")
      .update(
        [
          listing.id,
          normalizeComparable(reviewerName ?? ""),
          normalizeComparable(text ?? ""),
          normalizeComparable(title ?? ""),
          normalizeComparable(permalink ?? ""),
          rating.ratingRaw ?? "",
          reviewDate ? reviewDate.toISOString().slice(0, 10) : "",
        ].join("|"),
      )
      .digest("hex");

  return {
    platformReviewId,
    dedupeKey,
    reviewDate,
    ratingRaw: rating.ratingRaw,
    ratingScale: rating.ratingScale,
    text,
    language,
    rawJson: raw,
  };
}

function pickDominantAggregate(
  aggregates: Array<{
    ratingRaw: number;
    ratingScale: number;
    reviewCount: number;
  }>,
) {
  if (aggregates.length === 0) {
    return null;
  }

  const buckets = new Map<
    string,
    {
      freq: number;
      value: {
        ratingRaw: number;
        ratingScale: number;
        reviewCount: number;
      };
    }
  >();

  for (const aggregate of aggregates) {
    const key = `${aggregate.ratingRaw.toFixed(4)}|${aggregate.ratingScale}|${aggregate.reviewCount}`;
    const existing = buckets.get(key);
    if (existing) {
      existing.freq += 1;
      continue;
    }

    buckets.set(key, {
      freq: 1,
      value: aggregate,
    });
  }

  return [...buckets.values()]
    .sort((a, b) => {
      if (b.freq !== a.freq) {
        return b.freq - a.freq;
      }
      return b.value.reviewCount - a.value.reviewCount;
    })[0]?.value ?? null;
}

async function recomputeVerifiedSnapshot(listingId: string, platform: Platform) {
  const reviews = await prisma.review.findMany({
    where: {
      listingId,
    },
    select: {
      ratingRaw: true,
      ratingScale: true,
      rawJson: true,
    },
  });

  const aggregate = pickDominantAggregate(
    reviews
      .map((review) => parseHeadlineAggregateFromRaw(review.rawJson, platform))
      .filter((item): item is { ratingRaw: number; ratingScale: number; reviewCount: number } => item !== null),
  );

  if (aggregate) {
    return prisma.listingSnapshot.create({
      data: {
        listingId,
        avgRatingRaw: aggregate.ratingRaw,
        ratingScale: aggregate.ratingScale,
        avgRating010: ratingTo010(aggregate.ratingRaw, aggregate.ratingScale),
        reviewCount: aggregate.reviewCount,
        source: "VERIFIED_FROM_REVIEWS",
        evidenceSnippet: "Computed from scraped headline aggregate fields",
      },
    });
  }

  const normalizedRatings = reviews
    .map((review) =>
      parseRatingFromStoredReview({
        ratingRaw: review.ratingRaw,
        ratingScale: review.ratingScale,
        rawJson: review.rawJson,
        platform,
      }),
    )
    .filter((item): item is { ratingRaw: number; ratingScale: number } => item.ratingRaw !== null && Number.isFinite(item.ratingRaw));

  if (normalizedRatings.length === 0) {
    return null;
  }

  const total = normalizedRatings.reduce((sum, review) => sum + review.ratingRaw, 0);
  const avgRatingRaw = Number((total / normalizedRatings.length).toFixed(4));

  const nonNullScales = normalizedRatings
    .map((review) => review.ratingScale)
    .filter((value): value is number => typeof value === "number" && Number.isFinite(value));

  const ratingScaleBuckets = nonNullScales.length
    ? nonNullScales.reduce((acc, value) => {
        acc[value] = (acc[value] ?? 0) + 1;
        return acc;
      }, {} as Record<number, number>)
    : null;

  const dominantScale = ratingScaleBuckets
    ? Number(
        Object.entries(ratingScaleBuckets)
          .sort((a, b) => b[1] - a[1])[0]?.[0] ?? PLATFORM_DEFAULT_SCALE[platform],
      )
    : PLATFORM_DEFAULT_SCALE[platform];

  const reviewCount = normalizedRatings.length;

  return prisma.listingSnapshot.create({
    data: {
      listingId,
      avgRatingRaw,
      ratingScale: dominantScale,
      avgRating010: ratingTo010(avgRatingRaw, dominantScale),
      reviewCount,
      source: "VERIFIED_FROM_REVIEWS",
      evidenceSnippet: `Computed from ${reviewCount} stored reviews`,
    },
  });
}

export async function scrapeReviewsForListing(listingId: string) {
  const listing = await prisma.listing.findUnique({
    where: { id: listingId },
    select: {
      id: true,
      platform: true,
      listingUrl: true,
      status: true,
    },
  });

  if (!listing) {
    throw new Error("Listing not found");
  }

  const validatedUrl = normalizePlatformUrl(listing.platform, listing.listingUrl);
  if (!validatedUrl.ok || !validatedUrl.normalizedUrl) {
    await prisma.listing.update({
      where: { id: listing.id },
      data: {
        status: "SCRAPE_FAILED",
        scrapeErrorCode: "INVALID_URL",
        scrapeErrorText: validatedUrl.reason,
        lastScrapedAt: new Date(),
      },
    });
    throw new AppFailure({
      message: validatedUrl.reason ?? "Listing URL is invalid for this platform",
      code: "INVALID_URL",
      retryable: false,
    });
  }

  if (listing.listingUrl !== validatedUrl.normalizedUrl) {
    await prisma.listing.update({
      where: { id: listing.id },
      data: {
        listingUrl: validatedUrl.normalizedUrl,
      },
    });
  }

  const actorId = APIFY_ACTOR_BY_PLATFORM[listing.platform];
  const latestSnapshot = await prisma.listingSnapshot.findFirst({
    where: { listingId: listing.id },
    orderBy: { capturedAt: "desc" },
    select: { reviewCount: true },
  });

  const baseMaxReviews = MAX_REVIEWS_PER_SCRAPE[listing.platform];
  const targetReviewCount = latestSnapshot?.reviewCount ?? 0;
  const requestedMaxReviews = Math.min(5_000, Math.max(baseMaxReviews, targetReviewCount + 100));

  const actorInput = buildApifyInput({
    platform: listing.platform,
    url: validatedUrl.normalizedUrl,
    maxReviews: requestedMaxReviews,
  });

  const scrapeRun = await prisma.scrapeRun.create({
    data: {
      listingId: listing.id,
      actorId,
      status: "running",
      input: actorInput as Prisma.InputJsonValue,
    },
    select: { id: true },
  });

  let rawRun: Record<string, unknown> | null = null;
  let runId: string | null = null;
  let datasetId: string | null = null;
  let actorBuildId: string | null = null;
  let items: unknown[] = [];

  try {
    const response = await runApifyActor(actorId, actorInput);
    items = response.items;
    rawRun = response.run.rawRun;
    runId = response.run.runId;
    datasetId = response.run.datasetId;
    actorBuildId = response.run.actorBuildId;
  } catch (error) {
    const failure = classifyApifyError(error);

    await prisma.scrapeRun.update({
      where: { id: scrapeRun.id },
      data: {
        status: "failed",
        runId,
        datasetId,
        actorBuildId,
        rawRun: rawRun as Prisma.InputJsonValue | undefined,
        errorCode: failure.code,
        errorText: failure.message.slice(0, 1000),
        finishedAt: new Date(),
      },
    });

    await prisma.listing.update({
      where: { id: listing.id },
      data: {
        status: "SCRAPE_FAILED",
        scrapeErrorCode: failure.code,
        scrapeErrorText: failure.message.slice(0, 1000),
        lastScrapedAt: new Date(),
      },
    });

    logWarn({
      event: "scrape.failed",
      listingId: listing.id,
      platform: listing.platform,
      actorId,
      errorCode: failure.code,
      message: failure.message,
    });

    throw failure;
  }

  const normalizedRows = items
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item) => extractReviewFields(item, listing));

  if (normalizedRows.length === 0) {
    const failure = new AppFailure({
      message: "Scraper returned no review rows to ingest",
      code: "PARSER_EMPTY",
      retryable: true,
    });

    await prisma.scrapeRun.update({
      where: { id: scrapeRun.id },
      data: {
        status: "failed",
        runId,
        datasetId,
        actorBuildId,
        rawRun: rawRun as Prisma.InputJsonValue | undefined,
        outputCount: 0,
        errorCode: failure.code,
        errorText: failure.message,
        finishedAt: new Date(),
      },
    });

    await prisma.listing.update({
      where: { id: listing.id },
      data: {
        status: "SCRAPE_FAILED",
        scrapeErrorCode: failure.code,
        scrapeErrorText: failure.message,
        lastScrapedAt: new Date(),
      },
    });

    throw failure;
  }

  let inserted = 0;
  for (const row of normalizedRows) {
    try {
      await prisma.review.create({
        data: {
          listingId: listing.id,
          platformReviewId: row.platformReviewId,
          dedupeKey: row.dedupeKey,
          reviewDate: row.reviewDate,
          ratingRaw: row.ratingRaw,
          ratingScale: row.ratingScale,
          text: row.text,
          language: row.language,
          rawJson: row.rawJson as Prisma.InputJsonValue,
        },
      });
      inserted += 1;
    } catch {
      continue;
    }
  }

  const snapshot = await recomputeVerifiedSnapshot(listing.id, listing.platform);
  const now = new Date();

  await prisma.scrapeRun.update({
    where: { id: scrapeRun.id },
    data: {
      status: "completed",
      runId,
      datasetId,
      actorBuildId,
      rawRun: rawRun as Prisma.InputJsonValue | undefined,
      outputCount: normalizedRows.length,
      finishedAt: now,
    },
  });

  await prisma.listing.update({
    where: { id: listing.id },
    data: {
      status: snapshot ? "ACTIVE" : "SCRAPE_FAILED",
      scrapeErrorCode: snapshot ? null : "PARSER_EMPTY",
      scrapeErrorText: snapshot ? null : "No valid ratings found in scraped review rows",
      lastScrapedAt: now,
    },
  });

  if (!snapshot) {
    logWarn({
      event: "scrape.completed_without_snapshot",
      listingId: listing.id,
      platform: listing.platform,
      inserted,
      fetched: normalizedRows.length,
      requestedMaxReviews,
    });
  } else {
    logInfo({
      event: "scrape.completed",
      listingId: listing.id,
      platform: listing.platform,
      inserted,
      fetched: normalizedRows.length,
      requestedMaxReviews,
      snapshotId: snapshot.id,
    });
  }

  return {
    inserted,
    totalFetched: normalizedRows.length,
    verifiedSnapshotId: snapshot?.id ?? null,
    scrapeRunId: scrapeRun.id,
    actorId,
    requestedMaxReviews,
  };
}

export function mapScrapeErrorCode(error: unknown) {
  const failure = classifyApifyError(error);
  logError({
    event: "scrape.error_classified",
    errorCode: failure.code,
    message: failure.message,
  });
  return failure.code;
}
