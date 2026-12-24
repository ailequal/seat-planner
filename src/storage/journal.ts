/**
 * The journal: a second, synchronous copy of unsaved work.
 *
 * Writing to IndexedDB is asynchronous. When the user closes the tab or the
 * browser, the page may be torn down before such a write finishes, and
 * sometimes before the page is told it is going away. `localStorage` is
 * synchronous: a write that returns has happened. So every change to the
 * open project is written here first, and removed again once IndexedDB holds
 * it.
 *
 * On the next start, `recovery.ts` compares the journal with IndexedDB and
 * keeps whichever copy has the higher revision.
 *
 * `localStorage` holds about 5 MB per origin. A project with hundreds of
 * guests takes a small fraction of that. If the write is refused anyway, the
 * caller is told, and the IndexedDB write remains the only attempt.
 */
import type { Project } from "@/domain/project.ts";

const KEY_PREFIX = "seat-planner:journal:";

function journalKey(projectId: string): string {
  return `${KEY_PREFIX}${projectId}`;
}

/**
 * Writes the project to the journal. Returns `false` when the browser
 * refuses, which happens when storage is full or disabled.
 */
export function writeJournal(
  project: Project,
  storage: Storage = localStorage,
): boolean {
  try {
    storage.setItem(journalKey(project.id), JSON.stringify(project));
    return true;
  } catch {
    return false;
  }
}

/**
 * Reads the journal copy of a project as it was written, without validating
 * it. Returns `undefined` when there is none or when it is not valid JSON.
 */
export function readJournal(
  projectId: string,
  storage: Storage = localStorage,
): unknown {
  try {
    const text = storage.getItem(journalKey(projectId));
    return text === null ? undefined : (JSON.parse(text) as unknown);
  } catch {
    return undefined;
  }
}

/** Removes the journal copy of a project. */
export function clearJournal(
  projectId: string,
  storage: Storage = localStorage,
): void {
  try {
    storage.removeItem(journalKey(projectId));
  } catch {
    // Nothing to do: a journal that cannot be removed is checked again, and
    // found to be no newer, on the next start.
  }
}

/** Lists the ids of the projects that have a journal copy. */
export function listJournalIds(storage: Storage = localStorage): string[] {
  const ids: string[] = [];
  try {
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (key?.startsWith(KEY_PREFIX)) {
        ids.push(key.slice(KEY_PREFIX.length));
      }
    }
  } catch {
    // Storage is not readable. There is nothing to recover from it.
  }
  return ids;
}
