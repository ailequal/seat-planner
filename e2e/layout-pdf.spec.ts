/**
 * The layout PDF: that it holds the drawing as shapes and texts, that each
 * text stands where the SVG file of the layout has it, and that a plan the
 * font of the PDF cannot print gets a picture.
 */
import { expect, type Page, test } from "@playwright/test";

import {
  asReturningUser,
  openProjectList,
  writeStoredRecord,
} from "./support/app.ts";
import {
  downloadFrom,
  pdfImageCount,
  pdfPageCount,
  pdfText,
  pdfTextOutlines,
  pdfTextRuns,
} from "./support/files.ts";
import {
  everyShapeProject,
  hallPlan,
  type StoredPlan,
} from "./support/venues.ts";

const PDF_BUTTON = "Download the layout (PDF)";
const SVG_BUTTON = "Download the drawing (SVG)";
const PNG_BUTTON = "Download the image (PNG)";

// A region that measures in meters and prints on A4.
test.use({ locale: "en-GB" });

test.beforeEach(async ({ context }) => {
  await asReturningUser(context);
});

/** Puts a plan into storage and opens its Export step. */
async function openExportOf(page: Page, plan: StoredPlan, base = "/") {
  await openProjectList(page, base);
  await writeStoredRecord(page, plan.id, plan);
  await page.goto(`${base}#/projects/${plan.id}/export`);
  await expect(
    page.getByRole("heading", { level: 1, name: "Export" }),
  ).toBeVisible();
  await expect(
    page.getByTestId("layout-preview").locator("canvas").first(),
  ).toBeVisible();
}

const download = (page: Page, name: string) =>
  downloadFrom(page, () => page.getByRole("button", { name }).click());

/**
 * The plan with every shape, where every text is short and in letters that
 * the font of the PDF has. A long text breaks where its font says, so only
 * with short ones do the PDF and the SVG file hold the same pieces of text.
 */
function plainShapes(): StoredPlan {
  const plan = everyShapeProject();
  plan.guests = plan.guests.map((guest, index) => ({
    ...guest,
    firstName: ["Zoë", "José", "Łuk", "Юля", "Ada"][index % 5] ?? "",
    lastName: ["Álvarez", "García", "Nowak", "Иванов", "D'Angelo"][
      index % 5
    ] as string,
  }));
  plan.tables = plan.tables.map((table, index) => ({
    ...table,
    label: `T ${index + 1}`,
  }));
  plan.fixtures = plan.fixtures.map((fixture, index) => ({
    ...fixture,
    label: ["Bar", "DJ", "Buffet", "Exit"][index % 4] ?? "",
  }));
  return plan;
}

/** The texts that the frame of the page adds around the drawing. */
const FRAME = { before: 2, after: (kinds: number) => kinds + 3 };

/**
 * Where each text of an SVG file starts when it is set in the font of the
 * PDF, in pixels from the left and the top edge of the drawing.
 *
 * The page knows that font once it has made a layout PDF. The SVG file is
 * measured in the font of the canvas, so each baseline is moved by what the
 * two fonts differ in.
 */
function svgTextStarts(page: Page, svg: string) {
  return page.evaluate((text) => {
    const parsed = new DOMParser().parseFromString(text, "image/svg+xml");
    const drawing = document.importNode(parsed.documentElement, true);
    const holder = document.createElement("div");
    holder.style.cssText = "position:absolute;left:0;top:0;visibility:hidden";
    holder.append(drawing);
    document.body.append(holder);
    const context = document.createElement("canvas").getContext("2d");
    if (!context) {
      throw new Error("No canvas.");
    }
    /** How far the baseline is below the middle of a line, per pixel of size. */
    const baseline = (family: string, weight: string) => {
      context.font = `${weight} 100px ${family}`;
      const sample = context.measureText("M");
      return (
        (sample.fontBoundingBoxAscent - sample.fontBoundingBoxDescent) / 200
      );
    };
    try {
      const starts: { text: string; x: number; y: number; size: number }[] = [];
      for (const element of drawing.querySelectorAll("text")) {
        const size = Number(element.getAttribute("font-size"));
        const weight =
          element.getAttribute("font-weight") === "bold" ? "bold" : "normal";
        const anchor = element.getAttribute("text-anchor") ?? "start";
        const matrix = element.getCTM();
        if (!matrix) {
          throw new Error("A text has no place.");
        }
        const spans = [...element.querySelectorAll("tspan")];
        for (const line of spans.length > 0 ? spans : [element]) {
          context.font = `${weight} ${size}px NotoSans`;
          const width = context.measureText(line.textContent ?? "").width;
          const start = new DOMPoint(
            Number(line.getAttribute("x") ?? 0) -
              (anchor === "middle" ? width / 2 : anchor === "end" ? width : 0),
            Number(line.getAttribute("y") ?? 0) +
              size * (baseline("NotoSans", weight) - baseline("Arial", weight)),
          ).matrixTransform(matrix);
          starts.push({
            text: line.textContent ?? "",
            x: start.x,
            y: start.y,
            size: size * Math.hypot(matrix.a, matrix.b),
          });
        }
      }
      return {
        starts,
        known: document.fonts.check("16px NotoSans"),
      };
    } finally {
      holder.remove();
    }
  }, svg);
}

