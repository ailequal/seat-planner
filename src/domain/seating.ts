/**
 * Seating: who sits at which table and on which seat.
 *
 * An assignment places a guest at a table. It may also name a seat. A guest
 * without an assignment is unseated. The rules:
 *
 * - A table never holds more guests than it has seats.
 * - A seat holds one guest. Placing a guest on an occupied seat swaps the
 *   two: the other guest takes the place the first one came from.
 * - A guest can sit at a table without a seat, and get a seat later.
 *
 * Each function returns the fields of the project that change, or a reason
 * why nothing changes. The caller applies the change as one edit.
 */
import { expectedGuests, isExpected } from "./guests.ts";
import type { Assignment, Guest, Project, Table } from "./project.ts";
import {
  areaOfTable,
  type Point,
  rotatePoint,
  SEAT_RADIUS_CM,
  seatsOfTable,
} from "./venueGeometry.ts";

type SeatingChange = Pick<Project, "assignments">;

export type AssignResult =
  | { ok: true; change: SeatingChange }
  /**
   * The guest or the table does not exist, the guest is not coming, or the
   * seat number is too high.
   */
  | { ok: false; reason: "not-found" }
  /** Every place at the table is taken. */
  | { ok: false; reason: "table-full" }
  /** The guest is already exactly there. */
  | { ok: false; reason: "no-change" };

function assignmentOf(
  project: Project,
  guestId: string,
): Assignment | undefined {
  return project.assignments.find(
    (assignment) => assignment.guestId === guestId,
  );
}

function place(
  guestId: string,
  tableId: string,
  seatIndex: number | undefined,
): Assignment {
  return seatIndex === undefined
    ? { guestId, tableId }
    : { guestId, tableId, seatIndex };
}

/**
 * Places a guest at a table, on a seat when `seatIndex` is given.
 *
 * - On a free seat, the guest takes it.
 * - On an occupied seat, the two guests swap: the other guest goes where the
 *   first one was, or becomes unseated if the first one was unseated.
 * - Without a seat, the guest joins the table if it has a free place. A
 *   guest who already sits at that table keeps the seat they have.
 */
export function assignGuest(
  project: Project,
  guestId: string,
  tableId: string,
  seatIndex?: number,
): AssignResult {
  const table = project.tables.find((candidate) => candidate.id === tableId);
  // A guest who is not coming is no guest to seat.
  const guestExists = project.guests.some(
    (guest) => guest.id === guestId && isExpected(guest),
  );
  if (!table || !guestExists) {
    return { ok: false, reason: "not-found" };
  }
  if (
    seatIndex !== undefined &&
    (seatIndex < 0 || seatIndex >= table.capacity)
  ) {
    return { ok: false, reason: "not-found" };
  }

  const current = assignmentOf(project, guestId);
  const others = project.assignments.filter(
    (assignment) => assignment.guestId !== guestId,
  );

  if (seatIndex === undefined) {
    if (current?.tableId === tableId) {
      return { ok: false, reason: "no-change" };
    }
    const taken = others.filter(
      (assignment) => assignment.tableId === tableId,
    ).length;
    if (taken >= table.capacity) {
      return { ok: false, reason: "table-full" };
    }
    return {
      ok: true,
      change: { assignments: [...others, place(guestId, tableId, undefined)] },
    };
  }

  if (current?.tableId === tableId && current.seatIndex === seatIndex) {
    return { ok: false, reason: "no-change" };
  }

  const occupant = others.find(
    (assignment) =>
      assignment.tableId === tableId && assignment.seatIndex === seatIndex,
  );
  if (occupant) {
    // Swap: the occupant takes the place the guest comes from.
    const rest = others.filter((assignment) => assignment !== occupant);
    const swapped = current
      ? [place(occupant.guestId, current.tableId, current.seatIndex)]
      : [];
    return {
      ok: true,
      change: {
        assignments: [...rest, ...swapped, place(guestId, tableId, seatIndex)],
      },
    };
  }

  // A free seat. The table must have room unless the guest already sits there.
  const taken = others.filter(
    (assignment) => assignment.tableId === tableId,
  ).length;
  if (taken >= table.capacity) {
    return { ok: false, reason: "table-full" };
  }
  return {
    ok: true,
    change: { assignments: [...others, place(guestId, tableId, seatIndex)] },
  };
}

/**
 * Takes a guest's seat away while keeping them at their table. Returns
 * `null` when the guest has no seat.
 */
