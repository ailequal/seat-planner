/**
 * The layout as an SVG file: what it holds, that it is safe to open, and
 * that it shows the same drawing as the image.
 */
import { readFile, writeFile } from "node:fs/promises";

import {
  type BrowserContext,
  type BrowserType,
  chromium,
  expect,
  firefox,
  type Page,
  test,
  webkit,
} from "@playwright/test";

import {
  asReturningUser,
  createProject,
  expectSaved,
  openProjectList,
  projectIdFromAddress,
  readStoredProject,
  writeStoredRecord,
} from "./support/app.ts";
import { everyShapeProject, type StoredPlan } from "./support/venues.ts";

// A region that measures in meters, and that writes "12 m".
test.use({ locale: "en-GB" });

test.beforeEach(async ({ context }) => {
  await asReturningUser(context);
});

type StoredProject = StoredPlan;

const SVG_BUTTON = "Download the drawing (SVG)";
const PNG_BUTTON = "Download the image (PNG)";

/** Puts a plan into storage and opens its Export step. */
async function openExportOf(page: Page, project: StoredProject) {
  await openProjectList(page);
  await writeStoredRecord(page, project.id, project);
  await page.goto(`/#/projects/${project.id}/export`);
  await expect(
    page.getByRole("heading", { level: 1, name: "Export" }),
  ).toBeVisible();
  await expect(
    page.getByTestId("layout-preview").locator("canvas").first(),
  ).toBeVisible();
}

/** Downloads a file with a button of the Export step. */
async function downloadWith(page: Page, button: string) {
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: button }).click();
  const file = await pending;
  const bytes = await readFile(await file.path());
  // Kept in the folder of the test, so a person can open what was tested.
  await writeFile(
    test.info().outputPath(file.suggestedFilename()),
    bytes,
  ).catch(() => undefined);
  return { fileName: file.suggestedFilename(), bytes };
}

async function downloadSvg(page: Page) {
  const file = await downloadWith(page, SVG_BUTTON);
  return { fileName: file.fileName, text: file.bytes.toString("utf8") };
}

/** What a browser makes of the text of an SVG file. */
async function parsed(page: Page, svg: string) {
  return page.evaluate((text) => {
    const document = new DOMParser().parseFromString(text, "image/svg+xml");
    const all = [...document.querySelectorAll("*")];
    return {
      error: document.querySelector("parsererror")?.textContent ?? null,
      root: document.documentElement.localName,
      width: Number(document.documentElement.getAttribute("width")),
      height: Number(document.documentElement.getAttribute("height")),
      viewBox: document.documentElement.getAttribute("viewBox"),
      title: document.querySelector("svg > title")?.textContent ?? null,
      elements: [...new Set(all.map((element) => element.localName))].sort(),
      attributes: [
        ...new Set(all.flatMap((element) => element.getAttributeNames())),
      ].sort(),
      texts: [...document.querySelectorAll("text")].map((element) =>
        [...element.querySelectorAll("tspan")].length > 0
          ? [...element.querySelectorAll("tspan")]
              .map((line) => line.textContent ?? "")
              .join("\n")
          : (element.textContent ?? ""),
      ),
      titles: [...document.querySelectorAll("g > title")].map(
        (element) => element.textContent ?? "",
      ),
      groups: [...document.querySelectorAll("svg > g")].map(
        (element) => element.id,
      ),
      seats: document.querySelectorAll("#tables > g > g > circle").length,
      tables: document.querySelectorAll("#tables > g").length,
      areas: document.querySelectorAll("#areas > g").length,
      fixtures: document.querySelectorAll("#fixtures > g").length,
    };
  }, svg);
}

interface Difference {
  width: number;
  height: number;
  /** The average difference of a pixel, from 0 (the same) to 1. */
  mean: number;
  /** The average difference inside the square that differs most. */
  worst: number;
  /** The SVG drawn by the browser, as a PNG, to look at. */
  drawn: string;
  /** Where the two differ, in red, as a PNG, to look at. */
  apart: string;
}

/** The longest side of the layout image, as the Export step makes it. */
const IMAGE_PIXELS = 8000;
/** The pixels the image has for a centimeter of a venue that is not too large. */
const IMAGE_PIXELS_PER_CM = 3;

/**
 * Draws the image and the SVG over each other and measures how far apart
 * they are.
 *
 * Both are drawn at the scale of the image, then halved until they are 900
 * pixels wide at most. That blurs away what no eye sees and what differs by nature, the soft
 * edge of a letter or of a line, and keeps what matters: a shape, a text or
 * a color that is not where the other drawing has it.
 *
 * The page it works in is empty and belongs to no site, so nothing of the
 * application can help the SVG along: it is drawn as any program would
 * draw the file.
 */
