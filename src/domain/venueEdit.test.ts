import { describe, expect, test } from "vitest";

import {
  createProject,
  type Project,
  ProjectSchema,
  type Table,
} from "./project.ts";
import { TABLE_LIMITS, TABLE_PRESETS } from "./tablePresets.ts";
import {
  addArea,
  addFixture,
  addTable,
  duplicateItems,
  duplicateOffset,
  kindOfItem,
  moveItems,
  nextLabel,
  normalizeRotation,
  removeItems,
  rotateItems,
  seatedAt,
  updateArea,
  updateFixture,
  updateTable,
} from "./venueEdit.ts";
import { venueWarnings } from "./venueGeometry.ts";

const empty = createProject({ name: "Garden party", units: "metric" });

/** A venue with one area, two tables, one fixture and three seated guests. */
function venue(): Project {
  return {
    ...empty,
    guests: [
      { id: "g1", firstName: "Anna", lastName: "Example" },
      { id: "g2", firstName: "Bruno", lastName: "Sample" },
      { id: "g3", firstName: "Carla", lastName: "Demo" },
    ],
    areas: [
      {
        id: "hall",
        name: "Hall",
        kind: "indoor",
        x: 0,
        y: 0,
        width: 1000,
        depth: 800,
      },
    ],
    tables: [
      {
        id: "t1",
        label: "Table 1",
        capacity: 8,
        x: 200,
        y: 200,
        rotation: 0,
        shape: "round",
        diameter: 150,
      },
      {
        id: "t2",
        label: "Table 2",
        capacity: 6,
        x: 600,
        y: 200,
        rotation: 0,
        shape: "rectangular",
        width: 180,
        depth: 80,
        seatedSides: "both",
        endSeats: false,
      },
    ],
    fixtures: [
      {
        id: "floor",
        label: "Dance floor",
        x: 500,
        y: 600,
        width: 400,
        depth: 300,
        rotation: 0,
      },
    ],
    assignments: [
      { guestId: "g1", tableId: "t1", seatIndex: 0 },
      { guestId: "g2", tableId: "t1", seatIndex: 6 },
      { guestId: "g3", tableId: "t2" },
    ],
  };
}

function apply(project: Project, change: object | null): Project {
  const next = { ...project, ...change };
  expect(ProjectSchema.safeParse(next).success).toBe(true);
  return next;
}

describe("normalizeRotation", () => {
  test.each([
    [0, 0],
    [90, 90],
    [360, 0],
    [375, 15],
    [-15, 345],
    [-720, 0],
  ])("%d degrees is %d", (input, expected) => {
    expect(normalizeRotation(input)).toBe(expected);
  });
});

describe("nextLabel", () => {
  test("starts where it is told, for a name whose first use has no number", () => {
    expect(nextLabel(["Hall"], "Hall", 2)).toBe("Hall 2");
    expect(nextLabel(["Hall", "Hall 2"], "Hall", 2)).toBe("Hall 3");
    expect(nextLabel(["Hall", "hall 3"], "Hall", 2)).toBe("Hall 2");
  });

  test("starts at 1", () => {
    expect(nextLabel([], "Table")).toBe("Table 1");
  });

  test("takes the first free number", () => {
    expect(nextLabel(["Table 1", "Table 2", "Table 4"], "Table")).toBe(
      "Table 3",
    );
  });

  test("ignores case and labels of another form", () => {
    expect(nextLabel(["table 1", "Head table", "Tavolo 2"], "Table")).toBe(
      "Table 2",
    );
  });
});

