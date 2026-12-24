import * as fc from "fast-check";
import { describe, expect, test } from "vitest";

import {
  addGroup,
  changeGroup,
  findGroupByName,
  groupSizes,
  nextGroupColor,
  removeGroup,
  setGroupOfGuests,
  withConsistentGroups,
} from "./groups.ts";
import {
  createProject,
  GROUP_COLORS,
  type Project,
  ProjectSchema,
} from "./project.ts";
import { project as anyProject } from "./testing/arbitraries.ts";

/** Four guests and two groups. Anna and Bruno are family, Carla is a friend. */
function party(): Project {
  return {
    ...createProject({ name: "Garden party", units: "metric" }),
    groups: [
      { id: "family", name: "Family", color: "teal" },
      { id: "friends", name: "Friends", color: "orange" },
    ],
    guests: [
      { id: "anna", firstName: "Anna", lastName: "Sample", groupId: "family" },
      {
        id: "bruno",
        firstName: "Bruno",
        lastName: "Sample",
        groupId: "family",
      },
      {
        id: "carla",
        firstName: "Carla",
        lastName: "Example",
        groupId: "friends",
      },
      { id: "dario", firstName: "Dario", lastName: "Example" },
    ],
  };
}

const apply = (project: Project, change: Partial<Project> | null): Project => ({
  ...project,
  ...change,
});

describe("adding a group", () => {
  test("puts it at the end with a tidy name and its own id", () => {
    const result = addGroup(party(), "  Colleagues   of  Anna ");

    expect(result.ok && result.group.name).toBe("Colleagues of Anna");
    expect(
      result.ok && result.change.groups.map((group) => group.name),
    ).toEqual(["Family", "Friends", "Colleagues of Anna"]);
    expect(result.ok && result.group.id).not.toBe("");
  });

  test("gives it a color that no other group has", () => {
    const result = addGroup(party(), "Colleagues");

    expect(result.ok && result.group.color).toBe("red");
  });

  test("takes the color it is given", () => {
    const result = addGroup(party(), "Colleagues", "pink");

    expect(result.ok && result.group.color).toBe("pink");
  });

  test.each(["", "   ", "\t"])("refuses the empty name %j", (name) => {
    expect(addGroup(party(), name)).toEqual({ ok: false, reason: "no-name" });
  });

  test.each(["Family", "family", " FAMILY ", "Fámily"])(
    "refuses %j, which another group is called already",
    (name) => {
      expect(addGroup(party(), name)).toEqual({
        ok: false,
        reason: "duplicate",
      });
    },
  );

  test("keeps the project valid", () => {
    const project = party();
    const result = addGroup(project, "Colleagues");

    expect(
      ProjectSchema.safeParse(apply(project, result.ok ? result.change : null))
        .success,
    ).toBe(true);
  });
});

describe("the color of a new group", () => {
  test("is the first of the palette when there is no group", () => {
    expect(nextGroupColor([])).toBe(GROUP_COLORS[0]);
  });

  test("is different for each of the first eight groups", () => {
    let project = createProject({ name: "X", units: "metric" });
    for (let index = 0; index < GROUP_COLORS.length; index += 1) {
      const result = addGroup(project, `Group ${index}`);
      project = apply(project, result.ok ? result.change : null);
    }

    expect(new Set(project.groups.map((group) => group.color)).size).toBe(
      GROUP_COLORS.length,
    );
  });

  test("starts again with the least used one after that", () => {
    const groups = GROUP_COLORS.map((color, index) => ({
      id: String(index),
      name: color,
      color,
    }));

    expect(nextGroupColor([...groups, ...groups.slice(0, 3)])).toBe(
      GROUP_COLORS[3],
    );
  });
});

describe("changing a group", () => {
  test("renames it and leaves its guests in it", () => {
    const project = party();
    const result = changeGroup(project, "family", { name: "Relatives" });
    const after = apply(project, result.ok ? result.change : null);

    expect(after.groups[0]).toEqual({
      id: "family",
      name: "Relatives",
      color: "teal",
    });
    expect(groupSizes(after).get("family")).toBe(2);
  });

  test("changes its color", () => {
    const result = changeGroup(party(), "family", { color: "pink" });

    expect(result.ok && result.group).toEqual({
      id: "family",
      name: "Family",
      color: "pink",
    });
  });

  test("may change the case of its own name", () => {
    const result = changeGroup(party(), "family", { name: "FAMILY" });

    expect(result.ok && result.group.name).toBe("FAMILY");
  });

  test.each([
    ["the name of another group", { name: "friends" }, "duplicate"],
    ["an empty name", { name: "  " }, "no-name"],
    ["the same name", { name: " Family " }, "no-change"],
    ["the same color", { color: "teal" as const }, "no-change"],
  ])("refuses %s", (_label, change, reason) => {
    expect(changeGroup(party(), "family", change)).toEqual({
      ok: false,
      reason,
    });
  });

  test("changes the color of a group whose name a file gave to two groups", () => {
    const project = party();
    const twice = apply(project, {
      groups: [
        ...project.groups,
        { id: "again", name: "family", color: "red" },
      ],
    });

    const result = changeGroup(twice, "again", { color: "pink" });

    expect(result.ok && result.group).toEqual({
      id: "again",
      name: "family",
      color: "pink",
    });
    // A new name is still checked against the other groups.
    expect(changeGroup(twice, "again", { name: "Friends" })).toEqual({
      ok: false,
      reason: "duplicate",
    });
  });

  test("reports a group that does not exist", () => {
    expect(changeGroup(party(), "nobody", { name: "X" })).toEqual({
      ok: false,
      reason: "not-found",
    });
  });
});