async function difference(
  context: BrowserContext,
  png: Buffer,
  /** The text of an SVG file, or a second picture of the size of the first. */
  other: string | Buffer,
): Promise<Difference> {
  const blank = await context.newPage();
  try {
    await blank.setContent("<!doctype html><title>comparison</title>");
    return await blank.evaluate(
      async ([imageData, drawing, otherData, longest, perCm]) => {
        async function load(source: string): Promise<HTMLImageElement> {
          const image = new Image();
          image.src = source;
          await image.decode();
          return image;
        }
        const image = await load(`data:image/png;base64,${imageData}`);
        const full = { width: image.naturalWidth, height: image.naturalHeight };
        const second = await load(
          otherData === null
            ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(drawing ?? "")}`
            : `data:image/png;base64,${otherData}`,
        );
        // An SVG is drawn at the scale of the image, which has this many
        // pixels for each centimeter. A picture is drawn as it is.
        const box = (/viewBox="([^"]+)"/.exec(drawing ?? "")?.[1] ?? "")
          .split(" ")
          .map(Number);
        const venue = { width: box[2] ?? 1, height: box[3] ?? 1 };
        const scale = Math.min(
          perCm,
          longest / Math.max(venue.width, venue.height),
        );
        const size =
          otherData === null
            ? { width: venue.width * scale, height: venue.height * scale }
            : full;

        function canvasOf(width: number, height: number) {
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const context = canvas.getContext("2d");
          if (!context) {
            throw new Error("No canvas.");
          }
          context.imageSmoothingQuality = "high";
          context.fillStyle = "#ffffff";
          context.fillRect(0, 0, width, height);
          return { canvas, context };
        }
        /** Draws at the size of the image, then halves until it is small. */
        function small(draw: (context: CanvasRenderingContext2D) => void) {
          let current = canvasOf(full.width, full.height);
          draw(current.context);
          while (current.canvas.width > 900) {
            const next = canvasOf(
              Math.round(current.canvas.width / 2),
              Math.round(current.canvas.height / 2),
            );
            next.context.drawImage(
              current.canvas,
              0,
              0,
              next.canvas.width,
              next.canvas.height,
            );
            current = next;
          }
          return current;
        }
        const first = small((context) => context.drawImage(image, 0, 0));
        const drawn = small((context) =>
          context.drawImage(second, 0, 0, size.width, size.height),
        );
        const { width, height } = first.canvas;
        const one = first.context.getImageData(0, 0, width, height).data;
        const other = drawn.context.getImageData(0, 0, width, height).data;
        const gaps = new Float32Array(width * height);
        let sum = 0;
        for (let pixel = 0; pixel < gaps.length; pixel += 1) {
          const index = pixel * 4;
          const gap =
            Math.max(
              Math.abs((one[index] ?? 0) - (other[index] ?? 0)),
              Math.abs((one[index + 1] ?? 0) - (other[index + 1] ?? 0)),
              Math.abs((one[index + 2] ?? 0) - (other[index + 2] ?? 0)),
            ) / 255;
          gaps[pixel] = gap;
          sum += gap;
        }
        // The worst square of the picture: a name that is missing changes
        // few pixels of the whole, and many of the pixels of its square.
        const side = 12;
        let worst = 0;
        for (let top = 0; top + side <= height; top += side / 2) {
          for (let left = 0; left + side <= width; left += side / 2) {
            let inSquare = 0;
            for (let y = top; y < top + side; y += 1) {
              for (let x = left; x < left + side; x += 1) {
                inSquare += gaps[y * width + x] ?? 0;
              }
            }
            worst = Math.max(worst, inSquare / (side * side));
          }
        }
        const apart = canvasOf(width, height);
        const picture = apart.context.createImageData(width, height);
        for (let pixel = 0; pixel < gaps.length; pixel += 1) {
          const shade =
            255 - Math.min(255, Math.round((gaps[pixel] ?? 0) * 765));
          picture.data[pixel * 4] = 255;
          picture.data[pixel * 4 + 1] = shade;
          picture.data[pixel * 4 + 2] = shade;
          picture.data[pixel * 4 + 3] = 255;
        }
        apart.context.putImageData(picture, 0, 0);
        return {
          width,
          height,
          mean: sum / gaps.length,
          worst,
          drawn: drawn.canvas.toDataURL("image/png"),
          apart: apart.canvas.toDataURL("image/png"),
        };
      },
      [
        png.toString("base64"),
        typeof other === "string" ? other : null,
        typeof other === "string" ? null : other.toString("base64"),
        IMAGE_PIXELS,
        IMAGE_PIXELS_PER_CM,
      ] as const,
    );
  } finally {
    await blank.close();
  }
}

/**
 * How far apart the two drawings may be.
 *
 * The same plan drawn both ways differs by about 0.001 on average and by
 * about 0.03 in its worst square: the soft edges of letters and lines. A
 * drawing that is one pixel off as a whole gives 0.003 on average. A table
 * moved by 20 centimeters, a missing name or another label gives 0.1 or
 * more in its square. The limits sit between the two.
 */
const LIMIT = { mean: 0.0022, worst: 0.06 };
/** Two browsers shape and smooth letters a little differently. */
const ENGINE_LIMIT = { mean: 0.005, worst: 0.075 };

/** Keeps the pictures of a comparison in the folder of the test. */
async function keepPictures(result: Difference): Promise<void> {
  for (const [name, picture] of [
    ["svg-as-drawn.png", result.drawn],
    ["difference.png", result.apart],
  ] as const) {
    await writeFile(
      test.info().outputPath(name),
      Buffer.from(picture.split(",")[1] ?? "", "base64"),
    ).catch(() => undefined);
  }
  test.info().annotations.push({
    type: "difference",
    description: `mean ${result.mean.toFixed(5)}, worst ${result.worst.toFixed(4)}`,
  });
}

/** Downloads both files of the open plan and expects the same drawing. */
async function expectSvgToMatchImage(
  page: Page,
  context: BrowserContext,
  limit = LIMIT,
) {
  const svg = await downloadSvg(page);
  const png = await downloadWith(page, PNG_BUTTON);
  const result = await difference(context, png.bytes, svg.text);
  await keepPictures(result);
  expect
    .soft(result.mean, "the average difference of a pixel")
    .toBeLessThan(limit.mean);
  expect
    .soft(result.worst, "the difference in the worst square")
    .toBeLessThan(limit.worst);
  return svg;
}

/** A copy of the plan with one thing changed. */
function changed(
  change: (project: StoredProject) => void,
  id = "changed",
): StoredProject {
  const project = everyShapeProject();
  project.id = id;
  change(project);
  return project;
}

function tableOf(project: StoredProject, id: string) {
  const table = project.tables.find((item) => item.id === id);
  if (!table) {
    throw new Error(`The plan has no table ${id}.`);
  }
  return table;
}

const ELEMENTS = [
  "circle",
  "g",
  "path",
  "rect",
  "svg",
  "text",
  "title",
  "tspan",
];

test.describe("the file", () => {
  test("is offered next to the PDF and the image, and is named after the plan", async ({
    page,
  }) => {
    await openExportOf(page, everyShapeProject());

    const svg = await downloadSvg(page);

    expect(svg.fileName).toBe("every-shape-layout.svg");
    expect(svg.text.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(
      true,
    );
    await expect(
      page.getByText("every-shape-layout.svg was downloaded."),
    ).toBeVisible();
    await expect(
      page.getByText("A design program can open the SVG drawing and change"),
    ).toBeVisible();
  });

  test("is a well-formed drawing that a browser shows at its stated size", async ({
    page,
    context,
  }) => {
    await openExportOf(page, everyShapeProject());
    const svg = await downloadSvg(page);

    const file = await parsed(page, svg.text);

    expect(file.error).toBeNull();
    expect(file.root).toBe("svg");
    expect(file.title).toBe("Every shape  ·  Layout");
    const box = (file.viewBox ?? "").split(" ").map(Number);
    expect(box).toHaveLength(4);
    expect(file.width / file.height).toBeCloseTo(
      (box[2] ?? 0) / (box[3] ?? 1),
      2,
    );
    // As large as the preview on a wide window: 520 pixels tall at most.
    expect(file.height).toBeLessThanOrEqual(520);
    expect(file.width).toBeLessThanOrEqual(940);

    const blank = await context.newPage();
    await blank.setContent("<!doctype html><title>viewer</title>");
    const shown = await blank.evaluate(async (text) => {
      const image = new Image();
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
      await image.decode();
      return { width: image.naturalWidth, height: image.naturalHeight };
    }, svg.text);
    expect(Math.abs(shown.width - file.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(shown.height - file.height)).toBeLessThanOrEqual(1);
  });

  test("holds nothing but shapes and texts, and points at nothing outside itself", async ({
    page,
  }) => {
    await openExportOf(page, everyShapeProject());
    const svg = await downloadSvg(page);

    const file = await parsed(page, svg.text);

    expect(file.elements).toEqual(ELEMENTS);
    expect(file.attributes).toEqual([
      "d",
      "fill",
      "font-family",
      "font-size",
      "font-weight",
      "height",
      "id",
      "r",
      "role",
      "rx",
      "ry",
      "stroke",
      "stroke-dasharray",
      "stroke-linejoin",
      "stroke-miterlimit",
      "stroke-width",
      "text-anchor",
      "transform",
      "viewBox",
      "width",
      "x",
      "xml:space",
      "xmlns",
      "y",
    ]);
    expect(svg.text).not.toMatch(/url\(|href|<style|<script|javascript:/i);
    expect(svg.text.match(/https?:\/\/[^"]+/g)).toEqual([
      "http://www.w3.org/2000/svg",
    ]);
    expect(svg.text).not.toMatch(/NaN|undefined|Infinity|null/);
  });

  test("names its parts, so a drawing program lists them", async ({ page }) => {
    const project = everyShapeProject();
    await openExportOf(page, project);
    const svg = await downloadSvg(page);

    const file = await parsed(page, svg.text);

    expect(file.groups).toEqual(["areas", "fixtures", "tables", "names"]);
    expect(file.areas).toBe(project.areas.length);
    expect(file.fixtures).toBe(project.fixtures.length);
    expect(file.tables).toBe(project.tables.length);
    expect(file.seats).toBe(
      project.tables.reduce((sum, table) => sum + table.capacity, 0),
    );
    expect(file.titles).toEqual([
      "Hall",
      "Garden",
      "Porch",
      "Dance floor",
      "Bar",
      "Buffet with a very long label that must wrap",
      "DJ",
      "Table 1",
      "Table 2",
      "Table 3",
      "Head table",
      "Table 5",
      "Table 6",
      "The table of the friends from far away",
      "Empty",
    ]);
  });

  test("writes every label and every name as text, broken and cut as on the image", async ({
    page,
  }) => {
    await openExportOf(page, everyShapeProject());
    const svg = await downloadSvg(page);

    const { texts } = await parsed(page, svg.text);

    expect(texts).toEqual(
      expect.arrayContaining([
        "Hall · Indoor · 12 m × 8 m",
        "Garden · Outdoor · 7 m × 8 m",
        "Porch · Covered · 12 m × 3.5 m",
        "Dance floor",
        "Buffet with a very long\nlabel that must wrap",
        "Table 1\n8/8",
        "Table 2\n7/10",
        "Empty\n0/4",
        // A label of two lines leaves no room for the count, as on the image.
        "The table of\nthe friends",
        "Ada S.",
        "Zoë Á.",
        "Łukasz Ż.",
        "Maria Grazia D.",
        "Maximiliana-\nJosephine W.",
        "王 小.",
        "Ada 🎉 P.",
        "Solo",
        "Onlylast",
        "Tom & Jerry <.",
        "Giovan\nni…",
        "Christo\npher…",
      ]),
    );
    // A guest at a table without a seat has no place to be written at.
    expect(texts).not.toContain("Tia R.");
    // Each name is there twice: its white outline, and the name on top.
    expect(texts.filter((piece) => piece === "Ada S.")).toHaveLength(2);
    // The numbers of the seats, up to the table that seats ten.
    for (let seat = 1; seat <= 10; seat += 1) {
      expect(texts).toContain(String(seat));
    }
  });

  test("is the same file whatever the size of the window", async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await openExportOf(page, everyShapeProject());
    const wide = await downloadSvg(page);

    await page.setViewportSize({ width: 1300, height: 700 });
    await expect(
      page.getByTestId("layout-preview").locator("canvas").first(),
    ).toBeVisible();
    const narrow = await downloadSvg(page);

    expect(narrow.text).toBe(wide.text);
  });
});

test.describe("the drawing is the one of the image", () => {
  test("for a plan with every shape, turned tables and names in many scripts", async ({
    page,
    context,
  }) => {
    await openExportOf(page, everyShapeProject());

    await expectSvgToMatchImage(page, context);
  });

  test("for the sample project", async ({ page, context }) => {
    await openProjectList(page);
    await page.getByRole("button", { name: "Open a sample project" }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Venue" }),
    ).toBeVisible();
    await page.getByRole("link", { name: "4. Export" }).click();
    await expect(
      page.getByTestId("layout-preview").locator("canvas").first(),
    ).toBeVisible();

    await expectSvgToMatchImage(page, context);
  });

  test("for a venue with tables and no guest", async ({ page, context }) => {
    await openExportOf(
      page,
      changed((project) => {
        project.guests = [];
        project.assignments = [];
      }),
    );

    const svg = await expectSvgToMatchImage(page, context);

    const file = await parsed(page, svg.text);
    expect(file.groups).toEqual(["areas", "fixtures", "tables"]);
  });

  test("for a single small table and nothing else", async ({
    page,
    context,
  }) => {
    await openExportOf(
      page,
      changed((project) => {
        project.areas = [];
        project.fixtures = [];
        project.tables = [
          { ...tableOf(project, "t8"), x: 0, y: 0, capacity: 1, diameter: 60 },
        ];
        project.assignments = [{ guestId: "g0", tableId: "t8", seatIndex: 0 }];
      }),
    );

    const svg = await expectSvgToMatchImage(page, context);

    const file = await parsed(page, svg.text);
    expect(file.groups).toEqual(["tables", "names"]);
  });

  test("for a venue of 300 meters, which the image draws smaller", async ({
    page,
    context,
  }) => {
    await openExportOf(
      page,
      changed((project) => {
        project.areas.push({
          id: "a4",
          name: "Park",
          kind: "covered",
          x: 2200,
          y: 0,
          width: 27800,
          depth: 9000,
        });
      }),
    );

    // At a quarter of a pixel for a centimeter, the canvas draws the fine
    // hatch of the large area a shade lighter than its true average. The
    // tone of the whole area differs by that much, and no shape does.
    await expectSvgToMatchImage(page, context, { mean: 0.004, worst: 0.02 });
  });

  test("for tables turned by any angle, also more than a full turn", async ({
    page,
    context,
  }) => {
    await openExportOf(
      page,
      changed((project) => {
        const turns = [1125, -450, 33.3, 180, 270, 359.9, -0.5, 90];
        project.tables.forEach((table, index) => {
          table.rotation = turns[index] ?? 0;
        });
        project.fixtures.forEach((fixture, index) => {
          fixture.rotation = [200, -75, 12.5, 720][index] ?? 0;
        });
      }),
    );

    await expectSvgToMatchImage(page, context);
  });

  test("for labels and names that are empty", async ({ page, context }) => {
    await openExportOf(
      page,
      changed((project) => {
        project.areas.forEach((area) => {
          area.name = "";
        });
        project.fixtures.forEach((fixture) => {
          fixture.label = "";
        });
        tableOf(project, "t1").label = "";
        tableOf(project, "t3").label = "   ";
        const [first, second] = project.guests;
        if (first && second) {
          first.firstName = "";
          first.lastName = "";
          second.firstName = " ";
        }
      }),
    );

    const svg = await expectSvgToMatchImage(page, context);

    expect((await parsed(page, svg.text)).error).toBeNull();
  });

  test("for 400 guests at 50 tables", async ({ page, context }) => {
    // Two downloads of a large plan and two large drawings to compare.
    test.slow();
    const project = changed((large) => {
      large.areas = [
        {
          id: "a1",
          name: "Hall",
          kind: "indoor",
          x: 0,
          y: 0,
          width: 3400,
          depth: 1900,
        },
      ];
      large.fixtures = [];
      large.guests = Array.from({ length: 400 }, (_, index) => ({
        id: `g${index}`,
        firstName: `Guest ${index + 1}`,
        lastName: index % 2 === 0 ? "D'Example" : "Müller-Sample",
      }));
      large.tables = Array.from({ length: 50 }, (_, index) => ({
        id: `t${index}`,
        label: `Table ${index + 1}`,
        capacity: 8,
        x: 250 + (index % 10) * 320,
        y: 250 + Math.floor(index / 10) * 350,
        rotation: index * 7,
        shape: "round",
        diameter: 150,
      }));
      large.assignments = large.guests.map((guest, index) => ({
        guestId: guest.id,
        tableId: `t${index % 50}`,
        seatIndex: Math.floor(index / 50),
      }));
    });
    await openExportOf(page, project);

    const svg = await downloadSvg(page);

    const file = await parsed(page, svg.text);
    expect(file.tables).toBe(50);
    expect(file.seats).toBe(400);
    expect(file.texts.filter((piece) => piece === "Guest 1 D.")).toHaveLength(
      2,
    );
    await expectSvgToMatchImage(page, context);
  });
});

/** A picture of the SVG as one browser draws it, at a given width. */
async function drawnBy(
  engine: BrowserType,
  svg: string,
  width: number,
): Promise<Buffer> {
  const browser = await engine.launch();
  try {
    const page = await browser.newPage({ viewport: { width, height: 200 } });
    await page.setContent(
      `<!doctype html><body style="margin:0"><img id="drawing" alt="" style="display:block;width:${width}px"></body>`,
    );
    await page.evaluate(async (text) => {
      const image = document.getElementById("drawing") as HTMLImageElement;
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
      await image.decode();
    }, svg);
    return await page.locator("#drawing").screenshot();
  } finally {
    await browser.close();
  }
}

test.describe("another browser", () => {
  // The engines of Firefox and of Safari. A drawing program reads the file
  // with rules of its own too, and these two are the ones at hand.
  for (const [name, engine] of [
    ["Firefox", firefox],
    ["Safari", webkit],
  ] as const) {
    test(`${name} draws the file as Chrome does`, async ({ page, context }) => {
      // Two more browsers are started.
      test.slow();
      await openExportOf(page, everyShapeProject());
      const svg = await downloadSvg(page);

      const here = await drawnBy(chromium, svg.text, 2400);
      const there = await drawnBy(engine, svg.text, 2400);
      const result = await difference(context, here, there);

      await keepPictures(result);
      await writeFile(test.info().outputPath(`${name}.png`), there).catch(
        () => undefined,
      );
      expect(result.mean).toBeLessThan(ENGINE_LIMIT.mean);
      expect(result.worst).toBeLessThan(ENGINE_LIMIT.worst);
    });

    // Without this, a limit that accepts anything would go unnoticed.
    test(`the comparison with ${name} notices a guest who is not at the table`, async ({
      page,
      context,
    }) => {
      test.slow();
      await openExportOf(page, everyShapeProject());
      const whole = await downloadSvg(page);
      await openExportOf(
        page,
        changed((project) => {
          project.assignments = project.assignments.filter(
            (assignment) => assignment.guestId !== "g21",
          );
        }),
      );
      const without = await downloadSvg(page);

      const here = await drawnBy(chromium, whole.text, 2400);
      const there = await drawnBy(engine, without.text, 2400);
      const result = await difference(context, here, there);

      await keepPictures(result);
      expect(result.worst).toBeGreaterThan(ENGINE_LIMIT.worst);
    });
  }
});

test.describe("the comparison at the size of a 300 meter venue", () => {
  /** The plan with a park that makes the venue 300 meters wide. */
  function withPark(width: number): StoredProject {
    return changed((project) => {
      project.areas.push({
        id: "a4",
        name: "Park",
        kind: "covered",
        x: 2200,
        y: 0,
        width,
        depth: 9000,
      });
      // A fixture keeps the size of the venue the same for both widths.
      project.fixtures.push({
        id: "f5",
        label: "Gate",
        x: 29900,
        y: 9100,
        width: 200,
        depth: 100,
        rotation: 0,
      });
    }, `park-${width}`);
  }

  // The image shows a table as two pixels at this size, and the comparison
  // sees less. It still has to see what a person would: an area that ends
  // ten meters earlier.
  test("notices an area that is 10 meters shorter", async ({
    page,
    context,
  }) => {
    test.slow();
    await openExportOf(page, withPark(27000));
    const png = await downloadWith(page, PNG_BUTTON);
    const same = await downloadSvg(page);
    await openExportOf(page, withPark(26000));
    const shorter = await downloadSvg(page);

    const alike = await difference(context, png.bytes, same.text);
    const apart = await difference(context, png.bytes, shorter.text);

    await keepPictures(apart);
    expect(alike.worst).toBeLessThan(0.02);
    expect(apart.worst).toBeGreaterThan(0.03);
  });
});

test.describe("the comparison with the image notices", () => {
  const cases: [string, (project: StoredProject) => void][] = [
    [
      "a table that stands 20 centimeters further",
      (project) => {
        tableOf(project, "t8").x += 20;
      },
    ],
    [
      "a table turned by 10 degrees",
      (project) => {
        tableOf(project, "t3").rotation += 10;
      },
    ],
    [
      "a guest who is not at the table",
      (project) => {
        project.assignments = project.assignments.filter(
          (assignment) => assignment.guestId !== "g21",
        );
      },
    ],
    [
      "a table with one seat more",
      (project) => {
        tableOf(project, "t8").capacity += 1;
      },
    ],
    [
      "a table with another label",
      (project) => {
        tableOf(project, "t8").label = "Empty!";
      },
    ],
    [
      "a fixture that stands 10 centimeters further",
      (project) => {
        const [fixture] = project.fixtures;
        if (fixture) {
          fixture.x += 10;
        }
      },
    ],
    [
      "an area of another kind",
      (project) => {
        const [area] = project.areas;
        if (area) {
          area.kind = "outdoor";
        }
      },
    ],
    [
      "an area that is 20 centimeters wider",
      (project) => {
        const area = project.areas[2];
        if (area) {
          area.width += 20;
        }
      },
    ],
  ];

  // Without these, a comparison that accepts anything would go unnoticed.
  for (const [name, change] of cases) {
    test(name, async ({ page, context }) => {
      await openExportOf(page, everyShapeProject());
      const png = await downloadWith(page, PNG_BUTTON);
      await openExportOf(page, changed(change));
      const svg = await downloadSvg(page);

      const result = await difference(context, png.bytes, svg.text);

      await keepPictures(result);
      expect(result.worst).toBeGreaterThan(LIMIT.worst * 1.5);
    });
  }
});

test.describe("a name with markup in it", () => {
  /** A plan whose every text tries to become part of the drawing. */
  function hostile(): StoredProject {
    return changed((project) => {
      project.name = 'Plan <script>alert("name")</script> & "more"';
      const [ada, bruno, third] = project.guests;
      if (ada && bruno && third) {
        ada.firstName = "<script>alert(1)</script>";
        ada.lastName = "<";
        bruno.firstName = '"><img src=x onerror=alert(2)>';
        third.firstName = "]]>&lt;";
        third.lastName = "&amp;";
      }
      tableOf(project, "t1").label = "</text><script>alert(3)</script>";
      tableOf(project, "t3").label = "<svg onload=alert(4)>";
      const [area] = project.areas;
      if (area) {
        area.name = "Hall & <foreignObject>";
      }
      const [fixture] = project.fixtures;
      if (fixture) {
        fixture.label = "<a href='javascript:alert(5)'>x</a>";
      }
    }, "hostile");
  }

  test("stays text: the file holds no script, no link and no handler", async ({
    page,
  }) => {
    await openExportOf(page, hostile());
    const svg = await downloadSvg(page);

    const file = await parsed(page, svg.text);

    expect(file.error).toBeNull();
    expect(file.elements).toEqual(ELEMENTS);
    expect(
      file.attributes.filter((name) => /^on|href|style/.test(name)),
    ).toEqual([]);
    expect(file.title).toBe(
      'Plan <script>alert("name")</script> & "more"  ·  Layout',
    );
    expect(file.titles).toEqual(
      expect.arrayContaining([
        "Hall & <foreignObject>",
        "</text><script>alert(3)</script>",
        "<svg onload=alert(4)>",
        "<a href='javascript:alert(5)'>x</a>",
      ]),
    );
    expect(file.texts).toEqual(
      expect.arrayContaining([
        "Hall & <foreignObject> · Indoor · 12 m × 8 m",
        "]]>&lt; &.",
      ]),
    );
  });

  test("characters that no XML file may hold do not break the file", async ({
    page,
  }) => {
    await openExportOf(
      page,
      changed((project) => {
        const [first, second, third] = project.guests;
        if (first && second && third) {
          // A control character, and half of a character pair.
          first.firstName = "Bell\u0007 Null\u0000";
          first.lastName = "Zed";
          second.firstName = "Half\ud83c\uffff";
          second.lastName = "Yes";
          // A tab is a space on the drawing.
          third.firstName = "Tab\there";
        }
        tableOf(project, "t8").label = "Esc\u001b";
      }),
    );
    const svg = await downloadSvg(page);

    const file = await parsed(page, svg.text);

    expect(file.error).toBeNull();
    expect(file.texts).toEqual(
      expect.arrayContaining(["Bell Null Z.", "Half\ufffd Y.", "Esc\n0/4"]),
    );
    expect(file.texts.some((piece) => /^Tab\shere Á\.$/.test(piece))).toBe(
      true,
    );
  });

  test("runs nothing when the file is opened by itself", async ({
    page,
    context,
  }) => {
    await openExportOf(page, hostile());
    const svg = await downloadSvg(page);

    const viewer = await context.newPage();
    const dialogs: string[] = [];
    const requests: string[] = [];
    viewer.on("dialog", (dialog) => {
      dialogs.push(dialog.message());
      void dialog.dismiss();
    });
    viewer.on("request", (request) => {
      if (request.url().startsWith("http")) {
        requests.push(request.url());
      }
    });
    // Opened as a document of its own, as a double click on the file does.
    await viewer.goto(
      `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.text)}`,
    );
    await expect(viewer.locator("svg > title")).toHaveCount(1);
    await viewer.waitForTimeout(300);

    expect(dialogs).toEqual([]);
    expect(requests).toEqual([]);
    expect(await viewer.locator("script").count()).toBe(0);
  });

  test("is drawn like any other name", async ({ page, context }) => {
    await openExportOf(page, hostile());

    await expectSvgToMatchImage(page, context);
  });
});

test.describe("in the words and the units of the user", () => {
  test("an Italian interface writes an Italian drawing", async ({ page }) => {
    await openExportOf(page, everyShapeProject());
    await page.getByRole("button", { name: "Language" }).click();
    await page.getByRole("menuitemradio", { name: "Italiano" }).click();

    const file = await downloadWith(page, "Scarica il disegno (SVG)");

    const drawing = await parsed(page, file.bytes.toString("utf8"));
    expect(drawing.error).toBeNull();
    expect(drawing.title).toBe("Every shape  ·  Disposizione");
    expect(
      drawing.texts.some((piece) => /^Hall · .+ · 12 m × 8 m$/.test(piece)),
    ).toBe(true);
    expect(
      drawing.texts.some((piece) => /^Porch · .+ · 12 m × 3,5 m$/.test(piece)),
    ).toBe(true);
    expect(drawing.texts).not.toContain("Hall · Indoor · 12 m × 8 m");
  });

  test("a plan in US units gives its areas in feet", async ({
    page,
    context,
  }) => {
    await openExportOf(
      page,
      changed((project) => {
        project.units = "us";
      }),
    );

    const svg = await expectSvgToMatchImage(page, context);

    const { texts } = await parsed(page, svg.text);
    expect(texts.some((piece) => /^Hall · Indoor · \d+ ft/.test(piece))).toBe(
      true,
    );
  });
});

test.describe("the download", () => {
  test("is not offered for an empty venue", async ({ page }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");
    await page.getByRole("link", { name: "4. Export" }).click();

    await expect(page.getByText("The venue is empty")).toBeVisible();
    await expect(page.getByRole("button", { name: SVG_BUTTON })).toBeDisabled();
  });

  test("marks the Export step as done", async ({ page }) => {
    await openExportOf(page, everyShapeProject());
    const step = page.getByRole("link", { name: "4. Export" });
    await expect(step).toHaveAttribute("data-complete", "false");

    await downloadSvg(page);

    await expect(step).toHaveAttribute("data-complete", "true");
    await expectSaved(page);
    const stored = await readStoredProject(page, projectIdFromAddress(page));
    expect(stored?.lastExportAt).toEqual(expect.any(String));
  });

  test("works with the keyboard alone", async ({ page }) => {
    await openExportOf(page, everyShapeProject());
    const button = page.getByRole("button", { name: SVG_BUTTON });
    await button.focus();
    await expect(button).toBeFocused();

    const pending = page.waitForEvent("download");
    await page.keyboard.press("Enter");
    const file = await pending;

    expect(file.suggestedFilename()).toBe("every-shape-layout.svg");
    // The buttons come back when the file is made.
    await expect(button).toBeEnabled();
  });

  test("sends nothing outside the page's own origin", async ({ page }) => {
    await openExportOf(page, everyShapeProject());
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

    await downloadSvg(page);

    expect(foreign).toEqual([]);
  });

  test("works in a second tab, which changes nothing, and gives the same file", async ({
    page,
    context,
  }) => {
    const project = everyShapeProject();
    await openExportOf(page, project);
    const first = await downloadSvg(page);
    await expectSaved(page);
    const before = await readStoredProject(page, project.id);
    const secondTab = await context.newPage();
    await secondTab.goto(page.url());
    await expect(secondTab.getByTestId("read-only-notice")).toBeVisible();

    const second = await downloadSvg(secondTab);

    expect(second.text).toBe(first.text);
    // A write would come within the delay of a save.
    await secondTab.waitForTimeout(600);
    const after = await readStoredProject(page, project.id);
    expect(after?.revision).toBe(before?.revision);
  });

  test("works under /seat-planner/ as well, as on GitHub Pages", async ({
    page,
  }) => {
    const project = everyShapeProject();
    await openProjectList(page, "/seat-planner/");
    await writeStoredRecord(page, project.id, project);
    await page.goto(`/seat-planner/#/projects/${project.id}/export`);
    await expect(
      page.getByTestId("layout-preview").locator("canvas").first(),
    ).toBeVisible();

    const svg = await downloadSvg(page);

    expect((await parsed(page, svg.text)).error).toBeNull();
  });
});
