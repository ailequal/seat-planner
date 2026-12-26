import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import {
  createProject,
  CURRENT_SCHEMA_VERSION,
  type Project,
  reviseProject,
} from "@/domain/project.ts";
import {
  clearJournal,
  readJournal,
  readJournalAside,
  writeJournal,
} from "@/storage/journal.ts";
import * as repository from "@/storage/projectRepository.ts";
import { readRawProject, writeProject } from "@/storage/projectRepository.ts";
import { getLastProjectId } from "@/storage/settings.ts";
import { resetBrowserStorage } from "@/test/storage.ts";

import {
  closeProject,
  configureProjectSession,
  deleteUnreadableCopy,
  installPageLifecycle,
  markOpenProjectBackedUp,
  markOpenProjectExported,
  onUnsavedWorkAtClose,
  openProject,
  saveBeforePageGoesAway,
} from "./projectSession.ts";
import { changeProject, undo, useProjectStore } from "./projectStore.ts";
import { useSessionStore } from "./sessionStore.ts";

/** Short delays keep the tests fast while still exercising the timers. */
const SAVE_DELAY_MS = 20;

async function stored(projectId: string): Promise<Project> {
  return (await readRawProject(projectId)) as Project;
}

function openName(): string | undefined {
  return useProjectStore.getState().project?.name;
}

async function seed(name = "Garden party"): Promise<Project> {
  const project = createProject({ name, units: "metric" });
  await writeProject(project);
  return project;
}

beforeEach(() => {
  resetBrowserStorage();
  configureProjectSession({ saveDelayMs: SAVE_DELAY_MS, retryDelayMs: 40 });
});

afterEach(async () => {
  await closeProject();
  configureProjectSession({});
});

describe("opening", () => {
  test("loads the stored project", async () => {
    const project = await seed();

    await openProject(project.id);

    expect(useSessionStore.getState()).toMatchObject({
      status: "ready",
      projectId: project.id,
      readOnly: false,
      saveState: "saved",
    });
    expect(useProjectStore.getState().project).toEqual(project);
    expect(getLastProjectId()).toBe(project.id);
  });

  test("reports a project that does not exist", async () => {
    await openProject("missing");

    expect(useSessionStore.getState().status).toBe("not-found");
    expect(useProjectStore.getState().project).toBeNull();
  });

  test("reports an unreadable record and leaves it untouched", async () => {
    const project = await seed();
    const broken = { ...project, tables: "broken" } as unknown as Project;
    await writeProject(broken);

    await openProject(project.id);

    expect(useSessionStore.getState()).toMatchObject({
      status: "unreadable",
      unreadableRecord: broken,
    });
    expect(useProjectStore.getState().project).toBeNull();
    expect(await readRawProject(project.id)).toEqual(broken);
  });

  test("reports a record from a newer application and leaves it untouched", async () => {
    const project = await seed();
    const newer = { ...project, schemaVersion: 99 } as unknown as Project;
    await writeProject(newer);

    await openProject(project.id);

    expect(useSessionStore.getState().status).toBe("newer-version");
    expect(await readRawProject(project.id)).toEqual(newer);
  });

  test("recovers work that a closed tab left in the journal", async () => {
    const project = await seed();
    const unsaved = { ...project, name: "Typed before closing", revision: 7 };
    writeJournal(unsaved);

    await openProject(project.id);

    expect(openName()).toBe("Typed before closing");
    expect(await stored(project.id)).toEqual(unsaved);
    expect(readJournal(project.id)).toBeUndefined();
  });

  test("opening another project closes and saves the first", async () => {
    const first = await seed("First");
    const second = await seed("Second");
    await openProject(first.id);
    changeProject({ name: "First, edited" });

    await openProject(second.id);

    expect(openName()).toBe("Second");
    expect((await stored(first.id)).name).toBe("First, edited");
  });

  test("open and close calls made in a burst end in the last state asked for", async () => {
    const project = await seed();

    // React mounts, unmounts and mounts a screen again in development.
    void openProject(project.id);
    void closeProject();
    await openProject(project.id);

    expect(useSessionStore.getState()).toMatchObject({
      status: "ready",
      readOnly: false,
    });
    expect(openName()).toBe("Garden party");
  });
});