describe("adding", () => {
  test("an area is added with its size", () => {
    const { change, id } = addArea(empty, {
      name: "Garden",
      kind: "outdoor",
      x: 100,
      y: 50,
      width: 1200,
      depth: 900,
    });

    const project = apply(empty, change);
    expect(project.areas).toEqual([
      {
        id,
        name: "Garden",
        kind: "outdoor",
        x: 100,
        y: 50,
        width: 1200,
        depth: 900,
      },
    ]);
  });

  test("an area cannot be smaller than one meter a side", () => {
    const { change } = addArea(empty, {
      name: "Closet",
      kind: "indoor",
      x: 0,
      y: 0,
      width: 20,
      depth: 5000,
    });

    expect(change.areas?.[0]).toMatchObject({ width: 100, depth: 5000 });
  });

  test.each(["metric", "us"] as const)(
    "every %s preset gives a valid table",
    (units) => {
      let project = empty;
      for (const preset of TABLE_PRESETS[units]) {
        const { change } = addTable(project, {
          label: preset.id,
          shape: preset.table,
          x: 0,
          y: 0,
        });
        project = apply(project, change);
      }

      expect(project.tables).toHaveLength(TABLE_PRESETS[units].length);
      expect(project.tables.every((table) => table.rotation === 0)).toBe(true);
    },
  );

  test("a fixture is added at its center", () => {
    const { change, id } = addFixture(empty, {
      label: "Bar",
      x: 300,
      y: 100,
      width: 300,
      depth: 80,
    });

    expect(apply(empty, change).fixtures).toEqual([
      { id, label: "Bar", x: 300, y: 100, width: 300, depth: 80, rotation: 0 },
    ]);
  });
});

describe("kindOfItem", () => {
  test("tells what an id belongs to", () => {
    const project = venue();

    expect(kindOfItem(project, "hall")).toBe("area");
    expect(kindOfItem(project, "t1")).toBe("table");
    expect(kindOfItem(project, "floor")).toBe("fixture");
    expect(kindOfItem(project, "g1")).toBeNull();
  });
});

describe("updating an area", () => {
  test("changes its kind and size", () => {
    const project = apply(
      venue(),
      updateArea(venue(), "hall", { kind: "covered", width: 1500 }),
    );

    expect(project.areas[0]).toMatchObject({
      kind: "covered",
      width: 1500,
      depth: 800,
    });
  });

  test("keeps the size within the limits", () => {
    const change = updateArea(venue(), "hall", { width: 1, depth: 9_999_999 });

    expect(change?.areas?.[0]).toMatchObject({ width: 100, depth: 20_000 });
  });

  test("returns null for an unknown id", () => {
    expect(updateArea(venue(), "missing", { name: "X" })).toBeNull();
  });
});

describe("updating a fixture", () => {
  test("changes its label, size and rotation", () => {
    const change = updateFixture(venue(), "floor", {
      label: "Stage",
      width: 500,
      rotation: 375,
    });

    expect(apply(venue(), change).fixtures[0]).toMatchObject({
      label: "Stage",
      width: 500,
      rotation: 15,
    });
  });
});

