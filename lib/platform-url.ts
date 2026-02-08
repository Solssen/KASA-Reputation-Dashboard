import { Platform } from "@prisma/client";

const DOMAIN_BY_PLATFORM: Record<Platform, string[]> = {
  GOOGLE_MAPS: ["google.com", "maps.google.com"],
  BOOKING: ["booking.com"],
  TRIPADVISOR: ["tripadvisor.com"],
  EXPEDIA: ["expedia.com", "hotels.com"],
  AIRBNB: ["airbnb.com"],
};

function normalizeCandidate(raw: string | null | undefined) {
  if (!raw) {
    return null;
  }

  let candidate = raw.trim().replace(/^["']|["']$/g, "");
  candidate = candidate.replace(/[),.;]+$/g, "");

  if (candidate.startsWith("//")) {
    candidate = `https:${candidate}`;
  } else if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  try {
    const parsed = new URL(candidate);
    if (!/^https?:$/i.test(parsed.protocol)) {
      return null;
    }

    parsed.hash = "";
    return parsed.toString();
  } catch {
    return null;
  }
}

function hostMatches(platform: Platform, host: string) {
  const normalizedHost = host.toLowerCase();
  return DOMAIN_BY_PLATFORM[platform].some((domain) => normalizedHost === domain || normalizedHost.endsWith(`.${domain}`));
}

export function normalizePlatformUrl(platform: Platform, raw: string | null | undefined) {
  const normalized = normalizeCandidate(raw);
  if (!normalized) {
    return {
      ok: false as const,
      normalizedUrl: null,
      reason: "Invalid or unsupported URL value",
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return {
      ok: false as const,
      normalizedUrl: null,
      reason: "Unable to parse URL",
    };
  }

  if (!hostMatches(platform, parsed.host)) {
    return {
      ok: false as const,
      normalizedUrl: null,
      reason: `URL host does not match ${platform}`,
    };
  }

  if (platform === "GOOGLE_MAPS" && !parsed.href.toLowerCase().includes("google.com/maps")) {
    return {
      ok: false as const,
      normalizedUrl: null,
      reason: "Google URL must be a google.com/maps listing URL",
    };
  }

  return {
    ok: true as const,
    normalizedUrl: parsed.toString(),
    reason: null,
  };
}

export function normalizeAnyUrl(raw: string | null | undefined) {
  return normalizeCandidate(raw);
}

