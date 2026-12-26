/**
 * Opens and closes a project, and keeps it saved while it is open.
 *
 * This module connects the project store to browser storage. It is the only
 * place that decides when a project is read, written, locked or recovered.
 *
 * How a change travels from the screen to storage:
 *
 * 1. A screen calls an action of the project store, which replaces the
 *    project with a revised copy.
 * 2. The subscription below writes the new project to the journal at once.
 *    The journal is synchronous, so from this moment the change survives a
 *    closed tab and a closed browser.
 * 3. The same subscription hands the project to the save queue, which writes
 *    it to IndexedDB at most 300 ms later, in order.
 * 4. When that write succeeds, the journal copy is removed.
 * 5. If the tab is hidden or closed first, `saveBeforePageGoesAway` starts
 *    the IndexedDB write without waiting for the delay.
 * 6. On the next start, recovery keeps whichever copy is newer.
 * 7. Each successful write is announced to the other tabs. A tab that shows
 *    the same project read-only reads it again, so it never shows a plan
 *    that the editing tab has left behind.
 *
 * IndexedDB is the lasting home of a project. The journal is a safety net
 * that holds a change only for the fraction of a second before IndexedDB
 * has it.
 */
import { migrateProject } from "@/domain/migrations.ts";
import type { Project } from "@/domain/project.ts";
import { downloadTextFile } from "@/storage/download.ts";
import {
  clearJournal,
  clearJournalAside,
  readJournal,
  readJournalAside,
  writeJournal,
} from "@/storage/journal.ts";
import {
  announceProjectListChange,
  onProjectListChange,
} from "@/storage/projectListChanges.ts";
import {
  type ProjectLock,
  tryAcquireProjectLock,
  waitForProjectLock,
} from "@/storage/projectLock.ts";
import { readRawProject, writeProject } from "@/storage/projectRepository.ts";
import { decideJournal, recoverProject } from "@/storage/recovery.ts";
import { createSaveQueue, type SaveQueue } from "@/storage/saveQueue.ts";
import { setLastProjectId } from "@/storage/settings.ts";

import {
  loadProject,
  markProjectBackedUp,
  markProjectExported,
  unloadProject,
  useProjectStore,
} from "./projectStore.ts";
import { INITIAL_SESSION, useSessionStore } from "./sessionStore.ts";

interface SessionConfig {
  /** Longest time between a change and the start of its write. */
  saveDelayMs: number;
  /** Time before a refused write is tried again. */
  retryDelayMs: number;
  /** Writes one project to storage. Replaced in tests to simulate a full disk. */
  write: (project: Project) => Promise<void>;
}

const DEFAULT_CONFIG: SessionConfig = {
  saveDelayMs: 300,
  retryDelayMs: 5000,
  write: writeProject,
};

let config: SessionConfig = DEFAULT_CONFIG;

/** Overrides timings or the write function. For tests only. */
export function configureProjectSession(
  overrides: Partial<SessionConfig>,
): void {
  config = { ...DEFAULT_CONFIG, ...overrides };
}

let rescue: ((project: Project) => void) | null = null;

/**
 * Registers what happens to work that neither store took when its project
 * is closed inside the application. Without a handler that work is lost
 * with the project, so the application registers one that downloads it.
 */
export function onUnsavedWorkAtClose(
  handler: ((project: Project) => void) | null,
): void {
  rescue = handler;
}

/** What this tab holds while a project is open. */
interface OpenSession {
  projectId: string;
  lock: ProjectLock | null;
  queue: SaveQueue<Project> | null;
  stopWatchingStore: (() => void) | null;
  /** Stops a read-only tab from following the tab that edits. */
  stopFollowing: (() => void) | null;
  /** Revision of the copy this session wrote to the journal, if any. */
  journalRevision: number | null;
  /** Aborted on close, to stop waiting for a lock held by another tab. */
  waitingForLock: AbortController;
}

let session: OpenSession | null = null;

/**
 * Open and close calls run strictly one after another, in the order they
 * were made. Each one waits for this chain and then extends it.
 *
 * Without it, two calls made in quick succession would interleave at every
 * `await`: a close could release a lock that the next open already counts
 * on, or two opens could both load a project. React makes such bursts
 * routinely, when it mounts, unmounts and mounts a screen again.
 */