describe("updating a table", () => {
  test("changes the label, the size and the seats", () => {
    const result = updateTable(venue(), "t1", {
      label: "Family",
      diameter: 180,
      capacity: 10,
    });

    expect(result.ok).toBe(true);
    expect(
      apply(venue(), result.ok ? result.change : null).tables[0],
    ).toMatchObject({
      label: "Family",
      diameter: 180,
      capacity: 10,
    });
  });

  test("changes the seating options of a rectangular table", () => {
    const result = updateTable(venue(), "t2", {
      seatedSides: "one",
      endSeats: true,
      width: 300,
    });

    expect(result.ok && result.change.tables?.[1]).toMatchObject({
      seatedSides: "one",
      endSeats: true,
      width: 300,
    });
  });

  test("keeps sizes and seats within the limits", () => {
    const result = updateTable(venue(), "t2", {
      width: 5,
      depth: 99_999,
      capacity: 500,
    });

    expect(result.ok && result.change.tables?.[1]).toMatchObject({
      width: 40,
      depth: 1000,
      capacity: 30,
    });
  });

  test("rounds the seat count to a whole number", () => {
    const result = updateTable(venue(), "t2", { capacity: 7.6 });

    expect(result.ok && result.change.tables?.[1]?.capacity).toBe(8);
  });

  test("keeps the rotation between 0 and 360", () => {
    const result = updateTable(venue(), "t1", { rotation: -30 });

    expect(result.ok && result.change.tables?.[0]?.rotation).toBe(330);
  });

  test("refuses fewer seats than guests at the table", () => {
    expect(updateTable(venue(), "t1", { capacity: 1 })).toEqual({
      ok: false,
      reason: "guests-seated",
      seated: 2,
    });
  });

  test("allows exactly as many seats as guests at the table", () => {
    const result = updateTable(venue(), "t1", { capacity: 2 });

    expect(result.ok).toBe(true);
  });

  test("a guest whose seat disappears stays at the table without a seat", () => {
    const result = updateTable(venue(), "t1", { capacity: 4 });

    const project = apply(venue(), result.ok ? result.change : null);
    expect(project.assignments).toEqual([
      { guestId: "g1", tableId: "t1", seatIndex: 0 },
      { guestId: "g2", tableId: "t1" },
      { guestId: "g3", tableId: "t2" },
    ]);
  });

  test("leaves the guests alone when seats are added", () => {
    const result = updateTable(venue(), "t1", { capacity: 12 });

    expect(result.ok).toBe(true);
    expect(result.ok ? result.change : {}).not.toHaveProperty("assignments");
  });

  test("reports an unknown table", () => {
    expect(updateTable(venue(), "missing", { label: "X" })).toEqual({
      ok: false,
      reason: "not-found",
    });
  });
});

describe("moving", () => {
  test("moves every selected item by the same distance", () => {
    const project = apply(
      venue(),
      moveItems(venue(), ["hall", "t1", "floor"], { x: 50, y: -20 }),
    );

    expect(project.areas[0]).toMatchObject({ x: 50, y: -20 });
    expect(project.tables[0]).toMatchObject({ x: 250, y: 180 });
    expect(project.tables[1]).toMatchObject({ x: 600, y: 200 });
    expect(project.fixtures[0]).toMatchObject({ x: 550, y: 580 });
  });

  test("returns null when nothing would move", () => {
    expect(moveItems(venue(), ["t1"], { x: 0, y: 0 })).toBeNull();
    expect(moveItems(venue(), ["missing"], { x: 5, y: 5 })).toBeNull();
  });

  test("keeps the guests at a moved table", () => {
    const change = moveItems(venue(), ["t1"], { x: 100, y: 0 });

    expect(change).not.toHaveProperty("assignments");
  });
});

describe("rotating", () => {
  test("turns tables and fixtures around their own center", () => {
    const project = apply(venue(), rotateItems(venue(), ["t1", "floor"], 15));

    expect(project.tables[0]).toMatchObject({ rotation: 15, x: 200, y: 200 });
    expect(project.fixtures[0]).toMatchObject({ rotation: 15 });
  });

  test("wraps past a full turn", () => {
    let project = venue();
    for (let step = 0; step < 25; step += 1) {
      project = apply(project, rotateItems(project, ["t1"], 15));
    }

    expect(project.tables[0]?.rotation).toBe(15);
  });

  test("never rotates an area", () => {
    expect(rotateItems(venue(), ["hall"], 15)).toBeNull();
  });
});

describe("duplicating", () => {
  test("copies the items next to the originals", () => {
    const result = duplicateItems(
      venue(),
      ["t1", "floor", "hall"],
      { x: 50, y: 50 },
      "Table",
    );

    const project = apply(venue(), result?.change ?? null);
    expect(result?.ids).toHaveLength(3);
    expect(project.tables).toHaveLength(3);
    expect(project.fixtures).toHaveLength(2);
    expect(project.areas).toHaveLength(2);
    expect(project.tables[2]).toMatchObject({
      x: 250,
      y: 250,
      capacity: 8,
      diameter: 150,
    });
  });

  test("gives a copied table the next free label", () => {
    const result = duplicateItems(
      venue(),
      ["t1", "t2"],
      { x: 50, y: 50 },
      "Table",
    );

    expect(result?.change.tables?.slice(2).map((table) => table.label)).toEqual(
      ["Table 3", "Table 4"],
    );
  });

  test("gives every copy a new id and no guests", () => {
    const result = duplicateItems(venue(), ["t1"], { x: 50, y: 50 }, "Table");

    const project = apply(venue(), result?.change ?? null);
    const copyId = result?.ids[0] ?? "";
    expect(copyId).not.toBe("t1");
    expect(seatedAt(project, [copyId])).toBe(0);
    expect(seatedAt(project, ["t1"])).toBe(2);
  });

  test("returns null for an empty selection", () => {
    expect(duplicateItems(venue(), [], { x: 50, y: 50 }, "Table")).toBeNull();
  });
});

