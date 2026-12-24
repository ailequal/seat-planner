import { useEffect, useRef } from "react";

/**
 * Commits what was typed in a field when the field goes away.
 *
 * The fields of the properties panel commit when they lose the focus. A
 * click on the layout changes the selection, and the panel replaces its
 * fields before the browser has moved the focus, so the field never hears
 * that it lost it. Without this hook, a label typed just before clicking
 * elsewhere would be dropped without a word.
 */
export function useCommitOnUnmount(commit: () => void): void {
  const latest = useRef(commit);
  useEffect(() => {
    latest.current = commit;
  });
  useEffect(() => () => latest.current(), []);
}