let chain: Promise<void> = Promise.resolve();

function enqueue(step: () => Promise<void>): Promise<void> {
  const run = chain.then(step);
  // A failed step must not block the steps that follow it.
  chain = run.catch(() => undefined);
  return run;
}

/**
 * Resolves once every pending open and close has finished. The project list
 * waits for it before it changes a project, so it never runs into the lock
 * that this same tab is about to release.
 */
export function whenProjectClosed(): Promise<void> {
  return chain;
}

/**
 * Opens a project for editing.
 *
 * The outcome is reported through the session store: "ready", "not-found",
 * "unreadable", "newer-version" or "failed". When another tab is editing the project,
 * it opens read-only and becomes editable as soon as that tab lets go.
 */
export function openProject(projectId: string): Promise<void> {
  return enqueue(async () => {
    await closeNow();

    const opened: OpenSession = {
      projectId,
      lock: null,
      queue: null,
      stopWatchingStore: null,
      stopFollowing: null,
      journalRevision: null,
      waitingForLock: new AbortController(),
    };
    session = opened;
    useSessionStore.setState({
      ...INITIAL_SESSION,
      status: "loading",
      projectId,
    });

    try {
      opened.lock = await tryAcquireProjectLock(projectId);
      if (opened.lock) {
        await readAndEdit(opened);
        return;
      }

      // Another tab is editing. Show what is stored, and take over when that
      // tab closes the project.
      await readOnly(opened);
    } catch {
      reportFailure(opened);
      return;
    }
    waitForProjectLock(projectId, opened.waitingForLock.signal).then(
      (acquired) => {
        void enqueue(async () => {
          if (session !== opened) {
            acquired.release();
            return;
          }
          opened.lock = acquired;
          try {
            await readAndEdit(opened);
          } catch {
            reportFailure(opened);
          }
        });
      },
      () => {
        // The wait was aborted because the project was closed.
      },
    );
  });
}

/**
 * The browser refused to read the project or to lock it. Without this, the
 * screen would say "opening" forever.
 */
function reportFailure(opened: OpenSession): void {
  if (session === opened) {
    useSessionStore.setState({ status: "failed" });
  }
}

/** Reads the project with the lock held, then starts saving its changes. */
async function readAndEdit(opened: OpenSession): Promise<void> {
  // This tab edits from now on. What it shows is its own work.
  opened.stopFollowing?.();
  opened.stopFollowing = null;
  try {
    // Bring back work that a closed tab left in the journal.
    await recoverProject(opened.projectId);
  } catch {
    // The stored copy could not be replaced. The journal is kept, and the
    // stored copy is opened as it is.
  }

  const project = await read(opened.projectId, "for-editing");
  if (!project) {
    return;
  }

  loadProject(project.value);
  setLastProjectId(opened.projectId);
  useSessionStore.setState({
    unreadableCopy: readJournalAside(opened.projectId) !== null,
  });

  const queue = createSaveQueue<Project>({
    write: (value) => config.write(value),
    delayMs: config.saveDelayMs,
    retryDelayMs: config.retryDelayMs,
    onStateChange: (saveState) => {
      if (session === opened) {
        useSessionStore.setState({ saveState });
      }
    },
    onSaved: (saved) => {
      // IndexedDB now holds everything the journal held. Remove the journal,
      // so that an old copy can never be mistaken for unsaved work.
      if (
        opened.journalRevision !== null &&
        saved.revision >= opened.journalRevision
      ) {
        clearJournal(saved.id);
        opened.journalRevision = null;
      }
      // A tab that shows this project read-only reads it again, and a
      // project list in another tab shows its new counts.
      announceProjectListChange();
    },
  });
  opened.queue = queue;
  opened.stopWatchingStore = useProjectStore.subscribe((state, previous) => {
    if (state.project && state.project !== previous.project) {
      // The journal first: it is synchronous, so the change is on record
      // before this line returns, whatever happens to the tab next.
      if (writeJournal(state.project)) {
        opened.journalRevision = state.project.revision;
      }
      queue.schedule(state.project);
    }
  });

  if (project.unsaved) {
    // The journal held newer work and storage refused to take it. That
    // work is what was opened, the journal stays until it is saved, and the
    // write is tried again like any other.
    opened.journalRevision = project.value.revision;
  }
  if (project.migrated || project.unsaved) {
    // Store the upgraded format, or the recovered work, right away.
    queue.schedule(project.value);
  }
  useSessionStore.setState({
    status: "ready",
    readOnly: false,
    saveState: queue.state(),
  });
}

