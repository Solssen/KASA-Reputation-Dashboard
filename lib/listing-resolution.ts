import { Hotel, Listing, Platform } from "@prisma/client";
import { z } from "zod";
import { getEnv } from "@/lib/env";
import { classifyResolveError } from "@/lib/failure";
import { logInfo, logWarn } from "@/lib/logger";
import { normalizeComparable, ratingTo010, safeParseFloat, safeParseReviewCount } from "@/lib/normalize";
import { runStrictJsonResponse } from "@/lib/openai";
import { normalizeAnyUrl, normalizePlatformUrl } from "@/lib/platform-url";
import { prisma } from "@/lib/prisma";

const RESOLVE_CONFIDENCE_THRESHOLD = 0.75;

const resolveResponseSchema = z.object({
  best_url: z.string().optional().nullable(),
  confidence: z.number().min(0).max(1),
  headline_rating_value: z.union([z.number(), z.string(), z.null()]).optional(),
  headline_rating_scale: z.union([z.number(), z.string(), z.null()]).optional(),
  headline_review_count: z.union([z.number(), z.string(), z.null()]).optional(),
  evidence_url: z.string().optional().nullable(),
  evidence_snippet: z.string().optional().nullable(),
  candidates: z
    .array(
      z.object({
        url: z.string(),
        score: z.union([z.number(), z.string(), z.null()]).optional(),
        evidence_url: z.string().optional().nullable(),
        evidence_snippet: z.string().optional().nullable(),
      }),
    )
    .optional()
    .default([]),
});

type ResolveResult = {
  listing: Listing;
  locked: boolean;
  status: string;
};

const PLATFORM_CONFIG: Record<Exclude<Platform, "GOOGLE_MAPS">, { domains: string[]; expectedScale: 5 | 10; label: string }> = {
  BOOKING: {
    domains: ["booking.com"],
    expectedScale: 10,
    label: "Booking.com",
  },
  TRIPADVISOR: {
    domains: ["tripadvisor.com"],
    expectedScale: 5,
    label: "TripAdvisor",
  },
  EXPEDIA: {
    domains: ["expedia.com", "hotels.com"],
    expectedScale: 5,
    label: "Expedia/Hotels.com",
  },
  AIRBNB: {
    domains: ["airbnb.com"],
    expectedScale: 5,
    label: "Airbnb",
  },
};

function clampConfidence(value: number) {
  return Math.max(0, Math.min(1, value));
}

function cleanUrl(value: string | null | undefined) {
  return normalizeAnyUrl(value);
}

function safeScale(value: number | null, fallback: 5 | 10) {
  if (value === 5 || value === 10) {
    return value;
  }
  return fallback;
}

