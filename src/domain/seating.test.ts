import * as fc from "fast-check";
import { describe, expect, test } from "vitest";

import {
  createProject,
  type Project,
  ProjectSchema,
  type Table,
} from "./project.ts";
import {
  assignGuest,
  clearSeat,
  clearTable,
  dropTargetAt,
  fillSeatsInOrder,
  freeSeats,
  initials,
  occupancyByTable,
  seatGroupAtTable,
  seatingSummary,
  seatRemainingGuests,
  unassignGuests,
  withConsistentSeating,
} from "./seating.ts";
import { seatsOfTable } from "./venueGeometry.ts";

function round(id: string, capacity: number, x = 0, y = 0): Table {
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

/** Six guests, a table for four and a table for two, nobody seated. */
function party(): Project {
  return {
    ...createProject({ name: "Garden party", units: "metric" }),
    guests: ["a", "b", "c", "d", "e", "f"].map((id) => ({
      id,
      firstName: id.toUpperCase(),
      lastName: "Guest",
    })),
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
    tables: [round("t4", 4, 300, 300), round("t2", 2, 1500, 300)],
  };
}

/** Applies a successful assignment and checks that the project stays valid. */
function seat(
  project: Project,
  guestId: string,
  tableId: string,
  seatIndex?: number,
): Project {
  const result = assignGuest(project, guestId, tableId, seatIndex);
  if (!result.ok) {
    throw new Error(`Refused: ${result.reason}`);
  }
  const next = { ...project, ...result.change };
  expect(ProjectSchema.safeParse(next).success).toBe(true);
  return next;
}

function placeOf(project: Project, guestId: string) {
  const found = project.assignments.find((a) => a.guestId === guestId);
  return found ? `${found.tableId}:${found.seatIndex ?? "-"}` : "unseated";
}

describe("assigning a guest", () => {
  test("to a free seat", () => {
    const project = seat(party(), "a", "t4", 2);

    expect(placeOf(project, "a")).toBe("t4:2");
  });

  test("to a table without a seat", () => {
    const project = seat(party(), "a", "t4");

    expect(placeOf(project, "a")).toBe("t4:-");
  });

  test("moves a seated guest to another table", () => {
    const project = seat(seat(party(), "a", "t4", 0), "a", "t2", 1);

    expect(placeOf(project, "a")).toBe("t2:1");
    expect(project.assignments).toHaveLength(1);
  });

  test("moves a guest to another seat of the same table", () => {
    const project = seat(seat(party(), "a", "t4", 0), "a", "t4", 3);

    expect(placeOf(project, "a")).toBe("t4:3");
  });

  test("gives a seat to a guest who sits at the table without one", () => {
    const project = seat(seat(party(), "a", "t4"), "a", "t4", 1);

    expect(placeOf(project, "a")).toBe("t4:1");
  });

  test("a guest dropped on their own table keeps their seat", () => {
    const seated = seat(party(), "a", "t4", 2);

    expect(assignGuest(seated, "a", "t4")).toEqual({
      ok: false,
      reason: "no-change",
    });
  });

  test("a guest dropped on their own seat changes nothing", () => {
    const seated = seat(party(), "a", "t4", 2);

    expect(assignGuest(seated, "a", "t4", 2)).toEqual({
      ok: false,
      reason: "no-change",
    });
  });
});

describe("a full table", () => {
  function full(): Project {
    let project = party();
    project = seat(project, "a", "t2", 0);
    project = seat(project, "b", "t2");
    return project;
  }

  test("refuses another guest", () => {
    expect(assignGuest(full(), "c", "t2")).toEqual({
      ok: false,
      reason: "table-full",
    });
  });

  test("refuses another guest on its free seat, when a seatless guest holds the place", () => {
    expect(assignGuest(full(), "c", "t2", 1)).toEqual({
      ok: false,
      reason: "table-full",
    });
  });

  test("still lets its own guests change seats", () => {
    const project = seat(full(), "b", "t2", 1);

    expect(placeOf(project, "b")).toBe("t2:1");
  });

  test("still accepts a swap, which keeps the count", () => {
    const project = seat(seat(full(), "c", "t4", 3), "c", "t2", 0);

    expect(placeOf(project, "c")).toBe("t2:0");
    expect(placeOf(project, "a")).toBe("t4:3");
  });
});

describe("dropping on an occupied seat swaps the two guests", () => {
  test("between two tables", () => {
    let project = seat(party(), "a", "t4", 1);
    project = seat(project, "b", "t2", 0);

    project = seat(project, "a", "t2", 0);

    expect(placeOf(project, "a")).toBe("t2:0");
    expect(placeOf(project, "b")).toBe("t4:1");
  });

  test("within one table", () => {
    let project = seat(party(), "a", "t4", 0);
    project = seat(project, "b", "t4", 3);

    project = seat(project, "a", "t4", 3);

    expect(placeOf(project, "a")).toBe("t4:3");
    expect(placeOf(project, "b")).toBe("t4:0");
  });

  test("an unseated guest takes the seat and the other becomes unseated", () => {
    let project = seat(party(), "b", "t4", 2);

    project = seat(project, "a", "t4", 2);

    expect(placeOf(project, "a")).toBe("t4:2");
    expect(placeOf(project, "b")).toBe("unseated");
  });

  test("a guest without a seat swaps into the seat and leaves the other seatless at their table", () => {
    let project = seat(party(), "a", "t4");
    project = seat(project, "b", "t2", 1);

    project = seat(project, "a", "t2", 1);

    expect(placeOf(project, "a")).toBe("t2:1");
    expect(placeOf(project, "b")).toBe("t4:-");
  });
});

describe("refused assignments", () => {
  test.each([
    ["an unknown guest", "nobody", "t4", undefined],
    ["an unknown table", "a", "nowhere", undefined],
    ["a seat number past the last seat", "a", "t4", 4],
    ["a negative seat number", "a", "t4", -1],
  ])("%s is not found", (_label, guestId, tableId, seatIndex) => {
    expect(assignGuest(party(), guestId, tableId, seatIndex)).toEqual({
      ok: false,
      reason: "not-found",
    });
  });
});

describe("for any sequence of assignments", () => {
  const step = fc.record({
    guest: fc.constantFrom("a", "b", "c", "d", "e", "f"),
    table: fc.constantFrom("t4", "t2"),
    seat: fc.option(fc.integer({ min: 0, max: 3 }), { nil: undefined }),
  });

  test("no table is over capacity, no seat holds two guests and no guest sits twice", async () => {
    await fc.assert(
      fc.property(fc.array(step, { maxLength: 60 }), (steps) => {
        let project = party();
        for (const { guest, table, seat: seatIndex } of steps) {
          const result = assignGuest(project, guest, table, seatIndex);
          if (result.ok) {
            project = { ...project, ...result.change };
          }
        }

        const guests = project.assignments.map((a) => a.guestId);
        expect(new Set(guests).size).toBe(guests.length);
        for (const table of project.tables) {
          const here = project.assignments.filter(
            (a) => a.tableId === table.id,
          );
          expect(here.length).toBeLessThanOrEqual(table.capacity);
          const seats = here
            .map((a) => a.seatIndex)
            .filter((index) => index !== undefined);
          expect(new Set(seats).size).toBe(seats.length);
          expect(seats.every((index) => index < table.capacity)).toBe(true);
        }
        expect(ProjectSchema.safeParse(project).success).toBe(true);
        // What the application produces needs no repair when it is read.
        expect(withConsistentSeating(project)).toBe(project);
      }),
    );
  });
});

describe("unseating", () => {
  test("removes the place of the given guests only", () => {
    let project = seat(party(), "a", "t4", 0);
    project = seat(project, "b", "t4", 1);
    project = seat(project, "c", "t2");

    const change = unassignGuests(project, ["a", "c"]);

    expect(change?.assignments).toEqual([
      { guestId: "b", tableId: "t4", seatIndex: 1 },
    ]);
  });

  test("returns null when none of the guests is seated", () => {
    expect(unassignGuests(party(), ["a"])).toBeNull();
  });
});

describe("clearing a seat", () => {
  test("keeps the guest at the table without a seat", () => {
    const project = seat(party(), "a", "t4", 2);

    expect(clearSeat(project, "a")?.assignments).toEqual([
      { guestId: "a", tableId: "t4" },
    ]);
  });

  test("returns null for a guest without a seat", () => {
    expect(clearSeat(seat(party(), "a", "t4"), "a")).toBeNull();
    expect(clearSeat(party(), "a")).toBeNull();
  });
});

describe("free seats", () => {
  test("lists the seat numbers nobody sits on", () => {
    let project = seat(party(), "a", "t4", 0);
    project = seat(project, "b", "t4", 2);
    project = seat(project, "c", "t4");

    expect(freeSeats(project, "t4")).toEqual([1, 3]);
  });

  test("is empty for an unknown table", () => {
    expect(freeSeats(party(), "nowhere")).toEqual([]);
  });
});

describe("filling seats in order", () => {
  test("gives the lowest free seats to the guests without one, in the order they joined", () => {
    let project = seat(party(), "a", "t4", 1);
    project = seat(project, "b", "t4");
    project = seat(project, "c", "t4");

    const change = fillSeatsInOrder(project, "t4");
    project = { ...project, ...change };

    expect(placeOf(project, "a")).toBe("t4:1");
    expect(placeOf(project, "b")).toBe("t4:0");
    expect(placeOf(project, "c")).toBe("t4:2");
  });

  test("leaves the other tables alone", () => {
    let project = seat(party(), "a", "t4");
    project = seat(project, "b", "t2");

    project = { ...project, ...fillSeatsInOrder(project, "t4") };

    expect(placeOf(project, "b")).toBe("t2:-");
  });

  test("returns null when everyone has a seat", () => {
    expect(fillSeatsInOrder(seat(party(), "a", "t4", 0), "t4")).toBeNull();
    expect(fillSeatsInOrder(party(), "t4")).toBeNull();
  });
});

describe("occupancy", () => {
  test("lists the guests of each table by seat and without a seat", () => {
    let project = seat(party(), "a", "t4", 3);
    project = seat(project, "b", "t4");
    const occupancy = occupancyByTable(project);

    expect(occupancy.get("t4")?.bySeat.get(3)?.id).toBe("a");
    expect(occupancy.get("t4")?.withoutSeat.map((guest) => guest.id)).toEqual([
      "b",
    ]);
    expect(occupancy.get("t4")).toMatchObject({ seated: 2, free: 2 });
    expect(occupancy.get("t2")).toMatchObject({ seated: 0, free: 2 });
  });
});

describe("the summary", () => {
  test("counts guests, seats and free seats, overall and per area", () => {
    let project = seat(party(), "a", "t4", 0);
    project = seat(project, "b", "t4");
    project = seat(project, "c", "t2", 1);

    expect(seatingSummary(project)).toEqual({
      guests: 6,
      notComing: 0,
      seated: 3,
      unseated: 3,
      withoutSeat: 1,
      total: { tables: 2, seats: 6, seated: 3, freeSeats: 3 },
      areas: [
        {
          id: "hall",
          name: "Hall",
          totals: { tables: 1, seats: 4, seated: 2, freeSeats: 2 },
        },
        {
          id: "garden",
          name: "Garden",
          totals: { tables: 1, seats: 2, seated: 1, freeSeats: 1 },
        },
      ],
      noArea: null,
    });
  });

  test("counts tables outside every area apart", () => {
    const project = { ...party(), tables: [round("far", 8, 9000, 9000)] };

    const summary = seatingSummary(project);

    expect(summary.areas).toEqual([]);
    expect(summary.noArea).toEqual({
      tables: 1,
      seats: 8,
      seated: 0,
      freeSeats: 8,
    });
  });

  test("an empty project is all zeros", () => {
    const summary = seatingSummary(
      createProject({ name: "X", units: "metric" }),
    );

    expect(summary).toMatchObject({ guests: 0, seated: 0, unseated: 0 });
    expect(summary.total).toEqual({
      tables: 0,
      seats: 0,
      seated: 0,
      freeSeats: 0,
    });
  });
});

describe("what lies under a point of the layout", () => {
  const project = party();
  const table = project.tables[0] as Table;

  test("the center of a chair is that seat", () => {
    for (const chair of seatsOfTable(table)) {
      expect(dropTargetAt(project, chair)).toEqual({
        tableId: "t4",
        seatIndex: chair.index,
      });
    }
  });

  test("a point just beside a chair still counts as the seat", () => {
    const [chair] = seatsOfTable(table);

    expect(
      dropTargetAt(project, {
        x: (chair?.x ?? 0) + 15,
        y: (chair?.y ?? 0) - 10,
      }),
    ).toEqual({ tableId: "t4", seatIndex: 0 });
  });

  test("the table top is the table", () => {
    expect(dropTargetAt(project, { x: table.x + 20, y: table.y - 10 })).toEqual(
      {
        tableId: "t4",
      },
    );
  });

  test("the floor is nothing", () => {
    expect(dropTargetAt(project, { x: 700, y: 700 })).toBeNull();
  });

  test("a rotated rectangular table is hit where it is drawn", () => {
    const rotated: Project = {
      ...project,
      tables: [
        {
          id: "long",
          label: "Long",
          capacity: 6,
          x: 500,
          y: 500,
          rotation: 90,
          shape: "rectangular",
          width: 300,
          depth: 80,
          seatedSides: "both",
          endSeats: false,
        },
      ],
    };

    // After a quarter turn the long side runs from top to bottom.
    expect(dropTargetAt(rotated, { x: 500, y: 630 })).toEqual({
      tableId: "long",
    });
    expect(dropTargetAt(rotated, { x: 630, y: 500 })).not.toEqual({
      tableId: "long",
    });
  });
});

describe("initials", () => {
  test.each([
    [{ firstName: "Anna", lastName: "Example" }, "AE"],
    [{ firstName: "josé", lastName: "garcía" }, "JG"],
    [{ firstName: "Cher", lastName: "" }, "C"],
    [{ firstName: "", lastName: "Sample" }, "S"],
    [{ firstName: " ", lastName: " " }, "?"],
  ])("%j is shown as %j", (guest, expected) => {
    expect(initials(guest)).toBe(expected);
  });
});

describe("clearing a table", () => {
  test("unseats everyone at that table and nobody else", () => {
    let project = seat(party(), "a", "t4", 0);
    project = seat(project, "b", "t4");
    project = seat(project, "c", "t2", 1);

    expect(clearTable(project, "t4")?.assignments).toEqual([
      { guestId: "c", tableId: "t2", seatIndex: 1 },
    ]);
  });

  test("returns null for an empty or unknown table", () => {
    expect(clearTable(party(), "t4")).toBeNull();
    expect(clearTable(party(), "nowhere")).toBeNull();
  });
});

describe("seating a group at a table", () => {
  /** A, B, C and E are family. D and F are in no group. */
  function withFamily(): Project {
    const project = party();
    return {
      ...project,
      groups: [{ id: "family", name: "Family", color: "teal" }],
      guests: project.guests.map((guest) =>
        ["a", "b", "c", "e"].includes(guest.id)
          ? { ...guest, groupId: "family" }
          : guest,
      ),
    };
  }

  test("gives the lowest free seats to the members, in the order of the guest list", () => {
    const project = withFamily();
    const result = seatGroupAtTable(project, "family", "t4");
    const after = { ...project, ...result?.change };

    expect(result).toMatchObject({ seated: 4, left: 0 });
    expect(["a", "b", "c", "e"].map((id) => placeOf(after, id))).toEqual([
      "t4:0",
      "t4:1",
      "t4:2",
      "t4:3",
    ]);
    expect(placeOf(after, "d")).toBe("unseated");
    expect(ProjectSchema.safeParse(after).success).toBe(true);
    expect(withConsistentSeating(after)).toBe(after);
  });

  test("seats as many as fit and says how many are left", () => {
    const project = withFamily();
    const result = seatGroupAtTable(project, "family", "t2");
    const after = { ...project, ...result?.change };

    expect(result).toMatchObject({ seated: 2, left: 2 });
    expect(["a", "b", "c", "e"].map((id) => placeOf(after, id))).toEqual([
      "t2:0",
      "t2:1",
      "unseated",
      "unseated",
    ]);
  });

  test("leaves the members who have a place where they are", () => {
    const project = seat(withFamily(), "b", "t2", 1);
    const result = seatGroupAtTable(project, "family", "t4");
    const after = { ...project, ...result?.change };

    expect(result).toMatchObject({ seated: 3, left: 0 });
    expect(placeOf(after, "b")).toBe("t2:1");
  });

  test("uses the seats around the guests who sit at the table", () => {
    let project = seat(withFamily(), "d", "t4", 0);
    project = seat(project, "f", "t4", 2);
    const result = seatGroupAtTable(project, "family", "t4");
    const after = { ...project, ...result?.change };

    expect(result).toMatchObject({ seated: 2, left: 2 });
    expect(["a", "b"].map((id) => placeOf(after, id))).toEqual([
      "t4:1",
      "t4:3",
    ]);
  });

  test("keeps a place for a guest who is at the table without a seat", () => {
    const project = seat(withFamily(), "d", "t2");
    const result = seatGroupAtTable(project, "family", "t2");

    expect(result).toMatchObject({ seated: 1, left: 3 });
  });

  test.each([
    ["the table is full", "family", "t2"],
    ["the table does not exist", "family", "nowhere"],
    ["the group does not exist", "nobody", "t4"],
  ])("returns null when %s", (_label, groupId, tableId) => {
    let project = seat(withFamily(), "d", "t2", 0);
    project = seat(project, "f", "t2", 1);

    expect(seatGroupAtTable(project, groupId, tableId)).toBeNull();
  });

  test("returns null when every member has a place", () => {
    const project = withFamily();
    const seated = {
      ...project,
      ...seatGroupAtTable(project, "family", "t4")?.change,
    };

    expect(seatGroupAtTable(seated, "family", "t2")).toBeNull();
  });
});

describe("seating the remaining guests", () => {
  test("fills the free seats in the order of the guest list and of the tables", () => {
    const result = seatRemainingGuests(party());
    const project = { ...party(), ...result?.change };

    expect(result?.seated).toBe(6);
    expect(
      ["a", "b", "c", "d", "e", "f"].map((id) => placeOf(project, id)),
    ).toEqual(["t4:0", "t4:1", "t4:2", "t4:3", "t2:0", "t2:1"]);
    expect(ProjectSchema.safeParse(project).success).toBe(true);
  });

  test("leaves the placed guests where they are and uses the seats around them", () => {
    let project = seat(party(), "c", "t4", 1);
    project = seat(project, "f", "t2", 0);

    const result = seatRemainingGuests(project);
    const after = { ...project, ...result?.change };

    expect(placeOf(after, "c")).toBe("t4:1");
    expect(placeOf(after, "f")).toBe("t2:0");
    expect(["a", "b", "d", "e"].map((id) => placeOf(after, id))).toEqual([
      "t4:0",
      "t4:2",
      "t4:3",
      "t2:1",
    ]);
  });

  test("keeps a place for a guest who sits at a table without a seat", () => {
    let project = seat(party(), "a", "t2");

    const result = seatRemainingGuests(project);
    project = { ...project, ...result?.change };

    // The table for two has one guest without a seat, so one seat is given.
    const atSmallTable = project.assignments.filter((a) => a.tableId === "t2");
    expect(atSmallTable).toHaveLength(2);
    expect(placeOf(project, "a")).toBe("t2:-");
  });

  test("stops when the seats run out, and says how many were seated", () => {
    const project = { ...party(), tables: party().tables.slice(1) };

    const result = seatRemainingGuests(project);

    expect(result?.seated).toBe(2);
    expect(result?.change.assignments).toHaveLength(2);
  });

  test("returns null when nobody waits or no seat is free", () => {
    const full = { ...party(), ...seatRemainingGuests(party())?.change };

    expect(seatRemainingGuests(full)).toBeNull();
    expect(seatRemainingGuests({ ...party(), tables: [] })).toBeNull();
    expect(seatRemainingGuests({ ...party(), guests: [] })).toBeNull();
  });

  test("never breaks the rules, whatever was seated before", async () => {
    const step = fc.record({
      guest: fc.constantFrom("a", "b", "c", "d", "e", "f"),
      table: fc.constantFrom("t4", "t2"),
      seat: fc.option(fc.integer({ min: 0, max: 3 }), { nil: undefined }),
    });
    await fc.assert(
      fc.property(fc.array(step, { maxLength: 12 }), (steps) => {
        let project = party();
        for (const { guest, table, seat: seatIndex } of steps) {
          const result = assignGuest(project, guest, table, seatIndex);
          if (result.ok) {
            project = { ...project, ...result.change };
          }
        }
        project = { ...project, ...seatRemainingGuests(project)?.change };

        const guests = project.assignments.map((a) => a.guestId);
        expect(new Set(guests).size).toBe(guests.length);
        for (const table of project.tables) {
          const here = project.assignments.filter(
            (a) => a.tableId === table.id,
          );
          expect(here.length).toBeLessThanOrEqual(table.capacity);
          const seats = here
            .map((a) => a.seatIndex)
            .filter((index) => index !== undefined);
          expect(new Set(seats).size).toBe(seats.length);
        }
        // Six guests and six places: everyone has a table in the end.
        expect(project.assignments).toHaveLength(6);
        expect(withConsistentSeating(project)).toBe(project);
      }),
    );
  });
});

describe("a guest who is not coming", () => {
  /** The party, where B said no and A said yes. */
  function withReplies(): Project {
    const project = party();
    return {
      ...project,
      guests: project.guests.map((guest) =>
        guest.id === "b"
          ? { ...guest, reply: "no" as const }
          : guest.id === "a"
            ? { ...guest, reply: "yes" as const }
            : guest,
      ),
    };
  }

  test("cannot be given a table or a seat", () => {
    const project = withReplies();

    expect(assignGuest(project, "b", "t4")).toEqual({
      ok: false,
      reason: "not-found",
    });
    expect(assignGuest(project, "b", "t4", 0)).toEqual({
      ok: false,
      reason: "not-found",
    });
    expect(assignGuest(project, "a", "t4", 0).ok).toBe(true);
  });

  test("is not counted as a guest to seat", () => {
    const project = seat(withReplies(), "a", "t4", 0);

    expect(seatingSummary(project)).toMatchObject({
      guests: 5,
      notComing: 1,
      seated: 1,
      unseated: 4,
    });
  });

  test("gets no seat when the remaining guests are seated", () => {
    const result = seatRemainingGuests(withReplies());

    // Six seats for five guests: the guest who is not coming waits nowhere.
    expect(result?.seated).toBe(5);
    expect(
      result?.change.assignments.map((assignment) => assignment.guestId),
    ).toEqual(["a", "c", "d", "e", "f"]);
  });

  test("gets no seat when the group is seated at a table", () => {
    const project: Project = {
      ...withReplies(),
      groups: [{ id: "family", name: "Family", color: "red" }],
    };
    project.guests = project.guests.map((guest) =>
      ["a", "b", "c"].includes(guest.id)
        ? { ...guest, groupId: "family" }
        : guest,
    );

    const result = seatGroupAtTable(project, "family", "t4");

    expect(result?.seated).toBe(2);
    expect(result?.left).toBe(0);
    expect(
      result?.change.assignments.map((assignment) => assignment.guestId),
    ).toEqual(["a", "c"]);
  });

  test("loses the place a file from elsewhere gives them", () => {
    const project: Project = {
      ...withReplies(),
      assignments: [
        { guestId: "a", tableId: "t4", seatIndex: 0 },
        { guestId: "b", tableId: "t4", seatIndex: 1 },
        { guestId: "c", tableId: "t2" },
      ],
    };

    const consistent = withConsistentSeating(project);

    expect(consistent.assignments).toEqual([
      { guestId: "a", tableId: "t4", seatIndex: 0 },
      { guestId: "c", tableId: "t2" },
    ]);
    // A project that keeps the rule is the very same object.
    expect(withConsistentSeating(consistent)).toBe(consistent);
  });
});
