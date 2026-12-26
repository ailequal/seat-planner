import { expect, test } from "@playwright/test";

import {
  asReturningUser,
  createProject,
  expectSaved,
  openProjectList,
  openProjectName,
  renameOpenProject,
} from "./support/app.ts";

// The build must work at the root of a server and under the path it has on
// GitHub Pages.
const BASE_PATHS = ["/", "/seat-planner/"];

for (const basePath of BASE_PATHS) {
  test.describe(`served at ${basePath}`, () => {
    test.beforeEach(async ({ context }) => {
      await asReturningUser(context);
    });

    test("loads the application", async ({ page }) => {
      await openProjectList(page, basePath);

      await expect(page).toHaveTitle(
        "Seat planner: wedding seating chart and table plan",
      );
      await expect(
        page.getByRole("link", { name: "Seat planner" }),
      ).toBeVisible();
    });

    test("tells a search engine and a shared link what it is", async ({
      page,
    }) => {
      await openProjectList(page, basePath);
      const head = page.locator("head");

      await expect(head.locator('meta[name="description"]')).toHaveAttribute(
        "content",
        /wedding/,
      );
      await expect(head.locator('link[rel="canonical"]')).toHaveAttribute(
        "href",
        "https://ailequal.github.io/seat-planner/",
      );
      // The picture of a shared link is a file of the build.
      const picture = await page.request.get(
        new URL("social-preview.png", page.url()).href,
      );
      expect(picture.ok()).toBe(true);
      expect(picture.headers()["content-type"]).toBe("image/png");
    });

    test("loads and saves a project", async ({ page }) => {
      await openProjectList(page, basePath);
      await createProject(page, "Garden party");
      await renameOpenProject(page, "Garden wedding");
      await expectSaved(page);

      await page.reload();

      await expect(openProjectName(page)).toHaveText("Garden wedding");
      expect(new URL(page.url()).pathname).toBe(basePath);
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

      await openProjectList(page, basePath);
      await createProject(page, "Garden party");
      await page.getByRole("link", { name: "Help" }).click();
      await expect(
        page.getByRole("heading", { level: 1, name: "Help" }),
      ).toBeVisible();
      // The sample has something in every step, and a PDF fetches the code
      // that makes it and its font, which are not loaded before.
      await page.getByRole("button", { name: "Open a sample project" }).click();
      for (const step of ["1. Guests", "3. Seating", "4. Export"]) {
        await page.getByRole("link", { name: step }).click();
        await expect(
          page.getByRole("heading", { level: 1, name: step.slice(3) }),
        ).toBeVisible();
      }
      const download = page.waitForEvent("download");
      await page
        .getByRole("button", { name: "Download the catering sheet (PDF)" })
        .click();
      await download;
      await page.waitForLoadState("networkidle");

      expect(foreignRequests).toEqual([]);
    });

    test("reports no error in the browser console", async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(message.text());
      });

      await openProjectList(page, basePath);
      await createProject(page, "Garden party");
      await renameOpenProject(page, "Garden wedding");
      await expectSaved(page);
      await page.getByRole("link", { name: "Help" }).click();
      await page.waitForLoadState("networkidle");

      // Every step, with a plan that has something on each of them.
      await page.getByRole("link", { name: "Seat planner" }).click();
      await page.getByRole("button", { name: "New project" }).waitFor();
      await page.getByRole("link", { name: "Help" }).click();
      await page.getByRole("button", { name: "Open a sample project" }).click();
      await expect(page.getByTestId("venue-status")).toBeVisible();
      for (const [step, proof] of [
        ["1. Guests", "guest-row"],
        ["3. Seating", "seating-status"],
        ["4. Export", "layout-preview"],
        ["2. Venue", "venue-status"],
      ] as const) {
        await page.getByRole("link", { name: step }).click();
        await expect(page.getByTestId(proof).first()).toBeVisible();
      }
      await page.waitForLoadState("networkidle");

      expect(errors).toEqual([]);
    });
  });
}

test("the page carries a content security policy that allows only its own origin", async ({
  page,
}) => {
  await page.goto("/");

  const policy = await page
    .locator('meta[http-equiv="Content-Security-Policy"]')
    .getAttribute("content");

  expect(policy).toContain("default-src 'self'");
  expect(policy).toContain("connect-src 'self'");
  expect(policy).not.toContain("http:");
  expect(policy).not.toContain("https:");
});
