import { Platform } from "@prisma/client";

export function buildApifyInput(params: { platform: Platform; url: string; maxReviews: number }) {
  const shared = {
    startUrls: [{ url: params.url }],
    maxReviews: params.maxReviews,
    maxItems: params.maxReviews,
    reviewsLimit: params.maxReviews,
  };

  switch (params.platform) {
    case "GOOGLE_MAPS":
      return {
        ...shared,
        // Pull all review origins/languages for full coverage.
        reviewsOrigin: "all",
      };
    case "BOOKING":
      return {
        ...shared,
      };
    case "TRIPADVISOR":
      return {
        ...shared,
      };
    case "EXPEDIA":
      return {
        ...shared,
      };
    case "AIRBNB":
      return {
        ...shared,
      };
    default:
      return shared;
  }
}