describe("removing a group", () => {
  test("keeps its guests, who are in no group afterwards", () => {
    const project = party();
    const after = apply(project, removeGroup(project, "family"));

    expect(after.groups.map((group) => group.id)).toEqual(["friends"]);
    expect(after.guests).toHaveLength(4);
    expect(after.guests.map((guest) => guest.groupId)).toEqual([
      undefined,
      undefined,
      "friends",
      undefined,
    ]);
    // The key is gone, not set to nothing: a file has no "undefined".
    expect(Object.keys(after.guests[0] ?? {})).not.toContain("groupId");
    expect(ProjectSchema.safeParse(after).success).toBe(true);
  });

  test("returns null for a group that does not exist", () => {
    expect(removeGroup(party(), "nobody")).toBeNull();
  });

  test("does not modify the project it was given", () => {
    const project = party();
    const before = structuredClone(project);

    removeGroup(project, "family");

    expect(project).toEqual(before);
  });
});

describe("putting guests in a group", () => {
  test("moves the chosen guests and leaves the others", () => {
    const project = party();
    const after = apply(
      project,
      setGroupOfGuests(project, ["bruno", "dario"], "friends"),
    );

    expect(after.guests.map((guest) => guest.groupId)).toEqual([
      "family",
      "friends",
      "friends",
      "friends",
    ]);
  });

  test("takes guests out of their group", () => {
    const project = party();
    const after = apply(project, setGroupOfGuests(project, ["anna"], null));

    expect(Object.keys(after.guests[0] ?? {})).not.toContain("groupId");
    expect(after.guests[1]?.groupId).toBe("family");
  });

  test.each([
    ["the guests are there already", ["anna", "bruno"], "family"],
    ["the guest has no group already", ["dario"], null],
    ["the group does not exist", ["anna"], "nobody"],
    ["no guest is chosen", [], "friends"],
    ["the guest does not exist", ["nobody"], "friends"],
  ])("returns null when %s", (_label, guestIds, groupId) => {
    expect(setGroupOfGuests(party(), guestIds, groupId)).toBeNull();
  });

  test("keeps the guests that did not move as the same objects", () => {
    const project = party();
    const change = setGroupOfGuests(project, ["dario"], "family");

    expect(change?.guests[0]).toBe(project.guests[0]);
    expect(change?.guests[3]).not.toBe(project.guests[3]);
  });
});

describe("the size of each group", () => {
  test("counts the guests, and zero for an empty group", () => {
    const project = party();
    const withEmpty = apply(project, {
      groups: [
        ...project.groups,
        { id: "empty", name: "Empty", color: "gray" },
      ],
    });

    expect([...groupSizes(withEmpty)]).toEqual([
      ["family", 2],
      ["friends", 1],
      ["empty", 0],
    ]);
  });
});

describe("finding a group by name", () => {
  test.each(["Family", "family", "  FAMILY ", "fámily"])(
    "finds Family as %j",
    (name) => {
      expect(findGroupByName(party().groups, name)?.id).toBe("family");
    },
  );

  test("finds nothing for another name", () => {
    expect(findGroupByName(party().groups, "Famil")).toBeUndefined();
  });
});

describe("groups that break the rules in a file", () => {
  test("a guest of a group that does not exist is in no group", () => {
    const project = party();
    const broken = apply(project, {
      guests: [
        ...project.guests,
        { id: "eva", firstName: "Eva", lastName: "Sample", groupId: "gone" },
      ],
    });

    const fixed = withConsistentGroups(broken);

    expect(fixed.guests.at(-1)).toEqual({
      id: "eva",
      firstName: "Eva",
      lastName: "Sample",
    });
    expect(fixed.guests[0]).toBe(project.guests[0]);
  });

  test("of two groups with one id, the first stays", () => {
    const project = party();
    const broken = apply(project, {
      groups: [
        ...project.groups,
        { id: "family", name: "Again", color: "red" },
      ],
    });

    expect(withConsistentGroups(broken).groups).toEqual(project.groups);
  });

  test("a project that keeps the rules is returned as it is", async () => {
    await fc.assert(
      fc.property(anyProject, (project) => {
        expect(withConsistentGroups(project)).toBe(project);
      }),
    );
  });

  test("what the group functions produce needs no repair", () => {
    let project = party();
    const added = addGroup(project, "Colleagues");
    project = apply(project, added.ok ? added.change : null);
    project = apply(project, setGroupOfGuests(project, ["dario"], "friends"));
    project = apply(project, removeGroup(project, "family"));

    expect(withConsistentGroups(project)).toBe(project);
    expect(ProjectSchema.safeParse(project).success).toBe(true);
  });
});
