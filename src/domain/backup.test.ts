import * as fc from "fast-check";
import { describe, expect, test } from "vitest";

import {
  allProjectsBackupFileName,
  BACKUP_FORMAT,
  BACKUP_FORMAT_VERSION,
  createBackup,
  parseBackup,
  projectBackupFileName,
  serializeBackup,
} from "./backup.ts";
import { CURRENT_SCHEMA_VERSION, createProject } from "./project.ts";
import { project as anyProject } from "./testing/arbitraries.ts";

const NOW = new Date("2026-12-24T10:00:00.000Z");

describe("backup round trip", () => {
  test("a backup that is written and read gives projects equal to the originals", async () => {
    await fc.assert(
      fc.property(
        fc.array(anyProject, { minLength: 1, maxLength: 4 }),
        (projects) => {
          const text = serializeBackup(createBackup(projects, "1.2.3", NOW));

          const result = parseBackup(text);

          expect(result).toEqual({ ok: true, projects });
        },
      ),
    );
  });

  test("the file records the application version and the time of the backup", () => {
    const project = createProject({
      name: "Garden party",
      units: "metric",
      now: NOW,
    });

    const backup = createBackup([project], "0.1.0", NOW);

    expect(backup).toMatchObject({
      format: BACKUP_FORMAT,
      formatVersion: BACKUP_FORMAT_VERSION,
      appVersion: "0.1.0",
      exportedAt: "2026-12-24T10:00:00.000Z",
    });
  });
});

describe("files that must be refused", () => {
  const validProject = createProject({
    name: "Garden party",
    units: "metric",
    now: NOW,
  });
  const validBackup = createBackup([validProject], "0.1.0", NOW);

  test("text that is not JSON", () => {
    expect(parseBackup("first name;last name\nAnna;Rossi")).toEqual({
      ok: false,
      failure: { kind: "not-json" },
    });
  });

  test("a file that was cut short", () => {
    const text = serializeBackup(validBackup);

    expect(parseBackup(text.slice(0, text.length / 2))).toEqual({
      ok: false,
      failure: { kind: "not-json" },
    });
  });

  test.each([
    ["a JSON file of another kind", { name: "package", version: "1.0.0" }],
    ["a bare project without the backup envelope", validProject],
    ["a list", [validProject]],
    ["null", null],
  ])("%s", (_label, content) => {
    expect(parseBackup(JSON.stringify(content))).toEqual({
      ok: false,
      failure: { kind: "not-a-backup" },
    });
  });

  test("a backup with no project", () => {
    expect(
      parseBackup(JSON.stringify({ ...validBackup, projects: [] })),
    ).toEqual({
      ok: false,
      failure: { kind: "empty" },
    });
  });

  test("a backup written by a newer backup format", () => {
    const newer = { ...validBackup, formatVersion: BACKUP_FORMAT_VERSION + 1 };

    expect(parseBackup(JSON.stringify(newer))).toEqual({
      ok: false,
      failure: { kind: "newer-version" },
    });
  });

  test("a backup whose project comes from a newer application", () => {
    const newer = {
      ...validBackup,
      projects: [
        { ...validProject, schemaVersion: CURRENT_SCHEMA_VERSION + 1 },
      ],
    };

    expect(parseBackup(JSON.stringify(newer))).toEqual({
      ok: false,
      failure: { kind: "newer-version" },
    });
  });

  test("a backup with one damaged project, even when the others are fine", () => {
    const damaged = { ...validProject, guests: "everyone" };
    const text = JSON.stringify({
      ...validBackup,
      projects: [validProject, damaged],
    });

    const result = parseBackup(text);

    expect(result).toMatchObject({
      ok: false,
      failure: { kind: "invalid-project", index: 1 },
    });
  });

  test("a backup with an entry that is not a project", () => {
    const text = JSON.stringify({ ...validBackup, projects: ["hello"] });

    expect(parseBackup(text)).toMatchObject({
      ok: false,
      failure: { kind: "invalid-project", index: 0 },
    });
  });
});

describe("file names", () => {
  test("a project backup is named after the project", () => {
    const project = createProject({
      name: "Città Alta & Friends",
      units: "metric",
    });

    expect(projectBackupFileName(project)).toBe(
      "citta-alta-friends.seatplan.json",
    );
  });

  test("a name with no usable character falls back to a default", () => {
    const project = createProject({ name: "🎉🎉", units: "metric" });

    expect(projectBackupFileName(project)).toBe("project.seatplan.json");
  });

  test("the backup of all projects carries the date", () => {
    expect(allProjectsBackupFileName(NOW)).toBe(
      "seat-planner-backup-2026-12-24.json",
    );
  });
});
