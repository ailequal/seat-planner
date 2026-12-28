import * as fc from "fast-check";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { createBackup, parseBackup, serializeBackup } from "@/domain/backup.ts";
import {
  createProject,
  type Project,
  ProjectSchema,
  reviseProject,
} from "@/domain/project.ts";
import { project as anyProject } from "@/domain/testing/arbitraries.ts";
import { readJournal, writeJournal } from "@/storage/journal.ts";
import * as repository from "@/storage/projectRepository.ts";
import {
  readAllRawProjects,
  readRawProject,
  writeProject,
} from "@/storage/projectRepository.ts";
import { getLastProjectId, setLastProjectId } from "@/storage/settings.ts";
import { resetBrowserStorage } from "@/test/storage.ts";

import {
  backupProjects,
  createNewProject,
  createSample,
  deleteProject,
  downloadRawProject,
  duplicateProject,
  listProjects,
  renameProject,
  restoreBackup,
} from "./projectLibrary.ts";

// Capture what would be downloaded instead of touching the DOM.
const downloads: { fileName: string; text: string }[] = [];
vi.mock("@/storage/download.ts", () => ({
  downloadTextFile: (fileName: string, text: string) => {
    downloads.push({ fileName, text });
  },
}));

async function storedProjects(): Promise<Project[]> {
  return (await readAllRawProjects()).map(([, raw]) => raw as Project);
}

async function storedNames(): Promise<string[]> {
  return (await storedProjects()).map((project) => project.name).sort();
}

/** The parts of a project that a backup and a restore must preserve. */
function content(project: Project) {
  const {
    guests,
    groups,
    areas,
    tables,
    fixtures,
    assignments,
    rules,
    units,
    eventDate,
  } = project;
  return {
    guests,
    groups,
    areas,
    tables,
    fixtures,
    assignments,
    rules,
    units,
    eventDate,
  };
}

beforeEach(() => {
  resetBrowserStorage();
  downloads.length = 0;
});

describe("creating", () => {
  test("stores a new empty project and returns its id", async () => {
    const id = await createNewProject({ name: "Garden party", units: "us" });

    expect(await readRawProject(id)).toMatchObject({
      id,
      name: "Garden party",
      units: "us",
      guests: [],
    });
  });

  test("numbers a name that is already used", async () => {
    await createNewProject({ name: "Garden party", units: "metric" });
    await createNewProject({ name: "Garden party", units: "metric" });

    expect(await storedNames()).toEqual(["Garden party", "Garden party (2)"]);
  });
});

describe("creating the sample", () => {
  const texts = {
    hall: "Hall",
    terrace: "Terrace",
    garden: "Garden",
    table: "Table",
    headTable: "Head table",
    danceFloor: "Dance floor",
    bar: "Bar",
    buffet: "Buffet",
    family: "Family",
    friends: "Friends",
    colleagues: "Colleagues",
    vegetarian: "Vegetarian",
    noGluten: "No gluten",
    highChair: "High chair",
  };

  test("stores a valid project with guests, tables and seats", async () => {
    const id = await createSample({
      name: "Sample wedding",
      units: "metric",
      texts,
    });

    const stored = await readRawProject(id);
    expect(ProjectSchema.safeParse(stored).success).toBe(true);
    expect(stored).toMatchObject({ id, name: "Sample wedding", revision: 0 });
    expect((stored as Project).guests).toHaveLength(44);
    expect((stored as Project).assignments).toHaveLength(42);
  });

  test("a second sample gets its own name and leaves the first alone", async () => {
    const first = await createSample({
      name: "Sample wedding",
      units: "metric",
      texts,
    });
    const before = await readRawProject(first);

    await createSample({ name: "Sample wedding", units: "metric", texts });

    expect(await storedNames()).toEqual([
      "Sample wedding",
      "Sample wedding (2)",
    ]);
    expect(await readRawProject(first)).toEqual(before);
  });
});

