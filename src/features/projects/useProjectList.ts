import { useCallback, useEffect, useState } from "react";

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

  return { state, refresh };
}
