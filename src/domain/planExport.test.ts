import * as fc from "fast-check";
import { describe, expect, test } from "vitest";

import { importGuests, previewGuestImport } from "./guestImport.ts";
import { cleanName, guestKey } from "./guests.ts";
import {
  exportChecklist,
  exportFileName,
  guestListRows,
  guestPlaces,
  isPlanComplete,
  layoutBounds,
  layoutOrientation,
  placeCards,
  seatingChart,
  seatingCsv,
  tableCards,
  tablesByArea,
  cateringSheet,
} from "./planExport.ts";
import { createProject, type Project, type Table } from "./project.ts";
import { trickyName } from "./testing/arbitraries.ts";
import { venueBounds } from "./venueGeometry.ts";

function round(id: string, capacity: number, x: number, y: number): Table {
  return {
    id,
    label: id,
    capacity,
    x,
    y,
    rotation: 0,
    shape: "round",
    diameter: 150,
  };
}

/**
 * Five guests, a hall with a table for four and a garden with a table for
 * two, and a third table that stands outside both areas.
 */
function party(): Project {
  return {
    ...createProject({ name: "Garden party", units: "metric" }),
    guests: [
      { id: "zoe", firstName: "Zoë", lastName: "Álvarez" },
      { id: "bruno", firstName: "Bruno", lastName: "Sample" },
      { id: "anna", firstName: "Anna", lastName: "Sample" },
      { id: "cher", firstName: "Cher", lastName: "" },
      { id: "dario", firstName: "Dario", lastName: "Example" },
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
      {
        id: "garden",
        name: "Garden",
        kind: "outdoor",
        x: 1000,
        y: 0,
        width: 1000,
        depth: 800,
      },
    ],
    tables: [
      round("Table 1", 4, 300, 300),
      round("Table 2", 2, 1500, 300),
      round("Table 3", 2, 5000, 5000),
    ],
    assignments: [
      { guestId: "anna", tableId: "Table 1", seatIndex: 2 },
      { guestId: "zoe", tableId: "Table 1" },
      { guestId: "cher", tableId: "Table 2", seatIndex: 0 },
      { guestId: "dario", tableId: "Table 3", seatIndex: 1 },
    ],
  };
}

describe("the place of every guest", () => {
  test("names the table, its area and the seat counted from 1", () => {
    const places = guestPlaces(party()).map((place) => [
      place.guest.id,
      place.area?.name ?? null,
      place.table?.label ?? null,
      place.seatNumber,
    ]);

    expect(places).toEqual([
      ["zoe", "Hall", "Table 1", null],
      ["bruno", null, null, null],
      ["anna", "Hall", "Table 1", 3],
      ["cher", "Garden", "Table 2", 1],
      ["dario", null, "Table 3", 2],
    ]);
  });

  test("an assignment to a table that no longer exists counts as unseated", () => {
    const project = party();
    project.assignments = [{ guestId: "anna", tableId: "gone", seatIndex: 0 }];

    expect(guestPlaces(project)[2]).toMatchObject({
      table: null,
      area: null,
      seatNumber: null,
    });
  });
});

describe("the printed guest list", () => {
  test("is sorted by last name, then first name, with the unseated last", () => {
    const names = guestListRows(party(), "en").map((row) => row.guest.id);

    // Álvarez, Cher (sorted by the only name), Example, Sample, then Bruno
    // Sample, who has no table.
    expect(names).toEqual(["zoe", "cher", "dario", "anna", "bruno"]);
  });

  test("ignores accents and case when sorting", () => {
    const project = {
      ...createProject({ name: "X", units: "metric" as const }),
      guests: [
        { id: "1", firstName: "A", lastName: "zeta" },
        { id: "2", firstName: "A", lastName: "Élan" },
        { id: "3", firstName: "A", lastName: "eco" },
      ],
    };

    expect(guestListRows(project, "en").map((row) => row.guest.id)).toEqual([
      "3",
      "2",
      "1",
    ]);
  });
});

