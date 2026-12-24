import * as fc from "fast-check";
import { describe, expect, test } from "vitest";

import type { Area, Fixture, Table } from "./project.ts";
import { TABLE_PRESETS } from "./tablePresets.ts";
import { UNIT_SETTINGS } from "./units.ts";
import {
  areaOfTable,
  edgePerSeat,
  fixtureFootprint,
  footprintsOverlap,
  rotatePoint,
  SEAT_OFFSET_CM,
  seatsOfTable,
  snapTo,
  splitRectangularSeats,
  tableFootprint,
  venueBounds,
  venueWarnings,
} from "./venueGeometry.ts";

function roundTable(
  change: Partial<Extract<Table, { shape: "round" }>> = {},
): Table {
  return {
    id: "round",
    label: "Table 1",
    capacity: 8,
    x: 0,
    y: 0,
    rotation: 0,
    shape: "round",
    diameter: 150,
    ...change,
  };
}

function rectTable(
  change: Partial<Extract<Table, { shape: "rectangular" }>> = {},
): Extract<Table, { shape: "rectangular" }> {
  return {
    id: "rect",
    label: "Table 2",
    capacity: 6,
    x: 0,
    y: 0,
    rotation: 0,
    shape: "rectangular",
    width: 180,
    depth: 80,
    seatedSides: "both",
    endSeats: false,
    ...change,
  };
}

function area(change: Partial<Area> = {}): Area {
  return {
    id: "area",
    name: "Hall",
    kind: "indoor",
    x: 0,
    y: 0,
    width: 1000,
    depth: 800,
    ...change,
  };
}

function fixture(change: Partial<Fixture> = {}): Fixture {
  return {
    id: "fixture",
    label: "Dance floor",
    x: 0,
    y: 0,
    width: 400,
    depth: 400,
    rotation: 0,
    ...change,
  };
}

describe("rotatePoint", () => {
  test("a quarter turn moves the top to the right, clockwise on screen", () => {
    const turned = rotatePoint({ x: 0, y: -10 }, 90);

    expect(turned.x).toBeCloseTo(10);
    expect(turned.y).toBeCloseTo(0);
  });
});

describe("seats of a round table", () => {
  test("there is one seat per place", () => {
    expect(seatsOfTable(roundTable({ capacity: 10 }))).toHaveLength(10);
  });

  test("seat 1 is at the top", () => {
    const [first] = seatsOfTable(roundTable({ x: 500, y: 300 }));

    expect(first?.index).toBe(0);
    expect(first?.x).toBeCloseTo(500);
    expect(first?.y).toBeCloseTo(300 - 75 - SEAT_OFFSET_CM);
  });

  test("the numbers run clockwise", () => {
    const seats = seatsOfTable(roundTable({ capacity: 4 }));

    // Top, right, bottom, left.
    expect(seats[1]?.x).toBeGreaterThan(0);
    expect(seats[1]?.y).toBeCloseTo(0);
    expect(seats[2]?.y).toBeGreaterThan(0);
    expect(seats[3]?.x).toBeLessThan(0);
  });

  test("every seat is at the same distance from the center", () => {
    const table = roundTable({ x: 120, y: -40, capacity: 9, diameter: 180 });

    for (const seat of seatsOfTable(table)) {
      expect(Math.hypot(seat.x - 120, seat.y + 40)).toBeCloseTo(
        90 + SEAT_OFFSET_CM,
      );
    }
  });

  test("rotating the table moves seat 1 with it", () => {
    const [first] = seatsOfTable(roundTable({ rotation: 90 }));

    expect(first?.x).toBeCloseTo(75 + SEAT_OFFSET_CM);
    expect(first?.y).toBeCloseTo(0);
  });
});

