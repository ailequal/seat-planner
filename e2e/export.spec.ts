/**
 * Step 4: exporting the plan.
 *
 * Each test downloads a file as a user would and reads it back: the text a
 * PDF prints, the size and content of the image, the rows of the CSV. The
 * guest names carry accents and letters outside basic Latin, because those
 * are what a careless export breaks.
 */
import { expect, type Page, test } from "@playwright/test";

import {
  asReturningUser,
  choose,
  createProject,
  expectSaved,
  openProjectList,
  projectIdFromAddress,
  readStoredProject,
  writeStoredRecord,
} from "./support/app.ts";
import {
  countColors,
  downloadFrom,
  pdfPageCount,
  pdfPageSize,
  pdfText,
  pdfTextRuns,
  pngSize,
} from "./support/files.ts";

const GUESTS = [
  "Zoë Álvarez",
  "José García",
  "Łukasz Nowak",
  "Anna D'Angelo",
  "Дмитрий Иванов",
  "Bruno Sample",
];

async function pasteGuests(page: Page, names: string[]): Promise<void> {
  await page.getByRole("link", { name: "1. Guests" }).click();
  await page.getByRole("button", { name: "Import guests" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("tab", { name: "Paste names" }).click();
  await dialog.getByRole("textbox", { name: "Names" }).fill(names.join("\n"));
  await dialog.getByRole("button", { name: "Preview" }).click();
  await dialog.getByRole("button", { name: /^Import \d+ guests?$/ }).click();
  await expect(dialog).toBeHidden();
}

async function openStep(page: Page, step: "Venue" | "Seating" | "Export") {
  const number = { Venue: 2, Seating: 3, Export: 4 }[step];
  await page.getByRole("link", { name: `${number}. ${step}` }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: step }),
  ).toBeVisible();
}

/** A hall with two round tables of eight seats. */
async function drawVenue(page: Page): Promise<void> {
  await openStep(page, "Venue");
  await page.getByRole("button", { name: "Add area" }).click();
  await page.getByRole("menuitem", { name: /^Indoor/ }).click();
  for (let index = 0; index < 2; index += 1) {
    await page.getByRole("button", { name: "Add table" }).click();
    await page
      .getByRole("menuitem", { name: /^Round, 150 cm, 8 seats$/ })
      .click();
  }
}

const checklist = (page: Page) => page.getByTestId("export-checklist");
const download = (page: Page, name: string | RegExp) =>
  downloadFrom(page, () => page.getByRole("button", { name }).click());

/** Projects created by the tests are metric, so the paper starts as A4. */
test.use({ locale: "en-GB" });

test.beforeEach(async ({ context, page }) => {
  await asReturningUser(context);
  await openProjectList(page);
  await createProject(page, "Città Alta");
});

test.describe("an empty project", () => {
  test("says what is missing and offers no layout", async ({ page }) => {
    await openStep(page, "Export");

    await expect(page.getByTestId("tip-export-files")).toContainText(
      "Share the plan as files",
    );
    await expect(page.getByTestId("checklist-item")).toHaveText([
      /There are no guests yet\./,
      /There are no tables yet\./,
    ]);
    await expect(page.getByText("The venue is empty")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Download the layout (PDF)" }),
    ).toBeDisabled();
    await expect(
      page.getByRole("button", { name: "Download the image (PNG)" }),
    ).toBeDisabled();
  });

  test("still exports the lists, which say that they are empty", async ({
    page,
  }) => {
    await openStep(page, "Export");

    const guests = await download(page, "Download the guest list (PDF)");
    const tables = await download(page, "Download the tables (PDF)");

    expect(pdfText(guests.bytes)).toContain("There are no guests.");
    expect(pdfText(tables.bytes)).toContain("There are no tables.");
  });

  test("the cards and the chart say that there is nothing to print", async ({
    page,
  }) => {
    await openStep(page, "Export");

    const cards = await download(page, "Download the table cards (PDF)");
    const chart = await download(page, "Download the seating chart (PDF)");

    expect(pdfText(cards.bytes)).toEqual(["There are no tables."]);
    expect(pdfText(chart.bytes)).toEqual([
      "Città Alta",
      "No guest has a table yet.",
    ]);
    expect(pdfPageCount(chart.bytes)).toBe(1);
  });

  test("the checklist links to the step that fixes each point", async ({
    page,
  }) => {
    await openStep(page, "Export");

    await checklist(page).getByRole("link", { name: "Go to Venue" }).click();

    await expect(
      page.getByRole("heading", { level: 1, name: "Venue" }),
    ).toBeVisible();
  });
});