describe("the tables by area", () => {
  test("groups the tables in the order of the areas, with the others last", () => {
    const blocks = tablesByArea(party()).map((block) => [
      block.area?.name ?? null,
      block.tables.map((each) => each.table.label),
    ]);

    expect(blocks).toEqual([
      ["Hall", ["Table 1"]],
      ["Garden", ["Table 2"]],
      [null, ["Table 3"]],
    ]);
  });

  test("lists every seat in order, and the guests without a seat apart", () => {
    const [hall] = tablesByArea(party());
    const [table] = hall?.tables ?? [];

    expect(table?.seats.map((guest) => guest?.id ?? null)).toEqual([
      null,
      null,
      "anna",
      null,
    ]);
    expect(table?.withoutSeat.map((guest) => guest.id)).toEqual(["zoe"]);
  });

  test("leaves out an area that has no table", () => {
    const project = party();
    project.tables = project.tables.slice(0, 1);

    expect(tablesByArea(project).map((block) => block.area?.name)).toEqual([
      "Hall",
    ]);
  });
});

describe("the place cards", () => {
  test("follow the tables and their seats, with the guests without a table last", () => {
    const cards = placeCards(party()).map((card) => [
      card.guest.id,
      card.table?.label ?? null,
      card.seatNumber,
    ]);

    expect(cards).toEqual([
      // Table 1: its seated guest, then the one without a seat.
      ["anna", "Table 1", 3],
      ["zoe", "Table 1", null],
      ["cher", "Table 2", 1],
      ["dario", "Table 3", 2],
      ["bruno", null, null],
    ]);
  });

  test("hold every guest exactly once", () => {
    const ids = placeCards(party()).map((card) => card.guest.id);

    expect([...ids].sort()).toEqual(["anna", "bruno", "cher", "dario", "zoe"]);
  });
});

describe("the table cards", () => {
  test("follow the areas, with the tables outside every area last", () => {
    const project = party();
    // The garden is listed before the hall.
    project.areas.reverse();

    expect(tableCards(project).map((table) => table.label)).toEqual([
      "Table 2",
      "Table 1",
      "Table 3",
    ]);
  });

  test("include a table without guests", () => {
    const project = party();
    project.assignments = [];

    expect(tableCards(project)).toHaveLength(3);
  });

  test("leave out a table without a label, whose card would be blank", () => {
    const project = party();
    project.tables = project.tables.map((table, index) =>
      index === 1 ? { ...table, label: "  " } : table,
    );

    expect(tableCards(project).map((table) => table.label)).toEqual([
      "Table 1",
      "Table 3",
    ]);
  });
});

