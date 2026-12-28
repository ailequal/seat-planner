/**
 * The exported files at the edges: a deep venue, a venue with nothing to
 * write, units and languages in the layout PDF, tables without a name, a
 * plan where nobody comes, a download that fails, and a tab that cannot
 * edit.
 */
import { expect, type Page, test } from "@playwright/test";

import {
  asReturningUser,
  openProjectList,
  readStoredProject,
  writeStoredRecord,
} from "./support/app.ts";
import {
  downloadFrom,
  pdfImageCount,
  pdfPageCount,
  pdfPageSize,
  pdfText,
  pdfTextRuns,
} from "./support/files.ts";
import { hallPlan, type StoredPlan } from "./support/venues.ts";

test.use({ locale: "en-GB" });

test.beforeEach(async ({ context }) => {
  await asReturningUser(context);
});

async function open(page: Page, plan: StoredPlan) {
  await openProjectList(page);
  await writeStoredRecord(page, plan.id, plan);
  await page.goto(`/#/projects/${plan.id}/export`);
  await expect(
    page.getByRole("heading", { level: 1, name: "Export" }),
  ).toBeVisible();
}

const download = (page: Page, name: string) =>
  downloadFrom(page, () => page.getByRole("button", { name }).click());

const LAYOUT = "Download the layout (PDF)";

test.describe("the layout PDF", () => {
  test("of a deep venue is an upright page with the drawing as shapes", async ({
    page,
  }) => {
    const plan = hallPlan({ tables: 3, guestsPerTable: 2 });
    plan.areas = [
      {
        id: "a1",
        name: "Gallery",
        kind: "indoor",
        x: 0,
        y: 0,
        width: 600,
        depth: 2400,
      },
    ];
    plan.tables = plan.tables.map((table, index) => ({
      ...table,
      x: 300,
      y: 400 + index * 800,
    }));
    await open(page, plan);

    const file = await download(page, LAYOUT);

    expect(pdfPageCount(file.bytes)).toBe(1);
    expect(pdfPageSize(file.bytes)).toEqual({ width: 595, height: 842 });
    expect(pdfImageCount(file.bytes)).toBe(0);
    for (const run of pdfTextRuns(file.bytes)) {
      expect(run.x, run.text).toBeGreaterThan(30);
      expect(run.x, run.text).toBeLessThan(595 - 30);
      expect(run.y, run.text).toBeGreaterThan(15);
      expect(run.y, run.text).toBeLessThan(842 - 30);
    }
  });

  test("writes the sizes in feet for a plan in US units, and in Italian", async ({
    page,
  }) => {
    const plan = hallPlan({ tables: 2, guestsPerTable: 2 });
    plan.units = "us";
    await open(page, plan);

    const english = await download(page, LAYOUT);
    await page.getByRole("button", { name: "Language" }).click();
    await page.getByRole("menuitemradio", { name: "Italiano" }).click();
    const italian = await download(page, "Scarica la disposizione (PDF)");

    expect(pdfImageCount(english.bytes)).toBe(0);
    expect(pdfPageSize(english.bytes)).toEqual({ width: 792, height: 612 });
    const label = pdfText(english.bytes).find((piece) =>
      piece.startsWith("Hall ·"),
    );
    expect(label).toMatch(/^Hall · Indoor · \d+ ft/);
    expect(pdfImageCount(italian.bytes)).toBe(0);
    expect(
      pdfText(italian.bytes).find((piece) => piece.startsWith("Hall ·")),
    ).toMatch(/^Hall · Interno · /);
  });

  for (const [what, change] of [
    [
      "areas and no table",
      (plan: StoredPlan) => {
        plan.tables = [];
        plan.guests = [];
        plan.assignments = [];
      },
    ],
    [
      "one fixture without a label, so no text at all",
      (plan: StoredPlan) => {
        plan.areas = [];
        plan.tables = [];
        plan.guests = [];
        plan.assignments = [];
        plan.fixtures = [
          {
            id: "f1",
            label: "",
            x: 200,
            y: 200,
            width: 200,
            depth: 100,
            rotation: 30,
          },
        ];
      },
    ],
    [
      "a covered area 300 m wide",
      (plan: StoredPlan) => {
        plan.areas = [
          {
            id: "a1",
            name: "Marquee",
            kind: "covered",
            x: 0,
            y: 0,
            width: 30000,
            depth: 2000,
          },
        ];
      },
    ],
  ] as const) {
    test(`is made for a venue with ${what}`, async ({ page }) => {
      const problems: string[] = [];
      page.on("pageerror", (error) => problems.push(error.message));
      const plan = hallPlan({ tables: 2, guestsPerTable: 2 });
      change(plan);
      await open(page, plan);

      const file = await download(page, LAYOUT);

      expect(pdfPageCount(file.bytes)).toBe(1);
      expect(pdfImageCount(file.bytes)).toBe(0);
      expect(pdfText(file.bytes)[0]).toBe("Hall plan");
      expect(problems).toEqual([]);
    });
  }

  test("writes a guest with a last name only with that name", async ({
    page,
  }) => {
    const plan = hallPlan({
      tables: 1,
      guestsPerTable: 2,
      guestName: (index) =>
        index === 0
          ? { firstName: "", lastName: "Rossi" }
          : { firstName: "Cher", lastName: "" },
    });
    await open(page, plan);

    const pdf = pdfText((await download(page, LAYOUT)).bytes);
    const svg = (
      await download(page, "Download the drawing (SVG)")
    ).bytes.toString("utf8");

    expect(pdf).toEqual(expect.arrayContaining(["Rossi", "Cher"]));
    expect(pdf).not.toContain("R.");
    expect(svg).toContain(">Rossi<");
    expect(svg).not.toContain(">R.<");
  });
});

