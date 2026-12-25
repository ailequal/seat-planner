import { useCallback, useEffect, useState } from "react";

import { onProjectListChange } from "@/storage/projectListChanges.ts";
import { listProjects, type ProjectSummary } from "@/store/projectLibrary.ts";

export type ProjectListState =
  | { status: "loading" }
  | { status: "failed" }
  | { status: "ready"; projects: ProjectSummary[] };

/**
 * Reads the project list from browser storage.
 *
 * Returns the current state and a `refresh` function to call after a project
 * was created, changed or removed.
 *
 * The list is read again when another tab says it changed the projects,
 * and whenever this tab is shown again or gets the focus back. Another tab
 * may have restored a backup or deleted a project meanwhile, and a list
 * that still shows the old state offers projects that are gone and hides
 * the ones that came back.
 */
export function useProjectList(): {
  state: ProjectListState;
  refresh: () => Promise<void>;
} {
  const [state, setState] = useState<ProjectListState>({ status: "loading" });

  const refresh = useCallback(async () => {
    try {
      setState({ status: "ready", projects: await listProjects() });
    } catch {
      // The browser refused access to its storage.
      setState({ status: "failed" });
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    listProjects().then(
      (projects) => {
        if (!cancelled) {
          setState({ status: "ready", projects });
        }
      },
      () => {
        if (!cancelled) {
          setState({ status: "failed" });
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let stopped = false;
    /**
     * Reads the list again without being asked to. It takes no lock and
     * writes nothing, and when the read fails the list stays as it is: a
     * dialog that is open over it must not vanish with what was typed.
     */
    const readAgain = () => {
      listProjects({ recover: false }).then(
        (projects) => {
          if (!stopped) {
            setState((current) =>
              current.status === "loading"
                ? current
                : { status: "ready", projects },
            );
          }
        },
        () => undefined,
      );
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        readAgain();
      }
    };
    // A page that the browser kept for its back button comes back without
    // being loaded again, and then only this event tells.
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        readAgain();
      }
    };
    const onFocus = readAgain;
    const stopListening = onProjectListChange(readAgain);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("focus", onFocus);
    return () => {
      stopped = true;
      stopListening();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  return { state, refresh };
}
