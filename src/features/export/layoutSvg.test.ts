import * as fc from "fast-check";
import { describe, expect, test } from "vitest";

import { layoutBounds } from "@/domain/planExport.ts";
import {
  type Area,
  createProject,
  type Fixture,
  type Guest,
  type Table,
} from "@/domain/project.ts";
import { occupancyByTable } from "@/domain/seating.ts";
import { project as anyProject } from "@/domain/testing/arbitraries.ts";
import {
  type Bounds,
  type Point,
  rotatePoint,
  SEAT_RADIUS_CM,
  seatsOfTable,
} from "@/domain/venueGeometry.ts";

import {
  type BreakText,
  hatchStripes,
  layoutSvg,
  type LayoutSvgInput,
  layoutSvgSize,
  type TextRequest,
  xmlText,
} from "./layoutSvg.ts";

/**
 * Breaks a text only where it has a line break, and puts the baseline a
 * third of the font size below the middle of the line. The real breaking
 * needs a canvas and a font, and is tested in the browser.
 */
const plainBreak: BreakText = (request) => ({
  lines: request.text.split("\n"),
  baselineShift: request.fontSize / 3,
});

const BOUNDS: Bounds = { left: -100, top: -50, right: 1780, bottom: 990 };

const HALL: Area = {
  id: "a1",
  name: "Hall",
  kind: "indoor",
  x: 0,
  y: 0,
  width: 1200,
  depth: 800,
};

const ROUND: Table = {
  id: "t1",
  label: "Table 1",
  capacity: 8,
  x: 300,
  y: 300,
  rotation: 0,
  shape: "round",
  diameter: 150,
};

const LONG: Table = {
  id: "t2",
  label: "Table 2",
  capacity: 6,
  x: 800,
  y: 400,
  rotation: 30,
  shape: "rectangular",
  width: 180,
  depth: 80,
  seatedSides: "both",
  endSeats: false,
};

const BAR: Fixture = {
  id: "f1",
  label: "Bar",
  x: 600,
  y: 700,
  width: 200,
  depth: 100,
  rotation: 45,
};

const ADA: Guest = { id: "g1", firstName: "Ada", lastName: "Sample" };
const BRUNO: Guest = { id: "g2", firstName: "Bruno", lastName: "Example" };

function input(
  parts: Partial<LayoutSvgInput["project"]> & {
    guests?: Guest[];
    assignments?: { guestId: string; tableId: string; seatIndex?: number }[];
  },
  more: Partial<LayoutSvgInput> = {},
): LayoutSvgInput {
  const project = {
    ...createProject({ name: "Garden party", units: "metric" }),
    areas: parts.areas ?? [],
    fixtures: parts.fixtures ?? [],
    tables: parts.tables ?? [],
    guests: parts.guests ?? [],
    assignments: parts.assignments ?? [],
  };
  return {
    project,
    occupancy: occupancyByTable(project),
    bounds: BOUNDS,
    title: "Garden party  ·  Layout",
    areaLabel: (area) => `${area.name} · ${area.kind}`,
    occupancyLabel: (seated, capacity) => `${seated}/${capacity}`,
    breakText: plainBreak,
    ...more,
  };
}

/** The file as a document, which fails the test when it is not well formed. */
function read(svg: string): Document {
  const document = new DOMParser().parseFromString(svg, "image/svg+xml");
  expect(document.querySelector("parsererror")).toBeNull();
  return document;
}

/** The numbers of a `translate(x y)` and of a `rotate(a)` of an element. */
function placed(element: Element | null): Point & { rotation: number } {
  const value = element?.getAttribute("transform") ?? "";
  const move = /translate\((-?[\d.]+) (-?[\d.]+)\)/.exec(value);
  const turn = /rotate\((-?[\d.]+)\)/.exec(value);
  return {
    x: Number(move?.[1] ?? 0),
    y: Number(move?.[2] ?? 0),
    rotation: Number(turn?.[1] ?? 0),
  };
}

function numberOf(element: Element | null, name: string): number {
  return Number(element?.getAttribute(name));
}

/** The lines of a text element. */
function linesOf(element: Element | null): string[] {
  const spans = [...(element?.querySelectorAll("tspan") ?? [])];
  return spans.length > 0
    ? spans.map((span) => span.textContent ?? "")
    : [element?.textContent ?? ""];
}

