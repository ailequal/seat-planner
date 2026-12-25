/**
 * Every dialog, in every language: that its texts and its buttons stay
 * inside its frame, at the narrowest window the application supports. A
 * language with longer words must not push a button over the edge.
 */
import { expect, type Page, test } from "@playwright/test";

import {
  LANGUAGE_KEY,
  WELCOME_SEEN_KEY,
  writeStoredRecord,
} from "./support/app.ts";
import { LANGUAGE_CODES, LANGUAGES, text } from "./support/texts.ts";
import { hallPlan, type StoredPlan } from "./support/venues.ts";

// The narrowest window the application is made for.
test.use({ viewport: { width: 1280, height: 800 } });

/** A small plan with a group and a rule, so their dialogs have a row. */
function plan(): StoredPlan {
  const stored = hallPlan({ tables: 2, guestsPerTable: 4 });
  stored.groups = [
    { id: "family", name: "The family of the bride", color: "red" },
  ];
  stored.rules = [{ id: "r1", kind: "together", guestIds: ["g0", "g1"] }];
  return stored;
}

/**
 * What reaches past the frame of the open dialog, with how many pixels.
 * The dialog on top is looked at, once it has finished opening.
 */
async function outside(page: Page): Promise<string[]> {
  const dialog = page.locator("[role=dialog], [role=alertdialog]").last();
  await expect(dialog).toBeVisible();
  return dialog.evaluate(async (element) => {
    // The dialog opens with a zoom, which would make it look smaller.
    await Promise.all(
      element.getAnimations().map((animation) => animation.finished),
    );
    const frame = element.getBoundingClientRect();
    const found: string[] = [];
    if (element.scrollWidth > element.clientWidth + 1) {
      found.push(`content +${element.scrollWidth - element.clientWidth}`);
    }
    if (
      frame.left < 0 ||
      frame.top < 0 ||
      frame.right > window.innerWidth ||
      frame.bottom > window.innerHeight
    ) {
      found.push(
        `the dialog leaves the window: ${Math.round(frame.top)} to ${Math.round(frame.bottom)} of ${window.innerHeight}`,
      );
    }
    for (const part of element.querySelectorAll(
      "button, a, input, select, textarea, h2, p, li, label, td, th",
    )) {
      if (part.closest(".sr-only, [aria-hidden=true]")) {
        continue;
      }
      const rect = part.getBoundingClientRect();
      if (rect.width === 0) {
        continue;
      }
      const over = Math.max(rect.right - frame.right, frame.left - rect.left);
      if (over > 1) {
        found.push(
          `${(part.textContent ?? "").trim().slice(0, 40)} +${Math.round(over)}`,
        );
      }
    }
    return found;
  });
}

/** Closes the dialog on top with Escape and waits until it is gone. */
async function close(page: Page) {
  await page.keyboard.press("Escape");
  await expect(page.locator("[role=dialog], [role=alertdialog]")).toHaveCount(
    0,
  );
}

