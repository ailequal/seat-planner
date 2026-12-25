/**
 * Long names and long labels: that every screen keeps them inside its
 * columns and panels, at the narrowest window the application supports and
 * in every language. A text that is too long is cut with its full form in
 * a tooltip, and no control is pushed out of reach.
 */
import { expect, type Page, test } from "@playwright/test";

import {
  asReturningUser,
  openProjectList,
  writeStoredRecord,
} from "./support/app.ts";
import {
  type Language,
  LANGUAGE_CODES,
  LANGUAGES,
  text,
} from "./support/texts.ts";
import { hallPlan, type StoredPlan } from "./support/venues.ts";

// The narrowest window the application is made for.
test.use({ locale: "en-GB", viewport: { width: 1280, height: 800 } });

test.beforeEach(async ({ context }) => {
  await asReturningUser(context);
});

const LONG_FIRST = "Maximiliana-Josephine";
const LONG_LAST = "Wolfeschlegelsteinhausen-Bergedorf";
const LONG_TABLE = "The table of the friends from the university years";

/** A plan where every text is as long as a user may make it. */
function longPlan(): StoredPlan {
  const plan = hallPlan({
    tables: 2,
    guestsPerTable: 4,
    tableLabel: (index) => (index === 0 ? LONG_TABLE : "Table 2"),
    guestName: (index) =>
      index % 2 === 0
        ? { firstName: `${LONG_FIRST} ${index}`, lastName: LONG_LAST }
        : { firstName: "Дмитрий", lastName: "Иванов-Петров" },
  });
  const details = plan as StoredPlan & {
    guests: (StoredPlan["guests"][number] & Record<string, unknown>)[];
  };
  details.guests = details.guests.map((guest, index) => ({
    ...guest,
    meal: "No gluten, no lactose",
    notes: "Arrives late, after the ceremony",
    child: index === 0,
    reducedMobility: index === 0,
  }));
  details.groups = [
    { id: "family", name: "The family of the bride", color: "red" },
  ];
  details.guests = details.guests.map((guest) => ({
    ...guest,
    groupId: "family",
  }));
  // One guest of the first table has no seat yet.
  plan.assignments = plan.assignments.map((assignment, index) =>
    index === 1
      ? { guestId: assignment.guestId, tableId: assignment.tableId }
      : assignment,
  );
  return plan;
}