export function clearSeat(
  project: Project,
  guestId: string,
): SeatingChange | null {
  const current = assignmentOf(project, guestId);
  if (current?.seatIndex === undefined) {
    return null;
  }
  return {
    assignments: project.assignments.map((assignment) =>
      assignment === current
        ? place(guestId, current.tableId, undefined)
        : assignment,
    ),
  };
}

/** Unseats guests: they stay in the guest list and lose their place. */
export function unassignGuests(
  project: Project,
  guestIds: readonly string[],
): SeatingChange | null {
  const unseated = new Set(guestIds);
  const assignments = project.assignments.filter(
    (assignment) => !unseated.has(assignment.guestId),
  );
  return assignments.length === project.assignments.length
    ? null
    : { assignments };
}

/** The seat numbers of a table that nobody sits on, counted from 0. */
export function freeSeats(project: Project, tableId: string): number[] {
  const table = project.tables.find((candidate) => candidate.id === tableId);
  if (!table) {
    return [];
  }
  const taken = new Set(
    project.assignments
      .filter((assignment) => assignment.tableId === tableId)
      .map((assignment) => assignment.seatIndex),
  );
  return Array.from({ length: table.capacity }, (_, index) => index).filter(
    (index) => !taken.has(index),
  );
}

/**
 * Gives a seat to every guest of a table who has none, in the order they
 * joined the table, starting from the lowest free seat. Returns `null` when
 * everyone at the table has a seat already.
 */
export function fillSeatsInOrder(
  project: Project,
  tableId: string,
): SeatingChange | null {
  const free = freeSeats(project, tableId);
  let changed = false;
  const assignments = project.assignments.map((assignment) => {
    if (assignment.tableId !== tableId || assignment.seatIndex !== undefined) {
      return assignment;
    }
    const seat = free.shift();
    if (seat === undefined) {
      return assignment;
    }
    changed = true;
    return place(assignment.guestId, tableId, seat);
  });
  return changed ? { assignments } : null;
}

/** Who sits at one table. */
export interface TableOccupancy {
  table: Table;
  /** Guests with a seat, by seat number. */
  bySeat: Map<number, Guest>;
  /** Guests at the table who have no seat yet, in the order they joined. */
  withoutSeat: Guest[];
  /** Number of guests at the table, with or without a seat. */
  seated: number;
  /** Places still free. */
  free: number;
}

/** Who sits at every table, by table id. Built once per render. */
export function occupancyByTable(
  project: Project,
): Map<string, TableOccupancy> {
  const guests = new Map(project.guests.map((guest) => [guest.id, guest]));
  const result = new Map<string, TableOccupancy>(
    project.tables.map((table) => [
      table.id,
      {
        table,
        bySeat: new Map<number, Guest>(),
        withoutSeat: [],
        seated: 0,
        free: table.capacity,
      },
    ]),
  );
  for (const assignment of project.assignments) {
    const occupancy = result.get(assignment.tableId);
    const guest = guests.get(assignment.guestId);
    if (!occupancy || !guest) {
      continue;
    }
    if (assignment.seatIndex === undefined) {
      occupancy.withoutSeat.push(guest);
    } else {
      occupancy.bySeat.set(assignment.seatIndex, guest);
    }
    occupancy.seated += 1;
    occupancy.free = Math.max(0, occupancy.table.capacity - occupancy.seated);
  }
  return result;
}

/** Totals for a group of tables. */
export interface SeatingTotals {
  tables: number;
  seats: number;
  seated: number;
  freeSeats: number;
}

/** The numbers shown in the status line of the Seating step. */
export interface SeatingSummary {
  /** The guests to seat: everyone who has not said no to the invitation. */
  guests: number;
  /** Guests who said no. They are in none of the other numbers. */
  notComing: number;
  seated: number;
  unseated: number;
  /** Guests at a table who have no seat yet. */
  withoutSeat: number;
  total: SeatingTotals;
  /** One entry per area that has tables, in the order of the areas. */
  areas: { id: string; name: string; totals: SeatingTotals }[];
  /** Tables outside every area, or `null` when there are none. */
  noArea: SeatingTotals | null;
}

function emptyTotals(): SeatingTotals {
  return { tables: 0, seats: 0, seated: 0, freeSeats: 0 };
}