describe("the frame of the drawing", () => {
  test("shows the part of the venue it is given, on white", () => {
    const svg = read(layoutSvg(input({ areas: [HALL] })));
    const root = svg.documentElement;

    expect(root.localName).toBe("svg");
    expect(root.namespaceURI).toBe("http://www.w3.org/2000/svg");
    expect(root.getAttribute("viewBox")).toBe("-100 -50 1880 1040");
    const background = svg.querySelector("svg > rect");
    expect(background?.getAttribute("fill")).toBe("#ffffff");
    expect(numberOf(background, "x")).toBe(-100);
    expect(numberOf(background, "y")).toBe(-50);
    expect(numberOf(background, "width")).toBe(1880);
    expect(numberOf(background, "height")).toBe(1040);
  });

  test("names the font of the canvas, unless it is given another", () => {
    const usual = read(layoutSvg(input({ areas: [HALL] })));
    const other = read(
      layoutSvg({ ...input({ areas: [HALL] }), fontFamily: "NotoSans" }),
    );

    expect(usual.documentElement.getAttribute("font-family")).toBe(
      "Arial, Helvetica, sans-serif",
    );
    expect(other.documentElement.getAttribute("font-family")).toBe("NotoSans");
    // The font is named once, on the drawing, and nowhere else.
    expect(
      other.documentElement.querySelectorAll("[font-family]"),
    ).toHaveLength(0);
  });

  test("starts with an XML declaration and names itself", () => {
    const text = layoutSvg(input({ areas: [HALL] }));

    expect(
      text.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<svg'),
    ).toBe(true);
    expect(text.endsWith("</svg>\n")).toBe(true);
    expect(read(text).querySelector("svg > title")?.textContent).toBe(
      "Garden party  ·  Layout",
    );
  });

  test("a wide venue is as wide as the preview, a deep one as tall", () => {
    const wide = layoutSvgSize({ left: 0, top: 0, right: 4000, bottom: 1000 });
    const deep = layoutSvgSize({ left: 0, top: 0, right: 1000, bottom: 4000 });

    expect(wide).toEqual({ width: 940, height: 235, scale: 0.235 });
    expect(deep).toEqual({ width: 130, height: 520, scale: 0.13 });
  });

  test("keeps the proportions of the venue", () => {
    const root = read(layoutSvg(input({ areas: [HALL] }))).documentElement;

    expect(numberOf(root, "width") / numberOf(root, "height")).toBeCloseTo(
      1880 / 1040,
      2,
    );
  });

  test("leaves out a group that would be empty", () => {
    const groups = (parts: Parameters<typeof input>[0]) =>
      [...read(layoutSvg(input(parts))).querySelectorAll("svg > g")].map(
        (group) => group.id,
      );

    expect(groups({ areas: [HALL] })).toEqual(["areas"]);
    expect(groups({ tables: [ROUND] })).toEqual(["tables"]);
    expect(groups({ areas: [HALL], fixtures: [BAR], tables: [ROUND] })).toEqual(
      ["areas", "fixtures", "tables"],
    );
    expect(
      groups({
        tables: [ROUND],
        guests: [ADA],
        assignments: [{ guestId: "g1", tableId: "t1", seatIndex: 0 }],
      }),
    ).toEqual(["tables", "names"]);
  });

  test("is refused for a venue without a size, or whose size is no number", () => {
    for (const bounds of [
      { left: -1e308, top: 0, right: 1e308, bottom: 100 },
      { left: 0, top: 0, right: 0, bottom: 100 },
      { left: 0, top: 0, right: NaN, bottom: 100 },
    ]) {
      expect(() => layoutSvg(input({ areas: [HALL] }, { bounds }))).toThrow(
        "The venue has no size that can be drawn.",
      );
    }
  });

  test("is the same text for the same plan", () => {
    const parts = {
      areas: [HALL],
      fixtures: [BAR],
      tables: [ROUND, LONG],
      guests: [ADA],
      assignments: [{ guestId: "g1", tableId: "t1", seatIndex: 2 }],
    };

    expect(layoutSvg(input(parts))).toBe(layoutSvg(input(parts)));
  });
});

