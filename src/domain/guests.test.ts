import * as fc from "fast-check";
import { describe, expect, test } from "vitest";

import {
  addGuests,
  countMeals,
  countReplies,
  expectedGuests,
  isExpected,
  setReplyOfGuests,
  cleanName,
  comparableName,
  fullName,
  guestDetails,
  guestKey,
  hasName,
  removeGuests,
  renameGuest,
  setGuestDetails,
} from "./guests.ts";
import { createProject, type Project, ProjectSchema } from "./project.ts";
import { project as anyProject } from "./testing/arbitraries.ts";

function projectWith(guests: [string, string][]): Project {
  const project = createProject({ name: "Garden party", units: "metric" });
  return {
    ...project,
    guests: guests.map(([firstName, lastName], index) => ({
      id: `guest-${index + 1}`,
      firstName,
      lastName,
    })),
  };
}

describe("cleanName", () => {
  test.each([
    ["  Anna  ", "Anna"],
    ["Maria   Grazia", "Maria Grazia"],
    ["De\tLuca\n", "De Luca"],
    ["   ", ""],
  ])("%j becomes %j", (text, expected) => {
    expect(cleanName(text)).toBe(expected);
  });
});

describe("comparing names", () => {
  test.each([
    ["José", "jose"],
    ["GARCÍA", "garcia"],
    ["  Zoë   Müller ", "zoe muller"],
    ["Niccolò", "niccolo"],
  ])("%j compares as %j", (text, expected) => {
    expect(comparableName(text)).toBe(expected);
  });

  test("two spellings of one name have the same key", () => {
    expect(guestKey({ firstName: "José", lastName: "GARCÍA" })).toBe(
      guestKey({ firstName: " jose ", lastName: "Garcia" }),
    );
  });

  test("the key keeps first and last name apart", () => {
    expect(guestKey({ firstName: "Anna Maria", lastName: "" })).not.toBe(
      guestKey({ firstName: "Anna", lastName: "Maria" }),
    );
  });
});

describe("names in scripts where a mark changes the word", () => {
  test.each([
    ["Thai", "กิน", "กัน"],
    ["Japanese", "が", "か"],
  ])("%s: two different names stay different", (_script, one, other) => {
    expect(comparableName(one)).not.toBe(comparableName(other));
  });

  test("Greek and Cyrillic accents are ignored like Latin ones", () => {
    expect(comparableName("Αλέξης")).toBe(comparableName("Αλεξης"));
    expect(comparableName("Андре́й")).toBe(comparableName("Андрей"));
  });
});

describe("fullName", () => {
  test.each([
    [{ firstName: "Anna", lastName: "Example" }, "Anna Example"],
    [{ firstName: "Cher", lastName: "" }, "Cher"],
    [{ firstName: "", lastName: "Sample" }, "Sample"],
  ])("%j is shown as %j", (name, expected) => {
    expect(fullName(name)).toBe(expected);
  });
});

describe("hasName", () => {
  test("is true with either name", () => {
    expect(hasName({ firstName: "Anna", lastName: "" })).toBe(true);
    expect(hasName({ firstName: "", lastName: "Example" })).toBe(true);
  });

  test("is false when both are empty or spaces", () => {
    expect(hasName({ firstName: "  ", lastName: "" })).toBe(false);
  });
});

describe("addGuests", () => {
  test("adds guests at the end, each with its own id", () => {
    const project = projectWith([["Anna", "Example"]]);

    const { guests } = addGuests(project, [
      { firstName: "Bruno", lastName: "Sample" },
      { firstName: "Carla", lastName: "Demo" },
    ]);

    expect(guests.map((guest) => guest.firstName)).toEqual([
      "Anna",
      "Bruno",
      "Carla",
    ]);
    expect(new Set(guests.map((guest) => guest.id)).size).toBe(3);
  });

  test("tidies the names", () => {
    const { guests } = addGuests(projectWith([]), [
      { firstName: "  Anna   Maria ", lastName: " De   Luca " },
    ]);

    expect(guests[0]).toMatchObject({
      firstName: "Anna Maria",
      lastName: "De Luca",
    });
  });

  test("leaves out entries without any name", () => {
    const { guests } = addGuests(projectWith([]), [
      { firstName: "", lastName: "  " },
      { firstName: "Anna", lastName: "" },
    ]);

    expect(guests).toHaveLength(1);
  });

  test("puts a guest in the group it is given", () => {
    const project = {
      ...createProject({ name: "X", units: "metric" as const }),
      groups: [{ id: "family", name: "Family", color: "teal" as const }],
    };

    const { guests } = addGuests(project, [
      { firstName: "Anna", lastName: "Sample", groupId: "family" },
      { firstName: "Bruno", lastName: "Sample" },
      { firstName: "Carla", lastName: "Sample", groupId: "gone" },
    ]);

    expect(guests.map((guest) => guest.groupId)).toEqual([
      "family",
      undefined,
      undefined,
    ]);
    // A guest without a group has no such key at all.
    expect(Object.keys(guests[1] ?? {})).toEqual([
      "id",
      "firstName",
      "lastName",
    ]);
  });

  test("keeps the project valid", () => {
    const project = projectWith([]);

    const change = addGuests(project, [{ firstName: "Anna", lastName: "E" }]);

    expect(ProjectSchema.safeParse({ ...project, ...change }).success).toBe(
      true,
    );
  });

  test("does not modify the project it was given", () => {
    const project = projectWith([["Anna", "Example"]]);

    addGuests(project, [{ firstName: "Bruno", lastName: "Sample" }]);

    expect(project.guests).toHaveLength(1);
  });
});

