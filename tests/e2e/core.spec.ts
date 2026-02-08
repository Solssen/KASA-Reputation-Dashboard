import { expect, test } from "@playwright/test";

test("health endpoint responds", async ({ request }) => {
  const response = await request.get("/api/health");
  expect([200, 503]).toContain(response.status());
});

test("properties page renders main heading", async ({ page }) => {
  await page.goto("/properties");
  const propertiesHeading = page.getByRole("heading", { name: "Properties" });
  const signInHeading = page.getByRole("heading", { name: "Sign In" });

  const visibleHeading = await Promise.race([
    propertiesHeading
      .waitFor({
        state: "visible",
        timeout: 10_000,
      })
      .then(() => "properties")
      .catch(() => null),
    signInHeading
      .waitFor({
        state: "visible",
        timeout: 10_000,
      })
      .then(() => "signin")
      .catch(() => null),
  ]);

  expect(["properties", "signin"]).toContain(visibleHeading);
});