describe("saving", () => {
  test("an edit reaches storage after the save delay", async () => {
    const project = await seed();
    await openProject(project.id);

    changeProject({ name: "Garden wedding" });

    expect(useSessionStore.getState().saveState).toBe("saving");
    expect((await stored(project.id)).name).toBe("Garden party");

    await vi.waitFor(() => {
      expect(useSessionStore.getState().saveState).toBe("saved");
    });
    expect((await stored(project.id)).name).toBe("Garden wedding");
  });

  test("each save is announced to the other tabs, which may show the same project", async () => {
    const project = await seed();
    await openProject(project.id);
    // A second channel of the same name stands for another tab.
    const otherTab = new BroadcastChannel("seat-planner:projects");
    const heard = new Promise((resolve) => {
      otherTab.onmessage = (event) => resolve(event.data);
    });

    changeProject({ name: "Garden wedding" });

    try {
      expect(await heard).toBe("changed");
      expect(await readRawProject(project.id)).toMatchObject({
        name: "Garden wedding",
      });
    } finally {
      otherTab.close();
    }
  });

  test("an undo reaches storage too", async () => {
    const project = await seed();
    await openProject(project.id);
    changeProject({ name: "Garden wedding" });

    undo();

    // The edit was revision 1. The undo is revision 2, with the old name.
    await vi.waitFor(async () => {
      expect((await stored(project.id)).revision).toBe(2);
    });
    expect((await stored(project.id)).name).toBe("Garden party");
  });

  test("closing saves at once, without waiting for the delay", async () => {
    const project = await seed();
    configureProjectSession({ saveDelayMs: 60_000 });
    await openProject(project.id);
    changeProject({ name: "Garden wedding" });

    await closeProject();

    expect((await stored(project.id)).name).toBe("Garden wedding");
    expect(readJournal(project.id)).toBeUndefined();
    expect(useSessionStore.getState().status).toBe("idle");
    expect(useProjectStore.getState().project).toBeNull();
  });

  test("recording a backup is saved", async () => {
    const project = await seed();
    await openProject(project.id);

    markOpenProjectBackedUp(new Date("2026-12-24T10:00:00.000Z"));
    await closeProject();

    expect((await stored(project.id)).lastBackupAt).toBe(
      "2026-12-24T10:00:00.000Z",
    );
  });

  test("recording an export is saved", async () => {
    const project = await seed();
    await openProject(project.id);

    markOpenProjectExported(new Date("2026-12-24T12:00:00.000Z"));
    await closeProject();

    expect((await stored(project.id)).lastExportAt).toBe(
      "2026-12-24T12:00:00.000Z",
    );
  });
});

describe("the journal", () => {
  test("holds every change as soon as it is made", async () => {
    const project = await seed();
    configureProjectSession({ saveDelayMs: 60_000 });
    await openProject(project.id);

    changeProject({ name: "Typed just now" });

    // Synchronous: no await between the change and this check.
    expect(readJournal(project.id)).toMatchObject({
      name: "Typed just now",
      revision: 1,
    });
    expect((await stored(project.id)).name).toBe("Garden party");
  });

  test("always holds the latest of several changes", async () => {
    const project = await seed();
    configureProjectSession({ saveDelayMs: 60_000 });
    await openProject(project.id);

    changeProject({ name: "One" });
    changeProject({ name: "Two" });
    undo();

    expect(readJournal(project.id)).toMatchObject({ name: "One", revision: 3 });
  });

  test("is removed once IndexedDB holds the same change", async () => {
    const project = await seed();
    await openProject(project.id);

    changeProject({ name: "Garden wedding" });

    await vi.waitFor(() => {
      expect(readJournal(project.id)).toBeUndefined();
    });
    expect((await stored(project.id)).name).toBe("Garden wedding");
  });
});