describe("a line", () => {
  test("is as wide in the file as on the preview, whatever the size of the venue", () => {
    const small = read(layoutSvg(input({ areas: [HALL] })));
    const large = read(
      layoutSvg(
        input(
          { areas: [HALL] },
          { bounds: { left: 0, top: 0, right: 9400, bottom: 5200 } },
        ),
      ),
    );

    // Two pixels on a drawing that shows 0.5 pixels for a centimeter.
    expect(
      numberOf(small.querySelector("#area-1 > rect"), "stroke-width"),
    ).toBe(4);
    // The same two pixels on a venue five times as large.
    expect(
      numberOf(large.querySelector("#area-1 > rect"), "stroke-width"),
    ).toBe(20);
  });
});

describe("an area", () => {
  test("is a rectangle at its place with its label in the corner", () => {
    const svg = read(layoutSvg(input({ areas: [{ ...HALL, x: 40, y: 60 }] })));
    const group = svg.querySelector("#area-1");
    const floor = group?.querySelector("rect") ?? null;
    const label = group?.querySelector("text") ?? null;

    expect(placed(group)).toEqual({ x: 40, y: 60, rotation: 0 });
    expect(group?.querySelector("title")?.textContent).toBe("Hall");
    expect(numberOf(floor, "width")).toBe(1200);
    expect(numberOf(floor, "height")).toBe(800);
    expect(floor?.getAttribute("fill")).toBe("#faf6ee");
    expect(floor?.getAttribute("stroke")).toBe("#8a7f6a");
    expect(floor?.hasAttribute("stroke-dasharray")).toBe(false);
    expect(label?.textContent).toBe("Hall · indoor");
    expect(label?.getAttribute("font-weight")).toBe("bold");
    expect(numberOf(label, "x")).toBe(12);
    // The top of the line at 12, its middle 12 lower, the baseline 8 lower.
    expect(numberOf(label, "y")).toBe(32);
    expect(label?.hasAttribute("text-anchor")).toBe(false);
  });

  test("outdoors has a dashed border", () => {
    const svg = read(
      layoutSvg(input({ areas: [{ ...HALL, kind: "outdoor" }] })),
    );
    const floor = svg.querySelector("#area-1 > rect");

    expect(floor?.getAttribute("fill")).toBe("#e8f3e2");
    // Dashes of 10 and 6 pixels at half a pixel for a centimeter.
    expect(floor?.getAttribute("stroke-dasharray")).toBe("20 12");
  });

  test("under a roof is hatched with stripes, under its border", () => {
    const svg = read(
      layoutSvg(input({ areas: [{ ...HALL, kind: "covered" }] })),
    );
    const parts = [...(svg.querySelector("#area-1")?.children ?? [])].map(
      (child) => child.localName,
    );
    const [floor, border] = [...svg.querySelectorAll("#area-1 > rect")];

    expect(parts).toEqual(["title", "rect", "path", "rect", "text"]);
    expect(floor?.getAttribute("fill")).toBe("#eef2f7");
    expect(floor?.hasAttribute("stroke")).toBe(false);
    expect(border?.getAttribute("fill")).toBe("none");
    expect(border?.getAttribute("stroke")).toBe("#64748b");
    expect(svg.querySelector("#area-1 > path")?.getAttribute("fill")).toBe(
      "#cbd5e1",
    );
  });
});