describe("seats of a rectangular table", () => {
  test.each([
    [{ capacity: 6 }, { top: 3, right: 0, bottom: 3, left: 0 }],
    [{ capacity: 7 }, { top: 4, right: 0, bottom: 3, left: 0 }],
    [
      { capacity: 10, endSeats: true },
      { top: 4, right: 1, bottom: 4, left: 1 },
    ],
    [
      { capacity: 5, seatedSides: "one" as const },
      { top: 5, right: 0, bottom: 0, left: 0 },
    ],
    [
      { capacity: 5, seatedSides: "one" as const, endSeats: true },
      { top: 3, right: 1, bottom: 0, left: 1 },
    ],
    [
      { capacity: 1, endSeats: true },
      { top: 0, right: 1, bottom: 0, left: 0 },
    ],
    [
      { capacity: 2, endSeats: true },
      { top: 0, right: 1, bottom: 0, left: 1 },
    ],
  ])("%j is split as %j", (change, expected) => {
    expect(splitRectangularSeats(rectTable(change))).toEqual(expected);
  });

  test("the seats are numbered clockwise from the top left", () => {
    const seats = seatsOfTable(rectTable({ capacity: 6, endSeats: true }));
    // 2 on top, right end, 2 at the bottom, left end.
    const [topLeft, topRight, rightEnd, bottomRight, bottomLeft, leftEnd] =
      seats;

    expect(topLeft?.x).toBeLessThan(0);
    expect(topLeft?.y).toBeLessThan(0);
    expect(topRight?.x).toBeGreaterThan(0);
    expect(topRight?.y).toBeLessThan(0);
    expect(rightEnd?.x).toBeCloseTo(90 + SEAT_OFFSET_CM);
    expect(rightEnd?.y).toBeCloseTo(0);
    expect(bottomRight?.x).toBeGreaterThan(0);
    expect(bottomRight?.y).toBeGreaterThan(0);
    expect(bottomLeft?.x).toBeLessThan(0);
    expect(leftEnd?.x).toBeCloseTo(-90 - SEAT_OFFSET_CM);
  });

  test("the seats of a side are spread evenly along it", () => {
    const seats = seatsOfTable(rectTable({ capacity: 6 })).slice(0, 3);

    expect(seats.map((seat) => seat.x)).toEqual([-60, 0, 60]);
    for (const seat of seats) {
      expect(seat.y).toBeCloseTo(-40 - SEAT_OFFSET_CM);
    }
  });

  test("a head table has all its seats on one side", () => {
    const seats = seatsOfTable(rectTable({ capacity: 5, seatedSides: "one" }));

    expect(seats.every((seat) => seat.y < 0)).toBe(true);
  });
});

describe("for any table", () => {
  const anyTable: fc.Arbitrary<Table> = fc.oneof(
    fc
      .record({
        capacity: fc.integer({ min: 1, max: 30 }),
        diameter: fc.double({ min: 40, max: 1000, noNaN: true }),
        rotation: fc.double({ min: 0, max: 359, noNaN: true }),
      })
      .map((change) => roundTable(change)),
    fc
      .record({
        capacity: fc.integer({ min: 1, max: 30 }),
        width: fc.double({ min: 40, max: 1000, noNaN: true }),
        depth: fc.double({ min: 40, max: 1000, noNaN: true }),
        rotation: fc.double({ min: 0, max: 359, noNaN: true }),
        seatedSides: fc.constantFrom("both" as const, "one" as const),
        endSeats: fc.boolean(),
      })
      .map((change) => rectTable(change)),
  );

  test("the number of seats equals the capacity, numbered from 0", async () => {
    await fc.assert(
      fc.property(anyTable, (table) => {
        const seats = seatsOfTable(table);

        expect(seats.map((seat) => seat.index)).toEqual(
          Array.from({ length: table.capacity }, (_, index) => index),
        );
      }),
    );
  });

  test("every seat is outside the table top and inside the footprint", async () => {
    await fc.assert(
      fc.property(anyTable, (table) => {
        const footprint = tableFootprint(table);
        for (const seat of seatsOfTable(table)) {
          const chair = {
            kind: "circle" as const,
            center: seat,
            radius: 1,
          };
          expect(footprintsOverlap(footprint, chair)).toBe(true);

          // Outside the table top: farther from the center than its edge,
          // seen in the table's own frame.
          const local = rotatePoint(
            { x: seat.x - table.x, y: seat.y - table.y },
            -table.rotation,
          );
          const outside =
            table.shape === "round"
              ? Math.hypot(local.x, local.y) > table.diameter / 2
              : Math.abs(local.x) > table.width / 2 ||
                Math.abs(local.y) > table.depth / 2;
          expect(outside).toBe(true);
        }
      }),
    );
  });
});

