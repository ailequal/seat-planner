/**
 * The project that is open in this tab, with undo and redo.
 *
 * The store holds one value, the current `Project`. Every edit replaces it
 * with a new object, which is what lets the screens re-render, the save queue
 * notice a change, and undo keep earlier versions cheaply.
 *
 * Undo and redo come from zundo, a history middleware for Zustand:
 * https://github.com/charkour/zundo
 *
 * One rule shapes this file: **the revision only ever goes up**. Storage
 * orders two copies of a project by revision. Undo brings back old content,
 * but it must not bring back the old revision, or a later recovery could
 * prefer a stale copy. So undo and redo restore the content and then stamp it
 * with a new, higher revision.
 */
import { temporal } from "zundo";
import { create, useStore } from "zustand";

import {
  type Project,
  ProjectSchema,
  recordProjectFact,
  reviseProject,
} from "@/domain/project.ts";

/** How many changes can be undone. Older ones are dropped. */
const HISTORY_LIMIT = 100;

interface ProjectState {
  project: Project | null;
}

export const useProjectStore = create<ProjectState>()(
  temporal((): ProjectState => ({ project: null }), {
    limit: HISTORY_LIMIT,
    partialize: (state) => ({ project: state.project }),
    // Record a history entry only when the project object was replaced.
    equality: (past, current) => past.project === current.project,
  }),
);

function history() {
  return useProjectStore.temporal.getState();
}

/** The fields of a project that an edit may change. */
export type ProjectChange = Partial<
  Omit<Project, "id" | "schemaVersion" | "revision" | "createdAt" | "updatedAt">
>;

/**
 * Puts a project into the store, replacing any other, and empties the undo
 * history. Opening a project is not something the user can undo.
 */
export function loadProject(project: Project): void {
  withoutHistory(() => {
    useProjectStore.setState({ project });
    history().clear();
  });
}

/**
 * Runs a change that must not become an undo step. Recording starts again
 * even if the change throws, so one failure can never leave undo switched
 * off for the rest of the session.
 */
function withoutHistory(change: () => void): void {
  history().pause();
  try {
    change();
  } finally {
    history().resume();
  }
}

/** Empties the store and the undo history. */
export function unloadProject(): void {
  withoutHistory(() => {
    useProjectStore.setState({ project: null });
    history().clear();
  });
}

/**
 * Applies an edit to the open project. The edit becomes one undo step.
 *
 * Returns whether the edit was made. It is not made when no project is
 * open, or when it would break the project format.
 */
export function changeProject(change: ProjectChange): boolean {
  const { project } = useProjectStore.getState();
  return project ? commit(reviseProject(project, change)) : false;
}

/**
 * Puts an edited project into the store, unless the edit breaks the format.
 *
 * A project that breaks the format cannot be opened again: it would be
 * saved, and on the next start it would show as damaged, with its guests
 * and its venue locked away. No screen should produce such an edit, and
 * this check is what stands between a mistake in a screen and the user's
 * data. The edit is refused, and the project stays as it was.
 */
function commit(next: Project): boolean {
  const checked = ProjectSchema.safeParse(next);
  if (!checked.success) {
    console.error(
      "An edit was refused because it breaks the project format.",
      checked.error.issues,
    );
    return false;
  }
  useProjectStore.setState({ project: next });
  return true;
}

/**
 * Applies an edit that is computed from the open project. `compute` returns
 * the fields to change, or `null` when there is nothing to do.
 *
 * Returns whether an edit was made. No project open, or `null`, makes no
 * edit and therefore no empty undo step.
 */
export function editProject(
  compute: (project: Project) => ProjectChange | null,
): boolean {
  const { project } = useProjectStore.getState();
  const change = project ? compute(project) : null;
  if (!project || !change) {
    return false;
  }
  return commit(reviseProject(project, change));
}

/**
 * Records that a backup containing the open project was downloaded.
 *
 * This is a fact about the past, not an edit, so it is kept out of the undo
 * history: undoing a rename must not make the application forget a backup.
 */
export function markProjectBackedUp(at: Date = new Date()): void {
  const { project } = useProjectStore.getState();
  if (project) {
    withoutHistory(() => {
      useProjectStore.setState({
        project: recordProjectFact(project, { lastBackupAt: at.toISOString() }),
      });
    });
  }
}

/**
 * Records that an exported file of the open project was downloaded.
 *
 * Like a backup, this is a fact about the past and not an edit, so it is
 * kept out of the undo history. The Export step uses it to show itself as
 * complete.
 */
export function markProjectExported(at: Date = new Date()): void {
  const { project } = useProjectStore.getState();
  if (project) {
    withoutHistory(() => {
      useProjectStore.setState({
        project: recordProjectFact(project, { lastExportAt: at.toISOString() }),
      });
    });
  }
}

/** Undoes the last edit, if there is one. */
export function undo(): void {
  stepThroughHistory("undo");
}

/** Redoes the edit that was last undone, if there is one. */
export function redo(): void {
  stepThroughHistory("redo");
}

function stepThroughHistory(direction: "undo" | "redo"): void {
  const before = useProjectStore.getState().project;
  if (!before) {
    return;
  }

  history()[direction]();
  const restored = useProjectStore.getState().project;
  if (!restored || restored === before) {
    return;
  }

  // Keep the restored content, but give it a revision above every earlier
  // one, and keep the facts that are not edits.
  withoutHistory(() => {
    useProjectStore.setState({
      project: {
        ...restored,
        revision: before.revision + 1,
        updatedAt: new Date().toISOString(),
        ...(before.lastBackupAt === undefined
          ? {}
          : { lastBackupAt: before.lastBackupAt }),
        ...(before.lastExportAt === undefined
          ? {}
          : { lastExportAt: before.lastExportAt }),
      },
    });
  });
}

/** React hook: the open project, or `null`. */
export function useProject(): Project | null {
  return useProjectStore((state) => state.project);
}

/** React hook: whether there is an edit to undo. */
export function useCanUndo(): boolean {
  return useStore(
    useProjectStore.temporal,
    (state) => state.pastStates.length > 0,
  );
}

/** React hook: whether there is an undone edit to redo. */
export function useCanRedo(): boolean {
  return useStore(
    useProjectStore.temporal,
    (state) => state.futureStates.length > 0,
  );
}