describe("listing", () => {
  test("shows the most recently changed project first", async () => {
    const older = createProject({
      name: "Older",
      units: "metric",
      now: new Date("2026-01-01T00:00:00.000Z"),
    });
    const newer = createProject({
      name: "Newer",
      units: "metric",
      now: new Date("2026-06-01T00:00:00.000Z"),
    });
    await writeProject(older);
    await writeProject(newer);

    const list = await listProjects();

    expect(list.map((item) => item.status === "ok" && item.name)).toEqual([
      "Newer",
      "Older",
    ]);
  });

  test("counts guests and tables", async () => {
    const project = createProject({ name: "Garden party", units: "metric" });
    await writeProject({
      ...project,
      guests: [
        { id: "g1", firstName: "Anna", lastName: "Example" },
        { id: "g2", firstName: "Bruno", lastName: "Sample" },
      ],
      tables: [
        {
          id: "t1",
          label: "Table 1",
          capacity: 8,
          x: 0,
          y: 0,
          rotation: 0,
          shape: "round",
          diameter: 150,
        },
      ],
    });

    const [summary] = await listProjects();

    expect(summary).toMatchObject({ guestCount: 2, tableCount: 1 });
  });

  test("lists a record that cannot be opened, after the others", async () => {
    const good = createProject({ name: "Good", units: "metric" });
    const broken = { ...createProject({ name: "Broken", units: "metric" }) };
    await writeProject({ ...broken, tables: "x" } as unknown as Project);
    await writeProject(good);
    await writeProject({
      ...createProject({ name: "Future", units: "metric" }),
      schemaVersion: 99,
    } as unknown as Project);

    const list = await listProjects();

    expect(list.map((item) => item.status)).toEqual([
      "ok",
      expect.stringMatching(/unreadable|newer-version/),
      expect.stringMatching(/unreadable|newer-version/),
    ]);
    expect(list.map((item) => item.status).sort()).toEqual([
      "newer-version",
      "ok",
      "unreadable",
    ]);
  });

  test("recovers journaled work before listing", async () => {
    const project = createProject({ name: "Garden party", units: "metric" });
    await writeProject(project);
    writeJournal(reviseProject(project, { name: "Typed before closing" }));

    const [summary] = await listProjects();

    expect(summary).toMatchObject({ name: "Typed before closing" });
  });

  test("shows journaled work also when storage refuses to take it", async () => {
    const project = createProject({ name: "Garden party", units: "metric" });
    await writeProject(project);
    writeJournal(
      reviseProject(project, {
        name: "Typed before closing",
        guests: [{ id: "g1", firstName: "Anna", lastName: "Example" }],
      }),
    );
    const refusal = vi
      .spyOn(repository, "writeProject")
      .mockRejectedValue(new Error("The disk is full."));

    const [summary] = await listProjects();

    refusal.mockRestore();
    expect(summary).toMatchObject({
      name: "Typed before closing",
      guestCount: 1,
    });
    // Nothing was written, and the journal still holds the work.
    expect(await readRawProject(project.id)).toEqual(project);
    expect(readJournal(project.id)).toMatchObject({
      name: "Typed before closing",
    });
  });

  test("read without recovery shows journaled work and writes nothing", async () => {
    const project = createProject({ name: "Garden party", units: "metric" });
    await writeProject(project);
    const typed = reviseProject(project, { name: "Typed before closing" });
    writeJournal(typed);
    const writes = vi.spyOn(repository, "writeProject");

    const [summary] = await listProjects({ recover: false });

    expect(summary).toMatchObject({ name: "Typed before closing" });
    expect(writes).not.toHaveBeenCalled();
    writes.mockRestore();
    expect(await readRawProject(project.id)).toEqual(project);
    expect(readJournal(project.id)).toEqual(typed);
  });

  test("lists a project as one from a newer version when its journal comes from one", async () => {
    const project = createProject({ name: "Garden party", units: "metric" });
    await writeProject(project);
    const fromLater = { ...project, schemaVersion: 99, name: "From later" };
    localStorage.setItem(
      `seat-planner:journal:${project.id}`,
      JSON.stringify(fromLater),
    );

    // The stored copy can be read, but the project does not open, cannot be
    // changed and is in no backup. A row like any other would hide that.
    expect(await listProjects()).toEqual([
      { id: project.id, status: "newer-version" },
    ]);
    expect(await listProjects({ recover: false })).toEqual([
      { id: project.id, status: "newer-version" },
    ]);

    expect(await readRawProject(project.id)).toEqual(project);
    expect(readJournal(project.id)).toEqual(fromLater);
  });
});

