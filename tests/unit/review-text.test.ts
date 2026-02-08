import { describe, expect, it } from "vitest";
import { extractReviewTextFromRawObject, extractReviewTitleFromRawObject } from "@/lib/review-text";

describe("review text extraction", () => {
  it("prioritizes booking liked/disliked text over title", () => {
    const raw = {
      reviewTitle: "Great stay",
      likedText: "Spacious room",
      dislikedText: "Slow elevator",
    };

    expect(extractReviewTitleFromRawObject(raw)).toBe("Great stay");
    expect(extractReviewTextFromRawObject(raw)).toBe("Good: Spacious room Bad: Slow elevator");
  });
});

