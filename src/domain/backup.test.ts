import * as fc from "fast-check";
import { describe, expect, test } from "vitest";

import {
  allProjectsBackupFileName,
  BACKUP_FORMAT,
  BACKUP_FORMAT_VERSION,
  createBackup,
  needsBackupReminder,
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
    ["a list", [validProject]],
    [
      "an object with a schema version that is no number",
      { schemaVersion: "2" },
    ],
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

  test("a backup of a newer format that is laid out differently", () => {
    const newer = {
      format: "seat-planner-backup",
      formatVersion: BACKUP_FORMAT_VERSION + 1,
      data: [],
    };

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

describe("a file with one stored record, without the envelope", () => {
  const stored = createProject({
    name: "Garden party",
    units: "metric",
    now: NOW,
  });

  test("is read as a backup of that one project", () => {
    expect(parseBackup(JSON.stringify(stored, null, 2))).toEqual({
      ok: true,
      projects: [stored],
    });
  });

  test("any project is read back equal to the original", async () => {
    await fc.assert(
      fc.property(anyProject, (project) => {
        expect(parseBackup(JSON.stringify(project))).toEqual({
          ok: true,
          projects: [project],
        });
      }),
    );
  });

  test("is refused when it comes from a newer application", () => {
    const newer = { ...stored, schemaVersion: CURRENT_SCHEMA_VERSION + 1 };

    expect(parseBackup(JSON.stringify(newer))).toEqual({
      ok: false,
      failure: { kind: "newer-version" },
    });
  });

  test("is refused when it is damaged, with the reasons", () => {
    const damaged = { ...stored, guests: "nobody" };

    const result = parseBackup(JSON.stringify(damaged));

    expect(result).toMatchObject({
      ok: false,
      failure: { kind: "invalid-project", index: 0 },
    });
  });

  test("a backup envelope is never taken for one, whatever else it holds", () => {
    const odd = { ...stored, format: BACKUP_FORMAT };

    expect(parseBackup(JSON.stringify(odd))).toEqual({
      ok: false,
      failure: { kind: "not-a-backup" },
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

  test("the date is the day of the user, not of universal time", () => {
    // Half past midnight on the user's clock, whatever the time zone is.
    const afterMidnight = new Date(2027, 0, 5, 0, 30);

    expect(allProjectsBackupFileName(afterMidnight)).toBe(
      "seat-planner-backup-2027-01-05.json",
    );
    expect(allProjectsBackupFileName(new Date(2027, 11, 31, 23, 59))).toBe(
      "seat-planner-backup-2027-12-31.json",
    );
  });
});

describe("the backup reminder", () => {
  const created = new Date("2026-12-01T10:00:00.000Z");
  const dayAfter = (days: number) =>
    new Date(created.getTime() + days * 24 * 60 * 60 * 1000);
  const guests = [{ id: "a", firstName: "Anna", lastName: "Example" }];

  function projectWithGuests() {
    return {
      ...createProject({ name: "Garden party", units: "metric", now: created }),
      guests,
      updatedAt: dayAfter(1).toISOString(),
    };
  }

  test("an empty project never needs one", () => {
    const empty = createProject({
      name: "Garden party",
      units: "metric",
      now: created,
    });

    expect(needsBackupReminder(empty, dayAfter(30))).toBe(false);
  });

  test("a project that was never backed up gets one after seven days", () => {
    expect(needsBackupReminder(projectWithGuests(), dayAfter(7))).toBe(false);
    expect(needsBackupReminder(projectWithGuests(), dayAfter(8))).toBe(true);
  });

  test("a fresh backup silences it", () => {
    const project = {
      ...projectWithGuests(),
      updatedAt: dayAfter(20).toISOString(),
      lastBackupAt: dayAfter(20).toISOString(),
    };

    expect(needsBackupReminder(project, dayAfter(40))).toBe(false);
  });

  test("it returns when the project changed after a backup that is a week old", () => {
    const project = {
      ...projectWithGuests(),
      lastBackupAt: dayAfter(2).toISOString(),
      updatedAt: dayAfter(3).toISOString(),
    };

    expect(needsBackupReminder(project, dayAfter(8))).toBe(false);
    expect(needsBackupReminder(project, dayAfter(10))).toBe(true);
  });
});
