/**
 * The seating chart for the entrance and the table cards: that they hold
 * every table and every name, and that they stay readable from a plan with
 * one table to one that does not fit a page.
 */
import { expect, type Page, test } from "@playwright/test";

import {
  asReturningUser,
  openProjectList,
  writeStoredRecord,
} from "./support/app.ts";
import {
  downloadFrom,
  pdfPageCount,
  pdfPageSize,
  pdfText,
  pdfTextRuns,
} from "./support/files.ts";
import {
  everyShapeProject,
  hallPlan,
  type StoredPlan,
} from "./support/venues.ts";

const CHART_BUTTON = "Download the seating chart (PDF)";
const CARDS_BUTTON = "Download the table cards (PDF)";
const LONG_NAME =
  "Maximiliana-Alexandrina Von und zu Hohenlohe-Schillingsfürst-Langenburg";

// A region that prints on A4 and writes "12 June 2027".
test.use({ locale: "en-GB" });

test.beforeEach(async ({ context }) => {
  await asReturningUser(context);
});

/** Puts a plan into storage and opens its Export step. */
async function openExportOf(
  page: Page,
  plan: StoredPlan | (StoredPlan & { eventDate: string }),
) {
  await openProjectList(page);
  await writeStoredRecord(page, plan.id, plan);
  await page.goto(`/#/projects/${plan.id}/export`);
  await expect(
    page.getByRole("heading", { level: 1, name: /^(Export|Esporta)$/ }),
  ).toBeVisible();
}

const download = (page: Page, name: string) =>
  downloadFrom(page, () => page.getByRole("button", { name }).click());

/** The names of the guests on a chart, without the title and the tables. */
function guestRuns(bytes: Buffer, plan: StoredPlan) {
  const names = new Set(
    plan.guests.map((guest) => `${guest.firstName} ${guest.lastName}`.trim()),
  );
  return pdfTextRuns(bytes).filter((run) => names.has(run.text));
}