describe("renameGuest", () => {
  const project = projectWith([
    ["Anna", "Example"],
    ["Bruno", "Sample"],
  ]);

  test("changes one name and keeps the other", () => {
    const change = renameGuest(project, "guest-1", { lastName: "Demo" });

    expect(change?.guests[0]).toEqual({
      id: "guest-1",
      firstName: "Anna",
      lastName: "Demo",
    });
    expect(change?.guests[1]).toBe(project.guests[1]);
  });

  test("tidies the new name", () => {
    const change = renameGuest(project, "guest-1", {
      firstName: "  Anna   M ",
    });

    expect(change?.guests[0]?.firstName).toBe("Anna M");
  });

  test.each([
    ["the guest does not exist", "missing", { firstName: "X" }],
    ["the name is the same", "guest-1", { firstName: "Anna" }],
    ["only spaces were added", "guest-1", { firstName: " Anna " }],
    [
      "the guest would have no name left",
      "guest-1",
      { firstName: "", lastName: "" },
    ],
  ])("returns null when %s", (_label, guestId, change) => {
    expect(renameGuest(project, guestId, change)).toBeNull();
  });

  test("allows clearing one name when the other remains", () => {
    const change = renameGuest(project, "guest-1", { lastName: "" });

    expect(change?.guests[0]).toMatchObject({
      firstName: "Anna",
      lastName: "",
    });
  });
});

describe("removeGuests", () => {
  const base = projectWith([
    ["Anna", "Example"],
    ["Bruno", "Sample"],
    ["Carla", "Demo"],
  ]);
  const project: Project = {
    ...base,
    tables: [
      {
        id: "table-1",
        label: "Table 1",
        capacity: 8,
        x: 0,
        y: 0,
        rotation: 0,
        shape: "round",
        diameter: 150,
      },
    ],
    assignments: [
      { guestId: "guest-1", tableId: "table-1", seatIndex: 0 },
      { guestId: "guest-2", tableId: "table-1", seatIndex: 1 },
      { guestId: "guest-3", tableId: "table-1" },
    ],
  };

  test("removes the guests and frees their seats", () => {
    const change = removeGuests(project, ["guest-1", "guest-3"]);

    expect(change?.guests.map((guest) => guest.id)).toEqual(["guest-2"]);
    expect(change?.assignments).toEqual([
      { guestId: "guest-2", tableId: "table-1", seatIndex: 1 },
    ]);
  });

  test("leaves the tables alone", () => {
    const change = removeGuests(project, ["guest-1"]);

    expect(change).not.toHaveProperty("tables");
  });

  test("returns null when no id belongs to a guest", () => {
    expect(removeGuests(project, ["missing"])).toBeNull();
    expect(removeGuests(project, [])).toBeNull();
  });

  test("keeps the project valid", () => {
    const change = removeGuests(project, ["guest-2"]);

    expect(ProjectSchema.safeParse({ ...project, ...change }).success).toBe(
      true,
    );
  });
});