describe("the seating chart", () => {
  test("lists each table with its guests by last name", () => {
    const chart = seatingChart(party()).map((entry) => [
      entry.table.label,
      entry.guests.map((guest) => guest.id),
    ]);

    expect(chart).toEqual([
      // Zoë Álvarez has no seat and Anna Sample has seat 3: the alphabet
      // decides, not the seat.
      ["Table 1", ["zoe", "anna"]],
      ["Table 2", ["cher"]],
      ["Table 3", ["dario"]],
    ]);
  });

  test("leaves out a table without guests and a guest without a table", () => {
    const project = party();
    project.assignments = project.assignments.filter(
      (assignment) => assignment.tableId !== "Table 2",
    );

    const chart = seatingChart(project);

    expect(chart.map((entry) => entry.table.label)).toEqual([
      "Table 1",
      "Table 3",
    ]);
    expect(
      chart.flatMap((entry) => entry.guests.map((guest) => guest.id)),
    ).toEqual(["zoe", "anna", "dario"]);
  });

  test("sorts in the alphabet of the language", () => {
    const project: Project = {
      ...party(),
      guests: [
        { id: "z", firstName: "Zed", lastName: "Zimmer" },
        { id: "a-ring", firstName: "Åsa", lastName: "Åberg" },
        { id: "a", firstName: "Ada", lastName: "Abel" },
      ],
      assignments: ["z", "a-ring", "a"].map((guestId) => ({
        guestId,
        tableId: "Table 1",
      })),
    };
    const order = (language: string) =>
      seatingChart(project, language)[0]?.guests.map((guest) => guest.id);

    // Swedish puts "Å" after "Z". English reads it as an "A".
    expect(order("sv")).toEqual(["a", "z", "a-ring"]);
    expect(order("en")).toEqual(["a", "a-ring", "z"]);
  });

  test("is empty when no guest has a table", () => {
    const project = party();
    project.assignments = [];

    expect(seatingChart(project)).toEqual([]);
  });

  test("holds every guest with a table exactly once, for any plan", async () => {
    await fc.assert(
      fc.property(
        fc.array(fc.tuple(trickyName, trickyName, fc.nat(3)), {
          maxLength: 30,
        }),
        (people) => {
          const project: Project = {
            ...party(),
            guests: people.map(([firstName, lastName], index) => ({
              id: `g${index}`,
              firstName: firstName || "x",
              lastName,
            })),
            tables: [
              round("Table 1", 30, 300, 300),
              round("Table 2", 30, 1500, 300),
              round("Table 3", 30, 5000, 5000),
            ],
            // Table 0 means no table.
            assignments: people.flatMap(([, , table], index) =>
              table === 0
                ? []
                : [{ guestId: `g${index}`, tableId: `Table ${table}` }],
            ),
          };
          const ids = seatingChart(project).flatMap((entry) =>
            entry.guests.map((guest) => guest.id),
          );

          expect([...ids].sort()).toEqual(
            project.assignments.map((each) => each.guestId).sort(),
          );
          expect(
            seatingChart(project).every((entry) => entry.guests.length > 0),
          ).toBe(true);
        },
      ),
    );
  });
});

