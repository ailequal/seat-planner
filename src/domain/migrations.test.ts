import * as fc from "fast-check";
import { describe, expect, test } from "vitest";

import { migrateProject } from "./migrations.ts";
import {
  CURRENT_SCHEMA_VERSION,
  createProject,
  ProjectSchema,
} from "./project.ts";
import { project as anyProject } from "./testing/arbitraries.ts";

describe("stored projects of every past format", () => {
  // One file per schema version, as the application of that time saved it.
  // A new format adds a file here and never edits the old ones.
  const fixtures = import.meta.glob<{ default: unknown }>(
    "./fixtures/project-v*.json",
    { eager: true },
  );
  const files = Object.keys(fixtures);

  test("there is a fixture for every schema version", () => {
    const versions = files
      .map((name) => Number(/project-v(\d+)\.json$/.exec(name)?.[1]))
      .sort((a, b) => a - b);

    expect(versions).toEqual(
      Array.from({ length: CURRENT_SCHEMA_VERSION }, (_, index) => index + 1),
    );
  });

  test.each(files)("%s opens in the current format", (name) => {
    const raw = fixtures[name]?.default;

    const result = migrateProject(raw);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.project.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
      expect(result.project.name).toBe("Sample wedding");
      expect(result.project.guests.length).toBeGreaterThan(0);
      expect(ProjectSchema.safeParse(result.project).success).toBe(true);
    }
  });
});

describe("a project of version 1", () => {
  const fixtures = import.meta.glob<{ default: unknown }>(
    "./fixtures/project-v1.json",
    { eager: true },
  );
  const raw = fixtures["./fixtures/project-v1.json"]?.default;

  test("gets empty lists of groups and of rules, and is marked to be saved", () => {
    const result = migrateProject(raw);

    expect(result).toMatchObject({ ok: true, migrated: true });
    expect(result.ok && result.project.groups).toEqual([]);
    expect(result.ok && result.project.rules).toEqual([]);
  });

  test("gets no details on its guests, who are stored as they were", () => {
    const result = migrateProject(raw);
    const [guest] = result.ok ? result.project.guests : [];

    expect(Object.keys(guest ?? {}).sort()).toEqual([
      "firstName",
      "id",
      "lastName",
    ]);
  });

  test("keeps its guests, its venue and its seating as they were", () => {
    const before = raw as Record<string, unknown>;
    const result = migrateProject(raw);

    expect(result.ok && result.project).toMatchObject({
      id: before.id,
      revision: before.revision,
      guests: before.guests,
      areas: before.areas,
      tables: before.tables,
      fixtures: before.fixtures,
      assignments: before.assignments,
    });
  });

  test("is not modified by the upgrade", () => {
    const before = structuredClone(raw);

    migrateProject(raw);

    expect(raw).toEqual(before);
    expect(raw).not.toHaveProperty("groups");
    expect(raw).not.toHaveProperty("rules");
  });
});

describe("a project in the current format", () => {
  test("is returned unchanged and not marked as migrated", async () => {
    await fc.assert(
      fc.property(anyProject, (project) => {
        expect(migrateProject(project)).toEqual({
          ok: true,
          project,
          migrated: false,
        });
      }),
    );
  });

  test("is never modified by the check", () => {
    const project = createProject({ name: "Garden party", units: "us" });
    const before = structuredClone(project);

    migrateProject(project);

    expect(project).toEqual(before);
  });
});

describe("a project whose seating breaks the rules", () => {
  const base = {
    ...createProject({ name: "Edited by hand", units: "metric" as const }),
    guests: ["a", "b", "c", "d"].map((id) => ({
      id,
      firstName: id,
      lastName: "Guest",
    })),
    tables: [
      {
        id: "t2",
        label: "Table for two",
        capacity: 2,
        x: 0,
        y: 0,
        rotation: 0,
        shape: "round" as const,
        diameter: 100,
      },
    ],
  };

  test("is brought in line when it is read, and marked to be saved", () => {
    const edited = {
      ...base,
      assignments: [
        { guestId: "a", tableId: "t2", seatIndex: 0 },
        // The same seat again.
        { guestId: "b", tableId: "t2", seatIndex: 0 },
        // One guest too many for the table.
        { guestId: "c", tableId: "t2", seatIndex: 1 },
        // A guest and a table that do not exist.
        { guestId: "nobody", tableId: "t2" },
        { guestId: "d", tableId: "nowhere" },
      ],
    };

    const result = migrateProject(edited);

    expect(result).toMatchObject({ ok: true, migrated: true });
    expect(result.ok && result.project.assignments).toEqual([
      { guestId: "a", tableId: "t2", seatIndex: 0 },
      { guestId: "b", tableId: "t2" },
    ]);
  });

  test("a seat number past the last seat is dropped and the guest keeps the table", () => {
    const result = migrateProject({
      ...base,
      assignments: [{ guestId: "a", tableId: "t2", seatIndex: 7 }],
    });

    expect(result.ok && result.project.assignments).toEqual([
      { guestId: "a", tableId: "t2" },
    ]);
  });

  test("a guest keeps the first of two assignments", () => {
    const result = migrateProject({
      ...base,
      assignments: [
        { guestId: "a", tableId: "t2", seatIndex: 1 },
        { guestId: "a", tableId: "t2", seatIndex: 0 },
      ],
    });

    expect(result.ok && result.project.assignments).toEqual([
      { guestId: "a", tableId: "t2", seatIndex: 1 },
    ]);
  });
});