describe("the details of a guest", () => {
  const project = {
    ...createProject({ name: "X", units: "metric" as const }),
    guests: [
      { id: "anna", firstName: "Anna", lastName: "Sample" },
      {
        id: "bruno",
        firstName: "Bruno",
        lastName: "Sample",
        meal: "Vegetarian",
        child: true,
        reducedMobility: true,
        notes: "High chair",
      },
    ],
  };
  const after = (change: ReturnType<typeof setGuestDetails>) =>
    change?.guests ?? project.guests;

  test("have a value for everything a stored guest leaves out", () => {
    expect(
      guestDetails(
        project.guests[0] ?? { id: "", firstName: "", lastName: "" },
      ),
    ).toEqual({
      meal: "",
      child: false,
      reducedMobility: false,
      notes: "",
      reply: "",
    });
  });

  test("are set one at a time, and the others stay", () => {
    const guests = after(setGuestDetails(project, "anna", { meal: "Fish" }));

    expect(guests[0]).toEqual({
      id: "anna",
      firstName: "Anna",
      lastName: "Sample",
      meal: "Fish",
    });
    expect(guests[1]).toBe(project.guests[1]);
  });

  test("are tidied like names", () => {
    const guests = after(
      setGuestDetails(project, "anna", {
        meal: "  No   gluten ",
        notes: " Arrives\n late ",
      }),
    );

    expect(guests[0]).toMatchObject({
      meal: "No gluten",
      notes: "Arrives late",
    });
  });

  test("are removed from the guest when they are emptied or switched off", () => {
    const guests = after(
      setGuestDetails(project, "bruno", {
        meal: " ",
        child: false,
        reducedMobility: false,
        notes: "",
      }),
    );

    expect(guests[1]).toEqual({
      id: "bruno",
      firstName: "Bruno",
      lastName: "Sample",
    });
  });

  test.each([
    ["the same meal", "bruno", { meal: " Vegetarian " }],
    ["the same mark", "bruno", { child: true }],
    ["an empty meal on a guest without one", "anna", { meal: "  " }],
    ["a mark that is off already", "anna", { reducedMobility: false }],
    ["nothing", "anna", {}],
    ["a detail that is given as undefined", "bruno", { meal: undefined }],
    ["a guest who does not exist", "nobody", { meal: "Fish" }],
  ])("return null for %s", (_label, guestId, change) => {
    expect(setGuestDetails(project, guestId, change)).toBeNull();
  });

  test("keep the project valid", () => {
    const changed = {
      ...project,
      ...setGuestDetails(project, "anna", {
        meal: "Fish",
        child: true,
        reducedMobility: true,
        notes: "Note",
      }),
    };

    expect(ProjectSchema.safeParse(changed).success).toBe(true);
  });

  test("come with a new guest", () => {
    const { guests } = addGuests(project, [
      {
        firstName: "Carla",
        lastName: "Test",
        meal: " Fish ",
        child: true,
        reducedMobility: false,
        notes: "",
      },
    ]);

    expect(guests.at(-1)).toMatchObject({ meal: "Fish", child: true });
    expect(guests.at(-1)).not.toHaveProperty("reducedMobility");
    expect(guests.at(-1)).not.toHaveProperty("notes");
  });
});

describe("counting meals", () => {
  const guest = (id: string, meal?: string) => ({
    id,
    firstName: id,
    lastName: "Guest",
    ...(meal === undefined ? {} : { meal }),
  });

  test("counts the guests of each meal, in alphabetical order", () => {
    const guests = [
      guest("a", "Vegetarian"),
      guest("b", "Fish"),
      guest("c"),
      guest("d", "Vegetarian"),
    ];

    expect(countMeals(guests)).toEqual([
      { meal: "Fish", count: 1 },
      { meal: "Vegetarian", count: 2 },
    ]);
  });

  test("two spellings are one meal, written the way it came first", () => {
    const guests = [
      guest("a", "Senza glutine"),
      guest("b", "senza  GLUTINE"),
      guest("c", "Sènza glutine"),
    ];

    expect(countMeals(guests, "it")).toEqual([
      { meal: "Senza glutine", count: 3 },
    ]);
  });

  test("leaves out guests without a meal", () => {
    expect(countMeals([guest("a"), guest("b", ""), guest("c", "  ")])).toEqual(
      [],
    );
  });
});