describe("the seating CSV", () => {
  test("has one row per guest in the order of the guest list", () => {
    expect(seatingCsv(party())).toBe(
      [
        "\uFEFFfirst_name,last_name,group,meal,child,reduced_mobility,notes,reply,area,table,seat",
        "Zoë,Álvarez,,,,,,,Hall,Table 1,",
        "Bruno,Sample,,,,,,,,,",
        "Anna,Sample,,,,,,,Hall,Table 1,3",
        "Cher,,,,,,,,Garden,Table 2,1",
        "Dario,Example,,,,,,,,Table 3,2",
        "",
      ].join("\r\n"),
    );
  });

  test("names the group of each guest who is in one", () => {
    const project = {
      ...createProject({ name: "X", units: "metric" as const }),
      groups: [{ id: "family", name: "Family, close", color: "teal" as const }],
      guests: [
        { id: "1", firstName: "Anna", lastName: "Sample", groupId: "family" },
        { id: "2", firstName: "Bruno", lastName: "Sample" },
      ],
    };

    expect(seatingCsv(project)).toContain(
      'Anna,Sample,"Family, close",,,,,,,,\r\nBruno,Sample,,,,,,,,,\r\n',
    );
  });

  test("holds the meal, the marks and the notes of each guest", () => {
    const project = {
      ...createProject({ name: "X", units: "metric" as const }),
      guests: [
        {
          id: "1",
          firstName: "Anna",
          lastName: "Sample",
          meal: "No gluten",
          child: true,
          reducedMobility: true,
          notes: "Arrives late, after the ceremony",
        },
        { id: "2", firstName: "Bruno", lastName: "Sample", child: false },
      ],
    };

    expect(seatingCsv(project)).toContain(
      'Anna,Sample,,No gluten,yes,yes,"Arrives late, after the ceremony",,,,\r\nBruno,Sample,,,,,,,,,\r\n',
    );
  });

  test("quotes commas and quotes", () => {
    const project = {
      ...createProject({ name: "X", units: "metric" as const }),
      guests: [
        { id: "1", firstName: 'Maria "Mimi"', lastName: "De Luca, Jr." },
      ],
    };

    expect(seatingCsv(project)).toContain(
      '"Maria ""Mimi""","De Luca, Jr.",,,,,,,,,\r\n',
    );
  });

  test("a cell that looks like a formula is marked as text", () => {
    const project = {
      ...createProject({ name: "X", units: "metric" as const }),
      guests: [{ id: "1", firstName: "=SUM(A1)", lastName: "@home" }],
    };

    expect(seatingCsv(project)).toContain(`"'=SUM(A1)","'@home",,,,,,,,,\r\n`);
  });

  test("a project without guests gives the header only", () => {
    expect(seatingCsv(createProject({ name: "X", units: "metric" }))).toBe(
      "\uFEFFfirst_name,last_name,group,meal,child,reduced_mobility,notes,reply,area,table,seat\r\n",
    );
  });

  test("imports again as the same guests, with their groups and details", async () => {
    // Names and texts as the application stores them: cleaned. The import
    // skips duplicates, so the names are unique here. Some start like a
    // formula, which the export marks as text and the import reads back.
    const text = fc.oneof(
      trickyName,
      fc.constantFrom(
        "=SUM(A1)",
        "+1 pending",
        "- no nuts",
        "@work",
        // An apostrophe of the text itself, before such a sign.
        "'-x",
        "''=y",
      ),
    );
    const name = text.map(cleanName);
    const guest = fc
      .record({
        firstName: name,
        lastName: name,
        group: name,
        meal: name,
        child: fc.boolean(),
        reducedMobility: fc.boolean(),
        notes: name,
        reply: fc.constantFrom("" as const, "yes" as const, "no" as const),
      })
      .filter((each) => each.firstName !== "" || each.lastName !== "");

    await fc.assert(
      fc.property(
        fc.uniqueArray(guest, {
          minLength: 1,
          maxLength: 30,
          selector: guestKey,
        }),
        (guests) => {
          const empty = createProject({ name: "X", units: "metric" });
          const rows = guests.map((each, index) => ({
            row: index + 1,
            ...each,
          }));
          const project = { ...empty, ...importGuests(empty, rows).change };

          const result = previewGuestImport(seatingCsv(project), []);

          expect(result.ok).toBe(true);
          if (result.ok) {
            expect(result.preview.rejected).toEqual([]);
            expect(result.preview.duplicates).toEqual([]);
            const again = {
              ...empty,
              ...importGuests(empty, result.preview.rows).change,
            };
            // The same guests in the same groups, apart from the ids.
            const described = (plan: Project) =>
              plan.guests.map((each) => {
                const rest: Partial<typeof each> = { ...each };
                delete rest.id;
                delete rest.groupId;
                return {
                  ...rest,
                  group:
                    plan.groups.find((group) => group.id === each.groupId)
                      ?.name ?? null,
                };
              });
            expect(described(again)).toEqual(described(project));
            expect(again.groups.map((group) => group.name)).toEqual(
              project.groups.map((group) => group.name),
            );
          }
        },
      ),
    );
  });
});