describe("edge per seat", () => {
  test("a round table divides its circumference", () => {
    expect(edgePerSeat(roundTable({ diameter: 150, capacity: 8 }))).toBeCloseTo(
      (Math.PI * 150) / 8,
    );
  });

  test("a rectangular table is as tight as its most crowded side", () => {
    // 4 on top and 3 at the bottom of 180 cm: 45 cm each on top.
    expect(edgePerSeat(rectTable({ capacity: 7 }))).toBeCloseTo(45);
  });

  test("an end seat has the depth of the table", () => {
    expect(
      edgePerSeat(rectTable({ capacity: 2, endSeats: true, depth: 60 })),
    ).toBeCloseTo(60);
  });

  test.each(["metric", "us"] as const)("no %s preset is tight", (units) => {
    for (const preset of TABLE_PRESETS[units]) {
      const table = { ...roundTable(), ...preset.table } as Table;

      expect(edgePerSeat(table), preset.id).toBeGreaterThanOrEqual(
        UNIT_SETTINGS[units].tightSeatingCm - 0.01,
      );
    }
  });
});

describe("overlap", () => {
  test("two round tables far apart do not overlap", () => {
    expect(
      footprintsOverlap(
        tableFootprint(roundTable()),
        tableFootprint(roundTable({ x: 400 })),
      ),
    ).toBe(false);
  });

  test("two round tables whose chairs collide overlap", () => {
    expect(
      footprintsOverlap(
        tableFootprint(roundTable()),
        tableFootprint(roundTable({ x: 200 })),
      ),
    ).toBe(true);
  });

  test("shapes that only touch do not overlap", () => {
    const left = fixtureFootprint(fixture({ x: 0, width: 200 }));
    const right = fixtureFootprint(fixture({ x: 200, width: 200 }));

    expect(footprintsOverlap(left, right)).toBe(false);
  });

  test("a rotated rectangle can reach what the unrotated one misses", () => {
    const other = fixtureFootprint(
      fixture({ x: 0, y: 260, width: 60, depth: 60 }),
    );
    const flat = fixtureFootprint(fixture({ width: 500, depth: 60 }));
    const turned = fixtureFootprint(
      fixture({ width: 500, depth: 60, rotation: 90 }),
    );

    expect(footprintsOverlap(flat, other)).toBe(false);
    expect(footprintsOverlap(turned, other)).toBe(true);
  });

  test("a circle near the corner of a rectangle does not overlap it", () => {
    const rectangle = fixtureFootprint(fixture({ width: 200, depth: 200 }));
    // The circle's bounding box crosses the rectangle, the circle does not.
    const circle = {
      kind: "circle" as const,
      center: { x: 180, y: 180 },
      radius: 100,
    };

    expect(footprintsOverlap(rectangle, circle)).toBe(false);
  });

  test("a circle over the edge of a rectangle overlaps it", () => {
    const rectangle = fixtureFootprint(fixture({ width: 200, depth: 200 }));
    const circle = {
      kind: "circle" as const,
      center: { x: 150, y: 0 },
      radius: 100,
    };

    expect(footprintsOverlap(rectangle, circle)).toBe(true);
  });

  test("a head table has no chairs behind it, so something can stand there", () => {
    const table = rectTable({ capacity: 5, seatedSides: "one", width: 300 });
    const behind = fixtureFootprint(
      fixture({ x: 0, y: 40 + 30, width: 300, depth: 58 }),
    );
    const inFront = fixtureFootprint(
      fixture({ x: 0, y: -40 - 30, width: 300, depth: 58 }),
    );

    expect(footprintsOverlap(tableFootprint(table), behind)).toBe(false);
    expect(footprintsOverlap(tableFootprint(table), inFront)).toBe(true);
  });

  test("overlap does not depend on the order of the two shapes", async () => {
    const shape = fc.oneof(
      fc
        .record({
          x: fc.integer({ min: -300, max: 300 }),
          y: fc.integer({ min: -300, max: 300 }),
          diameter: fc.integer({ min: 40, max: 300 }),
        })
        .map((change) => tableFootprint(roundTable(change))),
      fc
        .record({
          x: fc.integer({ min: -300, max: 300 }),
          y: fc.integer({ min: -300, max: 300 }),
          width: fc.integer({ min: 20, max: 400 }),
          depth: fc.integer({ min: 20, max: 400 }),
          rotation: fc.integer({ min: 0, max: 359 }),
        })
        .map((change) => fixtureFootprint(fixture(change))),
    );

    await fc.assert(
      fc.property(shape, shape, (a, b) => {
        expect(footprintsOverlap(a, b)).toBe(footprintsOverlap(b, a));
      }),
    );
  });
});

