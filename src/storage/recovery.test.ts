import { beforeEach, describe, expect, test } from "vitest";

import {
  createProject,
  CURRENT_SCHEMA_VERSION,
  type Project,
  reviseProject,
} from "@/domain/project.ts";
import { resetBrowserStorage } from "@/test/storage.ts";

import {
  clearJournal,
  listJournalIds,
  readJournal,
  writeJournal,
} from "./journal.ts";
import {
  readAllRawProjects,
  readRawProject,
  removeProject,
  writeProject,
} from "./projectRepository.ts";
import {
  decideJournal,
  recoverAllProjects,
  recoverProject,
} from "./recovery.ts";

function projectAtRevision(revision: number, name = "Garden party"): Project {
  let project = createProject({ name, units: "metric" });
  for (let index = 0; index < revision; index += 1) {
    project = reviseProject(project, { name: `${name} ${index + 1}` });
  }
  return project;
}

beforeEach(() => {
  resetBrowserStorage();
});

describe("the project repository", () => {
  test("stores a project and reads it back unchanged", async () => {
    const project = projectAtRevision(3);

    await writeProject(project);

    expect(await readRawProject(project.id)).toEqual(project);
  });

  test("returns undefined for a project that does not exist", async () => {
    expect(await readRawProject("missing")).toBeUndefined();
  });

  test("replaces the record with the same id", async () => {
    const first = projectAtRevision(0);
    const second = reviseProject(first, { name: "Renamed" });

    await writeProject(first);
    await writeProject(second);

    expect(await readAllRawProjects()).toEqual([[first.id, second]]);
  });

  test("removes a project", async () => {
    const project = projectAtRevision(0);
    await writeProject(project);

    await removeProject(project.id);

    expect(await readAllRawProjects()).toEqual([]);
  });
});

describe("the journal", () => {
  test("stores a project and reads it back unchanged", () => {
    const project = projectAtRevision(2);

    expect(writeJournal(project)).toBe(true);

    expect(readJournal(project.id)).toEqual(project);
    expect(listJournalIds()).toEqual([project.id]);
  });

  test("keeps one copy per project", () => {
    const first = projectAtRevision(1, "First");
    const second = projectAtRevision(1, "Second");

    writeJournal(first);
    writeJournal(second);
    clearJournal(first.id);

    expect(listJournalIds()).toEqual([second.id]);
    expect(readJournal(first.id)).toBeUndefined();
  });

  test("ignores other keys in localStorage", () => {
    localStorage.setItem("i18nextLng", "it");
    localStorage.setItem("seat-planner:welcome-seen", "yes");

    expect(listJournalIds()).toEqual([]);
  });

  test("reads damaged text as no journal", () => {
    localStorage.setItem("seat-planner:journal:abc", "{not json");

    expect(readJournal("abc")).toBeUndefined();
  });

  test("reports a refused write instead of throwing", () => {
    const fullStorage = {
      setItem: () => {
        throw new DOMException("Quota exceeded", "QuotaExceededError");
      },
    } as unknown as Storage;

    expect(writeJournal(projectAtRevision(0), fullStorage)).toBe(false);
  });
});

describe("decideJournal", () => {
  const stored = projectAtRevision(5);
  const newer = reviseProject(stored, { name: "Newer" });
  const older = { ...stored, revision: 4, name: "Older" };

  test("a newer journal replaces the stored copy", () => {
    expect(decideJournal(stored, newer)).toEqual({
      action: "apply",
      project: newer,
    });
  });

  test("an older journal does not", () => {
    expect(decideJournal(stored, older)).toEqual({ action: "discard" });
  });

  test("a journal of the same revision does not", () => {
    expect(decideJournal(stored, stored)).toEqual({ action: "discard" });
  });

  test("a journal is applied when the stored copy is gone", () => {
    expect(decideJournal(undefined, newer)).toEqual({
      action: "apply",
      project: newer,
    });
  });

  test.each([
    ["damaged", { ...newer, guests: "everyone" }],
    ["not a project", "hello"],
  ])("a journal that is %s is discarded", (_label, journal) => {
    expect(decideJournal(stored, journal)).toEqual({ action: "discard" });
  });

  test("a journal from a newer application is kept, with or without a stored copy", () => {
    const fromTheFuture = {
      ...newer,
      schemaVersion: CURRENT_SCHEMA_VERSION + 1,
    };

    expect(decideJournal(stored, fromTheFuture)).toEqual({
      action: "keep-journal",
    });
    expect(decideJournal(undefined, fromTheFuture)).toEqual({
      action: "keep-journal",
    });
  });

  test("an unreadable stored copy is never overwritten", () => {
    const unreadable = { ...stored, tables: "broken" };

    expect(decideJournal(unreadable, newer)).toEqual({ action: "keep-both" });
  });
});