describe("when the page goes away", () => {
  test("unsaved work is in the journal before the function returns", async () => {
    const project = await seed();
    configureProjectSession({ saveDelayMs: 60_000 });
    await openProject(project.id);
    changeProject({ name: "Typed just now" });
    // The edit itself was journaled. That copy is taken away, so that what
    // is found below is what this call wrote.
    clearJournal(project.id);

    saveBeforePageGoesAway();

    // Synchronous: no await between the call and this check.
    expect(readJournal(project.id)).toMatchObject({ name: "Typed just now" });
  });

  test("the journal is removed once the same work is in IndexedDB", async () => {
    const project = await seed();
    configureProjectSession({ saveDelayMs: 60_000 });
    await openProject(project.id);
    changeProject({ name: "Typed just now" });

    saveBeforePageGoesAway();

    await vi.waitFor(async () => {
      expect((await stored(project.id)).name).toBe("Typed just now");
    });
    await vi.waitFor(() => {
      expect(readJournal(project.id)).toBeUndefined();
    });
  });

  test("nothing is written when there is no unsaved work", async () => {
    const project = await seed();
    await openProject(project.id);

    saveBeforePageGoesAway();

    expect(readJournal(project.id)).toBeUndefined();
  });

  test("the work is in the journal while a project is still being closed", async () => {
    const project = await seed();
    // A write that the test finishes by hand, to look at the moment in
    // between: the close has started and the write has not completed.
    let finishWrite: () => void = () => undefined;
    configureProjectSession({
      write: () =>
        new Promise<void>((resolve) => {
          finishWrite = resolve;
        }),
    });
    await openProject(project.id);
    changeProject({ name: "Typed just now" });
    // Without the copy the edit made, so the close has to write its own.
    clearJournal(project.id);

    const closing = closeProject();
    await vi.waitFor(() => {
      expect(readJournal(project.id)).toMatchObject({ name: "Typed just now" });
    });

    finishWrite();
    await closing;
  });
});

describe("when storage refuses a write", () => {
  test("the state says so and the work stays in memory", async () => {
    const project = await seed();
    configureProjectSession({
      saveDelayMs: SAVE_DELAY_MS,
      retryDelayMs: 60_000,
      write: () => Promise.reject(new Error("The disk is full.")),
    });
    await openProject(project.id);

    changeProject({ name: "Not saved yet" });

    await vi.waitFor(() => {
      expect(useSessionStore.getState().saveState).toBe("error");
    });
    expect(openName()).toBe("Not saved yet");
    expect((await stored(project.id)).name).toBe("Garden party");
  });

  test("the write is tried again and succeeds once storage accepts it", async () => {
    const project = await seed();
    let refusals = 2;
    configureProjectSession({
      saveDelayMs: SAVE_DELAY_MS,
      retryDelayMs: 30,
      write: (value) => {
        if (refusals > 0) {
          refusals -= 1;
          return Promise.reject(new Error("The disk is full."));
        }
        return writeProject(value);
      },
    });
    await openProject(project.id);

    changeProject({ name: "Saved in the end" });

    await vi.waitFor(() => {
      expect(useSessionStore.getState().saveState).toBe("saved");
    });
    expect((await stored(project.id)).name).toBe("Saved in the end");
  });

  test("closing keeps the unsaved work in the journal", async () => {
    const project = await seed();
    configureProjectSession({
      saveDelayMs: SAVE_DELAY_MS,
      retryDelayMs: 60_000,
      write: () => Promise.reject(new Error("The disk is full.")),
    });
    await openProject(project.id);
    // The journal refuses the edit, and takes the work again at the close.
    const refuse = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementationOnce(() => {
        throw new DOMException("Full.", "QuotaExceededError");
      });
    changeProject({ name: "Not saved yet" });
    expect(readJournal(project.id)).toBeUndefined();

    await closeProject();
    refuse.mockRestore();

    expect(readJournal(project.id)).toMatchObject({ name: "Not saved yet" });

    // Storage works again: the next open recovers the work.
    configureProjectSession({ saveDelayMs: SAVE_DELAY_MS });
    await openProject(project.id);
    expect(openName()).toBe("Not saved yet");
    expect((await stored(project.id)).name).toBe("Not saved yet");
  });
});