describe("the reply of a guest to the invitation", () => {
  /** Three guests at one table, the first two on seats. */
  function seated(): Project {
    return {
      ...projectWith([
        ["Anna", "Example"],
        ["Bruno", "Sample"],
        ["Carla", "Test"],
      ]),
      tables: [
        {
          id: "t1",
          label: "Table 1",
          capacity: 4,
          x: 0,
          y: 0,
          rotation: 0,
          shape: "round",
          diameter: 150,
        },
      ],
      assignments: [
        { guestId: "guest-1", tableId: "t1", seatIndex: 0 },
        { guestId: "guest-2", tableId: "t1", seatIndex: 1 },
        { guestId: "guest-3", tableId: "t1" },
      ],
    };
  }
  const after = (project: Project, ids: string[], reply: "" | "yes" | "no") => {
    const change = setReplyOfGuests(project, ids, reply);
    if (!change) {
      throw new Error("Nothing changed.");
    }
    const next = { ...project, ...change };
    expect(ProjectSchema.safeParse(next).success).toBe(true);
    return next;
  };

  test("is missing until the guest replies, and everyone is expected", () => {
    const project = seated();

    expect(project.guests.every(isExpected)).toBe(true);
    expect(expectedGuests(project)).toHaveLength(3);
    expect(countReplies(project.guests)).toEqual({ yes: 0, no: 0, none: 3 });
  });

  test("yes is stored, and the guest keeps the seat", () => {
    const next = after(seated(), ["guest-1"], "yes");

    expect(next.guests[0]).toEqual({
      id: "guest-1",
      firstName: "Anna",
      lastName: "Example",
      reply: "yes",
    });
    expect(next.assignments).toEqual(seated().assignments);
    expect(countReplies(next.guests)).toEqual({ yes: 1, no: 0, none: 2 });
  });

  test("no keeps the guest in the list and frees the place", () => {
    const next = after(seated(), ["guest-1", "guest-3"], "no");

    expect(next.guests.map((guest) => guest.reply)).toEqual([
      "no",
      undefined,
      "no",
    ]);
    expect(next.assignments).toEqual([
      { guestId: "guest-2", tableId: "t1", seatIndex: 1 },
    ]);
    expect(expectedGuests(next).map((guest) => guest.id)).toEqual(["guest-2"]);
    expect(countReplies(next.guests)).toEqual({ yes: 0, no: 2, none: 1 });
  });

  test("a guest who comes after all does not get the old seat back", () => {
    const declined = after(seated(), ["guest-1"], "no");

    const next = after(declined, ["guest-1"], "yes");

    expect(next.guests[0]?.reply).toBe("yes");
    expect(
      next.assignments.some((assignment) => assignment.guestId === "guest-1"),
    ).toBe(false);
  });

  test("taking the reply back leaves nothing stored", () => {
    const replied = after(seated(), ["guest-2"], "yes");

    const next = after(replied, ["guest-2"], "");

    expect(next.guests[1]).toEqual({
      id: "guest-2",
      firstName: "Bruno",
      lastName: "Sample",
    });
  });

  test("keeps the other details, and a change of details keeps the reply", () => {
    let project = seated();
    project = {
      ...project,
      ...setGuestDetails(project, "guest-1", { meal: "Fish", child: true }),
    };

    project = after(project, ["guest-1"], "no");
    project = {
      ...project,
      ...setGuestDetails(project, "guest-1", { notes: "Sends a gift" }),
    };

    expect(project.guests[0]).toEqual({
      id: "guest-1",
      firstName: "Anna",
      lastName: "Example",
      meal: "Fish",
      child: true,
      notes: "Sends a gift",
      reply: "no",
    });
    expect(project.guests.map((guest) => guestDetails(guest).reply)).toEqual([
      "no",
      "",
      "",
    ]);
  });

  test("changes nothing for the same reply or a guest who does not exist", () => {
    const project = after(seated(), ["guest-1"], "yes");

    expect(setReplyOfGuests(project, ["guest-1"], "yes")).toBeNull();
    expect(setReplyOfGuests(project, ["guest-2"], "")).toBeNull();
    expect(setReplyOfGuests(project, ["nobody"], "no")).toBeNull();
    expect(setReplyOfGuests(project, [], "no")).toBeNull();
  });

  test("changes only the guests whose reply differs", () => {
    const project = after(seated(), ["guest-1"], "yes");

    const change = setReplyOfGuests(project, ["guest-1", "guest-2"], "yes");

    // The guest who had that reply is the very same object as before.
    expect(change?.guests[0]).toBe(project.guests[0]);
    expect(change?.guests[1]?.reply).toBe("yes");
    expect(change?.assignments).toBe(project.assignments);
  });

  test("a new guest can come with a reply", () => {
    const empty = createProject({ name: "X", units: "metric" });

    const { guests } = addGuests(empty, [
      { firstName: "Anna", lastName: "", reply: "no" },
      { firstName: "Bruno", lastName: "", reply: "" },
      { firstName: "Carla", lastName: "" },
    ]);

    expect(guests.map((guest) => guest.reply)).toEqual([
      "no",
      undefined,
      undefined,
    ]);
  });

  test("for any project, a guest who says no has no place afterwards", async () => {
    await fc.assert(
      fc.property(anyProject, fc.nat(), (project, pick) => {
        const guest = project.guests[pick % Math.max(1, project.guests.length)];
        if (!guest) {
          return;
        }
        const change = setReplyOfGuests(project, [guest.id], "no");
        const next = { ...project, ...change };

        expect(ProjectSchema.safeParse(next).success).toBe(true);
        expect(next.guests).toHaveLength(project.guests.length);
        expect(next.assignments.some((each) => each.guestId === guest.id)).toBe(
          false,
        );
        // Nobody else moved.
        expect(
          next.assignments.filter((each) => each.guestId !== guest.id),
        ).toEqual(
          project.assignments.filter((each) => each.guestId !== guest.id),
        );
      }),
    );
  });
});
