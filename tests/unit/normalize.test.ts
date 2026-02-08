import { describe, expect, it } from "vitest";
import { ratingTo010, safeParseReviewCount } from "@/lib/normalize";

describe("normalize helpers", () => {
  it("parses review counts with suffixes", () => {
    expect(safeParseReviewCount("3.4K")).toBe(3400);
    expect(safeParseReviewCount("1,245")).toBe(1245);
    expect(safeParseReviewCount("2m")).toBe(2_000_000);
  });

  it("normalizes ratings to 10-point scale", () => {
    expect(ratingTo010(3.8, 5)).toBe(7.6);
    expect(ratingTo010(8.4, 10)).toBe(8.4);
    expect(ratingTo010(null, 5)).toBeNull();
  });
});