/** Counts guests, seats and free seats, overall and per area. */
export function seatingSummary(project: Project): SeatingSummary {
  const occupancy = occupancyByTable(project);
  const total = emptyTotals();
  const perArea = new Map<string, SeatingTotals>();
  let noArea: SeatingTotals | null = null;
  let withoutSeat = 0;

  for (const table of project.tables) {
    const seated = occupancy.get(table.id)?.seated ?? 0;
    withoutSeat += occupancy.get(table.id)?.withoutSeat.length ?? 0;
    const area = areaOfTable(project.areas, table);
    let group: SeatingTotals;
    if (area) {
      group = perArea.get(area.id) ?? emptyTotals();
      perArea.set(area.id, group);
    } else {
      noArea ??= emptyTotals();
      group = noArea;
    }
    for (const totals of [total, group]) {
      totals.tables += 1;
      totals.seats += table.capacity;
      totals.seated += seated;
      totals.freeSeats += Math.max(0, table.capacity - seated);
    }
  }

  const expected = expectedGuests(project);
  const guestIds = new Set(expected.map((guest) => guest.id));
  const seatedGuests = new Set(
    project.assignments
      .filter((assignment) => guestIds.has(assignment.guestId))
      .map((assignment) => assignment.guestId),
  ).size;

  return {
    guests: expected.length,
    notComing: project.guests.length - expected.length,
    seated: seatedGuests,
    unseated: expected.length - seatedGuests,
    withoutSeat,
    total,
    areas: project.areas
      .filter((area) => perArea.has(area.id))
      .map((area) => ({
        id: area.id,
        name: area.name,
        totals: perArea.get(area.id) ?? emptyTotals(),
      })),
    noArea,
  };
}

/** Where a guest dropped on the layout lands. */
export type DropTarget =
  { tableId: string; seatIndex: number } | { tableId: string } | null;

/** How far from the center of a chair a drop still counts as on the chair. */
const SEAT_DROP_RADIUS_CM = SEAT_RADIUS_CM * 1.4;

/**
 * Finds what lies under a point of the venue: a seat, a table top, or
 * nothing. A seat wins over the table it belongs to, and the nearest seat
 * wins over the others.
 *
 * The seating screen uses this to place a guest who is dragged from the
 * list and dropped on the layout. It works on the geometry alone, so it
 * needs no canvas.
 */
export function dropTargetAt(project: Project, point: Point): DropTarget {
  let nearest: { tableId: string; seatIndex: number; distance: number } | null =
    null;
  for (const table of project.tables) {
    for (const seat of seatsOfTable(table)) {
      const distance = Math.hypot(seat.x - point.x, seat.y - point.y);
      if (
        distance <= SEAT_DROP_RADIUS_CM &&
        (!nearest || distance < nearest.distance)
      ) {
        nearest = { tableId: table.id, seatIndex: seat.index, distance };
      }
    }
  }
  if (nearest) {
    return { tableId: nearest.tableId, seatIndex: nearest.seatIndex };
  }

  // The last table in the list is drawn on top, so it is checked first.
  for (const table of [...project.tables].reverse()) {
    // The point in the table's own frame, where the table is not rotated.
    const local = rotatePoint(
      { x: point.x - table.x, y: point.y - table.y },
      -table.rotation,
    );
    const inside =
      table.shape === "round"
        ? Math.hypot(local.x, local.y) <= table.diameter / 2
        : Math.abs(local.x) <= table.width / 2 &&
          Math.abs(local.y) <= table.depth / 2;
    if (inside) {
      return { tableId: table.id };
    }
  }
  return null;
}

/** The first letters of a guest's names, such as "AE", shown on a seat. */
export function initials(guest: Pick<Guest, "firstName" | "lastName">): string {
  const first = [...guest.firstName.trim()][0] ?? "";
  const last = [...guest.lastName.trim()][0] ?? "";
  return (first + last).toLocaleUpperCase() || "?";
}

/**
 * Unseats every guest of one table: they stay in the guest list and lose
 * their place. Returns `null` when nobody sits at the table.
 */
export function clearTable(
  project: Project,
  tableId: string,
): SeatingChange | null {
  const assignments = project.assignments.filter(
    (assignment) => assignment.tableId !== tableId,
  );
  return assignments.length === project.assignments.length
    ? null
    : { assignments };
}

/**
 * Gives a seat to the guests who have no table yet, as far as the free
 * seats go.
 *
 * It is a quick first arrangement, not a judgment about who belongs
 * together: the guests are taken in the order of the guest list and the
 * free seats in the order of the tables, lowest seat first. Guests who are
 * already placed do not move, and guests who are not coming get no seat. A
 * table keeps a place for each of its guests without a seat, so it is never
 * filled past its number of seats.
 *
 * Returns the change and how many guests were seated, or `null` when there
 * is no unseated guest or no free seat.
 */
