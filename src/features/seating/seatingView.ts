/**
 * The state of the Seating screen that is not part of the project: which
 * guest and which table are selected, and the guest that is being dragged.
 *
 * A guest can be dragged from the list or from a seat on the layout. The
 * list is made of page elements and the layout is a canvas, so one drag has
 * to cross both. It is therefore tracked here with plain pointer events:
 *
 * 1. `startGuestDrag` records the guest and listens to the pointer.
 * 2. While the pointer moves, the place under it is looked up from the
 *    geometry of the venue and highlighted.
 * 3. On release, the guest is assigned to that place, or unseated when the
 *    pointer is over the guest list.
 */
import { create } from "zustand";

import {
  assignGuest,
  type DropTarget,
  dropTargetAt,
  unassignGuests,
} from "@/domain/seating.ts";
import type { Point } from "@/domain/venueGeometry.ts";
import { screenToVenue } from "@/features/venue/venueView.ts";
import { editProject, useProjectStore } from "@/store/projectStore.ts";

/** The pointer has to move this far before a press becomes a drag. */
const DRAG_THRESHOLD_PX = 5;

/** Marks the canvas and the guest list, so a drop can tell them apart. */
export const DROP_ZONE_ATTRIBUTE = "data-seating-drop";

export interface GuestDrag {
  guestId: string;
  /** Where the pointer is, in the coordinates of the window. */
  pointer: Point;
  /** False until the pointer has moved far enough to be a drag. */
  active: boolean;
  /** The seat or table under the pointer, or "unseat" over the guest list. */
  target: DropTarget | "unseat";
}

interface SeatingViewState {
  selectedGuestId: string | null;
  selectedTableId: string | null;
  drag: GuestDrag | null;
  /** The table that last refused a guest because it was full, for a message. */
  refusedTableId: string | null;
}

export const useSeatingView = create<SeatingViewState>()(() => ({
  selectedGuestId: null,
  selectedTableId: null,
  drag: null,
  refusedTableId: null,
}));

/** Selects a guest, and the table they sit at, so both are highlighted. */
export function selectGuest(guestId: string | null): void {
  const project = useProjectStore.getState().project;
  const tableId =
    project?.assignments.find((assignment) => assignment.guestId === guestId)
      ?.tableId ?? null;
  useSeatingView.setState((state) => ({
    selectedGuestId: guestId,
    selectedTableId: tableId ?? state.selectedTableId,
  }));
}

/** Selects a table. Its guests are listed in the panel on the right. */
export function selectTable(tableId: string | null): void {
  useSeatingView.setState({ selectedTableId: tableId });
}

/** Clears the selection and any message, when the screen is left. */
export function resetSeatingView(): void {
  stopListening?.();
  useSeatingView.setState({
    selectedGuestId: null,
    selectedTableId: null,
    drag: null,
    refusedTableId: null,
  });
}

/**
 * Places a guest and reports a full table through `refusedTableId`.
 * `seatIndex` is left out to place the guest at the table without a seat.
 */
export function placeGuest(
  guestId: string,
  tableId: string,
  seatIndex?: number,
): void {
  let refused = false;
  editProject((project) => {
    const result = assignGuest(project, guestId, tableId, seatIndex);
    if (result.ok) {
      return result.change;
    }
    refused = result.reason === "table-full";
    return null;
  });
  useSeatingView.setState({
    refusedTableId: refused ? tableId : null,
    selectedGuestId: guestId,
    selectedTableId: tableId,
  });
}

/** Unseats a guest. */
export function unseatGuest(guestId: string): void {
  editProject((project) => unassignGuests(project, [guestId]));
}

/** What lies under a point of the window: a place on the layout, the list, or nothing. */
function targetAt(pointer: Point): GuestDrag["target"] {
  const element = document.elementFromPoint(pointer.x, pointer.y);
  const zone = element?.closest<HTMLElement>(`[${DROP_ZONE_ATTRIBUTE}]`);
  const kind = zone?.getAttribute(DROP_ZONE_ATTRIBUTE);
  if (kind === "unseat") {
    return "unseat";
  }
  const project = useProjectStore.getState().project;
  if (kind !== "layout" || !zone || !project) {
    return null;
  }
  const box = zone.getBoundingClientRect();
  return dropTargetAt(
    project,
    screenToVenue({ x: pointer.x - box.left, y: pointer.y - box.top }),
  );
}

function sameTarget(a: GuestDrag["target"], b: GuestDrag["target"]): boolean {
  if (a === null || b === null || a === "unseat" || b === "unseat") {
    return a === b;
  }
  const seatOf = (target: NonNullable<DropTarget>) =>
    "seatIndex" in target ? target.seatIndex : undefined;
  return a.tableId === b.tableId && seatOf(a) === seatOf(b);
}

let stopListening: (() => void) | null = null;

/**
 * Starts dragging a guest from where the pointer was pressed. Releasing
 * without moving is a click, and changes nothing.
 */
export function startGuestDrag(guestId: string, pointer: Point): void {
  stopListening?.();
  const start = pointer;
  useSeatingView.setState({
    drag: { guestId, pointer, active: false, target: null },
  });

  const onMove = (event: PointerEvent) => {
    const drag = useSeatingView.getState().drag;
    if (!drag) {
      return;
    }
    if (event.buttons === 0) {
      // The button was released where this page could not see it, such as
      // outside the window. The drag is over, and nothing is dropped.
      finish(false);
      return;
    }
    const position = { x: event.clientX, y: event.clientY };
    const active =
      drag.active ||
      Math.hypot(position.x - start.x, position.y - start.y) >=
        DRAG_THRESHOLD_PX;
    const target = active ? targetAt(position) : null;
    useSeatingView.setState({
      drag: {
        guestId,
        pointer: position,
        active,
        // The same object while the target stays the same, so only the
        // label that follows the pointer is drawn again on each move.
        target: sameTarget(drag.target, target) ? drag.target : target,
      },
    });
  };

  const finish = (drop: boolean) => {
    const drag = useSeatingView.getState().drag;
    stopListening?.();
    useSeatingView.setState({ drag: null });
    if (!drop || !drag?.active || drag.target === null) {
      return;
    }
    if (drag.target === "unseat") {
      unseatGuest(guestId);
    } else {
      placeGuest(
        guestId,
        drag.target.tableId,
        "seatIndex" in drag.target ? drag.target.seatIndex : undefined,
      );
    }
  };

  const onUp = () => finish(true);
  const onCancel = () => finish(false);
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      // The key cancels the drag and nothing else: the selection stays.
      event.stopPropagation();
      event.preventDefault();
      finish(false);
    }
  };

  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onCancel);
  // In the capture phase, so the key cancels the drag before any shortcut.
  window.addEventListener("keydown", onKeyDown, true);
  stopListening = () => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onCancel);
    window.removeEventListener("keydown", onKeyDown, true);
    stopListening = null;
  };
}
