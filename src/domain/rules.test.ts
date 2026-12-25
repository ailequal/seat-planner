import * as fc from "fast-check";
import { describe, expect, test } from "vitest";

import { removeGuests } from "./guests.ts";
import {
  createProject,
  type Project,
  ProjectSchema,
  type Rule,
} from "./project.ts";
import {
  brokenRules,
  changeRuleKind,
  findRule,
  removeRule,
  ruleStatuses,
  setRule,
  withConsistentRules,
} from "./rules.ts";
import { project as anyProject } from "./testing/arbitraries.ts";

/**
 * Four guests and two tables. Anna and Bruno should sit together. Carla and
 * Dario should sit apart. Nobody is seated.
 */
function party(): Project {
  return {
    ...createProject({ name: "Garden party", units: "metric" }),
    guests: ["anna", "bruno", "carla", "dario"].map((id) => ({
      id,
      firstName: id,
      lastName: "Guest",
    })),
    tables: ["t1", "t2"].map((id, index) => ({
      id,
      label: id,
      capacity: 4,
      x: index * 300,
      y: 0,
      rotation: 0,
      shape: "round" as const,
      diameter: 150,
    })),
    rules: [
      { id: "couple", kind: "together", guestIds: ["anna", "bruno"] },
      { id: "feud", kind: "apart", guestIds: ["carla", "dario"] },
    ],
  };
}

/** The party with guests at tables, as `{ anna: "t1" }`. */
function seated(places: Record<string, string>): Project {
  return {
    ...party(),
    assignments: Object.entries(places).map(([guestId, tableId]) => ({
      guestId,
      tableId,
    })),
  };
}

const states = (project: Project) =>
  Object.fromEntries(
    ruleStatuses(project).map((status) => [status.rule.id, status.state]),
  );

describe("setting a rule", () => {
  test("adds a rule between two guests", () => {
    const project = party();
    const result = setRule(project, "anna", "carla", "apart");

    expect(result.ok && result.rule).toMatchObject({
      kind: "apart",
      guestIds: ["anna", "carla"],
    });
    expect(result.ok && result.change.rules).toHaveLength(3);
    expect(
      ProjectSchema.safeParse({
        ...project,
        ...(result.ok ? result.change : null),
      }).success,
    ).toBe(true);
  });

  test("changes the kind of the rule a pair has, in either order", () => {
    const result = setRule(party(), "bruno", "anna", "apart");

    expect(result.ok && result.change.rules).toEqual([
      { id: "couple", kind: "apart", guestIds: ["anna", "bruno"] },
      { id: "feud", kind: "apart", guestIds: ["carla", "dario"] },
    ]);
  });

  test.each([
    ["one guest twice", "anna", "anna", "together", "same-guest"],
    ["a guest who does not exist", "anna", "nobody", "apart", "not-found"],
    ["the rule the pair has", "bruno", "anna", "together", "no-change"],
  ] as const)("refuses %s", (_label, first, second, kind, reason) => {
    expect(setRule(party(), first, second, kind)).toEqual({
      ok: false,
      reason,
    });
  });

  test("does not modify the project it was given", () => {
    const project = party();
    const before = structuredClone(project);

    setRule(project, "anna", "carla", "apart");
    setRule(project, "anna", "bruno", "apart");

    expect(project).toEqual(before);
  });
});

describe("changing the kind of a rule", () => {
  test("keeps the rule and its guests", () => {
    const result = changeRuleKind(party(), "feud", "together");

    expect(result.ok && result.rule).toEqual({
      id: "feud",
      kind: "together",
      guestIds: ["carla", "dario"],
    });
  });

  test("reports a rule that does not exist, and a kind it has already", () => {
    expect(changeRuleKind(party(), "gone", "apart")).toEqual({
      ok: false,
      reason: "not-found",
    });
    expect(changeRuleKind(party(), "feud", "apart")).toEqual({
      ok: false,
      reason: "no-change",
    });
  });
});

describe("removing a rule", () => {
  test("leaves the other rules", () => {
    expect(removeRule(party(), "couple")?.rules.map((rule) => rule.id)).toEqual(
      ["feud"],
    );
  });

  test("returns null for a rule that does not exist", () => {
    expect(removeRule(party(), "gone")).toBeNull();
  });
});

describe("finding the rule of a pair", () => {
  test("works in either order", () => {
    const { rules } = party();

    expect(findRule(rules, "anna", "bruno")?.id).toBe("couple");
    expect(findRule(rules, "bruno", "anna")?.id).toBe("couple");
    expect(findRule(rules, "anna", "carla")).toBeUndefined();
  });
});

