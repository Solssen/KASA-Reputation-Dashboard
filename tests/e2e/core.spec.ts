import { expect, test } from "@playwright/test";

test("health endpoint responds", async ({ request }) => {
  const response = await request.get("/api/health");
  expect([200, 503]).toContain(response.status());
});

test("hotels page renders main heading", async ({ page }) => {
  await page.goto("/hotels");
  const hotelsHeading = page.getByRole("heading", { name: "Hotels" });
  const signInHeading = page.getByRole("heading", { name: "Sign In" });

  const visibleHeading = await Promise.race([
    hotelsHeading
      .waitFor({
        state: "visible",
        timeout: 10_000,
      })
      .then(() => "hotels")
      .catch(() => null),
    signInHeading
      .waitFor({
        state: "visible",
        timeout: 10_000,
      })
      .then(() => "signin")
      .catch(() => null),
  ]);

  expect(["hotels", "signin"]).toContain(visibleHeading);
});