for (const language of LANGUAGE_CODES) {
  const t = (
    file: Parameters<typeof text>[1],
    key: string,
    values: Record<string, string | number> = {},
  ) => text(language, file, key, values);

  test.describe(`in ${LANGUAGES[language].name}`, () => {
    /** Opens the project list in the language, with or without the welcome. */
    async function start(page: Page, welcome: boolean) {
      await page.addInitScript(
        ({ languageKey, welcomeKey, code, seen }) => {
          localStorage.setItem(languageKey, code);
          if (seen) {
            localStorage.setItem(welcomeKey, "yes");
          }
        },
        {
          languageKey: LANGUAGE_KEY,
          welcomeKey: WELCOME_SEEN_KEY,
          code: language,
          seen: !welcome,
        },
      );
      await page.goto("/");
      // The welcome covers the page, so the page is not looked for then.
      await expect(
        welcome
          ? page.getByTestId("welcome-dialog")
          : page.getByRole("heading", {
              level: 1,
              name: t("projects", "title"),
            }),
      ).toBeVisible();
    }

    /** Opens a step of the stored plan. */
    async function open(page: Page, step: "guests" | "venue") {
      await start(page, false);
      const stored = plan();
      await writeStoredRecord(page, stored.id, stored);
      await page.goto(`/#/projects/${stored.id}/${step}`);
      await expect(
        page.getByRole("heading", {
          level: 1,
          name: t("common", `steps.${step}`),
        }),
      ).toBeVisible();
    }

    test("the welcome keeps its texts and buttons inside", async ({ page }) => {
      await start(page, true);
      await expect(page.getByTestId("welcome-dialog")).toBeVisible();
      expect(await outside(page)).toEqual([]);
    });

    test("the dialogs of the project list keep everything inside", async ({
      page,
    }) => {
      await start(page, false);
      const stored = plan();
      await writeStoredRecord(page, stored.id, stored);
      await page.reload();
      const menu = page.getByRole("button", {
        name: t("projects", "card.menu", { name: stored.name }),
      });
      await expect(menu).toBeVisible();

      await page
        .getByRole("button", { name: t("projects", "new"), exact: true })
        .click();
      expect(await outside(page)).toEqual([]);
      await close(page);

      await menu.click();
      await page
        .getByRole("menuitem", { name: t("projects", "card.rename") })
        .click();
      expect(await outside(page)).toEqual([]);
      await close(page);

      await menu.click();
      await page
        .getByRole("menuitem", { name: t("projects", "card.delete") })
        .click();
      expect(await outside(page)).toEqual([]);
      await close(page);

      // A file that is no backup, which gets the longest of the refusals.
      await page.locator('input[type="file"]').setInputFiles({
        name: "notes.json",
        mimeType: "application/json",
        buffer: Buffer.from("not a backup", "utf8"),
      });
      await expect(page.getByRole("alertdialog")).toContainText(
        t("projects", "restoreErrors.nothingChanged"),
      );
      expect(await outside(page)).toEqual([]);
    });

    test("the dialogs of the Guests step keep everything inside", async ({
      page,
    }) => {
      await open(page, "guests");

      await page
        .getByRole("button", {
          name: new RegExp(`^${t("project", "settings.open")}`),
        })
        .click();
      expect(await outside(page)).toEqual([]);
      await close(page);

      await page
        .getByRole("button", { name: t("guests", "import"), exact: true })
        .first()
        .click();
      expect(await outside(page)).toEqual([]);
      const dialog = page.getByRole("dialog");
      await dialog
        .getByRole("tab", { name: t("guests", "importDialog.pasteTab") })
        .click();
      expect(await outside(page)).toEqual([]);
      // A new guest, one who is in the list already, and a row without a
      // name, so the preview shows each of its parts.
      await dialog
        .getByRole("textbox", { name: t("guests", "importDialog.pasteLabel") })
        .fill(
          [
            "first name;last name;group;meal;notes",
            "Maximiliana-Josephine;Wolfeschlegelsteinhausen;Friends;No gluten, no lactose;Arrives late",
            "Guest 1;Sample;;;",
            ";;Friends;;",
          ].join("\n"),
        );
      await dialog
        .getByRole("button", { name: t("guests", "importDialog.preview") })
        .click();
      await expect(dialog.getByTestId("import-columns")).toBeVisible();
      expect(await outside(page)).toEqual([]);
      await close(page);

      await page
        .getByRole("button", { name: t("guests", "groups.manage") })
        .click();
      expect(await outside(page)).toEqual([]);
      await close(page);

      await page
        .getByRole("button", {
          name: t("guests", "rules.manage", { count: 1 }),
        })
        .click();
      expect(await outside(page)).toEqual([]);
      await close(page);

      await page
        .getByRole("checkbox", { name: t("guests", "table.selectAll") })
        .check();
      await page
        .getByRole("button", { name: t("guests", "selection.delete") })
        .click();
      expect(await outside(page)).toEqual([]);
    });

    test("the dialogs of the Venue step keep everything inside", async ({
      page,
    }) => {
      await open(page, "venue");

      await page
        .getByRole("button", { name: t("venue", "toolbar.shortcuts") })
        .click();
      expect(await outside(page)).toEqual([]);
      await close(page);

      // Deleting tables with guests asks first.
      await page
        .getByTestId("venue-step")
        .getByRole("heading", { level: 1 })
        .click();
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.press("Delete");
      await expect(page.getByRole("alertdialog")).toBeVisible();
      expect(await outside(page)).toEqual([]);
    });
  });
}