describe("how a rule stands", () => {
  test("is open while one of the two has no table", () => {
    expect(states(party())).toEqual({ couple: "open", feud: "open" });
    expect(states(seated({ anna: "t1", carla: "t1" }))).toEqual({
      couple: "open",
      feud: "open",
    });
  });

  test("together is kept at one table and broken at two", () => {
    expect(states(seated({ anna: "t1", bruno: "t1" })).couple).toBe("kept");
    expect(states(seated({ anna: "t1", bruno: "t2" })).couple).toBe("broken");
  });

  test("apart is kept at two tables and broken at one", () => {
    expect(states(seated({ carla: "t1", dario: "t2" })).feud).toBe("kept");
    expect(states(seated({ carla: "t2", dario: "t2" })).feud).toBe("broken");
  });

  test("a seat at the table makes no difference", () => {
    const project = seated({ carla: "t1", dario: "t1" });
    project.assignments = [
      { guestId: "carla", tableId: "t1", seatIndex: 0 },
      { guestId: "dario", tableId: "t1" },
    ];

    expect(states(project).feud).toBe("broken");
  });

  test("asks for nothing while one of the two is not coming", () => {
    const project = seated({ anna: "t1", carla: "t1" });
    const declined = (ids: string[]): Project => ({
      ...project,
      guests: project.guests.map((guest) =>
        ids.includes(guest.id) ? { ...guest, reply: "no" as const } : guest,
      ),
    });

    // Bruno of the couple, then Dario of the feud, then both of a pair.
    expect(states(declined(["bruno"]))).toEqual({
      couple: "absent",
      feud: "open",
    });
    expect(states(declined(["dario"])).feud).toBe("absent");
    expect(states(declined(["carla", "dario"])).feud).toBe("absent");
    expect(brokenRules(declined(["bruno", "dario"]))).toEqual([]);
  });

  test("counts again when the guest comes after all", () => {
    const project: Project = {
      ...seated({ anna: "t1", bruno: "t2" }),
    };
    project.guests = project.guests.map((guest) =>
      guest.id === "bruno" ? { ...guest, reply: "yes" as const } : guest,
    );

    expect(states(project).couple).toBe("broken");
  });

  test("comes with the two guests of the rule", () => {
    const [first] = ruleStatuses(party());

    expect(first?.guests.map((guest) => guest.id)).toEqual(["anna", "bruno"]);
  });

  test("the broken rules are those that the seating breaks", () => {
    const project = seated({
      anna: "t1",
      bruno: "t2",
      carla: "t1",
      dario: "t2",
    });

    expect(brokenRules(project).map((status) => status.rule.id)).toEqual([
      "couple",
    ]);
    expect(brokenRules(party())).toEqual([]);
  });
});

describe("removing a guest", () => {
  test("removes the rules about them and keeps the others", () => {
    const project = party();
    const change = removeGuests(project, ["bruno"]);

    expect(change?.rules).toEqual([
      { id: "feud", kind: "apart", guestIds: ["carla", "dario"] },
    ]);
    const after = { ...project, ...change };
    expect(ProjectSchema.safeParse(after).success).toBe(true);
    expect(withConsistentRules(after)).toBe(after);
  });
});

describe("rules that break their own rules in a file", () => {
  const withRules = (rules: Rule[]): Project => ({ ...party(), rules });

  test.each([
    [
      "a rule about a guest who does not exist",
      { id: "x", kind: "apart", guestIds: ["anna", "gone"] },
    ],
    [
      "a rule about one guest twice",
      { id: "x", kind: "together", guestIds: ["anna", "anna"] },
    ],
    [
      "a second rule about the same two guests",
      { id: "x", kind: "apart", guestIds: ["bruno", "anna"] },
    ],
    [
      "a second rule with the same id",
      { id: "couple", kind: "apart", guestIds: ["anna", "carla"] },
    ],
  ] as [string, Rule][])("%s is dropped", (_label, extra) => {
    const project = party();

    expect(
      withConsistentRules(withRules([...project.rules, extra])).rules,
    ).toEqual(project.rules);
  });

  test("a project that keeps the rules is returned as it is", async () => {
    await fc.assert(
      fc.property(anyProject, (project) => {
        expect(withConsistentRules(project)).toBe(project);
      }),
    );
  });

  test("what the rule functions produce needs no repair", () => {
    let project = party();
    const added = setRule(project, "anna", "dario", "apart");
    project = { ...project, ...(added.ok ? added.change : null) };
    const changed = changeRuleKind(project, "feud", "together");
    project = { ...project, ...(changed.ok ? changed.change : null) };
    project = { ...project, ...removeRule(project, "couple") };

    expect(project.rules).toHaveLength(2);
    expect(withConsistentRules(project)).toBe(project);
    expect(ProjectSchema.safeParse(project).success).toBe(true);
  });
});