describe("the checklist", () => {
  test("counts what is still unfinished", () => {
    expect(exportChecklist(party(), 50)).toEqual({
      guests: 5,
      notComing: 0,
      tables: 3,
      withoutReply: 0,
      unseated: 1,
      withoutSeat: 1,
      missingSeats: 0,
      outsideAreas: 1,
      overlapping: 0,
      tightSeating: 0,
      brokenRules: 0,
    });
  });

  test("counts the seating rules that the plan breaks", () => {
    const project: Project = {
      ...party(),
      rules: [
        // Anna and Zoë share Table 1.
        { id: "1", kind: "apart", guestIds: ["anna", "zoe"] },
        { id: "2", kind: "together", guestIds: ["anna", "zoe"] },
        // Bruno has no table, so nothing can be said yet.
        { id: "3", kind: "together", guestIds: ["anna", "bruno"] },
      ],
    };

    expect(exportChecklist(project, 50).brokenRules).toBe(1);
  });

  test("counts the seats that are missing", () => {
    const project = party();
    project.tables = project.tables.slice(1, 2);
    project.assignments = [];

    expect(exportChecklist(project, 50).missingSeats).toBe(3);
  });

  test("a plan is complete when every guest has a seat and nothing is marked", () => {
    const project = party();
    project.tables = project.tables.slice(0, 2);
    project.guests = project.guests.slice(0, 2);
    project.assignments = [
      { guestId: "zoe", tableId: "Table 1", seatIndex: 0 },
      { guestId: "bruno", tableId: "Table 1", seatIndex: 1 },
    ];

    expect(isPlanComplete(exportChecklist(project, 50))).toBe(true);
    expect(isPlanComplete(exportChecklist(party(), 50))).toBe(false);
    // A broken rule is something left to look at.
    const feud: Project = {
      ...project,
      rules: [{ id: "1", kind: "apart", guestIds: ["zoe", "bruno"] }],
    };
    expect(isPlanComplete(exportChecklist(feud, 50))).toBe(false);
    expect(
      isPlanComplete(
        exportChecklist(createProject({ name: "X", units: "metric" }), 50),
      ),
    ).toBe(false);
  });
});

describe("the bounds of an exported layout", () => {
  test("add a margin around the venue", () => {
    const project = { ...party(), assignments: [] };
    const venue = venueBounds(project);

    expect(layoutBounds(project)).toEqual({
      left: (venue?.left ?? 0) - 50,
      top: (venue?.top ?? 0) - 50,
      right: (venue?.right ?? 0) + 50,
      bottom: (venue?.bottom ?? 0) + 50,
    });
  });

  test("keep room for the names beside an occupied table at the edge", () => {
    const empty = { ...party(), assignments: [] };
    const seated = party();

    // Table 3 stands at the far corner and has a guest.
    expect(layoutBounds(seated)?.right).toBeGreaterThan(
      layoutBounds(empty)?.right ?? 0,
    );
  });

  test("are null for an empty venue", () => {
    expect(
      layoutBounds(createProject({ name: "X", units: "metric" })),
    ).toBeNull();
  });

  test("a wide venue is landscape and a deep one is portrait", () => {
    expect(
      layoutOrientation({ left: 0, top: 0, right: 2000, bottom: 800 }),
    ).toBe("landscape");
    expect(
      layoutOrientation({ left: 0, top: 0, right: 800, bottom: 2000 }),
    ).toBe("portrait");
  });
});

describe("file names", () => {
  test.each([
    ["layoutImage", "citta-alta-layout.png"],
    ["layoutSvg", "citta-alta-layout.svg"],
    ["layoutPdf", "citta-alta-layout.pdf"],
    ["guestsPdf", "citta-alta-guests.pdf"],
    ["tablesPdf", "citta-alta-tables.pdf"],
    ["placeCardsPdf", "citta-alta-place-cards.pdf"],
    ["tableCardsPdf", "citta-alta-table-cards.pdf"],
    ["seatingChartPdf", "citta-alta-seating-chart.pdf"],
    ["cateringPdf", "citta-alta-catering.pdf"],
    ["seatingCsv", "citta-alta-seating.csv"],
  ] as const)("%s is named %s", (file, expected) => {
    expect(exportFileName("Città Alta", file)).toBe(expected);
  });
});

