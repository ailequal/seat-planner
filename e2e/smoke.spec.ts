import { expect, test } from "@playwright/test";

// The build must work at the root of a server and under the path it has on
// GitHub Pages.
const BASE_PATHS = ["/", "/seat-planner/"];

for (const basePath of BASE_PATHS) {
  test.describe(`served at ${basePath}`, () => {
    test("loads the application", async ({ page }) => {
      await page.goto(basePath);

      await expect(
        page.getByRole("heading", { level: 1, name: "Seat planner" }),
      ).toBeVisible();
    });

    test("sends no request outside its own origin", async ({
      page,
      baseURL,
    }) => {
      const origin = new URL(baseURL ?? "").origin;
      const foreignRequests: string[] = [];
      page.on("request", (request) => {
        const url = new URL(request.url());
        const isLocalData =
          url.protocol === "data:" || url.protocol === "blob:";
        if (!isLocalData && url.origin !== origin) {
          foreignRequests.push(request.url());
        }
      });

      await page.goto(basePath);
      await page.waitForLoadState("networkidle");

      expect(foreignRequests).toEqual([]);
    });

    test("reports no error in the browser console", async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(message.text());
      });

      await page.goto(basePath);
      await page.waitForLoadState("networkidle");

      expect(errors).toEqual([]);
    });
  });
}
