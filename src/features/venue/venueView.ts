/**
 * The view of the venue canvas: zoom, scroll position, selection and the
 * snap setting.
 *
 * None of this is part of the project. It is not saved with it, not backed
 * up and not undoable. The zoom and the position are remembered per project
 * in this browser, so reopening a project shows the same part of the venue.
 */
import { create } from "zustand";

import type { Bounds, Point } from "@/domain/venueGeometry.ts";

/** Pixels per centimeter at the smallest and largest zoom: 10% and 400%. */
export const MIN_SCALE = 0.1;
export const MAX_SCALE = 4;

/** Space left around the venue when it is fitted to the view, in pixels. */
const FIT_PADDING_PX = 48;

export interface VenueViewState {
  /** Pixels per centimeter. 1 is shown as 100%. */
  scale: number;
  /** Position of the venue origin in the canvas, in pixels. */
  offset: Point;
  /** Size of the canvas on screen, in pixels. */
  size: { width: number; height: number };
  /** Ids of the selected areas, tables and fixtures. */
  selection: string[];
  /** Whether positions snap to the step of the project's units. */
  snap: boolean;
  /**
   * The project whose remembered view was applied, or `null` before that.
   * The view is only saved once it is ready, so the default view never
   * replaces a remembered one.
   */
  readyFor: string | null;
}

const INITIAL_VIEW: VenueViewState = {
  scale: 0.5,
  offset: { x: 0, y: 0 },
  size: { width: 0, height: 0 },
  selection: [],
  snap: true,
  readyFor: null,
};

export const useVenueView = create<VenueViewState>()(() => INITIAL_VIEW);

function clampScale(scale: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

/** Converts a point on the canvas, in pixels, to venue centimeters. */
export function screenToVenue(
  point: Point,
  view = useVenueView.getState(),
): Point {
  return {
    x: (point.x - view.offset.x) / view.scale,
    y: (point.y - view.offset.y) / view.scale,
  };
}

/** The point of the venue shown at the center of the canvas. */
export function centerOfView(view = useVenueView.getState()): Point {
  return screenToVenue(
    { x: view.size.width / 2, y: view.size.height / 2 },
    view,
  );
}

/**
 * Zooms by a factor while keeping one point of the canvas still. Zooming
 * with the wheel keeps the point under the pointer still, as described in
 * https://konvajs.org/docs/sandbox/Zooming_Relative_To_Pointer.html
 */
export function zoomAt(anchor: Point, factor: number): void {
  const view = useVenueView.getState();
  const scale = clampScale(view.scale * factor);
  const fixed = screenToVenue(anchor, view);
  useVenueView.setState({
    scale,
    offset: { x: anchor.x - fixed.x * scale, y: anchor.y - fixed.y * scale },
  });
}

/** Zooms by a factor around the center of the canvas. */
export function zoomAtCenter(factor: number): void {
  const { size } = useVenueView.getState();
  zoomAt({ x: size.width / 2, y: size.height / 2 }, factor);
}

/**
 * Shows the whole venue with some space around it. An empty venue is shown
 * at 50% around its origin.
 */
export function fitToView(bounds: Bounds | null): void {
  const { size } = useVenueView.getState();
  if (size.width === 0 || size.height === 0) {
    return;
  }
  if (!bounds) {
    useVenueView.setState({
      scale: 0.5,
      offset: { x: size.width / 2 - 250, y: size.height / 2 - 200 },
    });
    return;
  }
  const width = Math.max(1, bounds.right - bounds.left);
  const height = Math.max(1, bounds.bottom - bounds.top);
  const scale = clampScale(
    Math.min(
      (size.width - 2 * FIT_PADDING_PX) / width,
      (size.height - 2 * FIT_PADDING_PX) / height,
    ),
  );
  useVenueView.setState({
    scale,
    offset: {
      x: (size.width - width * scale) / 2 - bounds.left * scale,
      y: (size.height - height * scale) / 2 - bounds.top * scale,
    },
  });
}

/** Replaces the selection. */
export function select(ids: string[]): void {
  useVenueView.setState({ selection: ids });
}

/** Adds an item to the selection, or removes it when it is selected. */
export function toggleSelected(id: string): void {
  const { selection } = useVenueView.getState();
  select(
    selection.includes(id)
      ? selection.filter((selected) => selected !== id)
      : [...selection, id],
  );
}

function viewKey(projectId: string): string {
  return `seat-planner:view:${projectId}`;
}

/** Remembers the zoom and the position for a project in this browser. */
export function saveView(projectId: string): void {
  const { scale, offset } = useVenueView.getState();
  try {
    localStorage.setItem(viewKey(projectId), JSON.stringify({ scale, offset }));
  } catch {
    // The view is a convenience. Not remembering it loses nothing.
  }
}

/**
 * Restores the zoom and the position of a project and clears the selection.
 * Returns `false` when nothing was remembered, so the caller can fit the
 * venue to the view instead.
 */
export function restoreView(projectId: string): boolean {
  useVenueView.setState({ selection: [] });
  try {
    const stored = JSON.parse(
      localStorage.getItem(viewKey(projectId)) ?? "null",
    ) as { scale?: unknown; offset?: { x?: unknown; y?: unknown } } | null;
    const scale = stored?.scale;
    const x = stored?.offset?.x;
    const y = stored?.offset?.y;
    if (
      typeof scale === "number" &&
      typeof x === "number" &&
      typeof y === "number" &&
      [scale, x, y].every(Number.isFinite)
    ) {
      useVenueView.setState({ scale: clampScale(scale), offset: { x, y } });
      return true;
    }
  } catch {
    // Unreadable. Fall through to the default view.
  }
  return false;
}