describe("recoverProject", () => {
  test("a newer journal copy replaces the stored copy and is then removed", async () => {
    const stored = projectAtRevision(5);
    const newer = reviseProject(stored, { name: "Typed just before closing" });
    await writeProject(stored);
    writeJournal(newer);

    expect(await recoverProject(stored.id)).toBe(true);

    expect(await readRawProject(stored.id)).toEqual(newer);
    expect(readJournal(stored.id)).toBeUndefined();
  });

  test("an older journal copy is removed and changes nothing", async () => {
    const older = projectAtRevision(4);
    const stored = reviseProject(older, { name: "Already saved" });
    await writeProject(stored);
    writeJournal(older);

    expect(await recoverProject(stored.id)).toBe(false);

    expect(await readRawProject(stored.id)).toEqual(stored);
    expect(readJournal(stored.id)).toBeUndefined();
  });

  test("an unreadable stored copy is left untouched, and so is the journal", async () => {
    const good = projectAtRevision(5);
    const unreadable = { ...good, tables: "broken" } as unknown as Project;
    const newer = reviseProject(good, { name: "Newer" });
    await writeProject(unreadable);
    writeJournal(newer);

    expect(await recoverProject(good.id)).toBe(false);

    expect(await readRawProject(good.id)).toEqual(unreadable);
    expect(readJournal(good.id)).toEqual(newer);
  });

  test("a journal from a newer application is left untouched, and so is the stored copy", async () => {
    const stored = projectAtRevision(5);
    const fromTheFuture = {
      ...reviseProject(stored, { name: "Written by a newer version" }),
      schemaVersion: CURRENT_SCHEMA_VERSION + 1,
    };
    await writeProject(stored);
    localStorage.setItem(
      `seat-planner:journal:${stored.id}`,
      JSON.stringify(fromTheFuture),
    );

    expect(await recoverProject(stored.id)).toBe(false);

    expect(await readRawProject(stored.id)).toEqual(stored);
    expect(readJournal(stored.id)).toEqual(fromTheFuture);
  });

  test("does nothing without a journal", async () => {
    const stored = projectAtRevision(1);
    await writeProject(stored);

    expect(await recoverProject(stored.id)).toBe(false);
    expect(await readRawProject(stored.id)).toEqual(stored);
  });
});

describe("recoverAllProjects", () => {
  test("recovers every project whose journal is newer", async () => {
    const first = projectAtRevision(2, "First");
    const firstNewer = reviseProject(first, { name: "First, edited" });
    const second = projectAtRevision(2, "Second");
    const untouched = projectAtRevision(2, "Untouched");
    await writeProject(first);
    await writeProject(second);
    await writeProject(untouched);
    writeJournal(firstNewer);
    writeJournal(second);

    const recovered = await recoverAllProjects();

    expect(recovered).toEqual([first.id]);
    expect(await readRawProject(first.id)).toEqual(firstNewer);
    expect(await readRawProject(second.id)).toEqual(second);
    expect(await readRawProject(untouched.id)).toEqual(untouched);
    expect(listJournalIds()).toEqual([]);
  });

  test("brings back a project that only the journal still holds", async () => {
    const project = projectAtRevision(3);
    writeJournal(project);

    expect(await recoverAllProjects()).toEqual([project.id]);
    expect(await readRawProject(project.id)).toEqual(project);
  });
});