describe("the hatch of a covered area", () => {
  /** The surface of a shape. */
  function surface(shape: Point[]): number {
    return Math.abs(
      shape.reduce((sum, point, index) => {
        const next = shape[(index + 1) % shape.length] ?? point;
        return sum + point.x * next.y - next.x * point.y;
      }, 0) / 2,
    );
  }

  test("stays inside the area", () => {
    for (const [width, depth] of [
      [1200, 350],
      [35, 900],
      [40, 40],
      [3, 3],
      [10000, 10],
    ] as const) {
      for (const stripe of hatchStripes(width, depth)) {
        for (const point of stripe) {
          expect(point.x).toBeGreaterThanOrEqual(-1e-9);
          expect(point.y).toBeGreaterThanOrEqual(-1e-9);
          expect(point.x).toBeLessThanOrEqual(width + 1e-9);
          expect(point.y).toBeLessThanOrEqual(depth + 1e-9);
        }
      }
    }
  });

  test("has a stripe every 40 centimeters along the diagonal", () => {
    const stripes = hatchStripes(1200, 350);

    // From the corner at 0 to the far corner at 1200 + 350.
    expect(stripes).toHaveLength(Math.floor((1200 + 350) / 40) + 1);
    stripes.forEach((stripe, index) => {
      for (const point of stripe) {
        // 5 centimeters wide across, which is 3.54 along x + y each way.
        expect(Math.abs(point.x + point.y - index * 40)).toBeLessThanOrEqual(
          3.5356,
        );
      }
    });
  });

  test("covers the share of the area that the tile of the canvas covers", () => {
    const covered =
      hatchStripes(4000, 3000).reduce(
        (sum, stripe) => sum + surface(stripe),
        0,
      ) /
      (4000 * 3000);

    // A stripe of 2 pixels in a tile whose stripes are 16 / √2 pixels apart.
    expect(covered).toBeCloseTo(2 / (16 / Math.SQRT2), 2);
  });

  test("is left out for an area too large to draw stripe by stripe", () => {
    // One stripe at each corner, and one every 40 centimeters between.
    expect(hatchStripes(100_000, 100_000)).toHaveLength(5001);
    expect(hatchStripes(100_001, 100_000)).toEqual([]);
    expect(hatchStripes(1e10, 800)).toEqual([]);
    expect(hatchStripes(Infinity, 800)).toEqual([]);
    expect(hatchStripes(NaN, 800)).toEqual([]);
  });

  test("of a very small area is the area itself", () => {
    expect(hatchStripes(2, 1)).toEqual([
      [
        { x: 0, y: 0 },
        { x: 2, y: 0 },
        { x: 2, y: 1 },
        { x: 0, y: 1 },
      ],
    ]);
  });
});

describe("a fixture", () => {
  test("is a rounded rectangle around its center, turned as it stands", () => {
    const svg = read(layoutSvg(input({ fixtures: [BAR] })));
    const group = svg.querySelector("#fixture-1");
    const shape = group?.querySelector("rect") ?? null;

    expect(placed(group)).toEqual({ x: 600, y: 700, rotation: 45 });
    expect(numberOf(shape, "x")).toBe(-100);
    expect(numberOf(shape, "y")).toBe(-50);
    expect(numberOf(shape, "width")).toBe(200);
    expect(numberOf(shape, "height")).toBe(100);
    expect(numberOf(shape, "rx")).toBe(6);
    expect(shape?.getAttribute("stroke-dasharray")).toBe("16 10");
    expect(group?.querySelector("title")?.textContent).toBe("Bar");
  });

  test("has its label in the middle, turned with it", () => {
    const svg = read(
      layoutSvg(input({ fixtures: [{ ...BAR, label: "Dance\nfloor" }] })),
    );
    const label = svg.querySelector("#fixture-1 > text");
    const lines = [...(label?.querySelectorAll("tspan") ?? [])];

    // No group around the label turns it back: it turns with the fixture.
    expect(label?.parentElement?.id).toBe("fixture-1");
    expect(label?.getAttribute("text-anchor")).toBe("middle");
    expect(numberOf(label, "font-size")).toBe(26);
    expect(lines.map((line) => line.textContent)).toEqual(["Dance", "floor"]);
    // Two lines of 26 around the middle: baselines at -13 and 13, each a
    // third of the font size lower.
    expect(lines.map((line) => numberOf(line, "x"))).toEqual([0, 0]);
    expect(numberOf(lines[0] ?? null, "y")).toBeCloseTo(-13 + 26 / 3, 2);
    expect(numberOf(lines[1] ?? null, "y")).toBeCloseTo(13 + 26 / 3, 2);
  });

  test("that is narrow keeps round corners, as on the canvas", () => {
    const svg = read(
      layoutSvg(input({ fixtures: [{ ...BAR, width: 8, depth: 40 }] })),
    );
    const shape = svg.querySelector("#fixture-1 > rect");

    // Half the shorter side, in both directions.
    expect(numberOf(shape, "rx")).toBe(4);
    expect(numberOf(shape, "ry")).toBe(4);
  });

  test("that is shallow has a smaller label", () => {
    const svg = read(layoutSvg(input({ fixtures: [{ ...BAR, depth: 20 }] })));

    expect(numberOf(svg.querySelector("#fixture-1 > text"), "font-size")).toBe(
      8,
    );
  });
});

