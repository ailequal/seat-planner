/**
 * Takes the screenshots of the "Getting started" help from the sample
 * project, in every language of the interface.
 *
 * This is a tool, not a test. Run it with `just screenshots` after a change
 * that the screenshots should show. It writes the images to
 * `test-results/help`, and the recipe copies them into `src/assets/help`.
 * It also takes the picture that a shared link shows, which the recipe
 * copies to `public/social-preview.png`.
 *
 * The sample project holds invented names only, so the images can be
 * published.
 */
import { expect, type Page, test } from "@playwright/test";

import {
  type Language,
  LANGUAGE_CODES,
  LANGUAGES,
  step,
  text,
} from "./support/texts.ts";

/** The names of the controls the pictures need, in one language. */
function wordsOf(language: Language) {
  const table = `${text(language, "venue", "defaultNames.table")} 1`;
  return {
    locale: LANGUAGES[language].locale,
    sample: text(language, "projects", "sample.action"),
    steps: [
      step(language, "guests"),
      step(language, "venue"),
      step(language, "seating"),
      step(language, "export"),
    ],
    table: text(language, "venue", "items.select", { name: table }),
    tableShown: text(language, "seating", "tablePanel.choose"),
    fit: text(language, "venue", "toolbar.fit"),
  };
}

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

for (const language of LANGUAGE_CODES) {
  const words = wordsOf(language);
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
      if (language === "en") {
        // The picture a chat or a social network shows next to a link to the
        // application: the upper part of the screen, about 1.91 wide to 1 high.
        await page.screenshot({
          path: "test-results/social/social-preview.png",
          clip: { x: 0, y: 0, width: 1280, height: 672 },
        });
      }

      await page.getByRole("link", { name: exported }).click();
      await expect(
        page.getByTestId("layout-preview").locator("canvas").first(),
      ).toBeVisible();
      await shot("export");
    });
  });
}
