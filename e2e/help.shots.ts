/**
 * Takes the screenshots of the "Getting started" help, in English and in
 * Italian, from the sample project.
 *
 * This is a tool, not a test. Run it with `just screenshots` after a change
 * that the screenshots should show. It writes the images to
 * `test-results/help`, and the recipe copies them into `src/assets/help`.
 *
 * The sample project holds invented names only, so the images can be
 * published.
 */
import { expect, type Page, test } from "@playwright/test";

const LANGUAGES = {
  en: {
    locale: "en-GB",
    sample: "Open a sample project",
    steps: ["1. Guests", "2. Venue", "3. Seating", "4. Export"],
    table: "Select Table 1",
    tableShown: "Table shown",
    fit: "Fit to view",
  },
  it: {
    locale: "it-IT",
    sample: "Apri un progetto di esempio",
    steps: ["1. Invitati", "2. Location", "3. Posti", "4. Esporta"],
    table: "Seleziona Tavolo 1",
    tableShown: "Tavolo mostrato",
    fit: "Adatta alla vista",
  },
} as const;

const TIPS = ["guests-csv", "venue-scale", "seating-two-ways", "export-files"];

/** Waits until the messages in the corner are gone, so they are not in the picture. */
async function withoutMessages(page: Page): Promise<void> {
  for (const toast of await page.getByTestId("toast").all()) {
    await toast.click().catch(() => {
      // It left by itself in the meantime.
    });
  }
  await expect(page.getByTestId("toast")).toHaveCount(0);
}

for (const [language, words] of Object.entries(LANGUAGES)) {
  test.describe(language, () => {
    test.use({
      locale: words.locale,
      viewport: { width: 1280, height: 800 },
    });

    test("the four steps", async ({ page, context }) => {
      await context.addInitScript(
        ([lang, tips]) => {
          localStorage.setItem("seat-planner:language", lang as string);
          localStorage.setItem("seat-planner:welcome-seen", "yes");
          // The tips are for the first visit. The pictures show the screens.
          localStorage.setItem("seat-planner:tips-dismissed", tips as string);
        },
        [language, JSON.stringify(TIPS)],
      );
      const shot = (name: string) =>
        page.screenshot({ path: `test-results/help/${language}/${name}.png` });
      const [guests, venue, seating, exported] = words.steps;

      await page.goto("/");
      await page.getByRole("button", { name: words.sample }).click();
      await expect(
        page.getByTestId("venue-canvas").locator("canvas").first(),
      ).toBeVisible();

      await page.getByRole("link", { name: guests }).click();
      await expect(page.getByTestId("guest-row").first()).toBeVisible();
      await withoutMessages(page);
      await shot("guests");

      await page.getByRole("link", { name: venue }).click();
      await page
        .getByTestId("items-list")
        .getByRole("button", { name: words.table, exact: true })
        .click();
      await expect(page.getByTestId("properties-panel")).toContainText("8");
      await shot("venue");

      await page.getByRole("link", { name: seating }).click();
      await page.getByRole("button", { name: words.fit }).click();
      await page
        .getByTestId("table-panel")
        .getByLabel(words.tableShown)
        .selectOption({ index: 2 });
      await expect(page.getByTestId("table-seats")).toBeVisible();
      await shot("seating");

      await page.getByRole("link", { name: exported }).click();
      await expect(
        page.getByTestId("layout-preview").locator("canvas").first(),
      ).toBeVisible();
      await shot("export");
    });
  });
}