function hotelDescriptor(hotel: Pick<Hotel, "name" | "city" | "state" | "website">) {
  return [
    `Name: ${hotel.name}`,
    `City: ${hotel.city}`,
    hotel.state ? `State: ${hotel.state}` : null,
    hotel.website ? `Website: ${hotel.website}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

async function resolveViaOpenAi(params: {
  hotel: Pick<Hotel, "id" | "name" | "city" | "state" | "website">;
  platform: Exclude<Platform, "GOOGLE_MAPS">;
}) {
  const config = PLATFORM_CONFIG[params.platform];

  const prompt = [
    "Find the correct listing URL for this hotel on the target platform.",
    "Return STRICT JSON only, no markdown.",
    "Hotel:",
    hotelDescriptor(params.hotel),
    `Platform: ${config.label}`,
    "Output schema:",
    '{"best_url":"string|null","confidence":0.0,"headline_rating_value":0.0,"headline_rating_scale":5,"headline_review_count":123,"evidence_url":"string|null","evidence_snippet":"string|null","candidates":[{"url":"string","score":0.0,"evidence_url":"string|null","evidence_snippet":"string|null"}]}',
    "Rules:",
    "- best_url must be a canonical listing/property page.",
    "- confidence is 0..1.",
    `- headline_rating_scale must be ${config.expectedScale}.`,
    "- headline_review_count must be an integer (no commas, no K).",
    "- include 3 to 5 candidate objects.",
    "- if uncertain, set best_url=null and confidence<=0.5.",
  ].join("\n");

  const { parsed } = await runStrictJsonResponse({
    prompt,
    schema: resolveResponseSchema,
    allowedDomains: config.domains,
  });

  const ratingValue = safeParseFloat(parsed.headline_rating_value);
  const ratingScale = safeScale(safeParseFloat(parsed.headline_rating_scale), config.expectedScale);
  const reviewCount = safeParseReviewCount(parsed.headline_review_count);

  return {
    bestUrl: cleanUrl(parsed.best_url),
    confidence: clampConfidence(parsed.confidence),
    headlineRatingValue: ratingValue,
    headlineRatingScale: ratingScale,
    headlineReviewCount: reviewCount,
    evidenceUrl: cleanUrl(parsed.evidence_url),
    evidenceSnippet: parsed.evidence_snippet?.trim() || null,
    candidates: parsed.candidates.slice(0, 5).map((candidate, idx) => ({
      rank: idx + 1,
      candidateUrl: cleanUrl(candidate.url),
      score: safeParseFloat(candidate.score),
      evidenceUrl: cleanUrl(candidate.evidence_url),
      evidenceText: candidate.evidence_snippet?.trim() || null,
    })),
  };
}

type GooglePlaceResult = {
  id: string;
  displayName?: {
    text?: string;
  };
  formattedAddress?: string;
  rating?: number;
  userRatingCount?: number;
};

function googleMapsUrlForPlaceId(placeId: string) {
  return `https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(placeId)}`;
}

function estimateGoogleConfidence(hotel: Pick<Hotel, "name" | "city">, place: GooglePlaceResult) {
  const hotelTokens = normalizeComparable(hotel.name)
    .split(" ")
    .filter((token) => token.length >= 3);

  const placeName = normalizeComparable(place.displayName?.text ?? "");
  const matchedTokens = hotelTokens.filter((token) => placeName.includes(token)).length;

  const tokenScore = hotelTokens.length ? matchedTokens / hotelTokens.length : 0;
  const cityScore = normalizeComparable(place.formattedAddress ?? "").includes(normalizeComparable(hotel.city)) ? 0.2 : 0;
  const ratingScore = typeof place.rating === "number" ? 0.1 : 0;

  return clampConfidence(tokenScore * 0.7 + cityScore + ratingScore);
}

async function searchGooglePlaces(hotel: Pick<Hotel, "name" | "city" | "state">) {
  const env = getEnv();
  const textQuery = [hotel.name, hotel.city, hotel.state].filter(Boolean).join(" ");

  const response = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "X-Goog-Api-Key": env.GOOGLE_MAPS_API_KEY,
      "X-Goog-FieldMask": "places.id,places.displayName,places.formattedAddress,places.rating,places.userRatingCount",
    },
    body: JSON.stringify({
      textQuery,
      maxResultCount: 5,
    }),
  });

  if (!response.ok) {
    throw new Error(`Google Places search failed: ${response.status}`);
  }

  const payload = (await response.json()) as { places?: GooglePlaceResult[] };
  return payload.places ?? [];
}

async function fallbackGoogleViaOpenAi(hotel: Pick<Hotel, "id" | "name" | "city" | "state" | "website">) {
  const prompt = [
    "Find the Google Maps listing URL for this hotel.",
    "Return STRICT JSON only.",
    hotelDescriptor(hotel),
    "Schema:",
    '{"best_url":"string|null","confidence":0.0,"headline_rating_value":0.0,"headline_rating_scale":5,"headline_review_count":123,"evidence_url":"string|null","evidence_snippet":"string|null","candidates":[{"url":"string","score":0.0,"evidence_url":"string|null","evidence_snippet":"string|null"}] }',
    "Rules:",
    "- allowed URLs must be google.com/maps place URLs",
    "- confidence should be low if not strongly matched",
    "- review count must be integer",
  ].join("\n");

  const { parsed } = await runStrictJsonResponse({
    prompt,
    schema: resolveResponseSchema,
    allowedDomains: ["google.com", "maps.google.com"],
  });

  return {
    bestUrl: cleanUrl(parsed.best_url),
    confidence: Math.min(clampConfidence(parsed.confidence), 0.6),
    headlineRatingValue: safeParseFloat(parsed.headline_rating_value),
    headlineRatingScale: safeScale(safeParseFloat(parsed.headline_rating_scale), 5),
    headlineReviewCount: safeParseReviewCount(parsed.headline_review_count),
    evidenceUrl: cleanUrl(parsed.evidence_url),
    evidenceSnippet: parsed.evidence_snippet?.trim() || null,
    platformListingId: null as string | null,
    candidates: parsed.candidates.slice(0, 5).map((candidate, idx) => ({
      rank: idx + 1,
      candidateUrl: cleanUrl(candidate.url),
      score: safeParseFloat(candidate.score),
      evidenceUrl: cleanUrl(candidate.evidence_url),
      evidenceText: candidate.evidence_snippet?.trim() || null,
    })),
  };
}

async function resolveGoogle(params: {
  hotel: Pick<Hotel, "id" | "name" | "city" | "state" | "website">;
}) {
  try {
    const places = await searchGooglePlaces(params.hotel);
    const top = places[0];

    if (top?.id) {
      const confidence = estimateGoogleConfidence(params.hotel, top);
      return {
        bestUrl: googleMapsUrlForPlaceId(top.id),
        platformListingId: top.id,
        confidence,
        headlineRatingValue: typeof top.rating === "number" ? top.rating : null,
        headlineRatingScale: 5,
        headlineReviewCount: typeof top.userRatingCount === "number" ? top.userRatingCount : null,
        evidenceUrl: googleMapsUrlForPlaceId(top.id),
        evidenceSnippet: top.formattedAddress ?? top.displayName?.text ?? null,
        candidates: places.slice(0, 5).map((place, idx) => ({
          rank: idx + 1,
          candidateUrl: place.id ? googleMapsUrlForPlaceId(place.id) : null,
          score: estimateGoogleConfidence(params.hotel, place),
          evidenceUrl: place.id ? googleMapsUrlForPlaceId(place.id) : null,
          evidenceText: place.formattedAddress ?? place.displayName?.text ?? null,
        })),
      };
    }
  } catch {
    // handled by fallback
  }

  return fallbackGoogleViaOpenAi(params.hotel);
}

async function persistResolveOutcome(params: {
  hotelId: string;
  platform: Platform;
  bestUrl: string | null;
  confidence: number;
  platformListingId?: string | null;
  headlineRatingValue: number | null;
  headlineRatingScale: number | null;
  headlineReviewCount: number | null;
  evidenceUrl: string | null;
  evidenceSnippet: string | null;
  candidates: Array<{
    rank: number;
    candidateUrl: string | null;
    score: number | null;
    evidenceUrl: string | null;
    evidenceText: string | null;
  }>;
}) {
  const existing = await prisma.listing.findUnique({
    where: {
      hotelId_platform: {
        hotelId: params.hotelId,
        platform: params.platform,
      },
    },
  });

  if (existing?.locked) {
    return {
      listing: existing,
      locked: true,
      status: existing.status,
    } satisfies ResolveResult;
  }

  const validatedBest = params.bestUrl ? normalizePlatformUrl(params.platform, params.bestUrl) : null;
  const resolvedBestUrl = validatedBest?.ok ? validatedBest.normalizedUrl : null;
  const urlIsValid = Boolean(resolvedBestUrl);
  const confidence = urlIsValid ? params.confidence : Math.min(params.confidence, 0.55);

  const nextStatus = resolvedBestUrl && confidence >= RESOLVE_CONFIDENCE_THRESHOLD ? "RESOLVED" : "NEEDS_HUMAN_REVIEW";
  const invalidBestUrlReason = params.bestUrl && !urlIsValid ? validatedBest?.reason ?? "Invalid platform URL" : null;
  const now = new Date();

  const listing = await prisma.listing.upsert({
    where: {
      hotelId_platform: {
        hotelId: params.hotelId,
        platform: params.platform,
      },
    },
    update: {
      listingUrl: resolvedBestUrl,
      confidence,
      status: nextStatus,
      locked: false,
      platformListingId: urlIsValid ? params.platformListingId ?? null : null,
      resolveErrorCode: invalidBestUrlReason ? "INVALID_URL" : null,
      resolveErrorText: invalidBestUrlReason,
      lastResolvedAt: now,
    },
    create: {
      hotelId: params.hotelId,
      platform: params.platform,
      listingUrl: resolvedBestUrl,
      confidence,
      status: nextStatus,
      locked: false,
      platformListingId: urlIsValid ? params.platformListingId ?? null : null,
      resolveErrorCode: invalidBestUrlReason ? "INVALID_URL" : null,
      resolveErrorText: invalidBestUrlReason,
      lastResolvedAt: now,
    },
  });

  await prisma.listingCandidate.deleteMany({ where: { listingId: listing.id } });

  const validCandidates = params.candidates
    .map((candidate) => {
      if (!candidate.candidateUrl) {
        return null;
      }

      const validated = normalizePlatformUrl(params.platform, candidate.candidateUrl);
      if (!validated.ok || !validated.normalizedUrl) {
        return null;
      }

      return {
        listingId: listing.id,
        rank: candidate.rank,
        candidateUrl: validated.normalizedUrl,
        score: candidate.score,
        evidenceUrl: candidate.evidenceUrl,
        evidenceText: candidate.evidenceText,
      };
    })
    .filter((candidate): candidate is NonNullable<typeof candidate> => Boolean(candidate));

  if (validCandidates.length > 0) {
    await prisma.listingCandidate.createMany({ data: validCandidates });
  }

  await prisma.listingSnapshot.create({
    data: {
      listingId: listing.id,
      avgRatingRaw: params.headlineRatingValue,
      ratingScale: params.headlineRatingScale,
      avgRating010: ratingTo010(params.headlineRatingValue, params.headlineRatingScale),
      reviewCount: params.headlineReviewCount,
      source: "PROVISIONAL_SEARCH",
      evidenceUrl: params.evidenceUrl,
      evidenceSnippet: invalidBestUrlReason
        ? `${invalidBestUrlReason}. ${params.evidenceSnippet ?? ""}`.trim()
        : params.evidenceSnippet,
    },
  });

  if (invalidBestUrlReason) {
    logWarn({
      event: "resolve.invalid_best_url",
      hotelId: params.hotelId,
      platform: params.platform,
      reason: invalidBestUrlReason,
    });
  } else {
    logInfo({
      event: "resolve.completed",
      hotelId: params.hotelId,
      listingId: listing.id,
      platform: params.platform,
      status: nextStatus,
      confidence,
    });
  }

  return {
    listing,
    locked: false,
    status: nextStatus,
  } satisfies ResolveResult;
}

export async function resolveHotelPlatform(params: { hotelId: string; platform: Platform }) {
  const hotel = await prisma.hotel.findUnique({
    where: { id: params.hotelId },
    select: {
      id: true,
      name: true,
      city: true,
      state: true,
      website: true,
    },
  });

  if (!hotel) {
    throw new Error("Hotel not found");
  }

  try {
    if (params.platform === "GOOGLE_MAPS") {
      const resolved = await resolveGoogle({ hotel });
      return persistResolveOutcome({
        hotelId: hotel.id,
        platform: "GOOGLE_MAPS",
        bestUrl: resolved.bestUrl,
        confidence: resolved.confidence,
        platformListingId: resolved.platformListingId ?? null,
        headlineRatingValue: resolved.headlineRatingValue,
        headlineRatingScale: resolved.headlineRatingScale,
        headlineReviewCount: resolved.headlineReviewCount,
        evidenceUrl: resolved.evidenceUrl,
        evidenceSnippet: resolved.evidenceSnippet,
        candidates: resolved.candidates,
      });
    }

    const resolved = await resolveViaOpenAi({
      hotel,
      platform: params.platform,
    });

    return persistResolveOutcome({
      hotelId: hotel.id,
      platform: params.platform,
      bestUrl: resolved.bestUrl,
      confidence: resolved.confidence,
      headlineRatingValue: resolved.headlineRatingValue,
      headlineRatingScale: resolved.headlineRatingScale,
      headlineReviewCount: resolved.headlineReviewCount,
      evidenceUrl: resolved.evidenceUrl,
      evidenceSnippet: resolved.evidenceSnippet,
      candidates: resolved.candidates,
    });
  } catch (error) {
    const failure = classifyResolveError(error);
    const existing = await prisma.listing.findUnique({
      where: {
        hotelId_platform: {
          hotelId: hotel.id,
          platform: params.platform,
        },
      },
    });

    if (existing?.locked) {
      return {
        listing: existing,
        locked: true,
        status: existing.status,
      } satisfies ResolveResult;
    }

    const now = new Date();
    const listing = await prisma.listing.upsert({
      where: {
        hotelId_platform: {
          hotelId: hotel.id,
          platform: params.platform,
        },
      },
      update: {
        status: "NEEDS_HUMAN_REVIEW",
        resolveErrorCode: failure.code,
        resolveErrorText: failure.message.slice(0, 1000),
        lastResolvedAt: now,
      },
      create: {
        hotelId: hotel.id,
        platform: params.platform,
        status: "NEEDS_HUMAN_REVIEW",
        resolveErrorCode: failure.code,
        resolveErrorText: failure.message.slice(0, 1000),
        lastResolvedAt: now,
      },
    });

    logWarn({
      event: "resolve.failed",
      hotelId: hotel.id,
      listingId: listing.id,
      platform: params.platform,
      errorCode: failure.code,
      message: failure.message,
    });

    return {
      listing,
      locked: false,
      status: "NEEDS_HUMAN_REVIEW",
    } satisfies ResolveResult;
  }
}