test.describe("tables without a name", () => {
  test("the seating chart lists their guests, and tables of one name stay apart", async ({
    page,
  }) => {
    const plan = hallPlan({
      tables: 3,
      guestsPerTable: 1,
      tableLabel: (index) => (index === 0 ? "" : "Friends"),
    });
    // The third table stands outside the hall.
    plan.tables = plan.tables.map((table, index) =>
      index === 2 ? { ...table, x: 9000, y: 9000 } : table,
    );
    await open(page, plan);

    const file = await download(page, "Download the seating chart (PDF)");

    expect(pdfPageCount(file.bytes)).toBe(1);
    expect(pdfText(file.bytes)).toEqual([
      "Hall plan",
      "Guest 1 Sample",
      "Friends",
      "Guest 2 Sample",
      "Friends",
      "Guest 3 Sample",
    ]);
  });

  test("the table cards say so when no table has a name", async ({ page }) => {
    const plan = hallPlan({
      tables: 2,
      guestsPerTable: 1,
      tableLabel: () => " ",
    });
    await open(page, plan);

    const file = await download(page, "Download the table cards (PDF)");

    expect(pdfText(file.bytes)).toEqual(["No table has a name."]);
  });
});

test.describe("the place cards", () => {
  test("cut a long name of a table and keep the seat", async ({ page }) => {
    const plan = hallPlan({
      tables: 1,
      guestsPerTable: 2,
      tableLabel: () =>
        "The table of the couple and of their dearest witnesses",
    });
    await open(page, plan);

    const text = pdfText(
      (await download(page, "Download the place cards (PDF)")).bytes,
    );

    // The name of the table is cut, with a mark. The seat, which a guest
    // looks for on the card, stays whole.
    const places = text.filter((piece) => piece.includes("·"));
    expect(places).toHaveLength(2);
    expect(places[0]).toMatch(/^The table of the couple.*… {2}· {2}Seat 1$/);
    expect(places[1]).toMatch(/^The table of the couple.*… {2}· {2}Seat 2$/);
  });
});

test.describe("a name the font of the PDF files cannot print", () => {
  /**
   * The lists, the cards and the chart, each with the number of different
   * pictures it holds for the plan below: one for each different text with
   * the name of the guest or of the table, at each size and weight.
   */
  const FILES = [
    // The first name, and the table in its column.
    ["Download the guest list (PDF)", 2],
    // The heading of the table, and the guest under it.
    ["Download the tables (PDF)", 2],
    ["Download the seating chart (PDF)", 2],
    // The name, and the line with the table on the card of each guest.
    ["Download the place cards (PDF)", 3],
    // The two halves of the card: one is upside down.
    ["Download the table cards (PDF)", 2],
    ["Download the catering sheet (PDF)", 2],
  ] as const;

  test("is in every list, card and chart as a picture", async ({ page }) => {
    await open(
      page,
      hallPlan({
        tables: 2,
        guestsPerTable: 2,
        tableLabel: (index) => (index === 0 ? "主桌" : "Table 2"),
        guestName: (index) =>
          index === 0
            ? { firstName: "王小明", lastName: "" }
            : { firstName: `Guest ${index + 1}`, lastName: "Sample" },
      }),
    );

    for (const [button, pictures] of FILES) {
      const file = await download(page, button);

      expect(pdfImageCount(file.bytes), button).toBe(pictures);
      // What the font can print is still text.
      expect(pdfText(file.bytes).join(" "), button).toMatch(
        /Guest 2 Sample|Table 2/,
      );
    }
  });

  test("leaves the files without a picture when every name can be printed", async ({
    page,
  }) => {
    await open(
      page,
      hallPlan({
        tables: 2,
        guestsPerTable: 2,
        tableLabel: (index) => (index === 0 ? "Тисо" : "Table 2"),
        guestName: (index) =>
          index === 0
            ? { firstName: "Łukasz", lastName: "Żółć" }
            : { firstName: "Ζωή", lastName: "Иванов" },
      }),
    );

    for (const [button] of FILES) {
      const file = await download(page, button);

      expect(pdfImageCount(file.bytes), button).toBe(0);
    }
  });

  test("goes on several lines when it is longer than its place", async ({
    page,
  }) => {
    const plan = hallPlan({ tables: 1, guestsPerTable: 2 });
    // A note in a script that is written without spaces.
    Object.assign(plan.guests[0] ?? {}, {
      notes: "不吃花生也不吃海鲜请安排在靠近出口的位置谢谢您的帮助和理解",
    });
    await open(page, plan);

    const file = await download(page, "Download the catering sheet (PDF)");

    // One picture for each line of the note, and one page as before.
    expect(pdfImageCount(file.bytes)).toBe(2);
    expect(pdfPageCount(file.bytes)).toBe(1);
  });
});

