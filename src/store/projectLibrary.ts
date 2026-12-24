/**
 * The project list: everything the user does to projects from outside them.
 *
 * Creating, renaming, duplicating, deleting, backing up and restoring all
 * work directly on storage. No project is open while the list is shown.
 *
 * A change to an existing project takes that project's lock first. If another
 * tab is editing it, the change is refused with "open-elsewhere", because
 * that tab would overwrite it with its own copy on its next save.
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
  recordProjectFact,
  reviseProject,
  type Units,
} from "@/domain/project.ts";
import {
  createSampleProject,
  type SampleTexts,
} from "@/domain/sampleProject.ts";
import { downloadTextFile } from "@/storage/download.ts";
import { clearJournal } from "@/storage/journal.ts";
import { tryAcquireProjectLock } from "@/storage/projectLock.ts";
import {
  readAllRawProjects,
  readRawProject,
  removeProject,
  writeProject,
} from "@/storage/projectRepository.ts";
import { recoverAllProjects, recoverProject } from "@/storage/recovery.ts";
import { getLastProjectId, setLastProjectId } from "@/storage/settings.ts";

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
  /** A stored record that cannot be opened. It is listed so it is not forgotten. */
  | { id: string; status: "unreadable" | "newer-version" };

export type LibraryResult =
  | { ok: true }
  /** Storage holds no such project, or it cannot be read. */
  | { ok: false; reason: "not-found" }
  /** Another tab is editing the project. */
  | { ok: false; reason: "open-elsewhere" };

/**
 * Lists every stored project, the most recently changed first.
 *
 * Work left in the journal by a closed tab is recovered first, so the list
 * never shows a project older than what the user last saw.
 */
export async function listProjects(): Promise<ProjectSummary[]> {
  await whenProjectClosed();
  await recoverAllProjects();

  const summaries: ProjectSummary[] = [];
  for (const [id, raw] of await readAllRawProjects()) {
    const result = migrateProject(raw);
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
  await writeProject(project);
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
  return project.id;
}

/**
 * Brings the journal of a project into storage, if it holds newer work. The
 * caller holds the lock.
 *
 * Every function that reads a project to change or copy it calls this
 * first. A tab that crashed may have left work in the journal after the
 * list was loaded. Changing the stored copy without it would give two
 * copies the same revision, and recovery would then drop one of them.
 */
async function recoverQuietly(projectId: string): Promise<void> {
  try {
    await recoverProject(projectId);
  } catch {
    // Storage refused the write. The journal stays for the next start.
  }
}

/**
 * Runs a change on one stored project while holding its lock.
 * The change receives the validated project and returns what to store.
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
    await recoverQuietly(projectId);
    const result = migrateProject(await readRawProject(projectId));
    if (!result.ok) {
      return { ok: false, reason: "not-found" };
    }
    await writeProject(change(result.project));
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
  await whenProjectClosed();
  // Copy the latest work, also when it is still in the journal. A project
  // that another tab is editing is copied as it is stored.
  const lock = await tryAcquireProjectLock(projectId);
  if (lock) {
    try {
      await recoverQuietly(projectId);
    } finally {
      lock.release();
    }
  }
  const result = migrateProject(await readRawProject(projectId));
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
  return { ok: true, id: copy.id };
}

/**
 * Deletes a project and its journal copy. The record is removed even when it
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
    if (getLastProjectId() === projectId) {
      setLastProjectId(null);
    }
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
  // A backup must hold the latest work, also when it is still in a journal.
  await recoverAllProjects();
  const all = await readValidProjects();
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
    await changeStoredProject(project.id, (stored) =>
      recordProjectFact(stored, { lastBackupAt: now.toISOString() }),
    );
  }
  return projects.length;
}

/** Downloads a stored record exactly as it is. For records that cannot be opened. */
export async function downloadRawProject(projectId: string): Promise<boolean> {
  const raw = await readRawProject(projectId);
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
 * written, so a damaged file changes nothing.
 */
export async function restoreBackup(text: string): Promise<RestoreResult> {
  const parsed = parseBackup(text);
  if (!parsed.ok) {
    return parsed;
  }

  const names = (await readValidProjects()).map((project) => project.name);
  for (const project of parsed.projects) {
    const name = uniqueName(project.name, names);
    names.push(name);
    await writeProject(copyProject(project, name));
  }
  return { ok: true, count: parsed.projects.length };
}