test.describe("a plan with guests, tables and seats", () => {
  test.beforeEach(async ({ page }) => {
    await pasteGuests(page, GUESTS);
    await drawVenue(page);
    await openStep(page, "Seating");
    await page.getByLabel("Table of Zoë Álvarez", { exact: true }).focus();
    const tables = await page
      .getByLabel("Table of Zoë Álvarez", { exact: true })
      .locator("option")
      .evaluateAll((options) =>
        options.map((option) => (option as HTMLOptionElement).value),
      );
    const [, first = "", second = ""] = tables;
    const place = async (name: string, tableId: string, seatIndex?: number) => {
      await choose(
        page.getByLabel(`Table of ${name}`, { exact: true }),
        tableId,
      );
      if (seatIndex !== undefined) {
        await choose(
          page.getByLabel(`Seat of ${name}`, { exact: true }),
          String(seatIndex),
        );
      }
    };
    await place("Zoë Álvarez", first, 0);
    await place("José García", first, 2);
    await place("Łukasz Nowak", second, 4);
    await place("Anna D'Angelo", second);
    await place("Дмитрий Иванов", second, 0);
    // Bruno Sample stays unseated.
    await expectSaved(page);
    await openStep(page, "Export");
  });

  test("the checklist counts what is unfinished", async ({ page }) => {
    await expect(page.getByTestId("checklist-item")).toHaveText([
      /^1 guest has no table\./,
      /^1 guest is at a table without a seat\./,
    ]);
    await expect(checklist(page)).toHaveAttribute("data-complete", "false");

    await checklist(page)
      .getByRole("link", { name: "Go to Seating" })
      .first()
      .click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Seating" }),
    ).toBeVisible();
  });

  test("the checklist says so when the plan is complete", async ({ page }) => {
    await openStep(page, "Seating");
    await choose(
      page.getByLabel("Seat of Anna D'Angelo", { exact: true }),
      "6",
    );
    const tableOfAnna = await page
      .getByLabel("Table of Anna D'Angelo", { exact: true })
      .inputValue();
    await choose(
      page.getByLabel("Table of Bruno Sample", { exact: true }),
      tableOfAnna,
    );
    await choose(page.getByLabel("Seat of Bruno Sample", { exact: true }), "7");
    await openStep(page, "Export");

    await expect(checklist(page)).toContainText(
      "The plan is complete. Every guest has a seat.",
    );
    await expect(checklist(page)).toHaveAttribute("data-complete", "true");
    await expect(page.getByTestId("checklist-item")).toHaveCount(0);
  });

  test("the seating CSV has one row per guest, with accents intact", async ({
    page,
  }) => {
    const file = await download(page, "Download the seating (CSV)");

    expect(file.fileName).toBe("citta-alta-seating.csv");
    // A byte order mark, which makes a spreadsheet read the accents.
    expect([...file.bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(file.bytes.toString("utf8").slice(1).split("\r\n")).toEqual([
      "first_name,last_name,group,meal,child,reduced_mobility,notes,reply,area,table,seat",
      "Zoë,Álvarez,,,,,,,Hall,Table 1,1",
      "José,García,,,,,,,Hall,Table 1,3",
      "Łukasz,Nowak,,,,,,,Hall,Table 2,5",
      "Anna,D'Angelo,,,,,,,Hall,Table 2,",
      "Дмитрий,Иванов,,,,,,,Hall,Table 2,1",
      "Bruno,Sample,,,,,,,,,",
      "",
    ]);
  });

  test("the seating CSV imports into a new project as the same guests", async ({
    page,
  }) => {
    const file = await download(page, "Download the seating (CSV)");

    await page.getByRole("link", { name: "Seat planner" }).click();
    await createProject(page, "Second plan");
    await page.getByRole("button", { name: "Import guests" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("CSV file").setInputFiles({
      name: file.fileName,
      mimeType: "text/csv",
      buffer: file.bytes,
    });
    await dialog.getByRole("button", { name: /^Import 6 guests$/ }).click();
    await expect(dialog).toBeHidden();
    await expectSaved(page);

    const stored = await readStoredProject(page, projectIdFromAddress(page));
    expect(
      (stored?.guests as { firstName: string; lastName: string }[]).map(
        (guest) => `${guest.firstName} ${guest.lastName}`,
      ),
    ).toEqual(GUESTS);
  });

  test("the layout image shows the whole venue at print resolution", async ({
    page,
  }) => {
    const file = await download(page, "Download the image (PNG)");

    expect(file.fileName).toBe("citta-alta-layout.png");
    const size = pngSize(file.bytes);
    // A hall of 10 by 8 meters with its margin, at 3 pixels per centimeter.
    expect(size.width).toBeGreaterThan(3000);
    expect(size.width).toBeLessThanOrEqual(8000);
    expect(size.width / size.height).toBeGreaterThan(1);
    // The floor, the tables, the seats and the text are different colors.
    expect(await countColors(page, file.bytes)).toBeGreaterThan(20);
  });

  test("the layout PDF is one page with the name of the plan and the totals", async ({
    page,
  }) => {
    const file = await download(page, "Download the layout (PDF)");

    expect(file.fileName).toBe("citta-alta-layout.pdf");
    expect(file.bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(pdfPageCount(file.bytes)).toBe(1);
    const text = pdfText(file.bytes);
    expect(text).toContain("Città Alta");
    expect(text).toContain("Indoor");
    expect(text).toContain("Guests: 6   Seated: 5   Tables: 2   Seats: 16");
    expect(text).toContain("Page 1 of 1");
    expect(text.some((piece) => piece.startsWith("Layout"))).toBe(true);
  });

  for (const [paper, width, height] of [
    ["A4", 842, 595],
    ["A3", 1191, 842],
    ["Letter", 792, 612],
    ["Tabloid", 1224, 792],
  ] as const) {
    test(`the layout prints on ${paper} paper, turned to fit a wide venue`, async ({
      page,
    }) => {
      await page.getByLabel("Paper size of the PDF files").selectOption({
        label: paper,
      });

      const file = await download(page, "Download the layout (PDF)");

      expect(pdfPageSize(file.bytes)).toEqual({ width, height });
    });
  }

  test("the guest list PDF is sorted by last name, with the unseated last", async ({
    page,
  }) => {
    const file = await download(page, "Download the guest list (PDF)");

    expect(file.fileName).toBe("citta-alta-guests.pdf");
    const text = pdfText(file.bytes);
    expect(text).toEqual(
      expect.arrayContaining([
        "Last name",
        "First name",
        "Area",
        "Table",
        "Seat",
      ]),
    );
    const lastNames = ["Álvarez", "D'Angelo", "García", "Nowak", "Иванов"];
    const positions = lastNames.map((name) => text.indexOf(name));
    expect(positions.every((position) => position !== -1)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    // The unseated guest closes the list.
    expect(text.indexOf("Sample")).toBeGreaterThan(Math.max(...positions));
    expect(text).toContain("No table");
    expect(text).toEqual(
      expect.arrayContaining(["Zoë", "José", "Łukasz", "Дмитрий"]),
    );
    // Lists print upright, on A4 for a metric project.
    expect(pdfPageSize(file.bytes)).toEqual({ width: 595, height: 842 });
  });

  test("the tables PDF lists every seat of every table", async ({ page }) => {
    const file = await download(page, "Download the tables (PDF)");

    expect(file.fileName).toBe("citta-alta-tables.pdf");
    const text = pdfText(file.bytes);
    expect(text).toEqual(
      expect.arrayContaining([
        "Hall",
        "Table 1: 2 of 8",
        "Table 2: 3 of 8",
        "Zoë Álvarez",
        "José García",
        "Łukasz Nowak",
        "Дмитрий Иванов",
        "Without a seat",
        "Anna D'Angelo",
        "Free",
      ]),
    );
    // 16 seats, 4 of them taken.
    expect(text.filter((piece) => piece === "Free")).toHaveLength(12);
    expect(text).not.toContain("Bruno Sample");
  });

  test("the seating chart is one page with each table and its guests by name", async ({
    page,
  }) => {
    const file = await download(page, "Download the seating chart (PDF)");

    expect(file.fileName).toBe("citta-alta-seating-chart.pdf");
    expect(pdfPageCount(file.bytes)).toBe(1);
    // A poster lies on its side, on A4 for a metric project.
    expect(pdfPageSize(file.bytes)).toEqual({ width: 842, height: 595 });
    // The guests of a table by last name. The guest without a table and
    // the free seats are not on a chart for the entrance.
    expect(pdfText(file.bytes)).toEqual([
      "Città Alta",
      "Table 1",
      "Zoë Álvarez",
      "José García",
      "Table 2",
      "Anna D'Angelo",
      "Łukasz Nowak",
      "Дмитрий Иванов",
    ]);
  });

  test("the seating chart prints on the chosen paper, with larger text", async ({
    page,
  }) => {
    const nameSize = (bytes: Buffer) =>
      pdfTextRuns(bytes).find((run) => run.text === "José García")?.size ?? 0;
    const small = await download(page, "Download the seating chart (PDF)");

    await page.getByLabel("Paper size of the PDF files").selectOption("a3");
    const large = await download(page, "Download the seating chart (PDF)");

    expect(pdfPageSize(large.bytes)).toEqual({ width: 1191, height: 842 });
    expect(pdfPageCount(large.bytes)).toBe(1);
    expect(nameSize(small.bytes)).toBeGreaterThan(0);
    expect(nameSize(large.bytes)).toBeGreaterThan(nameSize(small.bytes));
  });

  test("the table cards hold the name of each table twice, once upside down", async ({
    page,
  }) => {
    const file = await download(page, "Download the table cards (PDF)");

    expect(file.fileName).toBe("citta-alta-table-cards.pdf");
    // Two cards to a page, upright, on A4 for a metric project.
    expect(pdfPageCount(file.bytes)).toBe(1);
    expect(pdfPageSize(file.bytes)).toEqual({ width: 595, height: 842 });
    const runs = pdfTextRuns(file.bytes);
    expect(runs.map((run) => [run.text, run.turned])).toEqual([
      ["Table 1", false],
      ["Table 1", true],
      ["Table 2", false],
      ["Table 2", true],
    ]);
    // The two halves of a card are as far from its fold as each other. The
    // first card is the upper half of the page, with its fold at 3/4 of it.
    const [front, back] = runs;
    const fold = 842 * 0.75;
    expect(front?.size).toBe(back?.size);
    expect((back?.y ?? 0) - fold).toBeCloseTo(fold - (front?.y ?? 0), 0);
    // A turned text starts at its right end: the two starts are mirrored
    // around the middle of the page.
    expect((back?.x ?? 0) - 595 / 2).toBeCloseTo(595 / 2 - (front?.x ?? 0), 0);
  });

  test("the place cards hold one card for each guest, in the order of the tables", async ({
    page,
  }) => {
    const file = await download(page, "Download the place cards (PDF)");

    expect(file.fileName).toBe("citta-alta-place-cards.pdf");
    expect(pdfPageCount(file.bytes)).toBe(1);
    const text = pdfText(file.bytes);
    // Table 1 by seat, Table 2 by seat, then its guest without a seat, then
    // the guest without a table.
    expect(text).toEqual([
      "Zoë Álvarez",
      "Table 1  ·  Seat 1",
      "José García",
      "Table 1  ·  Seat 3",
      "Дмитрий Иванов",
      "Table 2  ·  Seat 1",
      "Łukasz Nowak",
      "Table 2  ·  Seat 5",
      "Anna D'Angelo",
      "Table 2",
      "Bruno Sample",
    ]);
    // Cards are cut from an upright A4 page.
    expect(pdfPageSize(file.bytes)).toEqual({ width: 595, height: 842 });
  });

  test("the files are written in Italian when the interface is", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "Language" }).click();
    await page.getByRole("menuitemradio", { name: "Italiano" }).click();

    const guests = await download(
      page,
      "Scarica l'elenco degli invitati (PDF)",
    );
    const tables = await download(page, "Scarica i tavoli (PDF)");
    const layout = await download(page, "Scarica la disposizione (PDF)");

    const guestText = pdfText(guests.bytes);
    expect(guestText).toEqual(
      expect.arrayContaining(["Cognome", "Nome", "Tavolo", "Posto", "Zoë"]),
    );
    expect(guestText).toContain("Nessun tavolo");
    expect(guestText).toContain("Pagina 1 di 1");
    expect(
      guestText.some((piece) =>
        /^Elenco degli invitati {2}· {2}Esportato il \d/.test(piece),
      ),
    ).toBe(true);
    expect(pdfText(tables.bytes)).toEqual(
      expect.arrayContaining(["Senza posto", "Libero"]),
    );
    expect(pdfText(layout.bytes)).toContain(
      "Invitati: 6   A un tavolo: 5   Tavoli: 2   Posti: 16",
    );
  });

  test("the date of the event is printed when the project has one", async ({
    page,
  }) => {
    await page.getByRole("button", { name: /^Project settings/ }).click();
    const settings = page.getByRole("dialog", { name: "Project settings" });
    await settings.getByLabel("Date of the event").fill("2027-06-12");
    await settings.getByRole("button", { name: "Save" }).click();
    await expect(settings).toBeHidden();

    const file = await download(page, "Download the guest list (PDF)");

    expect(
      pdfText(file.bytes).some((piece) => piece.includes("12 June 2027")),
    ).toBe(true);
  });

  test("a download marks the Export step as done", async ({ page }) => {
    const step = page.getByRole("link", { name: "4. Export" });
    await expect(step).toHaveAttribute("data-complete", "false");

    await download(page, "Download the seating (CSV)");

    await expect(step).toHaveAttribute("data-complete", "true");
    await expect(
      page.getByText("citta-alta-seating.csv was downloaded."),
    ).toBeVisible();
    await expectSaved(page);
    const stored = await readStoredProject(page, projectIdFromAddress(page));
    expect(stored?.lastExportAt).toEqual(expect.any(String));
  });

  test("exporting sends nothing outside the page's own origin", async ({
    page,
  }) => {
    const foreign: string[] = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (
        url.protocol.startsWith("http") &&
        url.origin !== new URL(page.url()).origin
      ) {
        foreign.push(request.url());
      }
    });

    await download(page, "Download the layout (PDF)");
    await download(page, "Download the guest list (PDF)");
    await download(page, "Download the tables (PDF)");
    await download(page, "Download the image (PNG)");

    expect(foreign).toEqual([]);
  });

  test("a second tab can export, and changes nothing", async ({
    page,
    context,
  }) => {
    const before = await readStoredProject(page, projectIdFromAddress(page));
    const secondTab = await context.newPage();
    await secondTab.goto(page.url());
    await expect(secondTab.getByTestId("read-only-notice")).toBeVisible();

    const file = await downloadFrom(secondTab, () =>
      secondTab
        .getByRole("button", { name: "Download the seating (CSV)" })
        .click(),
    );

    expect(file.bytes.toString("utf8")).toContain(
      "Zoë,Álvarez,,,,,,,Hall,Table 1,1",
    );
    const after = await readStoredProject(page, projectIdFromAddress(page));
    expect(after?.revision).toBe(before?.revision);
  });
});