describe("a table", () => {
  test("round is a circle with a seat for each place around it", () => {
    const svg = read(layoutSvg(input({ tables: [ROUND] })));
    const group = svg.querySelector("#table-1");
    const top = svg.querySelector("#table-1 > circle");

    expect(placed(group)).toEqual({ x: 300, y: 300, rotation: 0 });
    expect(numberOf(top, "r")).toBe(75);
    expect(top?.getAttribute("fill")).toBe("#ffffff");
    expect(svg.querySelectorAll("#table-1 > g > circle")).toHaveLength(8);
    for (const seat of svg.querySelectorAll("#table-1 > g > circle")) {
      expect(numberOf(seat, "r")).toBe(SEAT_RADIUS_CM);
    }
  });

  test("keeps a name that reads like a broken number", () => {
    const svg = read(
      layoutSvg(input({ tables: [{ ...ROUND, label: "NaN" }] })),
    );

    expect(svg.querySelector("#table-1 > title")?.textContent).toBe("NaN");
    expect(svg.querySelector("#table-1 > text")?.textContent).toContain("NaN");
  });

  test("rectangular is a rounded rectangle around its center", () => {
    const svg = read(layoutSvg(input({ tables: [LONG] })));
    const top = svg.querySelector("#table-1 > rect");

    expect(numberOf(top, "x")).toBe(-90);
    expect(numberOf(top, "y")).toBe(-40);
    expect(numberOf(top, "width")).toBe(180);
    expect(numberOf(top, "height")).toBe(80);
    expect(numberOf(top, "rx")).toBe(4);
  });

  test.each([0, 30, 90, -45, 180, 725.5])(
    "turned by %s degrees has every seat where the seating puts it",
    (rotation) => {
      for (const table of [
        { ...ROUND, rotation },
        { ...LONG, rotation },
        { ...LONG, rotation, seatedSides: "one" as const, capacity: 3 },
        { ...LONG, rotation, endSeats: true, capacity: 8 },
      ]) {
        const svg = read(layoutSvg(input({ tables: [table] })));
        const group = placed(svg.querySelector("#table-1"));
        const seats = [...svg.querySelectorAll("#table-1 > g")].filter(
          (seat) => seat.querySelector("circle") !== null,
        );
        const expected = seatsOfTable(table);

        expect(seats).toHaveLength(expected.length);
        seats.forEach((seat, index) => {
          const local = placed(seat);
          const turned = rotatePoint(local, group.rotation);
          // Positions are written with two decimals.
          expect(group.x + turned.x).toBeCloseTo(expected[index]?.x ?? NaN, 1);
          expect(group.y + turned.y).toBeCloseTo(expected[index]?.y ?? NaN, 1);
          expect(seat.querySelector("text")?.textContent).toBe(
            String(index + 1),
          );
          // Turned back by the turn of the table, so the number is upright.
          expect((group.rotation + local.rotation) % 360).toBeCloseTo(0, 6);
        });
      }
    },
  );

  test("has its label and its count in the middle, upright", () => {
    const svg = read(layoutSvg(input({ tables: [LONG] })));
    const label = [...svg.querySelectorAll("#table-1 text")].at(-1) ?? null;

    expect(linesOf(label)).toEqual(["Table 2", "0/6"]);
    expect(label?.getAttribute("text-anchor")).toBe("middle");
    // The table is turned by 30 degrees and the label is turned back.
    expect(placed(label?.parentElement ?? null).rotation).toBe(-30);
    const [first, second] = [...(label?.querySelectorAll("tspan") ?? [])];
    // Two lines of 23 in a box of 48 around the middle.
    expect(numberOf(first ?? null, "y")).toBeCloseTo(-11.5 + 20 / 3, 2);
    expect(numberOf(second ?? null, "y")).toBeCloseTo(11.5 + 20 / 3, 2);
  });

  test("that is not turned needs no group to turn its label back", () => {
    const svg = read(layoutSvg(input({ tables: [ROUND] })));
    const label = [...svg.querySelectorAll("#table-1 text")].at(-1);

    expect(label?.parentElement?.id).toBe("table-1");
  });

  test("counts the guests with and without a seat", () => {
    const svg = read(
      layoutSvg(
        input({
          tables: [ROUND],
          guests: [ADA, BRUNO],
          assignments: [
            { guestId: "g1", tableId: "t1", seatIndex: 0 },
            { guestId: "g2", tableId: "t1" },
          ],
        }),
      ),
    );

    expect(
      linesOf([...svg.querySelectorAll("#table-1 text")].at(-1) ?? null),
    ).toEqual(["Table 1", "2/8"]);
  });

  test("shows a taken seat in blue with a bold number, and a free one plain", () => {
    const svg = read(
      layoutSvg(
        input({
          tables: [ROUND],
          guests: [ADA],
          assignments: [{ guestId: "g1", tableId: "t1", seatIndex: 2 }],
        }),
      ),
    );
    const seats = [...svg.querySelectorAll("#table-1 > g")].filter(
      (seat) => seat.querySelector("circle") !== null,
    );
    const taken = seats[2];
    const free = seats[3];

    expect(taken?.querySelector("circle")?.getAttribute("fill")).toBe(
      "#dbeafe",
    );
    expect(taken?.querySelector("text")?.getAttribute("font-weight")).toBe(
      "bold",
    );
    expect(taken?.querySelector("text")?.getAttribute("fill")).toBe("#1c1917");
    expect(free?.querySelector("circle")?.getAttribute("fill")).toBe("#f5f5f4");
    expect(free?.querySelector("text")?.hasAttribute("font-weight")).toBe(
      false,
    );
    expect(free?.querySelector("text")?.getAttribute("fill")).toBe("#57534e");
  });
});

