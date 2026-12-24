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