test.describe("the seating chart", () => {
  test("of one table with one guest uses the largest text, in the middle", async ({
    page,
  }) => {
    const plan = hallPlan({ tables: 1, guestsPerTable: 1 });
    await openExportOf(page, plan);

    const file = await download(page, CHART_BUTTON);

    expect(file.fileName).toBe("hall-plan-seating-chart.pdf");
    expect(pdfPageCount(file.bytes)).toBe(1);
    const runs = pdfTextRuns(file.bytes);
    expect(runs.map((run) => run.text)).toEqual([
      "Hall plan",
      "Table 1",
      "Guest 1 Sample",
    ]);
    const [, table, guest] = runs;
    expect(guest?.size).toBeCloseTo(24, 3);
    expect(table?.size).toBeCloseTo(24 * 1.3, 3);
    // Both stand in the lower two thirds of the page, under the title.
    expect(guest?.y).toBeGreaterThan(595 / 4);
    expect(guest?.y).toBeLessThan(595 / 2);
  });

  test("of 50 tables with 400 guests is one page with every name once", async ({
    page,
  }) => {
    const plan = hallPlan({ tables: 50, guestsPerTable: 8 });
    await openExportOf(page, plan);

    const file = await download(page, CHART_BUTTON);

    expect(pdfPageCount(file.bytes)).toBe(1);
    expect(pdfPageSize(file.bytes)).toEqual({ width: 842, height: 595 });
    const text = pdfText(file.bytes);
    expect(text).toHaveLength(1 + 50 + 400);
    expect(new Set(text).size).toBe(text.length);
    const names = guestRuns(file.bytes, plan);
    expect(names).toHaveLength(400);
    // Small, and still a size that can be read.
    expect(names[0]?.size).toBeGreaterThanOrEqual(6);
    // Nothing starts outside the margins of the page.
    for (const run of pdfTextRuns(file.bytes)) {
      expect(run.x, run.text).toBeGreaterThanOrEqual(33);
      expect(run.x, run.text).toBeLessThanOrEqual(842 - 33);
      expect(run.y, run.text).toBeGreaterThanOrEqual(33);
      expect(run.y, run.text).toBeLessThanOrEqual(595 - 33);
    }
  });

  test("of 50 tables is easier to read on A3", async ({ page }) => {
    const plan = hallPlan({ tables: 50, guestsPerTable: 8 });
    await openExportOf(page, plan);
    const small = await download(page, CHART_BUTTON);

    await page.getByLabel("Paper size of the PDF files").selectOption("a3");
    const large = await download(page, CHART_BUTTON);

    expect(pdfPageCount(large.bytes)).toBe(1);
    expect(pdfPageSize(large.bytes)).toEqual({ width: 1191, height: 842 });
    const size = (bytes: Buffer) => guestRuns(bytes, plan)[0]?.size ?? 0;
    expect(size(large.bytes)).toBeGreaterThan(size(small.bytes) * 1.3);
  });

  test("never breaks a name of usual length to make the text larger", async ({
    page,
  }) => {
    const first = ["Anna", "Marco", "Lucia", "Paolo", "Giulia", "Hugo"];
    const last = ["Ferri", "Conti", "Dubois", "Martin", "Lang", "Costa"];
    const plan = hallPlan({
      tables: 6,
      guestsPerTable: 6,
      tableLabel: (index) => (index === 0 ? "Head table" : `Table ${index}`),
      guestName: (index) => ({
        firstName: first[index % 6] ?? "",
        lastName: `${last[Math.floor(index / 6)] ?? ""} ${index}`,
      }),
    });
    await openExportOf(page, plan);

    const file = await download(page, CHART_BUTTON);

    const text = pdfText(file.bytes);
    // The title, six tables and thirty-six names, each on one line.
    expect(text).toHaveLength(1 + 6 + 36);
    expect(text).toContain("Head table");
    expect(text).toContain("Anna Ferri 0");
    expect(guestRuns(file.bytes, plan)).toHaveLength(36);
  });

  test("puts a very long name on several lines, and keeps the chart large", async ({
    page,
  }) => {
    const [firstName = "", ...rest] = LONG_NAME.split(" ");
    const plain = hallPlan({ tables: 20, guestsPerTable: 6 });
    const plan = hallPlan({
      tables: 20,
      guestsPerTable: 6,
      guestName: (index) =>
        index === 7
          ? { firstName, lastName: rest.join(" ") }
          : { firstName: `Guest ${index + 1}`, lastName: "Sample" },
    });
    await openExportOf(page, plain);
    const before = await download(page, CHART_BUTTON);
    plan.id = "hall-long";
    await openExportOf(page, plan);

    const file = await download(page, CHART_BUTTON);

    expect(pdfPageCount(file.bytes)).toBe(1);
    // The name is whole: its lines end at a space or after a hyphen.
    const text = pdfText(file.bytes);
    const from = text.findIndex((piece) => piece.startsWith("Maximiliana-"));
    const lines = text.slice(from, text.indexOf("Table 3"));
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.length).toBeLessThanOrEqual(3);
    expect(lines.join(" ").replaceAll("- ", "-")).toBe(LONG_NAME);
    // One long name costs the other names little of their size.
    const size = guestRuns(file.bytes, plan)[0]?.size ?? 0;
    expect(size).toBeGreaterThan(
      (guestRuns(before.bytes, plain)[0]?.size ?? 0) * 0.8,
    );
  });

  test("cuts a word that no column of a chart on several pages can hold", async ({
    page,
  }) => {
    const plan = hallPlan({
      tables: 5,
      guestsPerTable: 120,
      guestName: (index) =>
        index === 0
          ? { firstName: "Wolfeschlegelstein".repeat(14), lastName: "" }
          : { firstName: `Guest ${index + 1}`, lastName: "Sample" },
    });
    await openExportOf(page, plan);

    const file = await download(page, CHART_BUTTON);

    const runs = pdfTextRuns(file.bytes);
    const cut = runs.find((run) => run.text.startsWith("Wolfeschlegelstein"));
    expect(cut?.text.endsWith("…")).toBe(true);
    expect(cut?.x).toBeGreaterThanOrEqual(33);
    expect(
      runs.filter((run) => /^Guest \d+ Sample$/.test(run.text)),
    ).toHaveLength(599);
  });

  test("continues on more pages when a plan is too large for one", async ({
    page,
  }) => {
    // 5 tables of 120 guests: one table is longer than a page.
    const plan = hallPlan({ tables: 5, guestsPerTable: 120 });
    await openExportOf(page, plan);

    const file = await download(page, CHART_BUTTON);

    expect(pdfPageCount(file.bytes)).toBeGreaterThan(1);
    const names = guestRuns(file.bytes, plan);
    expect(names).toHaveLength(600);
    expect(new Set(names.map((run) => run.text)).size).toBe(600);
    expect(names[0]?.size).toBe(8);
    // A table that is cut gets its name again above the rest of its guests.
    expect(
      pdfText(file.bytes).filter((piece) => piece === "Table 1").length,
    ).toBeGreaterThan(1);
    for (const run of pdfTextRuns(file.bytes)) {
      expect(run.y, run.text).toBeGreaterThanOrEqual(33);
      expect(run.y, run.text).toBeLessThanOrEqual(595 - 33);
    }
    // Every page holds guests, the first one too.
    expect(new Set(names.map((run) => run.page)).size).toBe(
      pdfPageCount(file.bytes),
    );
  });

  test("prints the date of the event under the name of the plan", async ({
    page,
  }) => {
    await openExportOf(page, {
      ...hallPlan({ tables: 2, guestsPerTable: 2 }),
      eventDate: "2027-06-12",
    });

    const file = await download(page, CHART_BUTTON);

    expect(pdfText(file.bytes).slice(0, 3)).toEqual([
      "Hall plan",
      "12 June 2027",
      "Table 1",
    ]);
  });

  test("cuts a name of the plan that is wider than the page", async ({
    page,
  }) => {
    const plan = hallPlan({ tables: 2, guestsPerTable: 2 });
    plan.name = "The wedding of Maximiliana and Alexander ".repeat(4).trim();
    await openExportOf(page, plan);

    const file = await download(page, CHART_BUTTON);

    const [title] = pdfTextRuns(file.bytes);
    expect(title?.text.endsWith("…")).toBe(true);
    expect(title?.x).toBeGreaterThanOrEqual(33);
  });

  test("leaves out an empty table, and lists a guest without a seat", async ({
    page,
  }) => {
    const plan = hallPlan({ tables: 3, guestsPerTable: 2 });
    // Nobody at Table 2, and the first guest of Table 3 loses the seat.
    plan.assignments = plan.assignments
      .filter((assignment) => assignment.tableId !== "t1")
      .map((assignment) =>
        assignment.guestId === "g4"
          ? { guestId: "g4", tableId: "t2" }
          : assignment,
      );
    await openExportOf(page, plan);

    const file = await download(page, CHART_BUTTON);

    expect(pdfText(file.bytes)).toEqual([
      "Hall plan",
      "Table 1",
      "Guest 1 Sample",
      "Guest 2 Sample",
      "Table 3",
      "Guest 5 Sample",
      "Guest 6 Sample",
    ]);
  });

  test("is made for a plan with names in many scripts", async ({ page }) => {
    await openExportOf(page, everyShapeProject());

    const file = await download(page, CHART_BUTTON);

    expect(pdfPageCount(file.bytes)).toBe(1);
    expect(pdfText(file.bytes)).toEqual(
      expect.arrayContaining(["Every shape", "Ada Sample"]),
    );
  });

  test("is written in Italian when the interface is", async ({ page }) => {
    const plan = hallPlan({ tables: 1, guestsPerTable: 1 });
    plan.assignments = [];
    await openExportOf(page, {
      ...plan,
      eventDate: "2027-06-12",
    });
    await page.getByRole("button", { name: "Language" }).click();
    await page.getByRole("menuitemradio", { name: "Italiano" }).click();

    const chart = await download(page, "Scarica il tableau (PDF)");
    const cards = await download(page, "Scarica i segnatavolo (PDF)");

    expect(chart.fileName).toBe("hall-plan-seating-chart.pdf");
    expect(pdfText(chart.bytes)).toEqual([
      "Hall plan",
      "12 giugno 2027",
      "Nessun invitato ha ancora un tavolo.",
    ]);
    expect(pdfText(cards.bytes)).toEqual(["Table 1", "Table 1"]);
  });
});

