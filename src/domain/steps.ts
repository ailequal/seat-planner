/**
 * The four steps of a plan and when each one counts as complete.
 *
 * The step navigation shows a check mark on a complete step. It guides the
 * user and blocks nothing: every step can be opened at any time.
 */
import type { Project } from "./project.ts";

/** The steps, in the order the user takes them. */
export const STEPS = ["guests", "venue", "seating", "export"] as const;
export type Step = (typeof STEPS)[number];

/**
 * Tells which steps are complete.
 *
 * - Guests: the project has at least one guest.
 * - Venue: there is a table, and the seats are at least as many as the guests.
 * - Seating: there is a guest, and every guest is at a table.
 * - Export: becomes complete when a file was downloaded. Exports are not
 *   built yet, so it is always incomplete for now.
 */
export function completedSteps(project: Project): Record<Step, boolean> {
  const guestCount = project.guests.length;
  const seatCount = project.tables.reduce(
    (total, table) => total + table.capacity,
    0,
  );
  const seatedGuestIds = new Set(
    project.assignments.map((assignment) => assignment.guestId),
  );
  const everyGuestSeated = project.guests.every((guest) =>
    seatedGuestIds.has(guest.id),
  );

  return {
    guests: guestCount > 0,
    venue: project.tables.length > 0 && seatCount >= guestCount,
    seating: guestCount > 0 && everyGuestSeated,
    export: false,
  };
}
