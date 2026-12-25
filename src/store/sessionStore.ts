/**
 * The state of the editing session: what the screens need to know about the
 * open project besides its content.
 *
 * It is kept apart from the project store because none of it is part of the
 * project. It is not saved, not backed up and not undoable.
 */
import { create } from "zustand";

import type { SaveState } from "@/storage/saveQueue.ts";

export type ProjectStatus =
  /** No project is open. */
  | "idle"
  /** A project is being read from storage. */
  | "loading"
  /** The project is open. */
  | "ready"
  /** Storage holds no project with this id. */
  | "not-found"
  /** The stored record breaks the format. It was left untouched. */
  | "unreadable"
  /** The stored record was written by a newer version of the application. */
  | "newer-version"
  /** The browser refused to read the project or to lock it. */
  | "failed";

export interface SessionState {
  status: ProjectStatus;
  projectId: string | null;
  /** Whether the latest changes have reached browser storage. */
  saveState: SaveState;
  /** True when another tab is editing the project. */
  readOnly: boolean;
  /** The stored record that could not be opened, for the recovery screen. */
  unreadableRecord: unknown;
  /**
   * True when an unsaved copy of the open project could not be read and was
   * set aside. The project then shows as it was last saved.
   */
  unreadableCopy: boolean;
}

export const INITIAL_SESSION: SessionState = {
  status: "idle",
  projectId: null,
  saveState: "saved",
  readOnly: false,
  unreadableRecord: undefined,
  unreadableCopy: false,
};

export const useSessionStore = create<SessionState>()(() => INITIAL_SESSION);