describe("the catering sheet", () => {
  /** The party, with meals and marks on some guests. */
  function fed(): Project {
    const project = party();
    const details: Record<string, Partial<Project["guests"][number]>> = {
      zoe: { meal: "Vegetarian", child: true },
      anna: { meal: "vegetarian", notes: "Arrives late" },
      cher: { meal: "Fish", reducedMobility: true },
      bruno: { meal: "Fish" },
    };
    return {
      ...project,
      guests: project.guests.map((guest) => ({
        ...guest,
        ...details[guest.id],
      })),
    };
  }

  test("counts the meals and the marks of the whole plan", () => {
    const sheet = cateringSheet(fed());

    expect(sheet).toMatchObject({
      guests: 5,
      meals: [
        { meal: "Fish", count: 2 },
        { meal: "Vegetarian", count: 2 },
      ],
      withoutMeal: 1,
      children: 1,
      reducedMobility: 1,
    });
  });

  test("lists each table that has guests, with its own counts", () => {
    const sheet = cateringSheet(fed());

    expect(
      sheet.tables.map((entry) => [
        entry.table.label,
        entry.area?.name ?? null,
        entry.guests.map((place) => place.guest.id),
        entry.meals,
        entry.children,
        entry.reducedMobility,
      ]),
    ).toEqual([
      [
        "Table 1",
        "Hall",
        ["anna", "zoe"],
        [{ meal: "Vegetarian", count: 2 }],
        1,
        0,
      ],
      ["Table 2", "Garden", ["cher"], [{ meal: "Fish", count: 1 }], 0, 1],
      ["Table 3", null, ["dario"], [], 0, 0],
    ]);
  });

  test("gives the seat of each guest, and none for a guest without one", () => {
    const [first] = cateringSheet(fed()).tables;

    expect(first?.guests.map((place) => place.seatNumber)).toEqual([3, null]);
  });

  test("writes a meal one way, however the guests spell it", () => {
    const [first] = cateringSheet(fed()).tables;

    // Anna has "vegetarian". Zoë comes first in the guest list.
    expect(first?.guests.map((place) => place.meal)).toEqual([
      "Vegetarian",
      "Vegetarian",
    ]);
    expect(cateringSheet(fed()).tables[2]?.guests[0]?.meal).toBe("");
  });

  test("lists the guests without a table last, and counts their meals", () => {
    const sheet = cateringSheet(fed());

    expect(sheet.unseated.map((place) => place.guest.id)).toEqual(["bruno"]);
    expect(sheet.meals.find((entry) => entry.meal === "Fish")?.count).toBe(2);
  });

  test("is empty for a project without guests", () => {
    expect(
      cateringSheet(createProject({ name: "X", units: "metric" })),
    ).toEqual({
      guests: 0,
      meals: [],
      withoutMeal: 0,
      children: 0,
      reducedMobility: 0,
      tables: [],
      unseated: [],
    });
  });
});