describe("renaming", () => {
  test("refuses a name that would break the format, and changes nothing", async () => {
    const id = await createNewProject({
      name: "Garden party",
      units: "metric",
    });
    const before = await readRawProject(id);

    await expect(renameProject(id, "   ")).rejects.toThrow("break the format");

    expect(await readRawProject(id)).toEqual(before);
  });

  test("changes the name and raises the revision", async () => {
    const id = await createNewProject({
      name: "Garden party",
      units: "metric",
    });

    expect(await renameProject(id, "Garden wedding")).toEqual({ ok: true });

    expect(await readRawProject(id)).toMatchObject({
      name: "Garden wedding",
      revision: 1,
    });
  });

  test("reports a project that does not exist", async () => {
    expect(await renameProject("missing", "Name")).toEqual({
      ok: false,
      reason: "not-found",
    });
  });

  test("leaves an unreadable record untouched", async () => {
    const project = createProject({ name: "Broken", units: "metric" });
    const broken = { ...project, tables: "x" } as unknown as Project;
    await writeProject(broken);

    expect(await renameProject(project.id, "Fixed")).toEqual({
      ok: false,
      reason: "not-found",
    });
    expect(await readRawProject(project.id)).toEqual(broken);
  });
});

describe("duplicating", () => {
  test("creates a copy with the same content and a numbered name", async () => {
    await fc.assert(
      fc.asyncProperty(anyProject, async (project) => {
        resetBrowserStorage();
        await writeProject(project);

        const result = await duplicateProject(project.id);

        expect(result.ok).toBe(true);
        const all = await storedProjects();
        expect(all).toHaveLength(2);
        const copy = all.find((item) => item.id !== project.id);
        expect(copy && content(copy)).toEqual(content(project));
        expect(copy?.name).not.toBe(project.name);
        expect(await readRawProject(project.id)).toEqual(project);
      }),
      { numRuns: 25 },
    );
  });

  test("reports a project that does not exist", async () => {
    expect(await duplicateProject("missing")).toEqual({
      ok: false,
      reason: "not-found",
    });
  });
});

