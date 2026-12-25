/**
 * Every language of the interface, used as a person would: a guest list
 * with the column names of that language is imported, and each exported
 * file is written in it. A letter that the font of the PDF files does not
 * have would cut a text short, so the texts are compared whole.
 */
import { expect, type Page, test } from "@playwright/test";

import { WELCOME_SEEN_KEY } from "./support/app.ts";
import {
  downloadFrom,
  pdfImageCount,
  pdfPageCount,
  pdfText,
} from "./support/files.ts";
import {
  allTexts,
  type Language,
  LANGUAGE_CODES,
  LANGUAGES,
  step,
  text,
} from "./support/texts.ts";

/** A guest list as a person of each language would write its first row. */
const FILES: Record<Language, string> = {
  en: "First name;Last name;Group;Meal;Child;Reply",
  it: "Nome;Cognome;Gruppo;Menù;Bambino;Risposta",
  fr: "Prénom;Nom;Groupe;Repas;Enfant;Réponse",
  de: "Vorname;Name;Gruppe;Essen;Kind;Antwort",
  es: "Nombre;Apellidos;Grupo;Menú;Niño;Respuesta",
};
const WORDS: Record<Language, { yes: string; coming: string; no: string }> = {
  en: { yes: "yes", coming: "coming", no: "declined" },
  it: { yes: "sì", coming: "viene", no: "non viene" },
  fr: { yes: "oui", coming: "vient", no: "ne vient pas" },
  de: { yes: "ja", coming: "kommt", no: "kommt nicht" },
  es: { yes: "sí", coming: "viene", no: "no viene" },
};