describe("the names", () => {
  const seated = {
    tables: [ROUND],
    guests: [ADA, BRUNO],
    assignments: [
      { guestId: "g1", tableId: "t1", seatIndex: 0 },
      { guestId: "g2", tableId: "t1" },
    ],
  };

  test("are written for the guests with a seat, as first name and initial", () => {
    const svg = read(layoutSvg(input(seated)));
    const names = [...svg.querySelectorAll("#names text")].map(
      (element) => element.textContent,
    );

    // Twice: the white outline, and the name on top of it.
    expect(names).toEqual(["Ada S.", "Ada S."]);
  });

  test("have a white outline under the name, as a text of its own", () => {
    const svg = read(layoutSvg(input(seated)));
    const [outline, name] = [...svg.querySelectorAll("#names text")];

    expect(outline?.getAttribute("fill")).toBe("none");
    expect(outline?.getAttribute("stroke")).toBe("#ffffff");
    expect(numberOf(outline ?? null, "stroke-width")).toBe(3);
    expect(name?.getAttribute("fill")).toBe("#1c1917");
    expect(name?.hasAttribute("stroke")).toBe(false);
    expect(outline?.getAttribute("x")).toBe(name?.getAttribute("x"));
    expect(outline?.getAttribute("y")).toBe(name?.getAttribute("y"));
  });

  test("stand at the seat, on the side away from the table", () => {
    // Seat 1 of a round table is straight above its center.
    const svg = read(layoutSvg(input(seated)));
    const name = [...svg.querySelectorAll("#names text")].at(-1) ?? null;
    const table = placed(svg.querySelector("#names > g"));
    const seat = placed(name?.parentElement?.parentElement ?? null);

    expect(table).toEqual({ x: 300, y: 300, rotation: 0 });
    expect(seat.x).toBeCloseTo(0, 6);
    expect(seat.y).toBeLessThan(-75);
    expect(name?.getAttribute("text-anchor")).toBe("middle");
    // Above the seat: the baseline is higher than the top of the chair.
    expect(numberOf(name, "y")).toBeLessThan(-SEAT_RADIUS_CM);
  });

  test("to the right of a table start at the seat, to the left end at it", () => {
    const svg = read(
      layoutSvg(
        input({
          tables: [ROUND],
          guests: [ADA, BRUNO],
          assignments: [
            // Seats 3 and 7 of eight are to the right and to the left.
            { guestId: "g1", tableId: "t1", seatIndex: 2 },
            { guestId: "g2", tableId: "t1", seatIndex: 6 },
          ],
        }),
      ),
    );
    const names = [...svg.querySelectorAll("#names text")].filter(
      (element) => element.getAttribute("fill") !== "none",
    );

    expect(names.map((name) => name.textContent)).toEqual([
      "Ada S.",
      "Bruno E.",
    ]);
    expect(names[0]?.hasAttribute("text-anchor")).toBe(false);
    expect(numberOf(names[0] ?? null, "x")).toBeGreaterThan(SEAT_RADIUS_CM);
    expect(names[1]?.getAttribute("text-anchor")).toBe("end");
    expect(numberOf(names[1] ?? null, "x")).toBeLessThan(-SEAT_RADIUS_CM);
  });

  test("of a turned table are turned back to read upright", () => {
    const svg = read(
      layoutSvg(
        input({
          tables: [{ ...ROUND, rotation: 70 }],
          guests: [ADA],
          assignments: [{ guestId: "g1", tableId: "t1", seatIndex: 0 }],
        }),
      ),
    );
    const table = svg.querySelector("#names > g");
    const seat = table?.querySelector("g") ?? null;

    expect(placed(table).rotation).toBe(70);
    expect(placed(seat).rotation).toBe(-70);
  });
});

