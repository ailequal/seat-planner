/**
 * Test helper: gives a unit test empty browser storage.
 *
 * The unit tests run in jsdom, which has `localStorage` but no IndexedDB.
 * `fake-indexeddb` provides an in-memory IndexedDB with the standard API.
 */
import { IDBFactory } from "fake-indexeddb";

import { resetProjectRepository } from "@/storage/projectRepository.ts";

/** Replaces IndexedDB with a new empty one and clears `localStorage`. */
export function resetBrowserStorage(): void {
  globalThis.indexedDB = new IDBFactory();
  resetProjectRepository();
  localStorage.clear();
}
