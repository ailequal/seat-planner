/**
 * What the exported files contain.
 *
 * The functions here turn a project into the rows of the guest list, the
 * blocks of the tables list, the text of the seating CSV and the checklist
 * of what is still unfinished. They produce data only. Drawing a PDF or an
 * image from it is the work of the Export screen.
 */
import Papa from "papaparse";

import { fileNameStem } from "./names.ts";
import type { Area, Group, Guest, Project, Table } from "./project.ts";
import { occupancyByTable } from "./seating.ts";
import {
  areaOfTable,
  type Bounds,
  venueBounds,
  venueWarnings,
} from "./venueGeometry.ts";

/** One guest with the place they have, if any. */
export interface GuestPlace {
  guest: Guest;
  /** The group of the guest, or `null` when the guest is in none. */
  group: Group | null;
  /** The table the guest sits at, or `null` when unseated. */
  table: Table | null;
  /** The area of that table, or `null` when it stands outside every area. */
  area: Area | null;
  /** The seat, counted from 1 as it is printed, or `null` without a seat. */
  seatNumber: number | null;
}

/** The place of every guest, in the order of the guest list. */
export function guestPlaces(project: Project): GuestPlace[] {
  const tables = new Map(project.tables.map((table) => [table.id, table]));
  const groups = new Map(project.groups.map((group) => [group.id, group]));
  const assignments = new Map(
    project.assignments.map((assignment) => [assignment.guestId, assignment]),
  );
  return project.guests.map((guest) => {
    const assignment = assignments.get(guest.id);
    const table = assignment ? (tables.get(assignment.tableId) ?? null) : null;
    return {
      guest,
      group: groups.get(guest.groupId ?? "") ?? null,
      table,
      area: table ? areaOfTable(project.areas, table) : null,
      seatNumber:
        table && assignment?.seatIndex !== undefined
          ? assignment.seatIndex + 1
          : null,
    };
  });
}

/**
 * The rows of the printed guest list: guests by last name, then by first
 * name, in the alphabet of the given language. Guests without a place come
 * last, so the list ends with what is still to do.
 *
 * A guest with one name only, such as "Cher", is sorted by that name.
 */
export function guestListRows(
  project: Project,
  language?: string,
): GuestPlace[] {
  const collator = new Intl.Collator(language, { sensitivity: "base" });
  const sortKey = (guest: Guest) => guest.lastName || guest.firstName;
  return guestPlaces(project).sort((a, b) => {
    if ((a.table === null) !== (b.table === null)) {
      return a.table === null ? 1 : -1;
    }
    return (
      collator.compare(sortKey(a.guest), sortKey(b.guest)) ||
      collator.compare(a.guest.firstName, b.guest.firstName)
    );
  });
}

/** One table as it is printed: its seats in order, then the guests without a seat. */
export interface TableBlock {
  table: Table;
  /** One entry per seat. `null` is a free seat. */
  seats: (Guest | null)[];
  /** Guests at the table who have no seat yet. */
  withoutSeat: Guest[];
}

/** The tables of one area. `area` is `null` for tables outside every area. */
export interface AreaBlock {
  area: Area | null;
  tables: TableBlock[];
}

/**
 * The tables grouped by area, in the order of the areas, with the tables
 * outside every area last. Areas without tables are left out.
 */
export function tablesByArea(project: Project): AreaBlock[] {
  const occupancy = occupancyByTable(project);
  const groups = new Map<string | null, TableBlock[]>();
  for (const table of project.tables) {
    const area = areaOfTable(project.areas, table);
    const here = occupancy.get(table.id);
    const block: TableBlock = {
      table,
      seats: Array.from(
        { length: table.capacity },
        (_, index) => here?.bySeat.get(index) ?? null,
      ),
      withoutSeat: here?.withoutSeat ?? [],
    };
    const key = area?.id ?? null;
    groups.set(key, [...(groups.get(key) ?? []), block]);
  }
  const blocks: AreaBlock[] = project.areas
    .filter((area) => groups.has(area.id))
    .map((area) => ({ area, tables: groups.get(area.id) ?? [] }));
  const outside = groups.get(null);
  return outside ? [...blocks, { area: null, tables: outside }] : blocks;
}

/**
 * The guests in the order their place cards are laid out: table by table as
 * the tables are listed, seat by seat, then the guests of that table without
 * a seat. Guests without a table come last, in the order of the guest list.
 *
 * A person who sets the tables walks from one to the next with the cards in
 * this order.
 */
export function placeCards(project: Project): GuestPlace[] {
  const places = new Map(
    guestPlaces(project).map((place) => [place.guest.id, place]),
  );
  const ordered: GuestPlace[] = [];
  const take = (guest: Guest) => {
    const place = places.get(guest.id);
    if (place) {
      ordered.push(place);
      places.delete(guest.id);
    }
  };
  for (const block of tablesByArea(project)) {
    for (const table of block.tables) {
      table.seats.forEach((guest) => guest && take(guest));
      table.withoutSeat.forEach(take);
    }
  }
  // What is left has no table.
  return [...ordered, ...places.values()];
}

/** The columns of the seating CSV. They are the same in every language. */
export const SEATING_CSV_COLUMNS = [
  "first_name",
  "last_name",
  "group",
  "area",
  "table",
  "seat",
] as const;

/**
 * The seating as CSV text: one row per guest, in the order of the guest
 * list, with the group, the area, the table and the seat number.
 *
 * - The text starts with a byte order mark, which is what makes a
 *   spreadsheet read the accents as UTF-8.
 * - A cell that starts with `=`, `+`, `-` or `@` gets a leading apostrophe,
 *   so a spreadsheet shows it as text and does not run it as a formula.
 * - The file imports again as a guest list: the import reads the names and
 *   the group, and ignores the place.
 */