test.describe("a plan where every guest said no", () => {
  test("the lists say that nobody is coming, and not that there are no guests", async ({
    page,
  }) => {
    const plan = hallPlan({ tables: 1, guestsPerTable: 2 });
    plan.guests = plan.guests.map((guest) => ({ ...guest, reply: "no" }));
    plan.assignments = [];
    await open(page, plan);

    for (const button of [
      "Download the guest list (PDF)",
      "Download the place cards (PDF)",
      "Download the catering sheet (PDF)",
    ]) {
      const text = pdfText((await download(page, button)).bytes);
      expect(text, button).toContain("No guest is coming.");
      expect(text, button).not.toContain("There are no guests.");
    }
    const chart = pdfText(
      (await download(page, "Download the seating chart (PDF)")).bytes,
    );
    expect(chart).toEqual(["Hall plan", "No guest has a table yet."]);
  });
});

test.describe("the checklist", () => {
  test("names each thing that is unfinished, with the step that fixes it", async ({
    page,
  }) => {
    const plan = hallPlan({ tables: 3, guestsPerTable: 1 });
    plan.guests = [
      ...plan.guests,
      { id: "g8", firstName: "Late", lastName: "Guest" },
      { id: "g9", firstName: "Later", lastName: "Guest", reply: "yes" },
    ];
    plan.tables = plan.tables.map((table, index) =>
      index === 1
        ? // On top of the first table.
          { ...table, x: 300, y: 250 }
        : index === 2
          ? // Outside the hall.
            { ...table, x: 9000, y: 9000 }
          : table,
    );
    await open(page, plan);

    const items = page.getByTestId("checklist-item");
    await expect(items).toContainText([
      "4 guests have not replied yet.",
      "2 seats are missing for every guest to fit.",
      "2 guests have no table.",
      "1 table is outside every area.",
      "2 tables or fixtures overlap.",
    ]);
    await expect(page.getByTestId("export-checklist")).toHaveAttribute(
      "data-complete",
      "false",
    );
    await items
      .filter({ hasText: "outside every area" })
      .getByRole("link", { name: "Go to Venue" })
      .click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Venue" }),
    ).toBeVisible();
  });

  test("counts one open reply in the singular", async ({ page }) => {
    const plan = hallPlan({ tables: 1, guestsPerTable: 2 });
    plan.guests = plan.guests.map((guest, index) =>
      index === 0 ? { ...guest, reply: "yes" } : guest,
    );
    await open(page, plan);

    await expect(page.getByTestId("checklist-item")).toHaveText([
      /1 guest has not replied yet\./,
    ]);
  });
});

test.describe("a download that cannot be made", () => {
  test("says so, frees the buttons, and works once the connection is back", async ({
    page,
    context,
  }) => {
    await open(page, hallPlan({ tables: 1, guestsPerTable: 2 }));
    const button = page.getByRole("button", {
      name: "Download the guest list (PDF)",
    });
    // The PDF code is fetched with the first PDF, which fails offline.
    await context.setOffline(true);

    await button.click();

    await expect(
      page.getByText("The file could not be created. Try again."),
    ).toBeVisible();
    await expect(button).toBeEnabled();
    await expect(button).toHaveAttribute("aria-busy", "false");
    await expect(
      page.getByRole("link", { name: /^4\. Export/ }),
    ).not.toHaveAccessibleName(/complete/);

    await context.setOffline(false);
    const file = await downloadFrom(page, () => button.click());
    expect(pdfText(file.bytes)).toContain("Hall plan");
  });
});

test.describe("a second tab on the project", () => {
  test("downloads the new PDF files and changes nothing", async ({
    page,
    context,
  }) => {
    const plan = hallPlan({ tables: 2, guestsPerTable: 2 });
    await open(page, plan);
    const before = await readStoredProject(page, plan.id);
    const second = await context.newPage();
    await second.goto(`/#/projects/${plan.id}/export`);
    await expect(second.getByTestId("read-only-notice")).toBeVisible();
    const get = (name: string) =>
      downloadFrom(second, () => second.getByRole("button", { name }).click());

    const layout = await get(LAYOUT);
    const chart = await get("Download the seating chart (PDF)");
    const cards = await get("Download the table cards (PDF)");

    expect(pdfImageCount(layout.bytes)).toBe(0);
    expect(pdfText(chart.bytes)).toContain("Guest 1 Sample");
    expect(pdfText(cards.bytes)).toEqual([
      "Table 1",
      "Table 1",
      "Table 2",
      "Table 2",
    ]);
    const after = await readStoredProject(page, plan.id);
    expect(after?.revision).toBe(before?.revision);
  });
});