describe("when storage still refuses on the next start", () => {
  test("the work in the journal is opened, not the older stored copy, and the next edit keeps it", async () => {
    const project = await seed();
    const typed = reviseProject(project, { name: "Typed before the crash" });
    writeJournal(typed);
    // The disk is still full: recovery cannot write, and neither can the queue.
    const refusal = vi
      .spyOn(repository, "writeProject")
      .mockRejectedValue(new Error("The disk is full."));
    configureProjectSession({
      saveDelayMs: SAVE_DELAY_MS,
      retryDelayMs: 60_000,
      write: () => Promise.reject(new Error("The disk is full.")),
    });

    await openProject(project.id);

    expect(openName()).toBe("Typed before the crash");
    expect(useSessionStore.getState().status).toBe("ready");
    await vi.waitFor(() => {
      expect(useSessionStore.getState().saveState).toBe("error");
    });

    changeProject({ eventDate: "2027-06-12" });

    // The journal holds the old work and the new edit together.
    expect(readJournal(project.id)).toMatchObject({
      name: "Typed before the crash",
      eventDate: "2027-06-12",
      revision: typed.revision + 1,
    });

    // The disk has room again: closing saves everything.
    refusal.mockRestore();
    configureProjectSession({ saveDelayMs: SAVE_DELAY_MS });
    await closeProject();
    await openProject(project.id);
    expect(await stored(project.id)).toMatchObject({
      name: "Typed before the crash",
      eventDate: "2027-06-12",
    });
  });

  test("the journal stays until the recovered work is saved", async () => {
    const project = await seed();
    writeJournal(reviseProject(project, { name: "Typed before the crash" }));
    const refusal = vi
      .spyOn(repository, "writeProject")
      .mockRejectedValueOnce(new Error("The disk is full."));

    await openProject(project.id);

    // Recovery failed once. The queue then wrote the recovered work.
    await vi.waitFor(async () => {
      expect((await stored(project.id)).name).toBe("Typed before the crash");
    });
    await vi.waitFor(() => {
      expect(readJournal(project.id)).toBeUndefined();
    });
    refusal.mockRestore();
  });
});

describe("a journal written by a newer version", () => {
  test("blocks editing and is left untouched", async () => {
    const project = await seed();
    const fromTheFuture = {
      ...reviseProject(project, { name: "Written by a newer version" }),
      schemaVersion: CURRENT_SCHEMA_VERSION + 1,
    };
    localStorage.setItem(
      `seat-planner:journal:${project.id}`,
      JSON.stringify(fromTheFuture),
    );

    await openProject(project.id);

    expect(useSessionStore.getState()).toMatchObject({
      status: "newer-version",
      unreadableRecord: fromTheFuture,
    });
    expect(useProjectStore.getState().project).toBeNull();
    expect(readJournal(project.id)).toEqual(fromTheFuture);
    expect(await stored(project.id)).toEqual(project);
  });
});

describe("when the browser refuses to read", () => {
  test("the screen is told, in place of loading forever", async () => {
    const project = await seed();
    vi.spyOn(repository, "readRawProject").mockRejectedValue(
      new Error("The database is blocked."),
    );

    await openProject(project.id);

    expect(useSessionStore.getState()).toMatchObject({
      status: "failed",
      projectId: project.id,
    });
    expect(useProjectStore.getState().project).toBeNull();
  });
});

describe("a change made while an older one is being written", () => {
  test("keeps its journal copy until it is saved itself", async () => {
    const project = await seed();
    const finish: (() => void)[] = [];
    configureProjectSession({
      saveDelayMs: 0,
      retryDelayMs: 60_000,
      // Each write waits until the test lets it finish.
      write: (value) =>
        new Promise<void>((resolve) => {
          finish.push(() => {
            void writeProject(value).then(resolve);
          });
        }),
    });
    await openProject(project.id);

    changeProject({ name: "First" });
    await vi.waitFor(() => {
      expect(finish).toHaveLength(1);
    });
    changeProject({ name: "Second" });
    finish[0]?.();
    await vi.waitFor(async () => {
      expect((await stored(project.id)).name).toBe("First");
    });

    // The first write is done, but the journal holds the second change,
    // which storage does not have yet.
    expect(readJournal(project.id)).toMatchObject({ name: "Second" });

    await vi.waitFor(() => {
      expect(finish).toHaveLength(2);
    });
    finish[1]?.();
    await vi.waitFor(() => {
      expect(readJournal(project.id)).toBeUndefined();
    });
    expect((await stored(project.id)).name).toBe("Second");
  });
});