/** The line `y = slope * x + offset` that fits the points best. */
function fitted(points: [number, number][]) {
  const count = points.length;
  const meanX = points.reduce((sum, [x]) => sum + x, 0) / count;
  const meanY = points.reduce((sum, [, y]) => sum + y, 0) / count;
  const slope =
    points.reduce((sum, [x, y]) => sum + (x - meanX) * (y - meanY), 0) /
    points.reduce((sum, [x]) => sum + (x - meanX) ** 2, 0);
  return { slope, offset: meanY - slope * meanX };
}

test.describe("the layout PDF", () => {
  test("holds the drawing as shapes and texts, and no picture", async ({
    page,
  }) => {
    await openExportOf(page, plainShapes());

    const file = await download(page, PDF_BUTTON);

    expect(pdfPageCount(file.bytes)).toBe(1);
    expect(pdfImageCount(file.bytes)).toBe(0);
    const text = pdfText(file.bytes);
    expect(text).toEqual(
      expect.arrayContaining([
        "Every shape",
        "T 1",
        "Bar",
        "Zoë Á.",
        "José G.",
      ]),
    );
    // A picture of this layout took more than a megabyte.
    expect(file.bytes.length).toBeLessThan(600_000);
  });

  test("holds every text of the SVG file, in the same order", async ({
    page,
  }) => {
    await openExportOf(page, plainShapes());

    const svg = await download(page, SVG_BUTTON);
    const pdf = await download(page, PDF_BUTTON);

    const { starts } = await svgTextStarts(page, svg.bytes.toString("utf8"));
    const runs = pdfTextRuns(pdf.bytes);
    expect(starts.length).toBeGreaterThan(100);
    // The plan has the three kinds of area, so the legend has three texts.
    expect(runs).toHaveLength(FRAME.before + starts.length + FRAME.after(3));
    expect(
      runs
        .slice(FRAME.before, FRAME.before + starts.length)
        .map((run) => run.text),
    ).toEqual(starts.map((start) => start.text));
  });

  test("puts every text where the SVG file has it, also at a turned table", async ({
    page,
  }) => {
    await openExportOf(page, plainShapes());
    const svg = await download(page, SVG_BUTTON);
    const pdf = await download(page, PDF_BUTTON);

    const { starts, known } = await svgTextStarts(
      page,
      svg.bytes.toString("utf8"),
    );
    const runs = pdfTextRuns(pdf.bytes).slice(
      FRAME.before,
      FRAME.before + starts.length,
    );

    // The page measured with the font of the PDF, not with a stand-in.
    expect(known).toBe(true);
    // One scale and one offset take every text of the SVG file to its
    // place on the page. The page counts its height from the bottom.
    const across = fitted(
      runs.map((run, index) => [starts[index]?.x ?? 0, run.x]),
    );
    const down = fitted(
      runs.map((run, index) => [starts[index]?.y ?? 0, run.y]),
    );
    expect(across.slope).toBeGreaterThan(0.3);
    expect(down.slope).toBeCloseTo(-across.slope, 3);
    runs.forEach((run, index) => {
      const start = starts[index];
      if (!start) {
        throw new Error("A text of the PDF is not in the SVG file.");
      }
      // Within a third of a point, which is a tenth of a millimeter.
      expect(
        Math.abs(run.x - (across.slope * start.x + across.offset)),
        `${run.text} across`,
      ).toBeLessThan(0.35);
      expect(
        Math.abs(run.y - (down.slope * start.y + down.offset)),
        `${run.text} down`,
      ).toBeLessThan(0.35);
      expect(run.size / start.size, `${run.text} size`).toBeCloseTo(
        across.slope,
        2,
      );
      expect(run.turned, run.text).toBe(false);
    });
    // The drawing is inside the page, between the header and the legend.
    for (const run of runs) {
      expect(run.x).toBeGreaterThan(30);
      expect(run.x).toBeLessThan(842 - 30);
      expect(run.y).toBeGreaterThan(50);
      expect(run.y).toBeLessThan(595 - 60);
    }
  });

  test("keeps a space at the start of a label", async ({ page }) => {
    const plan = hallPlan({ tables: 2, guestsPerTable: 2 });
    const [hall] = plan.areas;
    if (hall) {
      // A label is the name, the kind and the size, so this one starts
      // with a space.
      hall.name = "";
    }
    await openExportOf(page, plan);
    const svg = await download(page, SVG_BUTTON);
    const pdf = await download(page, PDF_BUTTON);

    const { starts } = await svgTextStarts(page, svg.bytes.toString("utf8"));
    const label = starts.find((start) => start.text.includes("Indoor"));
    const run = pdfTextRuns(pdf.bytes).find((each) =>
      each.text.includes("Indoor"),
    );

    expect(label?.text.startsWith(" ")).toBe(true);
    expect(run?.text).toBe(label?.text);
  });

  test("breaks a long name in the font of the PDF, and cuts it with a mark", async ({
    page,
  }) => {
    const plan = hallPlan({
      tables: 2,
      guestsPerTable: 1,
      guestName: (index) =>
        index === 0
          ? {
              firstName: "Maximiliana-Josephine-Alexandrina-Wilhelmina",
              lastName: "Wolf",
            }
          : { firstName: "Ada", lastName: "Sample" },
      tableLabel: (index) =>
        index === 0
          ? "The table of the friends from the university years and of the cousins"
          : "T 2",
    });
    await openExportOf(page, plan);

    const file = await download(page, PDF_BUTTON);

    expect(pdfImageCount(file.bytes)).toBe(0);
    const text = pdfText(file.bytes);
    // The name takes the lines its place has, and the last one is cut.
    const name = text.filter((piece) => /^Maximiliana|…$/.test(piece));
    expect(name.some((piece) => piece.startsWith("Maximiliana"))).toBe(true);
    expect(name.some((piece) => piece.endsWith("…"))).toBe(true);
    expect(text.join(" ")).not.toContain("Wolf");
    // The label of a table takes two lines, as on the canvas, and what
    // does not fit is left out.
    const from = text.findIndex((piece) => piece.startsWith("The table"));
    expect(from).toBeGreaterThan(0);
    expect(`${text[from] ?? ""} ${text[from + 1] ?? ""}`).toMatch(
      /^The table of the friends/,
    );
    expect(text.join(" ")).not.toContain("cousins");
  });

  for (const [what, firstName] of [
    ["a Chinese name", "王小明"],
    ["an Arabic name", "محمد"],
    ["an emoji", "Ada 🎉"],
    ["an accent typed after its letter", "Zoe\u0308"],
  ] as const) {
    test(`holds a picture when a guest has ${what}`, async ({ page }) => {
      const plan = hallPlan({
        tables: 2,
        guestsPerTable: 2,
        guestName: (index) =>
          index === 1
            ? { firstName, lastName: "" }
            : { firstName: `Guest ${index + 1}`, lastName: "Sample" },
      });
      await openExportOf(page, plan);

      const file = await download(page, PDF_BUTTON);

      expect(pdfPageCount(file.bytes)).toBe(1);
      expect(pdfImageCount(file.bytes)).toBe(1);
      // The texts around the drawing are all the text of the file.
      expect(pdfText(file.bytes).map((piece) => piece.slice(0, 9))).toEqual([
        "Hall plan",
        "Layout  ·",
        "Indoor",
        "Guests: 4",
        "Hall plan",
        "Page 1 of",
      ]);
    });
  }

  test("holds a picture when a table has a name the font cannot print", async ({
    page,
  }) => {
    await openExportOf(
      page,
      hallPlan({
        tables: 2,
        guestsPerTable: 1,
        tableLabel: (index) => (index === 0 ? "主桌" : "Table 2"),
      }),
    );

    const file = await download(page, PDF_BUTTON);

    expect(pdfImageCount(file.bytes)).toBe(1);
  });

  test("holds a picture when the connection is gone before the converter is fetched", async ({
    page,
    context,
  }) => {
    await openExportOf(page, plainShapes());
    // Another PDF brings the PDF code and the font. The converter of the
    // layout is fetched only with the first layout PDF.
    await download(page, "Download the guest list (PDF)");
    await context.setOffline(true);

    const file = await download(page, PDF_BUTTON);

    // The user still gets the file, with the drawing as a picture.
    await expect(
      page.getByText("every-shape-layout.pdf was downloaded."),
    ).toBeVisible();
    expect(pdfPageCount(file.bytes)).toBe(1);
    expect(pdfImageCount(file.bytes)).toBe(1);
    expect(pdfText(file.bytes).map((piece) => piece.slice(0, 11))).toEqual([
      "Every shape",
      "Layout  ·  ",
      "Indoor",
      "Outdoor",
      "Covered",
      "Guests: 36 ",
      "Every shape",
      "Page 1 of 1",
    ]);

    // With the connection back, the next file holds the drawing itself.
    await context.setOffline(false);
    const again = await download(page, PDF_BUTTON);
    expect(pdfImageCount(again.bytes)).toBe(0);
  });

  test("of 400 guests at 50 tables holds every name twice, for its outline", async ({
    page,
  }) => {
    test.slow();
    const plan = hallPlan({ tables: 50, guestsPerTable: 8 });
    await openExportOf(page, plan);

    const file = await download(page, PDF_BUTTON);

    expect(pdfPageCount(file.bytes)).toBe(1);
    expect(pdfImageCount(file.bytes)).toBe(0);
    const names = pdfText(file.bytes).filter((piece) =>
      /^Guest \d+ S\.$/.test(piece),
    );
    expect(names).toHaveLength(800);
    expect(new Set(names).size).toBe(400);
  });

  test("draws the white around a name as thin as the SVG file has it", async ({
    page,
  }) => {
    await openExportOf(page, plainShapes());
    const svg = (await download(page, SVG_BUTTON)).bytes.toString("utf8");
    const outlined =
      /<text[^>]*font-size="([\d.]+)"[^>]*stroke-width="([\d.]+)"/.exec(svg);
    const inSvg = Number(outlined?.[2]) / Number(outlined?.[1]);
    expect(inSvg).toBeGreaterThan(0);

    const file = await download(page, PDF_BUTTON);

    // The white line around a name is as wide, against its letters, as in
    // the SVG file. A wider one hides the seats next to the name.
    const outlines = pdfTextOutlines(file.bytes);
    expect(outlines.length).toBeGreaterThan(0);
    for (const outline of outlines) {
      expect(outline.width / outline.size).toBeCloseTo(inSvg, 2);
    }
  });

  test("leaves the image and the SVG file as they were", async ({ page }) => {
    await openExportOf(page, plainShapes());
    const image = await download(page, PNG_BUTTON);
    const svg = await download(page, SVG_BUTTON);

    await download(page, PDF_BUTTON);
    // The page knows the font of the PDF now. The other files do not use it.
    const imageAfter = await download(page, PNG_BUTTON);
    const svgAfter = await download(page, SVG_BUTTON);
    const pdfAgain = await download(page, PDF_BUTTON);

    expect(imageAfter.bytes.equals(image.bytes)).toBe(true);
    expect(svgAfter.bytes.equals(svg.bytes)).toBe(true);
    expect(pdfImageCount(pdfAgain.bytes)).toBe(0);
    expect(svg.bytes.toString("utf8")).not.toContain("NotoSans");
  });

  test("is made under /seat-planner/, as on GitHub Pages", async ({ page }) => {
    await openExportOf(page, plainShapes(), "/seat-planner/");

    const file = await download(page, PDF_BUTTON);

    expect(page.url()).toContain("/seat-planner/");
    expect(pdfImageCount(file.bytes)).toBe(0);
    expect(pdfText(file.bytes)).toContain("T 1");
  });

  test("reports no error in the console", async ({ page }) => {
    const problems: string[] = [];
    page.on("console", (message) => {
      if (["error", "warning"].includes(message.type())) {
        problems.push(message.text());
      }
    });
    page.on("pageerror", (error) => problems.push(error.message));
    await openExportOf(page, plainShapes());

    await download(page, PDF_BUTTON);
    await expect(
      page.getByText("every-shape-layout.pdf was downloaded."),
    ).toBeVisible();

    expect(problems).toEqual([]);
  });
});
