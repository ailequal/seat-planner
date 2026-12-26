/**
 * Recovery on start: bringing back work that was saved to the journal but not
 * to IndexedDB, because the tab closed in between.
 */
import { migrateProject } from "@/domain/migrations.ts";
import type { Project } from "@/domain/project.ts";

import {
  clearJournal,
  hasDamagedJournal,
  listJournalIds,
  readJournal,
  setJournalAside,
} from "./journal.ts";
import { tryAcquireProjectLock } from "./projectLock.ts";
import { readRawProject, writeProject } from "./projectRepository.ts";

export type JournalDecision =
  /** The journal holds newer work. It replaces the stored copy. */
  | { action: "apply"; project: Project }
  /** The journal is not newer, or is not a project at all. It can be removed. */
  | { action: "discard" }
  /**
   * The journal is a project that breaks the format. It cannot be opened,
   * and it is not deleted either: it is moved out of the way as it is, for
   * the user to download.
   */
  | { action: "set-aside" }
  /**
   * The journal was written by a newer version of the application. It holds
   * work this version cannot read, so it is left where it is.
   */
  | { action: "keep-journal" }
  /** The stored copy is unreadable. Nothing may be overwritten or removed. */
  | { action: "keep-both" };

/**
 * Decides what to do with a journal copy, given the stored copy of the same
 * project.
 *
 * The journal wins only when it is a valid project with a higher revision
 * than a valid stored copy, or when no stored copy exists. A journal from a
 * newer version of the application is kept untouched: a tab that still runs
 * an old version must not throw away work it cannot read. A journal that is
 * a project but breaks the format is set aside, for the same reason: no
 * record that fails validation is ever deleted. A stored copy that cannot
 * be read is never overwritten: it may be the only trace of the user's
 * work, and the recovery screen lets them download it.
 */
export function decideJournal(
  stored: unknown,
  journal: unknown,
): JournalDecision {
  const journalResult = migrateProject(journal);
  if (!journalResult.ok) {
    switch (journalResult.failure.kind) {
      case "newer-version":
        return { action: "keep-journal" };
      case "invalid":
        return { action: "set-aside" };
      case "not-a-project":
        return { action: "discard" };
    }
  }
  if (stored === undefined) {
    return { action: "apply", project: journalResult.project };
  }

  const storedResult = migrateProject(stored);
  if (!storedResult.ok) {
    return { action: "keep-both" };
  }
  return journalResult.project.revision > storedResult.project.revision
    ? { action: "apply", project: journalResult.project }
    : { action: "discard" };
}

/**
 * Applies the journal of one project, if it holds newer work. The caller
 * must hold the lock of the project.
 *
 * A journal copy that cannot be read, whether its text is damaged or it is
 * a project that breaks the format, is set aside as it is.
 *
 * Returns `true` when the stored copy was replaced.
 */
export async function recoverProject(projectId: string): Promise<boolean> {
  const journal = readJournal(projectId);
  if (journal === undefined) {
    if (hasDamagedJournal(projectId)) {
      // The text of the copy cannot be read at all. It may still hold work
      // that a person can get out of it, and the next edit would write
      // over it, so it is moved out of the way like a copy that breaks the
      // format.
      setJournalAside(projectId);
    }
    return false;
  }

  const decision = decideJournal(await readRawProject(projectId), journal);
  switch (decision.action) {
    case "apply":
      // Remove the journal only after the write succeeded. If the write
      // fails, the journal stays and recovery runs again on the next start.
      await writeProject(decision.project);
      clearJournal(projectId);
      return true;
    case "discard":
      clearJournal(projectId);
      return false;
    case "set-aside":
      setJournalAside(projectId);
      return false;
    case "keep-journal":
    case "keep-both":
      return false;
  }
}

/**
 * Applies every journal that holds newer work. Runs once when the
 * application starts, before the project list is read.
 *
 * A project that is open in another tab is skipped. That tab holds the lock
 * and is still saving its own changes.
 *
 * Returns the ids of the projects that were recovered.
 */
export async function recoverAllProjects(): Promise<string[]> {
  const recovered: string[] = [];
  for (const projectId of listJournalIds()) {
    const lock = await tryAcquireProjectLock(projectId);
    if (!lock) {
      continue;
    }
    try {
      if (await recoverProject(projectId)) {
        recovered.push(projectId);
      }
    } catch {
      // The write failed. The journal is still there for the next start.
    } finally {
      lock.release();
    }
  }
  return recovered;
}
