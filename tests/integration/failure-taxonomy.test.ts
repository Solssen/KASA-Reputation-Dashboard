import { describe, expect, it } from "vitest";
import { classifyApifyError, classifyResolveError } from "@/lib/failure";

describe("failure taxonomy", () => {
  it("classifies invalid startUrls input as INVALID_URL", () => {
    const failure = classifyApifyError(
      new Error('Apify run failed (400): Input is not valid: Items in input.startUrls at positions [0] do not contain valid URLs'),
    );
    expect(failure.code).toBe("INVALID_URL");
    expect(failure.retryable).toBe(false);
  });

  it("classifies resolve throttling as RATE_LIMIT", () => {
    const failure = classifyResolveError(new Error("429 Too Many Requests"));
    expect(failure.code).toBe("RATE_LIMIT");
    expect(failure.retryable).toBe(true);
  });
});

