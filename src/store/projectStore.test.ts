import { beforeEach, describe, expect, test, vi } from "vitest";

import { createProject, ProjectSchema } from "@/domain/project.ts";

import {
  changeProject,
  editProject,
  loadProject,
  markProjectBackedUp,
  markProjectExported,
  redo,
  undo,
  unloadProject,
  useProjectStore,
} from "./projectStore.ts";

function current() {
  const { project } = useProjectStore.getState();
  if (!project) {
    throw new Error("No project is open.");
  }
  return project;
}

function historySizes() {
  const { pastStates, futureStates } = useProjectStore.temporal.getState();
  return { past: pastStates.length, future: futureStates.length };
}

beforeEach(() => {
  unloadProject();
  loadProject(createProject({ name: "Garden party", units: "metric" }));
});

describe("editing", () => {
  test("an edit replaces the project and raises its revision", () => {
    const before = current();

    changeProject({ name: "Garden wedding" });

    expect(current()).not.toBe(before);
    expect(current().name).toBe("Garden wedding");
    expect(current().revision).toBe(before.revision + 1);
  });

  test("does nothing when no project is open", () => {
    unloadProject();

    changeProject({ name: "Nobody" });

    expect(useProjectStore.getState().project).toBeNull();
  });
});

describe("undo and redo", () => {
  test("undo brings back the previous content", () => {
    changeProject({ name: "Garden wedding" });

    undo();

    expect(current().name).toBe("Garden party");
  });

  test("redo brings back the undone content", () => {
    changeProject({ name: "Garden wedding" });
    undo();

    redo();

    expect(current().name).toBe("Garden wedding");
  });

  test("several edits are undone one at a time, newest first", () => {
    changeProject({ name: "One" });
    changeProject({ name: "Two" });
    changeProject({ units: "us" });

    undo();
    expect(current()).toMatchObject({ name: "Two", units: "metric" });
    undo();
    expect(current().name).toBe("One");
    undo();
    expect(current().name).toBe("Garden party");
  });

  test("the revision keeps rising through undo and redo", () => {
    const revisions = [current().revision];
    const step = (action: () => void) => {
      action();
      revisions.push(current().revision);
    };

    step(() => changeProject({ name: "One" }));
    step(() => changeProject({ name: "Two" }));
    step(undo);
    step(undo);
    step(redo);
    step(() => changeProject({ name: "Three" }));
    step(undo);

    const ascending = [...revisions].sort((a, b) => a - b);
    expect(revisions).toEqual(ascending);
    expect(new Set(revisions).size).toBe(revisions.length);
  });

  test("the project stays valid after undo and redo", () => {
    changeProject({ name: "One" });
    changeProject({ eventDate: "2027-06-12" });
    undo();
    undo();
    redo();

    expect(ProjectSchema.safeParse(current()).success).toBe(true);
  });

  test("a new edit after an undo discards what could be redone", () => {
    changeProject({ name: "One" });
    undo();

    changeProject({ name: "Other" });
    redo();

    expect(current().name).toBe("Other");
    expect(historySizes().future).toBe(0);
  });

  test("undo with nothing to undo changes nothing", () => {
    const before = current();

    undo();

    expect(current()).toBe(before);
  });

  test("redo with nothing to redo changes nothing", () => {
    changeProject({ name: "One" });
    const before = current();

    redo();

    expect(current()).toBe(before);
  });

  test("keeps the last 100 edits", () => {
    for (let index = 1; index <= 130; index += 1) {
      changeProject({ name: `Name ${index}` });
    }

    expect(historySizes().past).toBe(100);

    for (let index = 0; index < 150; index += 1) {
      undo();
    }
    expect(current().name).toBe("Name 30");
  });
});

describe("opening a project", () => {
  test("is not an undo step", () => {
    expect(historySizes()).toEqual({ past: 0, future: 0 });

    undo();

    expect(current().name).toBe("Garden party");
  });

  test("clears the history of the project that was open before", () => {
    changeProject({ name: "One" });

    loadProject(createProject({ name: "City hall", units: "us" }));
    undo();

    expect(current().name).toBe("City hall");
  });
});

describe("recording a backup", () => {
  const backupTime = new Date("2026-12-24T10:00:00.000Z");

  test("stores the time and raises the revision", () => {
    const before = current();

    markProjectBackedUp(backupTime);

    expect(current().lastBackupAt).toBe("2026-12-24T10:00:00.000Z");
    expect(current().revision).toBe(before.revision + 1);
  });

  test("is not an undo step", () => {
    changeProject({ name: "One" });
    markProjectBackedUp(backupTime);

    undo();

    expect(current().name).toBe("Garden party");
  });

  test("survives the undo of an earlier edit", () => {
    changeProject({ name: "One" });
    markProjectBackedUp(backupTime);

    undo();

    expect(current().lastBackupAt).toBe("2026-12-24T10:00:00.000Z");
  });

  test("survives a redo", () => {
    changeProject({ name: "One" });
    undo();
    markProjectBackedUp(backupTime);

    redo();

    expect(current()).toMatchObject({
      name: "One",
      lastBackupAt: "2026-12-24T10:00:00.000Z",
    });
  });
});

describe("recording an export", () => {
  const exportTime = new Date("2026-12-24T12:00:00.000Z");

  test("stores the time and raises the revision", () => {
    const before = current();

    markProjectExported(exportTime);

    expect(current().lastExportAt).toBe("2026-12-24T12:00:00.000Z");
    expect(current().revision).toBe(before.revision + 1);
  });

  test("does not count as a change of the plan", () => {
    const before = current();

    markProjectExported(exportTime);
    markProjectBackedUp(exportTime);

    expect(current().updatedAt).toBe(before.updatedAt);
  });

  test("is not an undo step, and survives the undo of an earlier edit", () => {
    changeProject({ name: "One" });
    markProjectExported(exportTime);

    undo();

    expect(current().name).toBe("Garden party");
    expect(current().lastExportAt).toBe("2026-12-24T12:00:00.000Z");
  });

  test("survives a redo", () => {
    changeProject({ name: "One" });
    undo();
    markProjectExported(exportTime);

    redo();

    expect(current()).toMatchObject({
      name: "One",
      lastExportAt: "2026-12-24T12:00:00.000Z",
    });
  });

  test("the revision keeps going up through undo and redo", () => {
    changeProject({ name: "One" });
    markProjectExported(exportTime);
    const afterExport = current().revision;

    undo();
    expect(current().revision).toBeGreaterThan(afterExport);
    const afterUndo = current().revision;
    redo();
    expect(current().revision).toBeGreaterThan(afterUndo);
  });
});

describe("an edit that breaks the project format", () => {
  test("is refused, and the project stays as it was", () => {
    const before = current();
    const complaint = vi.spyOn(console, "error").mockImplementation(() => {
      // The refusal is reported. The test only checks that it happened.
    });

    // A browser lets a year have five digits. The format takes four.
    expect(changeProject({ eventDate: "20267-06-12" })).toBe(false);
    expect(editProject(() => ({ name: "   " }))).toBe(false);

    expect(current()).toBe(before);
    expect(historySizes()).toEqual({ past: 0, future: 0 });
    expect(complaint).toHaveBeenCalledTimes(2);
  });

  test("a sound edit is made and reported as made", () => {
    expect(changeProject({ eventDate: "2027-06-12" })).toBe(true);
    expect(current().eventDate).toBe("2027-06-12");
  });
});
