const COMBINING_MARKS_REGEX = /[\u0300-\u036f]/g;
const MULTI_SPACE_REGEX = /\s+/g;

export function normalizeText(input: unknown): string {
  return String(input ?? "")
    .normalize("NFKD")
    .replace(COMBINING_MARKS_REGEX, "")
    .trim()
    .replace(MULTI_SPACE_REGEX, " ");
}

export function normalizeComparable(input: unknown): string {
  return normalizeText(input).toLowerCase();
}

export function normalizeHotelName(input: unknown): string {
  return normalizeComparable(input).replace(/[^a-z0-9\s]/g, "").replace(MULTI_SPACE_REGEX, " ").trim();
}

export function normalizeCity(input: unknown): string {
  return normalizeComparable(input).replace(/[^a-z0-9\s]/g, "").replace(MULTI_SPACE_REGEX, " ").trim();
}

export function isTruthyText(input: unknown): boolean {
  return normalizeText(input).length > 0;
}

export function safeParseFloat(input: unknown): number | null {
  if (input === null || input === undefined) {
    return null;
  }

  const raw = String(input).trim();
  if (!raw) {
    return null;
  }

  const normalized = raw.replace(/,/g, ".").replace(/[^\d.-]/g, "");
  const value = Number.parseFloat(normalized);

  return Number.isFinite(value) ? value : null;
}

export function safeParseReviewCount(input: unknown): number | null {
  if (input === null || input === undefined) {
    return null;
  }

  const raw = String(input).trim();
  if (!raw) {
    return null;
  }

  const compact = raw.replace(/,/g, "").trim();
  const match = compact.match(/^([0-9]+(?:\.[0-9]+)?)\s*([kKmMbB])?$/);
  if (match) {
    const base = Number.parseFloat(match[1]);
    const suffix = match[2]?.toLowerCase();
    const multiplier = suffix === "k" ? 1_000 : suffix === "m" ? 1_000_000 : suffix === "b" ? 1_000_000_000 : 1;
    const value = Math.round(base * multiplier);
    return Number.isFinite(value) ? value : null;
  }

  const fallback = Number.parseInt(compact.replace(/[^\d]/g, ""), 10);
  return Number.isFinite(fallback) ? fallback : null;
}

export function ratingTo010(ratingRaw: number | null | undefined, ratingScale: number | null | undefined): number | null {
  if (ratingRaw === null || ratingRaw === undefined || ratingScale === null || ratingScale === undefined) {
    return null;
  }

  if (ratingScale <= 0) {
    return null;
  }

  const normalized = (ratingRaw / ratingScale) * 10;
  if (!Number.isFinite(normalized)) {
    return null;
  }

  return Math.max(0, Math.min(10, Number(normalized.toFixed(4))));
}

export function formatRating(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "-";
  }

  return Number.isInteger(value) ? `${value}` : value.toFixed(1);
}

export function getHeaderKey(input: unknown): string {
  return normalizeComparable(input).replace(/[^a-z]/g, "");
}