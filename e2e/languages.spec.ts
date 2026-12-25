/**
 * The languages of the interface, and the units a new project starts with.
 */
import { expect, test } from "@playwright/test";

import { WELCOME_SEEN_KEY } from "./support/app.ts";
import { LANGUAGE_CODES, LANGUAGES, step, text } from "./support/texts.ts";

/** Skips the welcome dialog without choosing a language. */
test.beforeEach(async ({ context }) => {
  await context.addInitScript((key) => {
    localStorage.setItem(key, "yes");
  }, WELCOME_SEEN_KEY);
});

test.describe("a browser set to English", () => {
  test.use({ locale: "en-GB" });

  test("starts in English", async ({ page }) => {
    await page.goto("/");

    await expect(
      page.getByRole("heading", { level: 1, name: "Projects" }),
    ).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
  });

  test("switches to Italian and remembers it", async ({ page }) => {
    await page.goto("/");

    await page.getByRole("button", { name: "Language" }).click();
    await page.getByRole("menuitemradio", { name: "Italiano" }).click();

    await expect(
      page.getByRole("heading", { level: 1, name: "Progetti" }),
    ).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "it");

    await page.reload();

    await expect(
      page.getByRole("heading", { level: 1, name: "Progetti" }),
    ).toBeVisible();
  });

  test("a new project starts with metric units", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "New project" }).click();

    await expect(page.getByLabel("Units")).toHaveText("Metric (cm, m)");
  });
});

test.describe("a browser set to United States English", () => {
  test.use({ locale: "en-US" });

  test("a new project starts with US units", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "New project" }).click();

    await expect(page.getByLabel("Units")).toHaveText("US (in, ft)");
  });
});

test.describe("a browser set to Italian", () => {
  test.use({ locale: "it-IT" });

  test("starts in Italian", async ({ page }) => {
    await page.goto("/");

    await expect(
      page.getByRole("heading", { level: 1, name: "Progetti" }),
    ).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "it");
  });

  test("a new project starts with metric units", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Nuovo progetto" }).click();

    await expect(page.getByLabel("Unità di misura")).toHaveText(
      "Metriche (cm, m)",
    );
  });

  test("the whole flow works in Italian", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Nuovo progetto" }).click();
    await page.getByLabel("Nome del progetto").fill("Anna e Marco");
    await page.getByRole("button", { name: "Crea" }).click();

    await expect(
      page.getByRole("heading", { level: 1, name: "Invitati" }),
    ).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "Passaggi" }).getByRole("link"),
    ).toHaveText(["1. Invitati", "2. Location", "3. Posti", "4. Esporta"]);
    await expect(page.getByTestId("save-state")).toHaveText("Salvato");

    await page.getByRole("link", { name: "Aiuto" }).click();

    await expect(
      page.getByRole("heading", { level: 1, name: "Aiuto" }),
    ).toBeVisible();
    await expect(page.getByTestId("app-version")).toContainText("Versione");
  });

  test("dates and plurals follow the language", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Nuovo progetto" }).click();
    await page.getByLabel("Nome del progetto").fill("Anna e Marco");
    await page.getByRole("button", { name: "Crea" }).click();
    await expect(page.getByTestId("save-state")).toHaveText("Salvato");
    await page.getByRole("link", { name: "Seat planner" }).click();

    const card = page.getByTestId("project-card");
    await expect(card).toContainText("0 invitati");
    await expect(card).toContainText("0 tavoli");
    await expect(card).toContainText("Modificato il");
  });

  test("switches to English", async ({ page }) => {
    await page.goto("/");

    await page.getByRole("button", { name: "Lingua" }).click();
    await page.getByRole("menuitemradio", { name: "English" }).click();

    await expect(
      page.getByRole("heading", { level: 1, name: "Projects" }),
    ).toBeVisible();
  });
});

test.describe("the Help page", () => {
  test.use({ locale: "en-GB" });

  test("answers the questions about data, language and units", async ({
    page,
  }) => {
    await page.goto("/#/help");

    await expect(
      page.getByRole("heading", { level: 1, name: "Help" }),
    ).toBeVisible();
    for (const section of [
      "Getting started",
      "CSV format",
      "Your data",
      "Questions and answers",
    ]) {
      await expect(
        page.getByRole("heading", { level: 2, name: section }),
      ).toBeVisible();
    }

    const question = page.getByRole("button", {
      name: "Where is my data stored?",
    });
    await question.click();
    await expect(page.getByText("It is not uploaded anywhere.")).toBeVisible();
    // Later versions add questions. The first eight must always be there.
    expect(
      await page.getByRole("button", { name: /\?$/ }).count(),
    ).toBeGreaterThanOrEqual(8);
  });

  test("shows the version", async ({ page }) => {
    await page.goto("/#/help");

    await expect(page.getByTestId("app-version")).toHaveText(
      /^Version \d+\.\d+\.\d+$/,
    );
  });
});