describe("removing", () => {
  test("removes the selected items of every kind", () => {
    const project = apply(
      venue(),
      removeItems(venue(), ["hall", "t2", "floor"]),
    );

    expect(project.areas).toEqual([]);
    expect(project.fixtures).toEqual([]);
    expect(project.tables.map((table) => table.id)).toEqual(["t1"]);
  });

  test("unseats the guests of a removed table and keeps them in the list", () => {
    const project = apply(venue(), removeItems(venue(), ["t1"]));

    expect(project.guests).toHaveLength(3);
    expect(project.assignments).toEqual([{ guestId: "g3", tableId: "t2" }]);
  });

  test("returns null when no id belongs to an item", () => {
    expect(removeItems(venue(), ["missing"])).toBeNull();
  });
});

describe("seatedAt", () => {
  test("counts the guests at the given tables", () => {
    expect(seatedAt(venue(), ["t1"])).toBe(2);
    expect(seatedAt(venue(), ["t1", "t2"])).toBe(3);
    expect(seatedAt(venue(), ["floor"])).toBe(0);
  });
});

describe("where a copy goes", () => {
  const round = (id: string, x: number, y: number): Table => ({
    id,
    label: id,
    capacity: 8,
    x,
    y,
    rotation: 0,
    shape: "round",
    diameter: 150,
  });

  /** Copies the items by the offset the function gives and reports overlaps. */
  function copied(project: Project, ids: string[]) {
    const offset = duplicateOffset(project, ids, 20, 10);
    const result = duplicateItems(project, ids, offset, "Table");
    const after = { ...project, ...result?.change };
    return { offset, overlapping: venueWarnings(after, 50).overlapping.size };
  }

  test("beside the original, on the grid, without touching it", () => {
    const project = { ...empty, tables: [round("a", 300, 300)] };

    const { offset, overlapping } = copied(project, ["a"]);

    expect(offset.y).toBe(0);
    expect(offset.x).toBeGreaterThan(150);
    expect(offset.x % 10).toBe(0);
    expect(overlapping).toBe(0);
  });

  test("past a neighbor that stands in the way", () => {
    const project = {
      ...empty,
      tables: [round("a", 300, 300), round("b", 600, 300)],
    };

    const { offset, overlapping } = copied(project, ["a"]);

    expect(offset.y).toBe(0);
    expect(overlapping).toBe(0);
    // Farther than one place to the right, where the neighbor is.
    expect(300 + offset.x).toBeGreaterThan(600);
  });

  test("below, when the row to the right is full", () => {
    const row = Array.from({ length: 10 }, (_, index) =>
      round(`t${index}`, 300 + index * 280, 300),
    );
    const project = { ...empty, tables: row };

    const { offset, overlapping } = copied(project, ["t0"]);

    expect(offset.x).toBe(0);
    expect(offset.y).toBeGreaterThan(150);
    expect(overlapping).toBe(0);
  });

  test("a whole group keeps its arrangement and lands clear of itself", () => {
    const group = Array.from({ length: 12 }, (_, index) =>
      round(
        `t${index}`,
        300 + (index % 4) * 300,
        300 + Math.floor(index / 4) * 300,
      ),
    );
    const project = { ...empty, tables: group };

    const { overlapping } = copied(
      project,
      group.map((table) => table.id),
    );

    expect(overlapping).toBe(0);
  });

  test("inside the area, when the original stands in one", () => {
    const hall = {
      id: "hall",
      name: "Hall",
      kind: "indoor" as const,
      x: 0,
      y: 0,
      width: 1000,
      depth: 800,
    };
    // Two tables side by side at the right wall: no room to their right.
    const project = {
      ...empty,
      areas: [hall],
      tables: [round("a", 560, 300), round("b", 860, 300)],
    };

    const { offset, overlapping } = copied(project, ["b"]);

    expect(overlapping).toBe(0);
    expect(860 + offset.x).toBeLessThan(1000);
    expect(300 + offset.y).toBeLessThan(800);
    expect(300 + offset.y).toBeGreaterThan(0);
  });

  test("an area goes to the right of itself", () => {
    const project = {
      ...empty,
      areas: [
        {
          id: "hall",
          name: "Hall",
          kind: "indoor" as const,
          x: 0,
          y: 0,
          width: 1000,
          depth: 800,
        },
      ],
    };

    expect(duplicateOffset(project, ["hall"], 20, 10)).toEqual({
      x: 1020,
      y: 0,
    });
  });

  test("nothing selected moves nothing", () => {
    expect(duplicateOffset(empty, [], 20, 10)).toEqual({ x: 0, y: 0 });
    expect(duplicateOffset(empty, ["missing"], 20, 10)).toEqual({ x: 0, y: 0 });
  });
});