async function open(page: Page, plan: StoredPlan, step: string) {
  await openProjectList(page);
  await writeStoredRecord(page, plan.id, plan);
  await page.goto(`/#/projects/${plan.id}/${step}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

/** Switches the interface, which starts in English, to a language. */
async function use(page: Page, language: Language) {
  if (language === "en") {
    return;
  }
  await page.getByRole("button", { name: "Language" }).click();
  await page
    .getByRole("menuitemradio", { name: LANGUAGES[language].name })
    .click();
  await expect(page.locator("html")).toHaveAttribute("lang", language);
}

/**
 * The controls and texts inside a box that reach past its right edge, with
 * how many pixels. A box that scrolls sideways hides them from the pointer.
 */
function overflowing(page: Page, selector: string) {
  return page.evaluate((box) => {
    const container = document.querySelector(box);
    if (!container) {
      return [`no element ${box}`];
    }
    const edge = container.getBoundingClientRect().right;
    return [
      ...container.querySelectorAll("button, select, input, a, [role=img]"),
    ]
      .filter((element) => {
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.right > edge + 1;
      })
      .map(
        (element) =>
          `${element.getAttribute("aria-label") ?? element.textContent?.trim()} +${Math.round(element.getBoundingClientRect().right - edge)}`,
      );
  }, selector);
}

/** True when the page can be scrolled sideways. */
function scrollsSideways(page: Page) {
  return page.evaluate(
    () =>
      document.documentElement.scrollWidth >
      document.documentElement.clientWidth + 1,
  );
}

for (const language of LANGUAGE_CODES) {
  test.describe(`in ${LANGUAGES[language].name}`, () => {
    test("the guest list gives each name room and stays in the window", async ({
      page,
    }) => {
      await open(page, longPlan(), "guests");
      await use(page, language);
      const table = page.getByRole("table");
      await expect(table).toBeVisible();

      expect(await scrollsSideways(page)).toBe(false);
      // The table itself needs no sideways scrolling either.
      const fits = await table.evaluate((element) => {
        const holder = element.parentElement;
        return holder ? holder.scrollWidth <= holder.clientWidth + 1 : false;
      });
      expect(fits).toBe(true);
      // A first name of average length is shown whole.
      const widths = await page
        .getByTestId("guest-row")
        .first()
        .locator("input[type=text], input:not([type])")
        .evaluateAll((inputs) =>
          inputs
            .slice(0, 2)
            .map((input) => input.getBoundingClientRect().width),
        );
      for (const width of widths) {
        expect(width).toBeGreaterThanOrEqual(96);
      }
      // The reply of a guest is readable in full in its field.
      const reply = page.getByTestId("guest-reply").first().locator("select");
      const cut = await reply.evaluate((select: HTMLSelectElement) => {
        const probe = document.createElement("span");
        probe.style.cssText = `font: ${getComputedStyle(select).font}; visibility: hidden; position: absolute; white-space: nowrap`;
        probe.textContent = select.selectedOptions[0]?.textContent ?? "";
        document.body.append(probe);
        const text = probe.getBoundingClientRect().width;
        probe.remove();
        const style = getComputedStyle(select);
        const room =
          select.getBoundingClientRect().width -
          parseFloat(style.paddingLeft) -
          parseFloat(style.paddingRight);
        return text > room;
      });
      expect(cut).toBe(false);
    });

    test("the Seating step keeps every control inside its panel", async ({
      page,
    }) => {
      await open(page, longPlan(), "seating");
      await use(page, language);
      const panel = page.getByTestId("table-panel");
      await panel.locator("select").first().selectOption({ label: LONG_TABLE });
      await expect(panel.getByTestId("table-seats")).toBeVisible();

      expect(await overflowing(page, "[data-testid=table-panel]")).toEqual([]);
      expect(await overflowing(page, "[data-testid=guest-panel]")).toEqual([]);
      expect(await scrollsSideways(page)).toBe(false);
      // The panel does not scroll sideways, so the buttons that take a
      // guest from the table can be reached.
      const wider = await panel.evaluate(
        (element) => element.scrollWidth > element.clientWidth + 1,
      );
      expect(wider).toBe(false);
      await expect(
        panel.getByRole("button").filter({ hasText: /./ }).last(),
      ).toBeInViewport();
    });

    test("the Venue and the Export step stay in the window", async ({
      page,
    }) => {
      await open(page, longPlan(), "venue");
      await use(page, language);
      expect(await scrollsSideways(page)).toBe(false);

      await page.getByRole("link", { name: /^4\. / }).click();
      await expect(page.getByTestId("export-checklist")).toBeVisible();
      expect(await scrollsSideways(page)).toBe(false);
      for (const button of await page
        .getByRole("button", { name: /\((PDF|PNG|SVG|CSV)\)$/ })
        .all()) {
        const box = await button.boundingBox();
        expect(box && box.x + box.width).toBeLessThanOrEqual(1280);
      }
    });

    test("a menu is as wide as its texts, and none is broken", async ({
      page,
    }) => {
      await open(page, longPlan(), "venue");
      await use(page, language);

      await page
        .getByRole("button", {
          name: text(language, "venue", "toolbar.addTable"),
        })
        .click();
      const items = page.getByRole("menuitem");
      await expect(items.first()).toBeVisible();
      expect(await items.count()).toBeGreaterThan(3);
      // One line of text and its padding. A broken text is twice as high.
      const heights = await items.evaluateAll((elements) =>
        elements.map((element) => element.getBoundingClientRect().height),
      );
      expect(Math.max(...heights)).toBeLessThan(40);
      for (const item of await items.all()) {
        await expect(item).toBeInViewport({ ratio: 1 });
      }
    });

    test("the buttons for the selected guests stay in the window", async ({
      page,
    }) => {
      await open(page, longPlan(), "guests");
      await use(page, language);

      await page
        .getByRole("checkbox", {
          name: text(language, "guests", "table.selectAll"),
        })
        .check();
      const bar = page.getByTestId("selection-bar");
      await expect(bar).toBeVisible();

      expect(await scrollsSideways(page)).toBe(false);
      for (const button of await bar.getByRole("button").all()) {
        await expect(button).toBeInViewport({ ratio: 1 });
      }
    });
  });
}
