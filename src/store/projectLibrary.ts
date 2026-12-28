/**
 * The project list: everything the user does to projects from outside them.
 *
 * Creating, renaming, duplicating, deleting, backing up and restoring all
 * work directly on storage. No project is open while the list is shown.
 *
 * A change to an existing project takes that project's lock first. If another
 * tab is editing it, the change is refused with "open-elsewhere", because
 * that tab would overwrite it with its own copy on its next save.
 *
 * Every change is announced to the other tabs, so a project list that is
 * shown elsewhere reads the projects again.
 */
import {
  allProjectsBackupFileName,
  type BackupFailure,
  createBackup,
  parseBackup,
  projectBackupFileName,
  serializeBackup,
} from "@/domain/backup.ts";
import { migrateProject } from "@/domain/migrations.ts";
import { uniqueName } from "@/domain/names.ts";
import {
  copyProject,
  createProject,
  type Project,
  ProjectSchema,
  recordProjectFact,
  reviseProject,
  type Units,
} from "@/domain/project.ts";
import {
  createSampleProject,
  type SampleTexts,
} from "@/domain/sampleProject.ts";
import { downloadTextFile } from "@/storage/download.ts";
import {
  clearJournal,
  clearJournalAside,
  readJournal,
} from "@/storage/journal.ts";
import { announceProjectListChange } from "@/storage/projectListChanges.ts";
import { tryAcquireProjectLock } from "@/storage/projectLock.ts";
import {
  readAllRawProjects,
  readRawProject,
  removeProject,
  writeProject,
  writeProjects,
} from "@/storage/projectRepository.ts";
import {
  decideJournal,
  recoverAllProjects,
  recoverProject,
} from "@/storage/recovery.ts";
import {
  clearView,
  getLastProjectId,
  setLastProjectId,
} from "@/storage/settings.ts";

import { whenProjectClosed } from "./projectSession.ts";

/** One row of the project list. */
export type ProjectSummary =
  | {
      id: string;
      status: "ok";
      name: string;
      units: Units;
      updatedAt: string;
      lastBackupAt: string | undefined;
      guestCount: number;
      tableCount: number;
    }
  /**
   * A project that cannot be opened: its stored record is damaged or comes
   * from a newer version of the application, or a newer version left unsaved
   * work for it. It is listed so it is not forgotten.
   */
  | { id: string; status: "unreadable" | "newer-version" };

export type LibraryResult =
  | { ok: true }
  /** Storage holds no such project, or it cannot be read. */
  | { ok: false; reason: "not-found" }
  /** Another tab is editing the project. */
  | { ok: false; reason: "open-elsewhere" }
  /** A newer version of the application left unsaved work for the project. */
  | { ok: false; reason: "newer-version" };

/**
 * Lists every stored project, the most recently changed first.
 *
 * Work left in the journal by a closed tab is recovered first, so the list
 * never shows a project older than what the user last saw. When storage
 * refuses to take that work, the list shows the journal copy all the same:
 * it is what opens, and what a backup holds.
 *
 * A project whose journal comes from a newer version of the application is
 * listed as one that cannot be opened, although its stored copy can be read.
 * It does not open, it cannot be changed and it is in no backup file until
 * the application is updated, and a row that looked like any other would
 * hide all of that.
 *
 * With `recover: false` nothing is recovered and nothing is written: the
 * list is only read, journal copies included. A list that is shown reads
 * itself again this way whenever another tab may have changed something,
 * which happens often and must not take the lock of any project.
 */
