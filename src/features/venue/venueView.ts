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
import { viewKey } from "@/storage/settings.ts";

/** Pixels per centimeter at the smallest and largest zoom: 10% and 400%. */

export const MIN_SCALE = 0.1;
export const MAX_SCALE = 4;
/**
 * The smallest zoom "Fit to view" may choose. A venue can be far larger
 * than the smallest zoom of the buttons shows, and fitting must show all of
 * it: positions reach one kilometer from the origin.
 */
const FIT_MIN_SCALE = 0.004;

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

/**
 * Keeps a zoom within its limits. `from` is the zoom before the change:
 * when "Fit to view" has gone below the smallest zoom, zooming out stays
 * there and does not jump back up to the limit.
 */
function clampScale(scale: number, from: number = MIN_SCALE): number {
  return Math.min(MAX_SCALE, Math.max(Math.min(MIN_SCALE, from), scale));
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
  const scale = clampScale(view.scale * factor, view.scale);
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
  // Not the limit of the zoom buttons: a large venue must fit too.
  const scale = Math.min(
    MAX_SCALE,
    Math.max(
      FIT_MIN_SCALE,
      Math.min(
        (size.width - 2 * FIT_PADDING_PX) / width,
        (size.height - 2 * FIT_PADDING_PX) / height,
      ),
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

/**
 * The view that shows, on a canvas of another size, the part of the venue
 * that a view showed.
 *
 * The Venue step and the Seating step share one remembered view, and their
 * canvases differ in size because their side panels do. The point at the
 * center stays at the center, and the zoom follows the width of the canvas,
 * so what was in sight from left to right on one canvas is in sight on the
 * other. Going there and back gives the first view again, which a rule that
 * also looked at the height would not.
 */
export function viewForSize(
  view: Pick<VenueViewState, "scale" | "offset">,
  from: VenueViewState["size"],
  to: VenueViewState["size"],
): Pick<VenueViewState, "scale" | "offset"> {
  const known = [from.width, from.height, to.width, to.height].every(
    (length) => length > 0,
  );
  if (!known || (from.width === to.width && from.height === to.height)) {
    return view;
  }
  if (
    clampScale((view.scale * to.width) / from.width) !==
    (view.scale * to.width) / from.width
  ) {
    // The zoom would pass its limit and could not come back. The view is
    // moved to the center of the new canvas and keeps its zoom.
    return {
      scale: view.scale,
      offset: {
        x: view.offset.x + (to.width - from.width) / 2,
        y: view.offset.y + (to.height - from.height) / 2,
      },
    };
  }
  const center = {
    x: (from.width / 2 - view.offset.x) / view.scale,
    y: (from.height / 2 - view.offset.y) / view.scale,
  };
  const scale = clampScale((view.scale * to.width) / from.width);
  return {
    scale,
    offset: {
      x: to.width / 2 - center.x * scale,
      y: to.height / 2 - center.y * scale,
    },
  };
}

/**
 * Remembers the zoom and the position for a project in this browser, with
 * the size of the canvas they were for.
 */
export function saveView(projectId: string): void {
  const { scale, offset, size } = useVenueView.getState();
  if (size.width === 0 || size.height === 0) {
    return;
  }
  try {
    localStorage.setItem(
      viewKey(projectId),
      JSON.stringify({ scale, offset, size }),
    );
  } catch {
    // The view is a convenience. Not remembering it loses nothing.
  }
}

/**
 * Restores the zoom and the position of a project and clears the selection.
 * A view that was remembered on a canvas of another size is adapted to this
 * one. Returns `false` when nothing was remembered, so the caller can fit
 * the venue to the view instead.
 */
export function restoreView(projectId: string): boolean {
  useVenueView.setState({ selection: [] });
  try {
    const stored = JSON.parse(
      localStorage.getItem(viewKey(projectId)) ?? "null",
    ) as {
      scale?: unknown;
      offset?: { x?: unknown; y?: unknown };
      size?: { width?: unknown; height?: unknown };
    } | null;
    const scale = stored?.scale;
    const x = stored?.offset?.x;
    const y = stored?.offset?.y;
    const width = stored?.size?.width;
    const height = stored?.size?.height;
    if (
      typeof scale === "number" &&
      typeof x === "number" &&
      typeof y === "number" &&
      [scale, x, y].every(Number.isFinite)
    ) {
      const remembered = { scale: clampScale(scale), offset: { x, y } };
      // A view from before the size was remembered is used as it is.
      const from =
        typeof width === "number" &&
        typeof height === "number" &&
        [width, height].every(Number.isFinite)
          ? { width, height }
          : null;
      useVenueView.setState(
        from
          ? viewForSize(remembered, from, useVenueView.getState().size)
          : remembered,
      );
      return true;
    }
  } catch {
    // Unreadable. Fall through to the default view.
  }
  return false;
}
