/**
 * The four steps of a plan and when each one counts as complete.
 *
 * The step navigation shows a check mark on a complete step. It guides the
 * user and blocks nothing: every step can be opened at any time.
 */
import { expectedGuests } from "./guests.ts";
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
 * - Export: a file was downloaded.
 *
 * A guest who said no to the invitation needs no seat and no table, so the
 * Venue and the Seating step count the other guests only.
 */
export function completedSteps(project: Project): Record<Step, boolean> {
  const expected = expectedGuests(project);
  const seatCount = project.tables.reduce(
    (total, table) => total + table.capacity,
    0,
  );
  const seatedGuestIds = new Set(
    project.assignments.map((assignment) => assignment.guestId),
  );
  const everyGuestSeated = expected.every((guest) =>
    seatedGuestIds.has(guest.id),
  );

  return {
    guests: project.guests.length > 0,
    venue: project.tables.length > 0 && seatCount >= expected.length,
    seating: expected.length > 0 && everyGuestSeated,
    export: project.lastExportAt !== undefined,
  };
}