describe("work that neither store takes", () => {
  const refuseEverything = () =>
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Full.", "QuotaExceededError");
    });

  beforeEach(() => {
    configureProjectSession({
      saveDelayMs: SAVE_DELAY_MS,
      retryDelayMs: 60_000,
      write: () => Promise.reject(new Error("The disk is full.")),
    });
  });

  afterEach(() => {
    onUnsavedWorkAtClose(null);
    vi.restoreAllMocks();
  });

  test("is handed over when its project is closed, since memory is the last place that holds it", async () => {
    const project = await seed();
    const rescued: Project[] = [];
    onUnsavedWorkAtClose((unsaved) => rescued.push(unsaved));
    await openProject(project.id);
    refuseEverything();
    changeProject({ name: "Only in memory" });

    await closeProject();

    expect(rescued.map((unsaved) => unsaved.name)).toEqual(["Only in memory"]);
  });

  test("is not handed over when the journal holds it", async () => {
    const project = await seed();
    const rescued: Project[] = [];
    onUnsavedWorkAtClose((unsaved) => rescued.push(unsaved));
    await openProject(project.id);
    changeProject({ name: "In the journal" });

    await closeProject();

    expect(rescued).toEqual([]);
    expect(readJournal(project.id)).toMatchObject({ name: "In the journal" });
  });

  test("makes the browser ask before the tab is closed", async () => {
    const project = await seed();
    const stop = installPageLifecycle();
    await openProject(project.id);
    refuseEverything();
    changeProject({ name: "Only in memory" });

    const closing = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(closing);

    expect(closing.defaultPrevented).toBe(true);
    stop();
  });

  test.each([
    ["the journal holds the work", true],
    ["nothing is unsaved", false],
  ])("the browser does not ask when %s", async (_label, edit) => {
    const project = await seed();
    configureProjectSession({ saveDelayMs: SAVE_DELAY_MS });
    const stop = installPageLifecycle();
    await openProject(project.id);
    if (edit) {
      configureProjectSession({
        saveDelayMs: 60_000,
        write: () => Promise.reject(new Error("The disk is full.")),
      });
      changeProject({ name: "In the journal" });
    }

    const closing = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(closing);

    expect(closing.defaultPrevented).toBe(false);
    stop();
  });
});

describe("an unsaved copy that cannot be read", () => {
  test("is set aside when the project opens, which shows as it was last saved", async () => {
    const project = await seed();
    const damaged = JSON.stringify({ ...project, revision: 9, guests: 7 });
    localStorage.setItem(`seat-planner:journal:${project.id}`, damaged);

    await openProject(project.id);

    expect(useSessionStore.getState()).toMatchObject({
      status: "ready",
      unreadableCopy: true,
    });
    expect(openName()).toBe("Garden party");
    expect(readJournalAside(project.id)).toBe(damaged);

    // An edit does not touch the copy that was set aside.
    changeProject({ name: "Garden wedding" });
    expect(readJournalAside(project.id)).toBe(damaged);
  });

  test("is deleted only when the user asks for it", async () => {
    const project = await seed();
    localStorage.setItem(
      `seat-planner:journal:${project.id}`,
      JSON.stringify({ ...project, guests: 7 }),
    );
    await openProject(project.id);

    // Closing and opening again keeps it.
    await closeProject();
    await openProject(project.id);
    expect(useSessionStore.getState().unreadableCopy).toBe(true);

    deleteUnreadableCopy();

    expect(useSessionStore.getState().unreadableCopy).toBe(false);
    expect(readJournalAside(project.id)).toBeNull();
  });

  test("a project without one says so", async () => {
    const project = await seed();

    await openProject(project.id);

    expect(useSessionStore.getState().unreadableCopy).toBe(false);
  });
});