test.describe("the pictures of the Help page", () => {
  for (const [language, sample] of [
    ["en", "Open a sample project"],
    ["it", "Apri un progetto di esempio"],
  ] as const) {
    test(`show the four steps in ${language}, and the sample project opens from there`, async ({
      page,
      context,
    }) => {
      await context.addInitScript((lang) => {
        localStorage.setItem("seat-planner:language", lang);
      }, language);
      await page.goto("/#/help");

      const pictures = page.getByTestId("help-screenshot");
      await expect(pictures).toHaveCount(4);
      for (const picture of await pictures.all()) {
        await picture.scrollIntoViewIfNeeded();
        // Loaded, and described for people who cannot see it.
        await expect
          .poll(() =>
            picture.evaluate((image: HTMLImageElement) => image.naturalWidth),
          )
          .toBe(1280);
        expect(await picture.getAttribute("alt")).toMatch(/\S{3,}/);
      }
      // Each language has its own pictures.
      expect(await pictures.first().getAttribute("src")).toContain("guests");

      await page.getByRole("button", { name: sample }).click();

      await expect(page.getByTestId("venue-status")).toBeVisible();
      await expect(page.getByTestId("items-list")).toContainText(
        language === "en" ? "Dance floor" : "Pista da ballo",
      );
    });
  }
});

test.describe("a narrow window", () => {
  test.use({ locale: "en-GB" });

  test("gets a notice that can be hidden, and a wide one gets none", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", { level: 1, name: "Projects" }),
    ).toBeVisible();
    const notice = page.getByTestId("narrow-window-notice");
    await expect(notice).toBeHidden();

    await page.setViewportSize({ width: 1100, height: 720 });
    await expect(notice).toContainText("This window is narrow.");
    await expect(notice).toContainText("at least 1280 pixels wide");

    await page.setViewportSize({ width: 1280, height: 720 });
    await expect(notice).toBeHidden();

    await page.setViewportSize({ width: 1279, height: 720 });
    await notice.getByRole("button", { name: "Hide this notice" }).click();
    await expect(notice).toBeHidden();
  });
});

for (const language of LANGUAGE_CODES) {
  const { name, locale } = LANGUAGES[language];

  test.describe(`a browser set to ${name}`, () => {
    test.use({ locale });

    test("starts in that language, with metric units for a new project", async ({
      page,
    }) => {
      await page.goto("/");

      await expect(
        page.getByRole("heading", {
          level: 1,
          name: text(language, "projects", "title"),
        }),
      ).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("lang", language);
      await page
        .getByRole("button", { name: text(language, "projects", "new") })
        .click();
      await expect(
        page.getByLabel(text(language, "common", "units.label")),
      ).toHaveText(text(language, "common", "units.metric"));
    });

    test("offers every language by its own name, whatever the interface says", async ({
      page,
    }) => {
      await page.goto("/");

      await page
        .getByRole("button", {
          name: text(language, "common", "language.label"),
        })
        .click();

      await expect(page.getByRole("menuitemradio")).toHaveText(
        LANGUAGE_CODES.map((code) => LANGUAGES[code].name),
      );
      await expect(
        page.getByRole("menuitemradio", { name, exact: true }),
      ).toHaveAttribute("aria-checked", "true");
    });
  });

  test.describe(`a person who chooses ${name}`, () => {
    // A browser in a language the interface does not have.
    test.use({ locale: "nl-NL" });

    test("gets every screen in it, and keeps it after a reload", async ({
      page,
    }) => {
      await page.goto("/");
      await expect(page.locator("html")).toHaveAttribute("lang", "en");

      await page.getByRole("button", { name: "Language" }).click();
      await page.getByRole("menuitemradio", { name, exact: true }).click();
      await expect(page.locator("html")).toHaveAttribute("lang", language);
      await page.reload();
      await expect(page.locator("html")).toHaveAttribute("lang", language);

      await page
        .getByRole("button", {
          name: text(language, "projects", "sample.action"),
        })
        .click();
      for (const name of ["guests", "venue", "seating", "export"] as const) {
        await page
          .getByRole("link", {
            name: new RegExp(`^${step(language, name).replace(".", "\\.")}`),
          })
          .click();
        await expect(
          page.getByRole("heading", {
            level: 1,
            name: text(language, "common", `steps.${name}`),
          }),
        ).toBeVisible();
        // A key that has no text would be shown as it is, with its dots.
        await expect(page.locator("body")).not.toContainText(
          /\b[a-z][A-Za-z]+\.[a-z][A-Za-z]+\.[a-zA-Z_.]+\b(?<!\.json)(?<!\.pdf)(?<!\.csv)/,
        );
      }
    });
  });
}