export async function listProjects(
  options: { recover?: boolean } = {},
): Promise<ProjectSummary[]> {
  await whenProjectClosed();
  if (options.recover !== false) {
    await recoverAllProjects();
  }

  const summaries: ProjectSummary[] = [];
  for (const [id, raw] of await readAllRawProjects()) {
    const newest = newestCopy(id, raw);
    if (!newest.ok && newest.reason === "newer-version") {
      summaries.push({ id, status: "newer-version" });
      continue;
    }
    // Without a readable newest copy, the stored record says why.
    const result = newest.ok ? newest : migrateProject(raw);
    if (result.ok) {
      const { project } = result;
      summaries.push({
        id,
        status: "ok",
        name: project.name,
        units: project.units,
        updatedAt: project.updatedAt,
        lastBackupAt: project.lastBackupAt,
        guestCount: project.guests.length,
        tableCount: project.tables.length,
      });
    } else {
      summaries.push({
        id,
        status:
          result.failure.kind === "newer-version"
            ? "newer-version"
            : "unreadable",
      });
    }
  }

  return summaries.sort((a, b) => {
    if (a.status !== "ok" || b.status !== "ok") {
      // Records that cannot be opened go last.
      return Number(a.status !== "ok") - Number(b.status !== "ok");
    }
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

/** Reads every stored project that can be opened. */
async function readValidProjects(): Promise<Project[]> {
  const projects: Project[] = [];
  for (const [, raw] of await readAllRawProjects()) {
    const result = migrateProject(raw);
    if (result.ok) {
      projects.push(result.project);
    }
  }
  return projects;
}

/**
 * Returns the project when it keeps the format, and throws when it does
 * not. The project list writes to storage without the open project store,
 * which refuses such an edit, so the same check is made here: a project
 * that breaks the format could not be opened again.
 */
function validated(project: Project): Project {
  const result = ProjectSchema.safeParse(project);
  if (!result.success) {
    throw new Error("The change would break the format of the project.");
  }
  return project;
}

/** Creates an empty project and returns its id. */
export async function createNewProject(input: {
  name: string;
  units: Units;
}): Promise<string> {
  const existing = await readValidProjects();
  const project = createProject({
    name: uniqueName(
      input.name,
      existing.map((other) => other.name),
    ),
    units: input.units,
  });
  await writeProject(validated(project));
  announceProjectListChange();
  return project.id;
}

/**
 * Creates the sample project, a small finished plan to look around in, and
 * returns its id. Like any new project, it gets a name that no other
 * project has, so creating it twice never touches the first one.
 */
export async function createSample(input: {
  name: string;
  units: Units;
  texts: SampleTexts;
}): Promise<string> {
  const existing = await readValidProjects();
  const project = createSampleProject({
    ...input,
    name: uniqueName(
      input.name,
      existing.map((other) => other.name),
    ),
  });
  await writeProject(project);
  announceProjectListChange();
  return project.id;
}

/**
 * The newest copy of a project that this browser holds: the journal copy
 * when it is ahead of the stored one, otherwise the stored one. Nothing is
 * written.
 *
 * A backup and a duplicate are made from it, so they hold the latest work
 * even when storage refuses to take the journal.
 */
function newestCopy(
  projectId: string,
  raw: unknown,
):
  | { ok: true; project: Project }
  | { ok: false; reason: "not-found" | "newer-version" } {
  const journal = readJournal(projectId);
  const decision = journal === undefined ? null : decideJournal(raw, journal);
  if (decision?.action === "apply") {
    return { ok: true, project: decision.project };
  }
  if (decision?.action === "keep-journal") {
    return { ok: false, reason: "newer-version" };
  }
  const result = migrateProject(raw);
  return result.ok
    ? { ok: true, project: result.project }
    : { ok: false, reason: "not-found" };
}

/**
 * Runs a change on one stored project while holding its lock.
 * The change receives the validated project and returns what to store.
 *
 * The journal of the project is brought into storage first. A tab that
 * crashed may have left work there after the list was loaded, and changing
 * the stored copy without it would give two copies the same revision, of
 * which recovery keeps only one. For the same reason nothing is changed
 * when the journal cannot be brought in: when storage refuses the write,
 * the error reaches the caller, and when the journal comes from a newer
 * version, the change is refused.
 */
async function changeStoredProject(
  projectId: string,
  change: (project: Project) => Project,
): Promise<LibraryResult> {
  await whenProjectClosed();
  const lock = await tryAcquireProjectLock(projectId);
  if (!lock) {
    return { ok: false, reason: "open-elsewhere" };
  }
  try {
    const journal = readJournal(projectId);
    if (
      journal !== undefined &&
      decideJournal(await readRawProject(projectId), journal).action ===
        "keep-journal"
    ) {
      return { ok: false, reason: "newer-version" };
    }
    await recoverProject(projectId);
    const result = migrateProject(await readRawProject(projectId));
    if (!result.ok) {
      return { ok: false, reason: "not-found" };
    }
    await writeProject(validated(change(result.project)));
    announceProjectListChange();
    return { ok: true };
  } finally {
    lock.release();
  }
}

/** Renames a project. */
export function renameProject(
  projectId: string,
  name: string,
): Promise<LibraryResult> {
  return changeStoredProject(projectId, (project) =>
    reviseProject(project, { name }),
  );
}

/**
 * Copies a project under a numbered name and returns the id of the copy.
 * Reading needs no lock: the copy is a new project of its own.
 */
export async function duplicateProject(
  projectId: string,
): Promise<{ ok: true; id: string } | { ok: false; reason: "not-found" }> {
  // The latest work, also when it is still in the journal.
  const result = newestCopy(projectId, await readRawProject(projectId));
  if (!result.ok) {
    return { ok: false, reason: "not-found" };
  }
  const existing = await readValidProjects();
  const copy = copyProject(
    result.project,
    uniqueName(
      result.project.name,
      existing.map((other) => other.name),
    ),
  );
  await writeProject(copy);
  announceProjectListChange();
  return { ok: true, id: copy.id };
}

/**
 * Deletes a project, its journal copy, a journal copy that was set aside,
 * and the remembered view of its venue. The record is removed even when it
 * cannot be read, because deleting is how the user clears a broken one.
 */
export async function deleteProject(projectId: string): Promise<LibraryResult> {
  await whenProjectClosed();
  const lock = await tryAcquireProjectLock(projectId);
  if (!lock) {
    return { ok: false, reason: "open-elsewhere" };
  }
  try {
    await removeProject(projectId);
    clearJournal(projectId);
    clearJournalAside(projectId);
    clearView(projectId);
    if (getLastProjectId() === projectId) {
      setLastProjectId(null);
    }
    announceProjectListChange();
    return { ok: true };
  } finally {
    lock.release();
  }
}

/**
 * Downloads a backup file with one project, or with all of them when no id
 * is given, and records the time of the backup on each project.
 *
 * Returns the number of projects in the file. Zero means nothing was
 * downloaded, because there was no project that could be read.
 */
export async function backupProjects(
  appVersion: string,
  projectId?: string,
): Promise<number> {
  await whenProjectClosed();
  // A backup must hold the latest work. Journals are brought into storage
  // where that is possible, and where storage refuses, the journal copy
  // itself goes into the file.
  await recoverAllProjects();
  const all: Project[] = [];
  for (const [id, raw] of await readAllRawProjects()) {
    const newest = newestCopy(id, raw);
    if (newest.ok) {
      all.push(newest.project);
    }
  }
  const projects = projectId
    ? all.filter((project) => project.id === projectId)
    : all;
  const [first] = projects;
  if (!first) {
    return 0;
  }

  const now = new Date();
  downloadTextFile(
    projectId ? projectBackupFileName(first) : allProjectsBackupFileName(now),
    serializeBackup(createBackup(projects, appVersion, now)),
    "application/json",
  );

  for (const project of projects) {
    // A project that another tab is editing keeps its old backup time. The
    // file was downloaded all the same.
    try {
      await changeStoredProject(project.id, (stored) =>
        recordProjectFact(stored, { lastBackupAt: now.toISOString() }),
      );
    } catch {
      // Storage refused. The file was downloaded all the same, and the
      // project only keeps its old backup time.
    }
  }
  return projects.length;
}

/**
 * Downloads the copy of a project that cannot be opened, exactly as it is.
 * That is the stored record, or the journal copy when a newer version of
 * the application left unsaved work there: the journal then holds the latest
 * work, and it is the copy this version cannot read.
 */
export async function downloadRawProject(projectId: string): Promise<boolean> {
  const stored = await readRawProject(projectId);
  const journal = readJournal(projectId);
  const raw =
    journal !== undefined &&
    decideJournal(stored, journal).action === "keep-journal"
      ? journal
      : stored;
  if (raw === undefined) {
    return false;
  }
  downloadTextFile(
    `seat-planner-record-${projectId}.json`,
    `${JSON.stringify(raw, null, 2)}\n`,
    "application/json",
  );
  return true;
}

export type RestoreResult =
  { ok: true; count: number } | { ok: false; failure: BackupFailure };

/**
 * Restores the projects of a backup file as new projects.
 *
 * Nothing that exists is replaced. A restored project whose name is taken
 * gets a numbered name. The file is validated in full before anything is
 * written, so a damaged file changes nothing, and the projects are written
 * together, so a refused write changes nothing either.
 */
export async function restoreBackup(text: string): Promise<RestoreResult> {
  const parsed = parseBackup(text);
  if (!parsed.ok) {
    return parsed;
  }

  const names = (await readValidProjects()).map((project) => project.name);
  const copies = parsed.projects.map((project) => {
    const name = uniqueName(project.name, names);
    names.push(name);
    return copyProject(project, name);
  });
  // One transaction: when the browser refuses, none of them is stored, and
  // trying again does not leave some of them twice.
  await writeProjects(copies);
  announceProjectListChange();
  return { ok: true, count: copies.length };
}