describe("work that a crashed tab left in the journal", () => {
  /** A stored project, and a journal one revision ahead with a guest added. */
  async function crashedWithUnsavedGuest() {
    const stored = createProject({ name: "Garden party", units: "metric" });
    await writeProject(stored);
    const typed = reviseProject(stored, {
      guests: [{ id: "g1", firstName: "Anna", lastName: "Example" }],
    });
    writeJournal(typed);
    return stored;
  }

  test("is saved before a rename, so neither is lost", async () => {
    const stored = await crashedWithUnsavedGuest();

    expect(await renameProject(stored.id, "Garden wedding")).toEqual({
      ok: true,
    });

    const after = (await readRawProject(stored.id)) as Project;
    expect(after.name).toBe("Garden wedding");
    expect(after.guests).toHaveLength(1);
    expect(after.revision).toBe(stored.revision + 2);
    expect(readJournal(stored.id)).toBeUndefined();
  });

  test("is not written over by a rename when storage refuses to take it", async () => {
    const stored = await crashedWithUnsavedGuest();
    // The recovery write is refused. A later write would go through.
    const refusal = vi
      .spyOn(repository, "writeProject")
      .mockRejectedValueOnce(new Error("The disk is full."));

    await expect(renameProject(stored.id, "Garden wedding")).rejects.toThrow(
      "The disk is full.",
    );

    refusal.mockRestore();
    // Nothing was changed, and the journal still holds the guest.
    expect(await readRawProject(stored.id)).toEqual(stored);
    expect(readJournal(stored.id)).toMatchObject({
      guests: [{ firstName: "Anna" }],
    });
  });

  test("is in the backup file even when storage refuses to take it", async () => {
    const stored = await crashedWithUnsavedGuest();
    const refusal = vi
      .spyOn(repository, "writeProject")
      .mockRejectedValue(new Error("The disk is full."));

    expect(await backupProjects("1.0.0", stored.id)).toBe(1);

    refusal.mockRestore();
    const result = parseBackup(downloads[0]?.text ?? "");
    expect(result.ok && result.projects[0]?.guests).toHaveLength(1);
    expect(readJournal(stored.id)).toBeDefined();
  });

  test("from a newer version blocks a rename and is left untouched", async () => {
    const stored = createProject({ name: "Garden party", units: "metric" });
    await writeProject(stored);
    const fromTheFuture = {
      ...reviseProject(stored, { name: "Newer" }),
      schemaVersion: 99,
    };
    localStorage.setItem(
      `seat-planner:journal:${stored.id}`,
      JSON.stringify(fromTheFuture),
    );

    expect(await renameProject(stored.id, "Garden wedding")).toEqual({
      ok: false,
      reason: "newer-version",
    });

    expect(await readRawProject(stored.id)).toEqual(stored);
    expect(readJournal(stored.id)).toEqual(fromTheFuture);
  });

  test("from a newer version is what the download of the project holds", async () => {
    const stored = createProject({ name: "Garden party", units: "metric" });
    await writeProject(stored);
    const fromTheFuture = {
      ...reviseProject(stored, { name: "Newer" }),
      schemaVersion: 99,
    };
    localStorage.setItem(
      `seat-planner:journal:${stored.id}`,
      JSON.stringify(fromTheFuture),
    );

    expect(await downloadRawProject(stored.id)).toBe(true);

    // The latest work, which this version cannot read, and not the older
    // stored copy.
    expect(downloads).toHaveLength(1);
    expect(JSON.parse(downloads[0]?.text ?? "null")).toEqual(fromTheFuture);
    expect(await readRawProject(stored.id)).toEqual(stored);
    expect(readJournal(stored.id)).toEqual(fromTheFuture);
  });

  test("is not needed for the download of a damaged record", async () => {
    const damaged = { id: "broken", schemaVersion: 3, name: 7 };
    await repository.writeProject(damaged as unknown as Project);

    expect(await downloadRawProject("broken")).toBe(true);

    expect(JSON.parse(downloads[0]?.text ?? "null")).toEqual(damaged);
    expect(await downloadRawProject("missing")).toBe(false);
  });

  test("is in the backup file", async () => {
    const stored = await crashedWithUnsavedGuest();

    await backupProjects("1.0.0", stored.id);

    const result = parseBackup(downloads[0]?.text ?? "");
    expect(result.ok && result.projects[0]?.guests).toHaveLength(1);
    expect(((await readRawProject(stored.id)) as Project).guests).toHaveLength(
      1,
    );
  });

  test("is in a duplicate", async () => {
    const stored = await crashedWithUnsavedGuest();

    const copy = await duplicateProject(stored.id);

    expect(copy.ok).toBe(true);
    if (copy.ok) {
      expect(((await readRawProject(copy.id)) as Project).guests).toHaveLength(
        1,
      );
    }
  });
});

describe("recording a backup", () => {
  test("does not change when each project was last changed", async () => {
    const older = {
      ...createProject({ name: "Older", units: "metric" as const }),
      updatedAt: "2026-01-01T10:00:00.000Z",
    };
    const newer = {
      ...createProject({ name: "Newer", units: "metric" as const }),
      updatedAt: "2026-06-01T10:00:00.000Z",
    };
    await writeProject(older);
    await writeProject(newer);

    await backupProjects("1.0.0");

    const list = await listProjects();
    expect(list.map((entry) => entry.status === "ok" && entry.name)).toEqual([
      "Newer",
      "Older",
    ]);
    const after = (await readRawProject(older.id)) as Project;
    expect(after.updatedAt).toBe("2026-01-01T10:00:00.000Z");
    expect(after.lastBackupAt).toBeDefined();
    expect(after.revision).toBe(older.revision + 1);
  });
});