test.describe("the table cards", () => {
  test("go two to a page, in the order of the tables", async ({ page }) => {
    await openExportOf(page, hallPlan({ tables: 51, guestsPerTable: 0 }));

    const file = await download(page, CARDS_BUTTON);

    expect(file.fileName).toBe("hall-plan-table-cards.pdf");
    expect(pdfPageCount(file.bytes)).toBe(26);
    const runs = pdfTextRuns(file.bytes);
    expect(runs.map((run) => run.text)).toEqual(
      Array.from({ length: 51 }, (_, index) => [
        `Table ${index + 1}`,
        `Table ${index + 1}`,
      ]).flat(),
    );
    // Each card has one upright and one turned name.
    expect(runs.filter((run) => run.turned)).toHaveLength(51);
    // The last page holds the one card that is left.
    expect(runs.filter((run) => run.page === 26)).toHaveLength(2);
  });

  test("set a long name smaller and on two lines, and cut none", async ({
    page,
  }) => {
    const labels = [
      "1",
      "The table of the friends from the university years",
      "Sposi",
    ];
    await openExportOf(
      page,
      hallPlan({
        tables: 3,
        guestsPerTable: 0,
        tableLabel: (index) => labels[index] ?? "",
      }),
    );

    const file = await download(page, CARDS_BUTTON);

    const runs = pdfTextRuns(file.bytes).filter((run) => !run.turned);
    const short = runs.find((run) => run.text === "1");
    const long = runs.filter((run) => run.page === 1 && run.text !== "1");
    expect(short?.size).toBeCloseTo(80, 3);
    expect(long).toHaveLength(2);
    expect(long.map((run) => run.text).join(" ")).toBe(labels[1]);
    expect(long[0]?.size).toBeLessThanOrEqual(44);
    expect(long[0]?.size).toBeGreaterThanOrEqual(18);
    // The turned half holds the same two lines.
    expect(
      pdfTextRuns(file.bytes)
        .filter((run) => run.turned && run.page === 1 && run.text !== "1")
        .map((run) => run.text)
        .sort(),
    ).toEqual(long.map((run) => run.text).sort());
    // Every text starts inside the page.
    for (const run of pdfTextRuns(file.bytes)) {
      expect(run.x, run.text).toBeGreaterThan(0);
      expect(run.x, run.text).toBeLessThan(595);
    }
  });

  test("mark a name that no card can hold where it is cut", async ({
    page,
  }) => {
    const label = "Tavolodegliamicidelluniversitàedelliceo ".repeat(8).trim();
    await openExportOf(
      page,
      hallPlan({ tables: 1, guestsPerTable: 0, tableLabel: () => label }),
    );

    const file = await download(page, CARDS_BUTTON);

    const upright = pdfTextRuns(file.bytes).filter((run) => !run.turned);
    expect(upright).toHaveLength(3);
    expect(upright.at(-1)?.text.endsWith("…")).toBe(true);
    expect(upright[0]?.size).toBe(18);
  });

  test("skip a table without a name", async ({ page }) => {
    await openExportOf(
      page,
      hallPlan({
        tables: 3,
        guestsPerTable: 0,
        tableLabel: (index) => (index === 1 ? "" : `Table ${index + 1}`),
      }),
    );

    const file = await download(page, CARDS_BUTTON);

    expect(pdfText(file.bytes)).toEqual([
      "Table 1",
      "Table 1",
      "Table 3",
      "Table 3",
    ]);
    expect(pdfPageCount(file.bytes)).toBe(1);
  });

  test("print on Letter for a plan in US units", async ({ page }) => {
    const plan = hallPlan({ tables: 2, guestsPerTable: 1 });
    plan.units = "us";
    await openExportOf(page, plan);

    const cards = await download(page, CARDS_BUTTON);
    await page
      .getByLabel("Paper size of the PDF files")
      .selectOption("tabloid");
    const chart = await download(page, CHART_BUTTON);
    const stillLetter = await download(page, CARDS_BUTTON);

    expect(pdfPageSize(cards.bytes)).toEqual({ width: 612, height: 792 });
    expect(pdfPageSize(stillLetter.bytes)).toEqual({ width: 612, height: 792 });
    expect(pdfPageSize(chart.bytes)).toEqual({ width: 1224, height: 792 });
  });

  test("and the chart mark the Export step as done", async ({ page }) => {
    const plan = hallPlan({ tables: 2, guestsPerTable: 1 });
    await openExportOf(page, plan);
    const step = page.getByRole("link", { name: "4. Export" });
    await expect(step).not.toHaveAccessibleName(/complete/);

    await download(page, CARDS_BUTTON);

    await expect(step).toHaveAccessibleName(/complete/);
    await expect(
      page.getByText("hall-plan-table-cards.pdf was downloaded."),
    ).toBeVisible();
  });

  test("and the chart work with the keyboard alone", async ({ page }) => {
    await openExportOf(page, hallPlan({ tables: 2, guestsPerTable: 1 }));

    for (const [button, fileName] of [
      [CHART_BUTTON, "hall-plan-seating-chart.pdf"],
      [CARDS_BUTTON, "hall-plan-table-cards.pdf"],
    ] as const) {
      await page.getByRole("button", { name: button }).focus();
      const file = await downloadFrom(page, () => page.keyboard.press("Enter"));
      expect(file.fileName).toBe(fileName);
    }
  });
});