test.describe("place cards for many guests", () => {
  test("go ten to a page, and a very long name still gets a card", async ({
    page,
  }) => {
    const names = Array.from(
      { length: 23 },
      (_, index) => `Person${String(index + 1).padStart(2, "0")} Sample`,
    );
    await pasteGuests(page, [
      ...names,
      "Maximiliana-Alexandrina Von und zu Hohenlohe-Schillingsfürst-Langenburg",
    ]);
    await openStep(page, "Export");

    const file = await download(page, "Download the place cards (PDF)");

    expect(pdfPageCount(file.bytes)).toBe(3);
    const text = pdfText(file.bytes).join(" ");
    expect(text).toContain("Person23 Sample");
    expect(text).toContain("Maximiliana-Alexandrina");
    expect(text).toContain("Langenburg");
  });

  test("say so when there are no guests", async ({ page }) => {
    await openStep(page, "Export");

    const file = await download(page, "Download the place cards (PDF)");

    expect(pdfText(file.bytes)).toEqual(["There are no guests."]);
  });
});

test.describe("a long guest list", () => {
  test("continues over several pages, each with its number", async ({
    page,
  }) => {
    const names = Array.from(
      { length: 150 },
      (_, index) => `Person${String(index + 1).padStart(3, "0")} Sample`,
    );
    await pasteGuests(page, names);
    await openStep(page, "Export");

    const file = await download(page, "Download the guest list (PDF)");

    const pages = pdfPageCount(file.bytes);
    expect(pages).toBeGreaterThan(1);
    const text = pdfText(file.bytes);
    expect(text).toContain(`Page 1 of ${pages}`);
    expect(text).toContain(`Page ${pages} of ${pages}`);
    expect(text.filter((piece) => /^Person\d{3}$/.test(piece))).toHaveLength(
      150,
    );
  });
});