for (const language of LANGUAGE_CODES) {
  const { name, locale } = LANGUAGES[language];
  const t = (file: Parameters<typeof text>[1], key: string, values = {}) =>
    text(language, file, key, values);

  test.describe(`in ${name}`, () => {
    test.use({ locale });

    // The welcome is skipped, and the language is left to the browser.
    test.beforeEach(async ({ context }) => {
      await context.addInitScript((key) => {
        localStorage.setItem(key, "yes");
      }, WELCOME_SEEN_KEY);
    });

    async function openSample(page: Page) {
      await page.goto("/");
      await page
        .getByRole("button", { name: t("projects", "sample.action") })
        .click();
      await expect(page.getByTestId("project-name")).toBeVisible();
      await goTo(page, "guests");
    }

    async function goTo(
      page: Page,
      which: "guests" | "venue" | "seating" | "export",
    ) {
      await page
        .getByRole("link", {
          name: new RegExp(`^${step(language, which).replace(".", "\\.")}`),
        })
        .click();
      await expect(
        page.getByRole("heading", {
          level: 1,
          name: t("common", `steps.${which}`),
        }),
      ).toBeVisible();
    }

    const download = (page: Page, label: string) =>
      downloadFrom(page, () =>
        page.getByRole("button", { name: label, exact: true }).click(),
      );

    test("a guest list with the column names of the language is imported", async ({
      page,
    }) => {
      await openSample(page);
      const words = WORDS[language];
      await page
        .getByRole("button", { name: t("guests", "import"), exact: true })
        .first()
        .click();
      const dialog = page.getByRole("dialog");
      await dialog.locator('input[type="file"]').setInputFiles({
        name: "list.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(
          [
            FILES[language],
            `Zoé;Añorga-Müller;Test;Veg;${words.yes};${words.coming}`,
            `Jörg;Weiß;Test;;;${words.no}`,
          ].join("\n"),
          "utf8",
        ),
      });

      // Every column of the file found its use.
      await expect
        .poll(() =>
          dialog
            .getByTestId("import-columns")
            .locator("select")
            .evaluateAll((lists) =>
              lists.map((list) => (list as HTMLSelectElement).value),
            ),
        )
        .toEqual(["firstName", "lastName", "group", "meal", "child", "reply"]);
      await dialog
        .getByRole("button", {
          name: t("guests", "importDialog.confirm_other", { count: 2 }),
        })
        .click();
      await expect(dialog).toBeHidden();

      const reply = (person: string) =>
        page.getByLabel(t("guests", "table.replyOf", { name: person }), {
          exact: true,
        });
      await expect(reply("Zoé Añorga-Müller")).toHaveValue("yes");
      await expect(reply("Jörg Weiß")).toHaveValue("no");
      await expect(
        page.getByLabel(
          t("guests", "table.childOf", { name: "Zoé Añorga-Müller" }),
        ),
      ).toBeChecked();
    });

    test("the exported files are written in the language, with every letter", async ({
      page,
    }) => {
      await openSample(page);
      await goTo(page, "export");
      const whole = (pieces: string[], wanted: string) =>
        expect(pieces, wanted).toContain(wanted);

      const layout = await download(page, t("export", "layout.pdf"));
      // Shapes and texts: the font has every letter of the labels.
      expect(pdfImageCount(layout.bytes)).toBe(0);
      expect(pdfPageCount(layout.bytes)).toBe(1);
      const drawn = pdfText(layout.bytes);
      expect(
        drawn.some((piece) => piece.startsWith(t("export", "pdf.layoutTitle"))),
      ).toBe(true);
      whole(drawn, `${t("venue", "defaultNames.table")} 1`);
      whole(drawn, t("venue", "areaKinds.indoor"));
      whole(drawn, t("venue", "areaKinds.covered"));

      const guests = pdfText(
        (await download(page, t("export", "guestList.action"))).bytes,
      );
      for (const key of [
        "lastName",
        "firstName",
        "area",
        "table",
        "seat",
        "unseated",
      ]) {
        whole(guests, t("export", `pdf.${key}`));
      }
      expect(
        guests.some((piece) =>
          piece.startsWith(t("export", "pdf.guestsTitle")),
        ),
      ).toBe(true);

      const tables = pdfText(
        (await download(page, t("export", "tableList.action"))).bytes,
      );
      whole(tables, t("export", "pdf.free"));
      whole(tables, t("export", "pdf.withoutSeat"));

      const catering = pdfText(
        (await download(page, t("export", "catering.action"))).bytes,
      );
      for (const key of [
        "totalsTitle",
        "guests",
        "withoutMeal",
        "children",
        "reducedMobility",
        "meal",
        "notes",
      ]) {
        whole(catering, t("export", `pdf.${key}`));
      }
      whole(catering, t("projects", "sample.vegetarian"));

      const chart = pdfText(
        (await download(page, t("export", "seatingChart.action"))).bytes,
      );
      whole(chart, t("venue", "defaultNames.headTable"));

      const cards = pdfText(
        (await download(page, t("export", "placeCards.action"))).bytes,
      );
      expect(cards.length).toBeGreaterThan(40);
      const tableCards = pdfText(
        (await download(page, t("export", "tableCards.action"))).bytes,
      );
      whole(tableCards, t("venue", "defaultNames.headTable"));

      // No text of any file has a character the font left out.
      for (const pieces of [
        drawn,
        guests,
        tables,
        catering,
        chart,
        cards,
        tableCards,
      ]) {
        expect(pieces.join(" ")).not.toContain("\uFFFD");
      }
    });

    test("the help shows its pictures and names the words of the import", async ({
      page,
    }) => {
      await page.goto("/#/help");

      await expect(
        page.getByRole("heading", { level: 1, name: t("help", "title") }),
      ).toBeVisible();
      for (const image of await page.locator("main img, img[loading]").all()) {
        await image.scrollIntoViewIfNeeded();
        await expect(image).toHaveJSProperty("complete", true);
        expect(
          await image.evaluate((node: HTMLImageElement) => node.naturalWidth),
        ).toBeGreaterThan(0);
      }
      // The lists come from the import itself, in every language.
      await expect(page.locator("body")).toContainText("vorname");
      await expect(page.locator("body")).toContainText("apellidos");
      await expect(page.locator("body")).toContainText("kommt nicht");
      await expect(page.locator("body")).not.toContainText("{{");
    });
  });
}

test.describe("the texts that are printed", () => {
  test("use no character outside what the font of the PDF files holds", () => {
    // Latin with its accents, the punctuation of the five languages, and
    // the few signs the texts use. Anything else must be looked at.
    const known =
      /^[\u0020-\u007E\u00A0-\u017F\u2018\u2019\u201C\u201D\u201E\u2026\u00D7\u00B7]*$/;
    for (const language of LANGUAGE_CODES) {
      for (const file of ["export", "venue", "projects"] as const) {
        for (const [key, value] of allTexts(language, file)) {
          expect(value, `${language} ${file}:${key}`).toMatch(known);
        }
      }
    }
  });
});
