import { useEffect } from "react";

import type { Project } from "@/domain/project.ts";
import { venueBounds } from "@/domain/venueGeometry.ts";

import { fitToView, restoreView, saveView, useVenueView } from "./venueView.ts";

/**
 * Shows the part of the venue that was shown last time, or all of it on the
 * first visit, and remembers the view whenever it changes.
 *
 * The Venue step and the Seating step both draw the venue, and they share
 * one remembered view per project.
 */
export function useRememberedView(
  projectId: string,
  project: Project | null,
): void {
  const size = useVenueView((view) => view.size);
  const scale = useVenueView((view) => view.scale);
  const offset = useVenueView((view) => view.offset);
  const ready = useVenueView((view) => view.readyFor === projectId);
  const hasSize = size.width > 0 && size.height > 0;

  // Restoring needs the size of the canvas, which is known after layout.
  useEffect(() => {
    if (!hasSize || ready || !project) {
      return;
    }
    if (!restoreView(projectId)) {
      fitToView(venueBounds(project));
    }
    useVenueView.setState({ readyFor: projectId });
  }, [hasSize, ready, project, projectId]);

  useEffect(() => {
    if (ready) {
      saveView(projectId);
    }
  }, [ready, projectId, scale, offset]);

  // Apply the remembered view again on the next visit.
  useEffect(
    () => () => useVenueView.setState({ selection: [], readyFor: null }),
    [],
  );
}