describe("the area of a table", () => {
  const hall = area({ id: "hall" });
  const garden = area({ id: "garden", kind: "outdoor", x: 1000, width: 600 });

  test("is the one that contains the center of the table", () => {
    expect(
      areaOfTable([hall, garden], roundTable({ x: 500, y: 400 }))?.id,
    ).toBe("hall");
    expect(
      areaOfTable([hall, garden], roundTable({ x: 1300, y: 400 }))?.id,
    ).toBe("garden");
  });

  test("is none for a table outside every area", () => {
    expect(
      areaOfTable([hall, garden], roundTable({ x: 5000, y: 0 })),
    ).toBeNull();
  });

  test("is the first in the list where areas overlap or touch", () => {
    const table = roundTable({ x: 1000, y: 400 });

    expect(areaOfTable([hall, garden], table)?.id).toBe("hall");
    expect(areaOfTable([garden, hall], table)?.id).toBe("garden");
  });
});

describe("venue warnings", () => {
  const tight = UNIT_SETTINGS.metric.tightSeatingCm;

  test("a tidy venue has none", () => {
    const warnings = venueWarnings(
      {
        areas: [area()],
        tables: [
          roundTable({ id: "a", x: 200, y: 200 }),
          roundTable({ id: "b", x: 600, y: 200 }),
        ],
        fixtures: [fixture({ x: 500, y: 600, width: 300, depth: 200 })],
      },
      tight,
    );

    expect(warnings.overlapping.size).toBe(0);
    expect(warnings.outsideAreas.size).toBe(0);
    expect(warnings.tightSeating.size).toBe(0);
  });

  test("marks both tables of an overlap, and a fixture under a table", () => {
    const warnings = venueWarnings(
      {
        areas: [],
        tables: [
          roundTable({ id: "a" }),
          roundTable({ id: "b", x: 100 }),
          roundTable({ id: "c", x: 2000 }),
          roundTable({ id: "d", x: 4000 }),
        ],
        fixtures: [fixture({ id: "floor", x: 2000 })],
      },
      tight,
    );

    expect([...warnings.overlapping].sort()).toEqual(["a", "b", "c", "floor"]);
  });

  test("two fixtures may overlap each other", () => {
    const warnings = venueWarnings(
      {
        areas: [],
        tables: [],
        fixtures: [fixture({ id: "floor" }), fixture({ id: "stage" })],
      },
      tight,
    );

    expect(warnings.overlapping.size).toBe(0);
  });

  test("marks a table outside every area", () => {
    const warnings = venueWarnings(
      {
        areas: [area()],
        tables: [
          roundTable({ id: "inside", x: 200, y: 200 }),
          roundTable({ id: "outside", x: 3000, y: 200 }),
        ],
        fixtures: [],
      },
      tight,
    );

    expect([...warnings.outsideAreas]).toEqual(["outside"]);
  });

  test("marks no table as outside while the venue has no area", () => {
    const warnings = venueWarnings(
      { areas: [], tables: [roundTable()], fixtures: [] },
      tight,
    );

    expect(warnings.outsideAreas.size).toBe(0);
  });

  test("marks a table with too many seats for its size", () => {
    const warnings = venueWarnings(
      {
        areas: [],
        tables: [
          roundTable({ id: "roomy", capacity: 8 }),
          roundTable({ id: "crowded", capacity: 12, x: 1000 }),
        ],
        fixtures: [],
      },
      tight,
    );

    expect([...warnings.tightSeating]).toEqual(["crowded"]);
  });
});

describe("venueBounds", () => {
  test("is null for an empty venue", () => {
    expect(venueBounds({ areas: [], tables: [], fixtures: [] })).toBeNull();
  });

  test("holds every area, table with its chairs, and fixture", () => {
    const bounds = venueBounds({
      areas: [area({ x: 0, y: 0, width: 1000, depth: 800 })],
      tables: [roundTable({ x: 1200, y: 400, diameter: 150 })],
      fixtures: [fixture({ x: -300, y: 400, width: 200, depth: 100 })],
    });

    expect(bounds?.left).toBeCloseTo(-400);
    expect(bounds?.top).toBeCloseTo(0);
    expect(bounds?.right).toBeCloseTo(1200 + 75 + 54);
    expect(bounds?.bottom).toBeCloseTo(800);
  });
});

describe("snapTo", () => {
  test.each([
    [123, 10, 120],
    [125, 10, 130],
    [-123, 10, -120],
    [7.62, 15.24, 15.24],
    [123.4, 0, 123.4],
  ])("%d snapped to steps of %d is %d", (value, step, expected) => {
    expect(snapTo(value, step)).toBeCloseTo(expected);
  });
});