/** Shows the stored project without the right to change it. */
async function readOnly(opened: OpenSession): Promise<void> {
  // The journal belongs to the tab that is editing, so it is not read here.
  const project = await read(opened.projectId, "for-viewing");
  if (project) {
    loadProject(project.value);
    useSessionStore.setState({ status: "ready", readOnly: true });
    follow(opened);
  }
}

/**
 * Keeps a read-only tab up to date: whenever another tab says that the
 * stored projects changed, the project is read again and shown when it is
 * newer.
 *
 * A second tab is a way to look at one part of a plan while working on
 * another. Without this it would go on showing the plan as it was when the
 * tab was opened, with nothing on the screen to say so.
 */
function follow(opened: OpenSession): void {
  opened.stopFollowing = onProjectListChange(() => {
    void enqueue(async () => {
      // The project was closed meanwhile, or this tab edits it by now.
      if (session !== opened || opened.lock) {
        return;
      }
      try {
        const result = migrateProject(await readRawProject(opened.projectId));
        const shown = useProjectStore.getState().project;
        if (result.ok && result.project.revision !== shown?.revision) {
          loadProject(result.project);
        }
      } catch {
        // The browser refused the read. The tab keeps what it shows, and
        // reads again with the next change.
      }
    });
  });
}

/**
 * Reads and validates the stored project. Reports a failure through the
 * session store and returns `null`.
 */
async function read(
  projectId: string,
  purpose: "for-editing" | "for-viewing",
): Promise<{ value: Project; migrated: boolean; unsaved: boolean } | null> {
  const raw = await readRawProject(projectId);

  if (purpose === "for-editing") {
    // Recovery ran just before. If the journal is still newer than the
    // stored copy, the recovery write failed, and the journal is the only
    // place that holds the user's latest work. Opening the stored copy
    // would hide that work, and the first edit would overwrite it.
    const journal = readJournal(projectId);
    const decision = journal === undefined ? null : decideJournal(raw, journal);
    if (decision?.action === "apply") {
      return { value: decision.project, migrated: false, unsaved: true };
    }
    if (decision?.action === "keep-journal") {
      // Editing would overwrite work that only a newer version can read.
      useSessionStore.setState({
        status: "newer-version",
        unreadableRecord: journal,
      });
      return null;
    }
  }

  if (raw === undefined) {
    useSessionStore.setState({ status: "not-found" });
    return null;
  }

  const result = migrateProject(raw);
  if (!result.ok) {
    useSessionStore.setState({
      status:
        result.failure.kind === "newer-version"
          ? "newer-version"
          : "unreadable",
      unreadableRecord: raw,
    });
    return null;
  }
  return { value: result.project, migrated: result.migrated, unsaved: false };
}

/**
 * Closes the open project: saves what is pending, releases the lock and
 * empties the stores. Safe to call when nothing is open.
 */
export function closeProject(): Promise<void> {
  return enqueue(closeNow);
}

async function closeNow(): Promise<void> {
  const closed = session;
  if (!closed) {
    return;
  }

  session = null;
  closed.waitingForLock.abort();
  closed.stopWatchingStore?.();
  closed.stopFollowing?.();

  const { queue } = closed;
  if (queue) {
    // The tab may be closed while the write below is still running. Put the
    // unsaved work in the journal first. A successful write removes it.
    const unsavedAtClose = queue.latestUnsaved();
    if (unsavedAtClose && writeJournal(unsavedAtClose)) {
      closed.journalRevision = unsavedAtClose.revision;
    }
    await queue.flush();
    const stillUnsaved = queue.latestUnsaved();
    if (
      stillUnsaved &&
      closed.journalRevision !== stillUnsaved.revision &&
      !writeJournal(stillUnsaved)
    ) {
      // Storage refused the write, and the journal, where the next start
      // would find the work, refused it too. The project is about to leave
      // the memory of this tab, which is the last place that holds it.
      rescue?.(stillUnsaved);
    }
    queue.dispose();
  }
  closed.lock?.release();
  if (queue) {
    // A project list in another tab shows this project as it is now, and
    // can change it again.
    announceProjectListChange();
  }

  unloadProject();
  useSessionStore.setState(INITIAL_SESSION);
}

