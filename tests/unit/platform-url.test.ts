import { describe, expect, it } from "vitest";
import { normalizePlatformUrl } from "@/lib/platform-url";

describe("platform url validation", () => {
  it("accepts booking url for booking platform", () => {
    const result = normalizePlatformUrl("BOOKING", "https://www.booking.com/hotel/us/example.en-gb.html");
    expect(result.ok).toBe(true);
  });

  it("rejects cross-platform url", () => {
    const result = normalizePlatformUrl("BOOKING", "https://www.airbnb.com/rooms/123");
    expect(result.ok).toBe(false);
  });

  it("requires maps path for google", () => {
    const result = normalizePlatformUrl("GOOGLE_MAPS", "https://www.google.com/search?q=hotel");
    expect(result.ok).toBe(false);
  });
});

