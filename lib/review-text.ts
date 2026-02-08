import { Prisma } from "@prisma/client";
import { normalizeText } from "@/lib/normalize";

function firstTruthyString(candidates: unknown[]) {
  for (const value of candidates) {
    const text = normalizeText(value);
    if (text) {
      return text;
    }
  }
  return null;
}

function normalizePart(value: unknown) {
  const text = normalizeText(value);
  return text || null;
}

function fromStringArray(value: unknown) {
  if (!Array.isArray(value)) {
    return null;
  }

  const parts = value
    .map((item) => normalizeText(item))
    .filter((item) => item.length > 0);

  if (parts.length === 0) {
    return null;
  }

  return parts.join(" ");
}

export function extractReviewTextFromRawObject(raw: Record<string, unknown>) {
  const title = normalizePart(raw.reviewTitle ?? raw.title ?? raw.headline ?? raw.subject);
  const directText = firstTruthyString([
    raw.text,
    raw.reviewText,
    raw.review,
    raw.comment,
    raw.content,
    raw.body,
    raw.reviewBody,
    raw.commentText,
    raw.translatedReviewText,
    raw.reviewTextTranslated,
    raw.message,
    raw.hotelReviews,
    fromStringArray(raw.reviewTextParts),
    fromStringArray(raw.textParts),
  ]);

  const liked = normalizePart(raw.likedText ?? raw.pros ?? raw.positiveText ?? raw.positive);
  const disliked = normalizePart(raw.dislikedText ?? raw.cons ?? raw.negativeText ?? raw.negative);

  const plusMinusParts: string[] = [];
  if (liked) plusMinusParts.push(`Good: ${liked}`);
  if (disliked) plusMinusParts.push(`Bad: ${disliked}`);
  const plusMinus = plusMinusParts.length ? plusMinusParts.join(" ") : null;

  // For Booking-style data, prefer liked/disliked body over title so title can be shown separately.
  if (plusMinus) return plusMinus;

  if (directText) return directText;

  if (title) return title;

  return null;
}

export function extractReviewTitleFromRawObject(raw: Record<string, unknown>) {
  return normalizePart(raw.reviewTitle ?? raw.title ?? raw.headline ?? raw.subject);
}

export function extractReviewTextFromRawJson(rawJson: Prisma.JsonValue | null) {
  if (!rawJson || typeof rawJson !== "object" || Array.isArray(rawJson)) {
    return null;
  }

  return extractReviewTextFromRawObject(rawJson as Record<string, unknown>);
}

export function extractReviewTitleFromRawJson(rawJson: Prisma.JsonValue | null) {
  if (!rawJson || typeof rawJson !== "object" || Array.isArray(rawJson)) {
    return null;
  }

  return extractReviewTitleFromRawObject(rawJson as Record<string, unknown>);
}

export function resolveStoredReviewText(text: string | null, rawJson: Prisma.JsonValue | null) {
  const extracted = extractReviewTextFromRawJson(rawJson);
  if (extracted) {
    return extracted;
  }

  const normalized = normalizeText(text);
  if (normalized) {
    return normalized;
  }

  return null;
}

export function resolveStoredReviewTitle(rawJson: Prisma.JsonValue | null) {
  return extractReviewTitleFromRawJson(rawJson);
}