describe("a guest who is not coming", () => {
  /** The party, where Anna, who had seat 3 of Table 1, said no. */
  function withoutAnna(): Project {
    const project = party();
    return {
      ...project,
      guests: project.guests.map((guest) =>
        guest.id === "anna"
          ? { ...guest, reply: "no" as const, meal: "Fish" }
          : guest.id === "zoe"
            ? { ...guest, reply: "yes" as const, meal: "Fish" }
            : guest,
      ),
      assignments: project.assignments.filter(
        (assignment) => assignment.guestId !== "anna",
      ),
    };
  }
  const ids = (places: { guest: { id: string } }[]) =>
    places.map((place) => place.guest.id);

  test("is in the list of places, without a place", () => {
    const place = guestPlaces(withoutAnna()).find(
      (each) => each.guest.id === "anna",
    );

    expect(place).toMatchObject({ table: null, area: null, seatNumber: null });
  });

  test("is not on the printed guest list", () => {
    expect(ids(guestListRows(withoutAnna(), "en"))).toEqual([
      "zoe",
      "cher",
      "dario",
      "bruno",
    ]);
  });

  test("gets no place card", () => {
    expect(ids(placeCards(withoutAnna()))).toEqual([
      "zoe",
      "cher",
      "dario",
      "bruno",
    ]);
  });

  test("is not cooked for", () => {
    const sheet = cateringSheet(withoutAnna());

    expect(sheet.guests).toBe(4);
    expect(sheet.meals).toEqual([{ meal: "Fish", count: 1 }]);
    expect(sheet.withoutMeal).toBe(3);
    expect(ids(sheet.unseated)).toEqual(["bruno"]);
    expect(sheet.tables.flatMap((table) => ids(table.guests))).toEqual([
      "zoe",
      "cher",
      "dario",
    ]);
  });

  test("is not on the seating chart", () => {
    expect(
      seatingChart(withoutAnna()).flatMap((entry) =>
        entry.guests.map((guest) => guest.id),
      ),
    ).toEqual(["zoe", "cher", "dario"]);
  });

  test("has a row in the spreadsheet, with the reply and no place", () => {
    expect(seatingCsv(withoutAnna()).split("\r\n")).toEqual([
      "\uFEFFfirst_name,last_name,group,meal,child,reduced_mobility,notes,reply,area,table,seat",
      "Zoë,Álvarez,,Fish,,,,yes,Hall,Table 1,",
      "Bruno,Sample,,,,,,,,,",
      "Anna,Sample,,Fish,,,,no,,,",
      "Cher,,,,,,,,Garden,Table 2,1",
      "Dario,Example,,,,,,,,Table 3,2",
      "",
    ]);
  });

  test("comes back from the spreadsheet with the same reply", () => {
    const result = previewGuestImport(seatingCsv(withoutAnna()), []);

    expect(result.ok && result.preview.rows.map((row) => row.reply)).toEqual([
      "yes",
      "",
      "no",
      "",
      "",
    ]);
  });

  test("is not counted by the checklist, which counts the open replies", () => {
    expect(exportChecklist(withoutAnna(), 50)).toMatchObject({
      guests: 4,
      // Bruno, Cher and Dario have not replied.
      withoutReply: 3,
      unseated: 1,
      withoutSeat: 1,
      missingSeats: 0,
    });
  });

  test("needs no seat: a plan is short of seats for the others only", () => {
    const project = withoutAnna();
    project.tables = project.tables.slice(0, 1);
    project.assignments = [];

    // Four seats for four guests who may come.
    expect(exportChecklist(project, 50).missingSeats).toBe(0);
    project.guests = party().guests;
    expect(exportChecklist(project, 50).missingSeats).toBe(1);
  });
});

describe("a plan where every guest said no", () => {
  test("has nobody to seat, and says how many are not coming", () => {
    const project = party();
    project.guests = project.guests.map((guest) => ({ ...guest, reply: "no" }));
    project.assignments = [];

    const checklist = exportChecklist(project, 50);

    expect(checklist).toMatchObject({
      guests: 0,
      notComing: 5,
      withoutReply: 0,
      unseated: 0,
      missingSeats: 0,
    });
    expect(isPlanComplete(checklist)).toBe(false);
    expect(guestListRows(project)).toEqual([]);
    expect(placeCards(project)).toEqual([]);
    expect(cateringSheet(project).guests).toBe(0);
  });
});

describe("open replies on the checklist", () => {
  test("are not counted in a plan that notes no reply at all", () => {
    expect(exportChecklist(party(), 50).withoutReply).toBe(0);
  });

  test("keep a plan from being complete until everyone has replied", () => {
    const seated: Project = {
      ...party(),
      guests: [
        { id: "zoe", firstName: "Zoë", lastName: "Álvarez", reply: "yes" },
        { id: "anna", firstName: "Anna", lastName: "Sample" },
      ],
      tables: [round("Table 1", 4, 300, 300)],
      assignments: [
        { guestId: "zoe", tableId: "Table 1", seatIndex: 0 },
        { guestId: "anna", tableId: "Table 1", seatIndex: 2 },
      ],
    };

    expect(exportChecklist(seated, 50).withoutReply).toBe(1);
    expect(isPlanComplete(exportChecklist(seated, 50))).toBe(false);

    seated.guests = seated.guests.map((guest) => ({ ...guest, reply: "yes" }));
    expect(isPlanComplete(exportChecklist(seated, 50))).toBe(true);
  });
});
