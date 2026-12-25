/**
 * Text that was typed in a field and not handed over yet.
 *
 * A field of the guest list, of the groups or of the properties of the
 * venue keeps what is typed to itself, and changes the project when the
 * field is left or Enter is pressed. That keeps one typed word from
 * becoming ten undo steps.
 *
 * The page can go away while such a field still has the focus: the user
 * reloads it, closes the tab or goes back with the browser. No field hears
 * that it was left then, and what was typed would be dropped without a
 * word. So every such field registers here, and its text is handed over
 * when the field goes away and when the page is about to.
 */
import { useEffect, useLayoutEffect, useRef } from "react";

/** One entry per mounted field: hands over what the field holds, if anything. */
const fields = new Set<() => void>();

/** Hands over the text of every field that still holds some. */
export function commitPendingInput(): void {
  for (const commit of [...fields]) {
    commit();
  }
}

/**
 * Keeps what was typed in a field when the field or the page goes away.
 *
 * `commit` is the function the field also calls when it is left. It must
 * do nothing when the field holds no typed text.
 *
 * A field can go away without being left: a click on the layout replaces
 * the fields of the properties panel before the browser has moved the
 * focus, and the back button of the browser replaces the whole screen.
 */
export function useCommitOnLeave(commit: () => void): void {
  const latest = useRef(commit);
  // A layout effect, so the newest text is the one that is handed over
  // even when the page goes away right after a key was pressed.
  useLayoutEffect(() => {
    latest.current = commit;
  });
  useEffect(() => {
    const run = () => latest.current();
    fields.add(run);
    return () => {
      fields.delete(run);
      run();
    };
  }, []);
}

/**
 * Hands over typed text before the page can disappear. Returns a function
 * that removes the listeners.
 *
 * It must be installed before the listeners that save the project, so the
 * typed text is part of what they save. `beforeunload` comes first of all,
 * which lets the browser ask before it closes a page whose work could not
 * be saved, with the typed text counted in.
 */
export function installPendingInputCommit(): () => void {
  const onVisibilityChange = () => {
    if (document.visibilityState === "hidden") {
      commitPendingInput();
    }
  };
  window.addEventListener("beforeunload", commitPendingInput);
  window.addEventListener("pagehide", commitPendingInput);
  document.addEventListener("visibilitychange", onVisibilityChange);
  return () => {
    window.removeEventListener("beforeunload", commitPendingInput);
    window.removeEventListener("pagehide", commitPendingInput);
    document.removeEventListener("visibilitychange", onVisibilityChange);
  };
}
