/**
 * One editing tab per project.
 *
 * Two tabs that edit the same project would overwrite each other's saves, and
 * the last one to save would silently win. The Web Locks API prevents this.
 * A tab holds a lock named after the project for as long as it edits it, and
 * the browser releases the lock by itself when the tab closes or crashes.
 *
 * https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API
 *
 * Browsers offer the API only on secure origins: HTTPS and localhost. Where
 * it is missing, such as in the unit test environment, every request is
 * granted, which matches the behavior of a single tab.
 */

/** A held lock. Call `release` when the project is closed. */
export interface ProjectLock {
  release(): void;
}

function lockName(projectId: string): string {
  return `seat-planner:project:${projectId}`;
}

function lockManager(): LockManager | undefined {
  return typeof navigator === "undefined" ? undefined : navigator.locks;
}

const UNGUARDED_LOCK: ProjectLock = { release: () => undefined };

/**
 * Whether this browser keeps two tabs on one project apart. It does not on
 * an address that is not secure, such as a plain HTTP address on a home
 * network: there every tab may edit, and the screen has to say so.
 */
export function tabsAreKeptApart(): boolean {
  return lockManager() !== undefined;
}

/**
 * Takes the lock of a project if no other tab holds it.
 *
 * Returns the lock, or `null` when another tab is editing the project.
 */
export function tryAcquireProjectLock(
  projectId: string,
): Promise<ProjectLock | null> {
  const locks = lockManager();
  if (!locks) {
    return Promise.resolve(UNGUARDED_LOCK);
  }

  return new Promise((resolve, reject) => {
    locks
      .request(lockName(projectId), { ifAvailable: true }, (lock) => {
        if (!lock) {
          resolve(null);
          return undefined;
        }
        // The browser holds the lock until this promise settles, so it is
        // kept pending until the caller releases it.
        return new Promise<void>((releaseLock) => {
          resolve({ release: releaseLock });
        });
      })
      .catch(reject);
  });
}

/**
 * Waits until the lock of a project becomes free, then takes it. Used by a
 * read-only tab to start editing as soon as the other tab is closed.
 *
 * Aborting the signal stops the wait and rejects the promise.
 */
export function waitForProjectLock(
  projectId: string,
  signal: AbortSignal,
): Promise<ProjectLock> {
  const locks = lockManager();
  if (!locks) {
    return Promise.resolve(UNGUARDED_LOCK);
  }

  return new Promise((resolve, reject) => {
    locks
      .request(lockName(projectId), { signal }, () => {
        return new Promise<void>((releaseLock) => {
          resolve({ release: releaseLock });
        });
      })
      .catch(reject);
  });
}