describe("deleting", () => {
  test("removes the remembered view and a journal copy that was set aside", async () => {
    const project = createProject({ name: "Garden party", units: "metric" });
    await writeProject(project);
    localStorage.setItem(`seat-planner:view:${project.id}`, "{}");
    localStorage.setItem(`seat-planner:unreadable-journal:${project.id}`, "{}");
    localStorage.setItem("seat-planner:view:another", "{}");

    await deleteProject(project.id);

    expect(Object.keys(localStorage)).toEqual(["seat-planner:view:another"]);
  });

  test("removes the project, its journal and the last-project marker", async () => {
    const project = createProject({ name: "Garden party", units: "metric" });
    await writeProject(project);
    writeJournal(project);
    setLastProjectId(project.id);

    expect(await deleteProject(project.id)).toEqual({ ok: true });

    expect(await readAllRawProjects()).toEqual([]);
    expect(readJournal(project.id)).toBeUndefined();
    expect(getLastProjectId()).toBeNull();
  });

  test("a deleted project does not come back from the journal", async () => {
    const project = createProject({ name: "Garden party", units: "metric" });
    await writeProject(project);
    writeJournal(reviseProject(project, { name: "Newer" }));

    await deleteProject(project.id);

    expect(await listProjects()).toEqual([]);
  });

  test("removes a record that cannot be read", async () => {
    const project = createProject({ name: "Broken", units: "metric" });
    await writeProject({ ...project, tables: "x" } as unknown as Project);

    expect(await deleteProject(project.id)).toEqual({ ok: true });
    expect(await readAllRawProjects()).toEqual([]);
  });

  test("leaves other projects alone", async () => {
    const keep = createProject({ name: "Keep", units: "metric" });
    const drop = createProject({ name: "Drop", units: "metric" });
    await writeProject(keep);
    await writeProject(drop);

    await deleteProject(drop.id);

    expect(await storedProjects()).toEqual([keep]);
  });
});

describe("backing up", () => {
  test("one project goes into a file named after it", async () => {
    const id = await createNewProject({
      name: "Garden party",
      units: "metric",
    });
    await createNewProject({ name: "City hall", units: "metric" });

    const count = await backupProjects("0.1.0", id);

    expect(count).toBe(1);
    expect(downloads).toHaveLength(1);
    expect(downloads[0]?.fileName).toBe("garden-party.seatplan.json");
    const parsed = parseBackup(downloads[0]?.text ?? "");
    expect(parsed.ok && parsed.projects.map((p) => p.name)).toEqual([
      "Garden party",
    ]);
  });

  test("all projects go into one dated file", async () => {
    await createNewProject({ name: "Garden party", units: "metric" });
    await createNewProject({ name: "City hall", units: "us" });

    const count = await backupProjects("0.1.0");

    expect(count).toBe(2);
    expect(downloads[0]?.fileName).toMatch(
      /^seat-planner-backup-\d{4}-\d{2}-\d{2}\.json$/,
    );
    const parsed = parseBackup(downloads[0]?.text ?? "");
    expect(parsed.ok && parsed.projects.map((p) => p.name).sort()).toEqual([
      "City hall",
      "Garden party",
    ]);
  });

  test("records the time of the backup on each project", async () => {
    const id = await createNewProject({
      name: "Garden party",
      units: "metric",
    });

    await backupProjects("0.1.0");

    const stored = (await readRawProject(id)) as Project;
    expect(stored.lastBackupAt).toBeDefined();
    expect(ProjectSchema.safeParse(stored).success).toBe(true);
  });

  test("downloads nothing when there is no project", async () => {
    expect(await backupProjects("0.1.0")).toBe(0);
    expect(downloads).toEqual([]);
  });

  test("skips records that cannot be read", async () => {
    await createNewProject({ name: "Good", units: "metric" });
    const broken = createProject({ name: "Broken", units: "metric" });
    await writeProject({ ...broken, tables: "x" } as unknown as Project);

    expect(await backupProjects("0.1.0")).toBe(1);
  });
});

