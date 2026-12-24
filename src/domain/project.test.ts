import * as fc from "fast-check";
import { describe, expect, test } from "vitest";

import {
  copyProject,
  createProject,
  CURRENT_SCHEMA_VERSION,
  ProjectSchema,
  recordProjectFact,
  reviseProject,
} from "./project.ts";
import { project as anyProject } from "./testing/arbitraries.ts";

const NOW = new Date("2026-12-24T10:00:00.000Z");
const LATER = new Date("2026-12-24T11:00:00.000Z");

/** A name with at least one visible character, as the format requires. */
const visibleName = fc
  .string({ minLength: 1 })
  .filter((value) => /\S/.test(value));

describe("createProject", () => {
  test("creates an empty, valid project", () => {
    const project = createProject({
      name: "Garden party",
      units: "us",
      now: NOW,
    });

    expect(ProjectSchema.safeParse(project).success).toBe(true);
    expect(project).toMatchObject({
      schemaVersion: CURRENT_SCHEMA_VERSION,
      revision: 0,
      name: "Garden party",
      units: "us",
      createdAt: "2026-12-24T10:00:00.000Z",
      updatedAt: "2026-12-24T10:00:00.000Z",
      guests: [],
      areas: [],
      tables: [],
      fixtures: [],
      assignments: [],
    });
  });

  test("gives every project its own id", () => {
    const first = createProject({ name: "A", units: "metric" });
    const second = createProject({ name: "A", units: "metric" });

    expect(first.id).not.toBe(second.id);
  });
});

describe("reviseProject", () => {
  test("applies the change, raises the revision and refreshes the time", () => {
    const project = createProject({
      name: "Garden party",
      units: "metric",
      now: NOW,
    });

    const revised = reviseProject(project, { name: "Garden wedding" }, LATER);

    expect(revised).toMatchObject({
      id: project.id,
      name: "Garden wedding",
      revision: 1,
      createdAt: "2026-12-24T10:00:00.000Z",
      updatedAt: "2026-12-24T11:00:00.000Z",
    });
  });

  test("leaves the original untouched", () => {
    const project = createProject({
      name: "Garden party",
      units: "metric",
      now: NOW,
    });

    reviseProject(project, { name: "Garden wedding" }, LATER);

    expect(project.name).toBe("Garden party");
    expect(project.revision).toBe(0);
  });

  test("always produces a valid project with a higher revision", async () => {
    await fc.assert(
      fc.property(anyProject, visibleName, (project, name) => {
        const revised = reviseProject(project, { name }, LATER);

        expect(ProjectSchema.safeParse(revised).success).toBe(true);
        expect(revised.revision).toBe(project.revision + 1);
      }),
    );
  });
});

describe("recordProjectFact", () => {
  test("raises the revision and keeps the modification time", () => {
    const project = createProject({ name: "X", units: "metric", now: NOW });

    const noted = recordProjectFact(project, {
      lastBackupAt: LATER.toISOString(),
    });

    expect(noted.revision).toBe(project.revision + 1);
    expect(noted.updatedAt).toBe(project.updatedAt);
    expect(noted.lastBackupAt).toBe(LATER.toISOString());
    expect(ProjectSchema.safeParse(noted).success).toBe(true);
  });
});

describe("copyProject", () => {
  test("keeps the content under a new id and name", async () => {
    await fc.assert(
      fc.property(anyProject, (project) => {
        const copy = copyProject(project, "Copy", LATER);

        expect(copy.id).not.toBe(project.id);
        expect(copy.name).toBe("Copy");
        expect(copy.guests).toEqual(project.guests);
        expect(copy.groups).toEqual(project.groups);
        expect(copy.tables).toEqual(project.tables);
        expect(copy.assignments).toEqual(project.assignments);
        expect(copy.rules).toEqual(project.rules);
        expect(ProjectSchema.safeParse(copy).success).toBe(true);
      }),
    );
  });

  test("is created now, not when the original was", () => {
    const project = createProject({ name: "X", units: "metric", now: NOW });

    expect(copyProject(project, "Copy", LATER)).toMatchObject({
      createdAt: LATER.toISOString(),
      updatedAt: LATER.toISOString(),
      revision: 0,
    });
  });

  test("starts as never backed up", () => {
    const project = {
      ...createProject({ name: "Garden party", units: "metric", now: NOW }),
      lastBackupAt: NOW.toISOString(),
    };

    expect(copyProject(project, "Copy", LATER)).not.toHaveProperty(
      "lastBackupAt",
    );
  });

  test("starts as never exported", () => {
    const project = {
      ...createProject({ name: "Garden party", units: "metric", now: NOW }),
      lastExportAt: NOW.toISOString(),
    };

    expect(copyProject(project, "Copy", LATER)).not.toHaveProperty(
      "lastExportAt",
    );
  });
});

describe("the project format", () => {
  const valid = createProject({
    name: "Garden party",
    units: "metric",
    now: NOW,
  });

  test.each([
    ["an empty name", { name: "" }],
    ["a name made only of spaces", { name: "   " }],
    ["unknown units", { units: "cubits" }],
    ["a negative revision", { revision: -1 }],
    ["an event date that is not a calendar date", { eventDate: "next June" }],
    ["a time that is not a timestamp", { updatedAt: "yesterday" }],
    ["guests that are not a list", { guests: {} }],
    [
      "a table with no seats",
      {
        tables: [
          {
            id: "t",
            label: "T",
            capacity: 0,
            x: 0,
            y: 0,
            rotation: 0,
            shape: "round",
            diameter: 150,
          },
        ],
      },
    ],
    [
      "a table of an unknown shape",
      {
        tables: [
          {
            id: "t",
            label: "T",
            capacity: 8,
            x: 0,
            y: 0,
            rotation: 0,
            shape: "star",
            diameter: 150,
          },
        ],
      },
    ],
    [
      "an area of an unknown kind",
      {
        areas: [
          {
            id: "a",
            name: "A",
            kind: "underwater",
            x: 0,
            y: 0,
            width: 100,
            depth: 100,
          },
        ],
      },
    ],
    [
      "an area with no width",
      {
        areas: [
          {
            id: "a",
            name: "A",
            kind: "indoor",
            x: 0,
            y: 0,
            width: 0,
            depth: 100,
          },
        ],
      },
    ],
  ])("refuses %s", (_label, change) => {
    expect(ProjectSchema.safeParse({ ...valid, ...change }).success).toBe(
      false,
    );
  });
});