describe("a position far from the venue", () => {
  const KILOMETER = 100_000;

  test.each([
    ["an area", "hall", updateArea, "areas"],
    ["a fixture", "floor", updateFixture, "fixtures"],
  ] as const)("%s stays within a kilometer", (_label, id, update, list) => {
    const project = venue();

    const far = apply(project, update(project, id, { x: 9_999_900, y: -5e9 }));

    expect(far[list][0]).toMatchObject({ x: KILOMETER, y: -KILOMETER });
  });

  test("a table stays within a kilometer", () => {
    const project = venue();
    const result = updateTable(project, "t1", { x: 9_999_900, y: -5e9 });

    expect(result.ok && result.change.tables?.[0]).toMatchObject({
      x: KILOMETER,
      y: -KILOMETER,
    });
  });

  test("a move stops at the kilometer", () => {
    const project = venue();
    const moved = apply(
      project,
      moveItems(project, ["t1", "floor"], { x: 1e9, y: 0 }),
    );

    expect(moved.tables[0]?.x).toBe(KILOMETER);
    expect(moved.fixtures[0]?.x).toBe(KILOMETER);
    expect(moved.tables[1]).toEqual(project.tables[1]);
  });

  test("a position inside the kilometer is kept as typed", () => {
    const project = venue();
    const result = updateTable(project, "t1", { x: -1234.5, y: 99_999 });

    expect(result.ok && result.change.tables?.[0]).toMatchObject({
      x: -1234.5,
      y: 99_999,
    });
  });
});

describe("a table with more seats than the application allows", () => {
  /** A table as a file from elsewhere may hold it: 48 seats. */
  function wide(): Project {
    const project = venue();
    return {
      ...project,
      tables: project.tables.map((table) =>
        table.id === "t1" ? { ...table, capacity: 48 } : table,
      ),
    };
  }

  test("keeps its seats when its label changes", () => {
    const result = updateTable(wide(), "t1", { label: "Long table" });

    expect(result.ok && result.change.tables?.[0]).toMatchObject({
      label: "Long table",
      capacity: 48,
    });
  });

  test("keeps its seats when it is moved", () => {
    const result = updateTable(wide(), "t1", { x: 10 });

    expect(result.ok && result.change.tables?.[0]?.capacity).toBe(48);
  });

  test("gets the limit of the application when its seat count is set", () => {
    const result = updateTable(wide(), "t1", { capacity: 40 });

    expect(result.ok && result.change.tables?.[0]?.capacity).toBe(
      TABLE_LIMITS.maxCapacity,
    );
  });
});
