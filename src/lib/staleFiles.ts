/**
 * What to do when a part of the application cannot be fetched.
 *
 * Each step, and the PDF code, is a file of its own that is fetched when it
 * is first needed. When a new version is published, the files of the old
 * one are removed from the server. A tab that was opened before then asks
 * for a file that no longer exists.
 *
 * Loading the page again fetches the new version. Nothing is lost by it:
 * every change is in the journal before it is on screen. The page is not
 * loaded again without a connection, where it would only show the error
 * page of the browser, and not twice in a row, where the fault is not a new
 * version.
 *
 * https://vite.dev/guide/build#load-error-handling
 */
const RELOADED_AT_KEY = "seat-planner:reloaded-at";
const RELOAD_PAUSE_MS = 60_000;

/** Reloads the page once, when that can help. Returns whether it did. */
export function reloadForNewVersion(now: number = Date.now()): boolean {
  if (!navigator.onLine) {
    return false;
  }
  try {
    const last = Number(sessionStorage.getItem(RELOADED_AT_KEY) ?? 0);
    sessionStorage.setItem(RELOADED_AT_KEY, String(now));
    if (now - last < RELOAD_PAUSE_MS) {
      return false;
    }
  } catch {
    // Without session storage there is no way to tell a loop from a first
    // try, so the page stays as it is.
    return false;
  }
  window.location.reload();
  return true;
}

/** Listens for files that fail to load and reloads the page for them. */
export function installStaleFileRecovery(): void {
  window.addEventListener("vite:preloadError", (event) => {
    if (reloadForNewVersion()) {
      // The page is going away. The error needs no report.
      event.preventDefault();
    }
  });
}