describe("a project whose groups break the rules", () => {
  test("is brought in line when it is read, and marked to be saved", () => {
    const edited = {
      ...createProject({ name: "Edited by hand", units: "metric" as const }),
      groups: [{ id: "family", name: "Family", color: "teal" }],
      guests: [
        { id: "a", firstName: "A", lastName: "Guest", groupId: "family" },
        { id: "b", firstName: "B", lastName: "Guest", groupId: "gone" },
      ],
    };

    const result = migrateProject(edited);

    expect(result).toMatchObject({ ok: true, migrated: true });
    expect(result.ok && result.project.guests).toEqual([
      { id: "a", firstName: "A", lastName: "Guest", groupId: "family" },
      { id: "b", firstName: "B", lastName: "Guest" },
    ]);
  });

  test.each([
    ["a color that is not in the palette", { color: "blue" }],
    ["a name without a visible character", { name: " " }],
  ])("a group with %s is refused", (_label, change) => {
    const result = migrateProject({
      ...createProject({ name: "Edited by hand", units: "metric" as const }),
      groups: [{ id: "family", name: "Family", color: "teal", ...change }],
    });

    expect(result).toMatchObject({ ok: false, failure: { kind: "invalid" } });
  });
});

describe("a project whose rules break their own rules", () => {
  const base = {
    ...createProject({ name: "Edited by hand", units: "metric" as const }),
    guests: ["a", "b"].map((id) => ({ id, firstName: id, lastName: "Guest" })),
  };

  test("is brought in line when it is read, and marked to be saved", () => {
    const result = migrateProject({
      ...base,
      rules: [
        { id: "1", kind: "together", guestIds: ["a", "b"] },
        { id: "2", kind: "apart", guestIds: ["b", "a"] },
        { id: "3", kind: "apart", guestIds: ["a", "gone"] },
        { id: "4", kind: "apart", guestIds: ["a", "a"] },
      ],
    });

    expect(result).toMatchObject({ ok: true, migrated: true });
    expect(result.ok && result.project.rules).toEqual([
      { id: "1", kind: "together", guestIds: ["a", "b"] },
    ]);
  });

  test.each([
    ["a kind that does not exist", { kind: "near" }],
    ["one guest only", { guestIds: ["a"] }],
    ["three guests", { guestIds: ["a", "b", "a"] }],
  ])("a rule with %s is refused", (_label, change) => {
    const result = migrateProject({
      ...base,
      rules: [{ id: "1", kind: "together", guestIds: ["a", "b"], ...change }],
    });

    expect(result).toMatchObject({ ok: false, failure: { kind: "invalid" } });
  });
});

describe("a guest with details in a file", () => {
  test("keeps them, and a detail of the wrong kind is refused", () => {
    const base = createProject({ name: "By hand", units: "metric" as const });
    const guest = { id: "a", firstName: "A", lastName: "Guest" };

    const kept = migrateProject({
      ...base,
      guests: [{ ...guest, meal: "", child: false, notes: "Note" }],
    });
    const refused = migrateProject({
      ...base,
      guests: [{ ...guest, child: "yes" }],
    });

    expect(kept).toMatchObject({ ok: true, migrated: false });
    expect(kept.ok && kept.project.guests).toEqual([
      { ...guest, meal: "", child: false, notes: "Note" },
    ]);
    expect(refused).toMatchObject({ ok: false, failure: { kind: "invalid" } });
  });
});

describe("data that cannot be opened", () => {
  const project = createProject({ name: "Garden party", units: "metric" });

  test.each([
    ["null", null],
    ["a string", "project"],
    ["a list", []],
    ["an object without a version", { name: "Garden party" }],
    [
      "a version that is not a whole number",
      { ...project, schemaVersion: 1.5 },
    ],
    ["a version below 1", { ...project, schemaVersion: 0 }],
  ])("%s is not a project", (_label, raw) => {
    expect(migrateProject(raw)).toEqual({
      ok: false,
      failure: { kind: "not-a-project" },
    });
  });

  test("a project from a newer application is refused with its version", () => {
    const newer = { ...project, schemaVersion: CURRENT_SCHEMA_VERSION + 2 };

    expect(migrateProject(newer)).toEqual({
      ok: false,
      failure: {
        kind: "newer-version",
        foundVersion: CURRENT_SCHEMA_VERSION + 2,
      },
    });
  });

  test("a project that breaks the format reports where", () => {
    const broken = { ...project, units: "cubits", name: "" };

    const result = migrateProject(broken);

    expect(result).toMatchObject({ ok: false, failure: { kind: "invalid" } });
    const issues =
      !result.ok && result.failure.kind === "invalid"
        ? result.failure.issues
        : [];
    expect(issues.some((issue) => issue.startsWith("units"))).toBe(true);
    expect(issues.some((issue) => issue.startsWith("name"))).toBe(true);
  });
});
