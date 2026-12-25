/**
 * The projects in the browser's IndexedDB.
 *
 * Each project is one record, keyed by its id, in the object store `projects`
 * of the database `seat-planner`. The database name is specific to this
 * application because every project site of one GitHub account shares the
 * same origin, and therefore the same IndexedDB.
 *
 * This module only moves data. It returns records exactly as they are stored
 * and never validates, upgrades or repairs them. A record that cannot be
 * understood must stay untouched so the user can still download it.
 */
import {
  createStore,
  del,
  entries,
  get,
  set,
  setMany,
  type UseStore,
} from "idb-keyval";

import type { Project } from "@/domain/project.ts";

const DATABASE_NAME = "seat-planner";
const STORE_NAME = "projects";

let store: UseStore | undefined;

function projectStore(): UseStore {
  store ??= createStore(DATABASE_NAME, STORE_NAME);
  return store;
}

/** Reads one stored record as it is, or `undefined` when there is none. */
export function readRawProject(id: string): Promise<unknown> {
  return get<unknown>(id, projectStore());
}

/** Reads every stored record as it is, as `[id, record]` pairs. */
export async function readAllRawProjects(): Promise<[string, unknown][]> {
  const all = await entries<IDBValidKey, unknown>(projectStore());
  return all.map(([key, value]) => [String(key), value]);
}

/**
 * Writes a project, replacing the record with the same id. The promise
 * resolves once the browser has committed the write, and rejects when the
 * browser refuses it, for example because the disk is full.
 */
export function writeProject(project: Project): Promise<void> {
  return set(project.id, project, projectStore());
}

/**
 * Writes several projects in one transaction: either every one of them is
 * stored, or none is. A restore uses it, so a refused write never leaves
 * half of a backup file behind.
 */
export function writeProjects(projects: readonly Project[]): Promise<void> {
  return setMany(
    projects.map((project) => [project.id, project]),
    projectStore(),
  );
}

/** Removes a project. Does nothing when there is no such record. */
export function removeProject(id: string): Promise<void> {
  return del(id, projectStore());
}

/**
 * Forgets the open database connection. Tests call it after they replace
 * IndexedDB with a fresh one.
 */
export function resetProjectRepository(): void {
  store = undefined;
}
