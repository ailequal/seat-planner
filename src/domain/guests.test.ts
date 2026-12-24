import { describe, expect, test } from "vitest";

import {
  addGuests,
  cleanName,
  comparableName,
  fullName,
  guestKey,
  hasName,
  removeGuests,
  renameGuest,
} from "./guests.ts";
import { createProject, type Project, ProjectSchema } from "./project.ts";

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