export function seatRemainingGuests(
  project: Project,
): { change: SeatingChange; seated: number } | null {
  const placed = new Set(
    project.assignments.map((assignment) => assignment.guestId),
  );
  const waiting = expectedGuests(project).filter(
    (guest) => !placed.has(guest.id),
  );
  const added: Assignment[] = [];

  for (const table of project.tables) {
    const taken = project.assignments.filter(
      (assignment) => assignment.tableId === table.id,
    ).length;
    const seats = freeSeats(project, table.id).slice(
      0,
      Math.max(0, table.capacity - taken),
    );
    for (const seatIndex of seats) {
      const guest = waiting[added.length];
      if (!guest) {
        break;
      }
      added.push(place(guest.id, table.id, seatIndex));
    }
  }

  return added.length === 0
    ? null
    : {
        change: { assignments: [...project.assignments, ...added] },
        seated: added.length,
      };
}

/**
 * Seats the members of a group who have no table yet at one table, as far
 * as its free places go.
 *
 * The members are taken in the order of the guest list and get the lowest
 * free seats. Members who are already placed do not move, here or at
 * another table: a large group is spread over several tables by seating it
 * at one table after the other. Members who are not coming get no seat.
 *
 * Returns the change, how many members were seated and how many are still
 * without a table. Returns `null` when the table does not exist, no member
 * is waiting, or the table is full.
 */
export function seatGroupAtTable(
  project: Project,
  groupId: string,
  tableId: string,
): { change: SeatingChange; seated: number; left: number } | null {
  const table = project.tables.find((candidate) => candidate.id === tableId);
  if (!table) {
    return null;
  }
  const placed = new Set(
    project.assignments.map((assignment) => assignment.guestId),
  );
  const waiting = expectedGuests(project).filter(
    (guest) => guest.groupId === groupId && !placed.has(guest.id),
  );
  const taken = project.assignments.filter(
    (assignment) => assignment.tableId === tableId,
  ).length;
  const seats = freeSeats(project, tableId).slice(
    0,
    Math.max(0, table.capacity - taken),
  );
  const added = waiting
    .slice(0, seats.length)
    .map((guest, index) => place(guest.id, tableId, seats[index]));
  return added.length === 0
    ? null
    : {
        change: { assignments: [...project.assignments, ...added] },
        seated: added.length,
        left: waiting.length - added.length,
      };
}

/**
 * Returns the project with its seating made consistent, or the same project
 * when it already is.
 *
 * The application keeps these rules whenever it changes a project. A backup
 * file edited by hand, or written by another program, can break them and
 * still have the right format. Every part of the application relies on
 * them, so a project is brought in line once, when it is read:
 *
 * - An assignment of a guest or to a table that does not exist is dropped,
 *   and so is the assignment of a guest who is not coming.
 * - A guest keeps the first of several assignments.
 * - A table keeps as many guests as it has seats. The others are unseated.
 * - A seat number past the last seat, or one that another guest already
 *   has, is dropped. The guest stays at the table without a seat.
 */
export function withConsistentSeating(project: Project): Project {
  const guests = new Set(expectedGuests(project).map((guest) => guest.id));
  const capacity = new Map(
    project.tables.map((table) => [table.id, table.capacity]),
  );
  const seated = new Set<string>();
  const countAt = new Map<string, number>();
  const seatsTaken = new Set<string>();
  let changed = false;

  const assignments: Assignment[] = [];
  for (const assignment of project.assignments) {
    const seats = capacity.get(assignment.tableId);
    const count = countAt.get(assignment.tableId) ?? 0;
    if (
      !guests.has(assignment.guestId) ||
      seats === undefined ||
      seated.has(assignment.guestId) ||
      count >= seats
    ) {
      changed = true;
      continue;
    }
    seated.add(assignment.guestId);
    countAt.set(assignment.tableId, count + 1);

    const seatKey = `${assignment.tableId}:${assignment.seatIndex}`;
    if (
      assignment.seatIndex !== undefined &&
      (assignment.seatIndex >= seats || seatsTaken.has(seatKey))
    ) {
      changed = true;
      assignments.push(
        place(assignment.guestId, assignment.tableId, undefined),
      );
      continue;
    }
    if (assignment.seatIndex !== undefined) {
      seatsTaken.add(seatKey);
    }
    assignments.push(assignment);
  }
  return changed ? { ...project, assignments } : project;
}