/**
 * Saves unsaved work before the page can disappear.
 *
 * Called when the tab is hidden and when the page is being unloaded. The
 * journal write is synchronous, so it is done by the time this function
 * returns, even if the browser kills the page right after. The IndexedDB
 * write is started too and usually completes, but nothing depends on it.
 */
export function saveBeforePageGoesAway(): void {
  const current = session;
  const unsaved = current?.queue?.latestUnsaved();
  if (!current?.queue || !unsaved) {
    return;
  }
  if (writeJournal(unsaved)) {
    current.journalRevision = unsaved.revision;
  }
  void current.queue.flush();
}

/**
 * Registers `saveBeforePageGoesAway` with the browser. Returns a function
 * that removes the listeners.
 *
 * `visibilitychange` is the last event a browser reliably fires, on mobile
 * and desktop alike. `pagehide` covers navigation away and tab close on
 * desktop browsers:
 * https://developer.mozilla.org/en-US/docs/Web/API/Document/visibilitychange_event
 */
export function installPageLifecycle(): () => void {
  const onVisibilityChange = () => {
    if (document.visibilityState === "hidden") {
      saveBeforePageGoesAway();
    }
  };
  // When neither store takes the latest work, closing the tab would lose
  // it. The browser then asks before it closes or reloads the page:
  // https://developer.mozilla.org/en-US/docs/Web/API/Window/beforeunload_event
  const onBeforeUnload = (event: BeforeUnloadEvent) => {
    if (hasWorkInMemoryOnly()) {
      event.preventDefault();
    }
  };
  // A browser can keep a page for its back button and bring it back as it
  // was. The lock of the project was released meanwhile, and another tab
  // may have edited the project. The page that comes back would write its
  // old copy over that work, so it is loaded again and opens the project
  // the ordinary way:
  // https://developer.mozilla.org/en-US/docs/Web/API/Window/pageshow_event
  const onPageShow = (event: PageTransitionEvent) => {
    if (event.persisted && session) {
      window.location.reload();
    }
  };
  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("pagehide", saveBeforePageGoesAway);
  window.addEventListener("beforeunload", onBeforeUnload);
  window.addEventListener("pageshow", onPageShow);
  return () => {
    document.removeEventListener("visibilitychange", onVisibilityChange);
    window.removeEventListener("pagehide", saveBeforePageGoesAway);
    window.removeEventListener("beforeunload", onBeforeUnload);
    window.removeEventListener("pageshow", onPageShow);
  };
}

/**
 * True when the open project has work that is in neither store: IndexedDB
 * has not taken it, and the journal refuses it too.
 */
function hasWorkInMemoryOnly(): boolean {
  const current = session;
  const unsaved = current?.queue?.latestUnsaved();
  if (!current || !unsaved || current.journalRevision === unsaved.revision) {
    return false;
  }
  if (writeJournal(unsaved)) {
    current.journalRevision = unsaved.revision;
    return false;
  }
  return true;
}

/**
 * Downloads the unsaved copy of the open project that could not be read
 * and was set aside, exactly as it is. Returns whether there was one.
 */
export function downloadUnreadableCopy(): boolean {
  const projectId = session?.projectId;
  const text = projectId ? readJournalAside(projectId) : null;
  if (!projectId || text === null) {
    return false;
  }
  downloadTextFile(
    `seat-planner-unsaved-copy-${projectId}.json`,
    text,
    "application/json",
  );
  return true;
}

/** Deletes that copy, when the user asks for it. */
export function deleteUnreadableCopy(): void {
  if (session) {
    clearJournalAside(session.projectId);
    useSessionStore.setState({ unreadableCopy: false });
  }
}

/**
 * Records that the open project was just backed up. Does nothing in a
 * read-only tab, which must not write.
 */
export function markOpenProjectBackedUp(at: Date = new Date()): void {
  if (session?.queue) {
    markProjectBackedUp(at);
  }
}

/**
 * Records that a file of the open project was just exported. Does nothing
 * in a read-only tab, which must not write.
 */
export function markOpenProjectExported(at: Date = new Date()): void {
  if (session?.queue) {
    markProjectExported(at);
  }
}