export function seatingCsv(project: Project): string {
  const rows = guestPlaces(project).map((place) => [
    place.guest.firstName,
    place.guest.lastName,
    place.group?.name ?? "",
    place.area?.name ?? "",
    place.table?.label ?? "",
    place.seatNumber === null ? "" : String(place.seatNumber),
  ]);
  const csv = Papa.unparse(
    { fields: [...SEATING_CSV_COLUMNS], data: rows },
    { newline: "\r\n", escapeFormulae: true },
  );
  // The text always ends with exactly one line break.
  return `\uFEFF${csv.replace(/(\r\n)+$/, "")}\r\n`;
}

/** What is still unfinished in a plan. Every count is zero in a finished one. */
export interface ExportChecklist {
  guests: number;
  tables: number;
  /** Guests at no table. */
  unseated: number;
  /** Guests at a table who have no seat yet. */
  withoutSeat: number;
  /** Seats that are missing for the guests to fit. */
  missingSeats: number;
  /** Tables outside every area. */
  outsideAreas: number;
  /** Tables and fixtures that overlap another one. */
  overlapping: number;
  /** Tables whose seats are closer than the comfortable minimum. */
  tightSeating: number;
}

/**
 * Counts what the Export screen lists before the downloads. Nothing here
 * blocks an export: the user may want to print an unfinished plan.
 */
export function exportChecklist(
  project: Project,
  tightSeatingCm: number,
): ExportChecklist {
  const warnings = venueWarnings(project, tightSeatingCm);
  const places = guestPlaces(project);
  const seats = project.tables.reduce(
    (total, table) => total + table.capacity,
    0,
  );
  return {
    guests: project.guests.length,
    tables: project.tables.length,
    unseated: places.filter((place) => place.table === null).length,
    withoutSeat: places.filter(
      (place) => place.table !== null && place.seatNumber === null,
    ).length,
    missingSeats: Math.max(0, project.guests.length - seats),
    outsideAreas: warnings.outsideAreas.size,
    overlapping: warnings.overlapping.size,
    tightSeating: warnings.tightSeating.size,
  };
}

/** True when the checklist has nothing left to report. */
export function isPlanComplete(checklist: ExportChecklist): boolean {
  return (
    checklist.guests > 0 &&
    checklist.tables > 0 &&
    checklist.unseated === 0 &&
    checklist.withoutSeat === 0 &&
    checklist.missingSeats === 0 &&
    checklist.outsideAreas === 0 &&
    checklist.overlapping === 0 &&
    checklist.tightSeating === 0
  );
}

/** White space left around the venue in an exported layout, in centimeters. */
export const LAYOUT_MARGIN_CM = 50;

/**
 * Room kept beside a table for the names written next to its seats, in
 * centimeters. Without it, the name of a guest at the edge of the venue
 * would be cut off.
 */
const NAME_ROOM_CM = { horizontal: 170, vertical: 45 };

/**
 * The part of the venue an exported layout shows: everything in it, room
 * for the names next to occupied tables, and a margin. Returns `null` for
 * an empty venue.
 */
export function layoutBounds(project: Project): Bounds | null {
  const venue = venueBounds(project);
  if (!venue) {
    return null;
  }
  const occupied = new Set(
    project.assignments.map((assignment) => assignment.tableId),
  );
  const bounds = { ...venue };
  for (const table of project.tables) {
    if (!occupied.has(table.id)) {
      continue;
    }
    const own = venueBounds({ areas: [], fixtures: [], tables: [table] });
    if (own) {
      bounds.left = Math.min(bounds.left, own.left - NAME_ROOM_CM.horizontal);
      bounds.right = Math.max(
        bounds.right,
        own.right + NAME_ROOM_CM.horizontal,
      );
      bounds.top = Math.min(bounds.top, own.top - NAME_ROOM_CM.vertical);
      bounds.bottom = Math.max(
        bounds.bottom,
        own.bottom + NAME_ROOM_CM.vertical,
      );
    }
  }
  return {
    left: bounds.left - LAYOUT_MARGIN_CM,
    top: bounds.top - LAYOUT_MARGIN_CM,
    right: bounds.right + LAYOUT_MARGIN_CM,
    bottom: bounds.bottom + LAYOUT_MARGIN_CM,
  };
}

/** A wide venue prints on a landscape page, a deep one on a portrait page. */
export function layoutOrientation(bounds: Bounds): "landscape" | "portrait" {
  return bounds.right - bounds.left >= bounds.bottom - bounds.top
    ? "landscape"
    : "portrait";
}

/** The files the Export screen offers. */
export const EXPORT_FILES = {
  layoutImage: { suffix: "layout", extension: "png" },
  layoutPdf: { suffix: "layout", extension: "pdf" },
  guestsPdf: { suffix: "guests", extension: "pdf" },
  tablesPdf: { suffix: "tables", extension: "pdf" },
  placeCardsPdf: { suffix: "place-cards", extension: "pdf" },
  seatingCsv: { suffix: "seating", extension: "csv" },
} as const;
export type ExportFile = keyof typeof EXPORT_FILES;

/** The name of an exported file, such as `garden-party-layout.pdf`. */
export function exportFileName(projectName: string, file: ExportFile): string {
  const { suffix, extension } = EXPORT_FILES[file];
  return `${fileNameStem(projectName)}-${suffix}.${extension}`;
}