describe("a text", () => {
  test("is asked for with the room it has, and written as it comes back", () => {
    const asked: TextRequest[] = [];
    const svg = read(
      layoutSvg(
        input(
          {
            tables: [ROUND],
            guests: [ADA],
            assignments: [{ guestId: "g1", tableId: "t1", seatIndex: 0 }],
          },
          {
            breakText: (request) => {
              asked.push(request);
              return request.ellipsis
                ? { lines: ["Ad", "a…"], baselineShift: 5 }
                : plainBreak(request);
            },
          },
        ),
      ),
    );

    expect(asked).toContainEqual({
      text: "Table 1\n1/8",
      fontSize: 20,
      bold: false,
      lineHeight: 1.15,
      width: 150,
      height: 48,
      ellipsis: false,
    });
    expect(asked).toContainEqual({
      text: "Ada S.",
      fontSize: 15,
      bold: false,
      lineHeight: 1.15,
      width: 150,
      height: 35,
      ellipsis: true,
    });
    expect(asked).toContainEqual({
      text: "1",
      fontSize: 18,
      bold: true,
      lineHeight: 1,
      width: 44,
      height: 44,
      ellipsis: false,
    });
    expect(
      linesOf([...svg.querySelectorAll("#names text")].at(-1) ?? null),
    ).toEqual(["Ad", "a…"]);
  });

  test("keeps its spaces, which a browser would otherwise drop", () => {
    const svg = read(
      layoutSvg(
        input(
          { areas: [{ ...HALL, name: "" }] },
          { areaLabel: () => "  two spaces first" },
        ),
      ),
    );
    const label = svg.querySelector("#area-1 > text");

    expect(label?.textContent).toBe("  two spaces first");
    expect(
      label?.getAttributeNS("http://www.w3.org/XML/1998/namespace", "space"),
    ).toBe("preserve");
  });

  test("that is empty is not written", () => {
    const svg = read(
      layoutSvg(
        input(
          {
            areas: [{ ...HALL, name: "" }],
            fixtures: [{ ...BAR, label: "" }],
            tables: [{ ...ROUND, label: "" }],
          },
          { areaLabel: () => "" },
        ),
      ),
    );

    expect(svg.querySelector("#area-1 > text")).toBeNull();
    expect(svg.querySelector("#fixture-1 > text")).toBeNull();
    // The label of the table is gone, and its count stays on its line.
    const label = [...svg.querySelectorAll("#table-1 text")].at(-1) ?? null;
    expect(label?.textContent).toBe("0/8");
    expect(label?.querySelector("tspan")).toBeNull();
    expect(numberOf(label, "y")).toBeCloseTo(11.5 + 20 / 3, 2);
  });
});