test.describe("served under /seat-planner/, as on GitHub Pages", () => {
  test("finds the font and the PDF library next to the page", async ({
    page,
  }) => {
    await openProjectList(page, "/seat-planner/");
    await createProject(page, "Sottocartella");
    await pasteGuests(page, ["Zoë Álvarez"]);
    await openStep(page, "Export");

    const file = await download(page, "Download the guest list (PDF)");

    expect(page.url()).toContain("/seat-planner/");
    expect(pdfText(file.bytes)).toEqual(
      expect.arrayContaining(["Sottocartella", "Zoë", "Álvarez"]),
    );
  });
});

test.describe("in US units", () => {
  test.use({ locale: "en-US" });

  test("the paper starts as Letter, with Tabloid next", async ({ page }) => {
    await openStep(page, "Export");

    const paper = page.getByLabel("Paper size of the PDF files");
    await expect(paper.locator("option")).toHaveText([
      "Letter",
      "Tabloid",
      "A4",
      "A3",
    ]);
    const file = await download(page, "Download the guest list (PDF)");
    expect(pdfPageSize(file.bytes)).toEqual({ width: 612, height: 792 });
  });
});

test.describe("the backup reminder", () => {
  /** Rewrites the stored project as if it was made and last changed long ago. */
  async function ageProject(page: Page, days: number): Promise<void> {
    await pasteGuests(page, ["Anna Example"]);
    await expectSaved(page);
    const id = projectIdFromAddress(page);
    const stored = await readStoredProject(page, id);
    const then = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    await page.getByRole("link", { name: "Seat planner" }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Projects" }),
    ).toBeVisible();
    await writeStoredRecord(page, id, {
      ...stored,
      createdAt: then.toISOString(),
      updatedAt: new Date(then.getTime() + 60_000).toISOString(),
    });
    await page.goto(`/#/projects/${id}/guests`);
    await expect(
      page.getByRole("heading", { level: 1, name: "Guests" }),
    ).toBeVisible();
  }

  test("is not shown for a project made today", async ({ page }) => {
    await pasteGuests(page, ["Anna Example"]);
    // Opened again, as the reminder is decided when a project opens.
    await page.reload();
    await expect(page.getByTestId("guest-row")).toHaveCount(1);

    await expect(page.getByTestId("backup-reminder")).toBeHidden();
  });

  test("offers a backup of a project that went a week without one", async ({
    page,
  }) => {
    await ageProject(page, 8);
    const reminder = page.getByTestId("backup-reminder");
    await expect(reminder).toContainText("Download a backup of this project");

    const file = await downloadFrom(page, () =>
      reminder.getByRole("button", { name: "Download a backup" }).click(),
    );

    expect(file.fileName).toBe("citta-alta.seatplan.json");
    expect(JSON.parse(file.bytes.toString("utf8"))).toMatchObject({
      format: "seat-planner-backup",
      projects: [{ name: "Città Alta" }],
    });
    await expect(reminder).toBeHidden();
    await expectSaved(page);
    const stored = await readStoredProject(page, projectIdFromAddress(page));
    expect(stored?.lastBackupAt).toEqual(expect.any(String));
  });

  test("can be put off, and stays away while the project is open", async ({
    page,
  }) => {
    await ageProject(page, 8);
    const reminder = page.getByTestId("backup-reminder");

    await reminder.getByRole("button", { name: "Not now" }).click();
    await expect(reminder).toBeHidden();

    await page.getByRole("link", { name: "2. Venue" }).click();
    await expect(reminder).toBeHidden();
  });
});