describe("restoring", () => {
  test("stores nothing when the browser refuses, so a second try leaves no doubles", async () => {
    const backup = serializeBackup(
      createBackup(
        ["One", "Two", "Three"].map((name) =>
          createProject({ name, units: "metric" }),
        ),
        "1.0.0",
      ),
    );
    // The projects go to storage together, in one step.
    const together = vi
      .spyOn(repository, "writeProjects")
      .mockRejectedValueOnce(new Error("The disk is full."));
    const oneByOne = vi.spyOn(repository, "writeProject");

    await expect(restoreBackup(backup)).rejects.toThrow("The disk is full.");
    expect(await readAllRawProjects()).toEqual([]);
    expect(oneByOne).not.toHaveBeenCalled();

    expect(await restoreBackup(backup)).toEqual({ ok: true, count: 3 });
    expect(await storedNames()).toEqual(["One", "Three", "Two"]);
    expect(together).toHaveBeenCalledTimes(2);
    together.mockRestore();
    oneByOne.mockRestore();
  });

  test("a backup that is deleted and restored gives the same content", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(anyProject, { minLength: 1, maxLength: 3 }),
        async (projects) => {
          resetBrowserStorage();
          const text = serializeBackup(createBackup(projects, "0.1.0"));

          const result = await restoreBackup(text);

          expect(result).toEqual({ ok: true, count: projects.length });
          const restored = await storedProjects();
          expect(restored.map(content)).toEqual(
            expect.arrayContaining(projects.map(content)),
          );
          expect(restored).toHaveLength(projects.length);
          for (const project of restored) {
            expect(ProjectSchema.safeParse(project).success).toBe(true);
          }
        },
      ),
      { numRuns: 25 },
    );
  });

  test("never replaces an existing project", async () => {
    const id = await createNewProject({
      name: "Garden party",
      units: "metric",
    });
    await backupProjects("0.1.0", id);
    await renameProject(id, "Changed after the backup");
    const before = await readRawProject(id);

    await restoreBackup(downloads[0]?.text ?? "");

    expect(await readRawProject(id)).toEqual(before);
    expect(await storedNames()).toEqual([
      "Changed after the backup",
      "Garden party",
    ]);
  });

  test("numbers a restored project whose name is taken", async () => {
    const id = await createNewProject({
      name: "Garden party",
      units: "metric",
    });
    await backupProjects("0.1.0", id);

    await restoreBackup(downloads[0]?.text ?? "");
    await restoreBackup(downloads[0]?.text ?? "");

    expect(await storedNames()).toEqual([
      "Garden party",
      "Garden party (2)",
      "Garden party (3)",
    ]);
  });

  test("gives every restored project a new id", async () => {
    const id = await createNewProject({
      name: "Garden party",
      units: "metric",
    });
    await backupProjects("0.1.0", id);

    await restoreBackup(downloads[0]?.text ?? "");

    const ids = (await storedProjects()).map((project) => project.id);
    expect(new Set(ids).size).toBe(2);
  });

  test.each([
    ["text that is not JSON", "hello", "not-json"],
    ["a JSON file of another kind", '{"name":"package"}', "not-a-backup"],
    [
      "a backup from a newer version",
      JSON.stringify({
        ...createBackup(
          [createProject({ name: "Future", units: "metric" })],
          "9.0.0",
        ),
        formatVersion: 99,
      }),
      "newer-version",
    ],
  ])("refuses %s and changes nothing", async (_label, text, kind) => {
    const id = await createNewProject({
      name: "Garden party",
      units: "metric",
    });
    const before = await readAllRawProjects();

    const result = await restoreBackup(text);

    expect(result).toMatchObject({ ok: false, failure: { kind } });
    expect(await readAllRawProjects()).toEqual(before);
    expect(await readRawProject(id)).toBeDefined();
  });

  test("a file with one damaged project restores none of them", async () => {
    const good = createProject({ name: "Good", units: "metric" });
    const damaged = {
      ...createProject({ name: "Bad", units: "metric" }),
      guests: 5,
    };
    const text = JSON.stringify({
      ...createBackup([good], "0.1.0"),
      projects: [good, damaged],
    });

    const result = await restoreBackup(text);

    expect(result).toMatchObject({
      ok: false,
      failure: { kind: "invalid-project", index: 1 },
    });
    expect(await readAllRawProjects()).toEqual([]);
  });
});