describe("a text with markup or with characters no file may hold", () => {
  test.each([
    ["<b>Ada</b>", "&lt;b&gt;Ada&lt;/b&gt;"],
    ["Tom & Jerry", "Tom &amp; Jerry"],
    ["\"quoted\" and 'single'", "&quot;quoted&quot; and &apos;single&apos;"],
    ["]]>", "]]&gt;"],
    ["&amp;", "&amp;amp;"],
    ["Zoë Ł 王 🎉", "Zoë Ł 王 🎉"],
    ["tab\there", "tab\there"],
    ["bell\u0007null\u0000esc\u001b", "bellnullesc"],
    ["\ufffe\uffff", ""],
    ["half\ud83c", "half\ufffd"],
    ["\udf89half", "\ufffdhalf"],
    ["", ""],
  ])("%j is written as %j", (text, written) => {
    expect(xmlText(text)).toBe(written);
  });

  test("comes back as the same text when the file is read", () => {
    const hostile = '</text><script>alert(1)</script> & "x" <svg onload=a()>';
    const svg = read(
      layoutSvg(
        input(
          {
            areas: [{ ...HALL, name: hostile }],
            fixtures: [{ ...BAR, label: hostile }],
            tables: [{ ...ROUND, label: hostile }],
            guests: [{ ...ADA, firstName: hostile }],
            assignments: [{ guestId: "g1", tableId: "t1", seatIndex: 0 }],
          },
          { title: hostile, areaLabel: (area) => area.name },
        ),
      ),
    );

    expect(svg.querySelector("svg > title")?.textContent).toBe(hostile);
    expect(svg.querySelector("#area-1 > title")?.textContent).toBe(hostile);
    expect(svg.querySelector("#area-1 > text")?.textContent).toBe(hostile);
    expect(svg.querySelector("#fixture-1 > text")?.textContent).toBe(hostile);
    expect(svg.querySelector("#names text")?.textContent).toBe(`${hostile} S.`);
    expect(svg.querySelector("script")).toBeNull();
    expect(
      [...svg.querySelectorAll("*")].flatMap((element) =>
        element.getAttributeNames().filter((name) => name.startsWith("on")),
      ),
    ).toEqual([]);
  });

  test("any text at all gives a file that can be read", async () => {
    await fc.assert(
      fc.property(fc.string({ unit: "binary" }), (text) => {
        const svg = read(
          layoutSvg(
            input(
              {
                areas: [{ ...HALL, name: text }],
                fixtures: [{ ...BAR, label: text }],
                tables: [{ ...ROUND, label: text }],
                guests: [{ ...ADA, firstName: text, lastName: text }],
                assignments: [{ guestId: "g1", tableId: "t1", seatIndex: 0 }],
              },
              { title: text, areaLabel: () => text },
            ),
          ),
        );

        expect(svg.querySelector("script")).toBeNull();
      }),
    );
  });
});

describe("any plan", () => {
  test("gives a file that can be read, with every item of the plan in it", async () => {
    await fc.assert(
      fc.property(anyProject, (project) => {
        const bounds = layoutBounds(project);
        if (!bounds) {
          return;
        }
        const occupancy = occupancyByTable(project);
        const text = layoutSvg({
          project,
          occupancy,
          bounds,
          title: project.name,
          areaLabel: (area) => area.name,
          occupancyLabel: (seated, capacity) => `${seated}/${capacity}`,
          breakText: plainBreak,
        });

        const svg = read(text);
        // No number of the drawing is broken. A text of the plan may say
        // "NaN", so the attributes are read and not the whole file.
        for (const element of svg.querySelectorAll("*")) {
          for (const attribute of element.attributes) {
            expect(attribute.value).not.toMatch(/NaN|Infinity|undefined/);
          }
        }
        expect(svg.querySelectorAll("#areas > g")).toHaveLength(
          project.areas.length,
        );
        expect(svg.querySelectorAll("#fixtures > g")).toHaveLength(
          project.fixtures.length,
        );
        expect(svg.querySelectorAll("#tables > g")).toHaveLength(
          project.tables.length,
        );
        expect(svg.querySelectorAll("#tables > g > g > circle")).toHaveLength(
          project.tables.reduce((sum, table) => sum + table.capacity, 0),
        );
        const withSeat = [...occupancy.values()].reduce(
          (sum, table) => sum + table.bySeat.size,
          0,
        );
        // A name is written when it has a visible character.
        expect(
          svg.querySelectorAll("#names > g > g").length,
        ).toBeLessThanOrEqual(withSeat);
        const ids = [...svg.querySelectorAll("[id]")].map((item) => item.id);
        expect(new Set(ids).size).toBe(ids.length);
      }),
    );
  });
});
