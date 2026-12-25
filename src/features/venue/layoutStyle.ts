/**
 * The measures of the drawing of the venue, and where the name of a guest
 * goes next to their seat.
 *
 * The canvas in `VenueShapes.tsx` and the SVG file in
 * `src/features/export/layoutSvg.ts` draw the same things. Both take their
 * measures from here, so a size that changes, changes in both.
 *
 * One unit of the drawing is one centimeter. A text size is in those units
 * too, so a label is as large as the thing it names. A line width is
 * different: it is in pixels of the screen, so a border looks the same on a
 * small venue and on a large one.
 */
import type { Fixture, Guest, Table } from "@/domain/project.ts";
import {
  type Point,
  rotatePoint,
  type Seat,
  SEAT_RADIUS_CM,
  splitRectangularSeats,
} from "@/domain/venueGeometry.ts";

/** The font of every text of the drawing. It is the one Konva uses by itself. */
export const DRAWING_FONT = "Arial";

export const AREA_STYLE = {
  /** Width of the border, in pixels. */
  strokeWidth: 2,
  /** The dashes of the border of an outdoor area, in pixels. */
  outdoorDash: [10, 6],
  /** The label, from the top left corner of the area. */
  label: { x: 12, y: 12, fontSize: 24 },
} as const;

/**
 * The diagonal hatch of a covered area. The canvas fills with a small tile
 * that it scales, and the SVG draws the same stripes as shapes.
 */
export const HATCH_STYLE = {
  /** Side of the tile, in pixels of the tile. */
  tilePixels: 16,
  /** Width of a stripe, in pixels of the tile. */
  linePixels: 2,
  /** Centimeters for each pixel of the tile: one tile covers 40 centimeters. */
  scale: 2.5,
  color: "#cbd5e1",
} as const;

export const FIXTURE_STYLE = {
  strokeWidth: 1.5,
  dash: [8, 5],
  cornerRadius: 6,
  /** The label is this large at most, and smaller in a shallow fixture. */
  maxFontSize: 26,
  fontSizeOfDepth: 0.4,
} as const;

/** The size of the label of a fixture: smaller in a shallow one. */
export function fixtureFontSize(fixture: Fixture): number {
  return Math.min(
    FIXTURE_STYLE.maxFontSize,
    fixture.depth * FIXTURE_STYLE.fontSizeOfDepth,
  );
}

export const TABLE_STYLE = {
  strokeWidth: 1.5,
  cornerRadius: 4,
  /** The label and the number of guests, centered on the table. */
  label: { fontSize: 20, lineHeight: 1.15, height: 48, minWidth: 120 },
} as const;

export const SEAT_STYLE = {
  strokeWidth: 1,
  /** Size of the number of a seat. */
  numberFontSize: 18,
  /** Size of the initials of a guest, which the Seating step shows. */
  initialsFontSize: 16,
  /** Fill of a taken seat whose guest is in no group. */
  occupiedFill: "#dbeafe",
} as const;

export const NAME_STYLE = {
  fontSize: 15,
  lineHeight: 1.15,
  /** A white outline keeps a name readable where it crosses a line. */
  haloColor: "#ffffff",
  haloWidth: 3,
} as const;

/** A name takes two lines at most. */
const NAME_HEIGHT = Math.ceil(NAME_STYLE.fontSize * NAME_STYLE.lineHeight * 2);
const NAME_WIDTH = 150;
const NAME_GAP = 4;

/** The box a text is written in, with how the text sits in it. */
export interface TextBox {
  x: number;
  y: number;
  width: number;
  height: number;
  align: "left" | "center" | "right";
  verticalAlign: "top" | "middle" | "bottom";
}

/** The width of the box that holds the label of a table. */
export function tableLabelWidth(table: Table): number {
  return table.shape === "round"
    ? table.diameter
    : Math.max(table.width, TABLE_STYLE.label.minWidth);
}

/**
 * Where the name of a guest is written, relative to the center of the seat.
 *
 * The name goes on the side of the seat that faces away from the table, so
 * the table never covers it: above or below the seat, or to its left or
 * right. Along the long side of a rectangular table the names stand side by
 * side, so each one is as wide as the room a seat has.
 *
 * `seat` is the seat before the rotation of the table. The box is in the
 * frame of the seat, which is turned back to read upright.
 */
export function nameBox(table: Table, seat: Seat): TextBox {
  let outward: Point;
  let width = NAME_WIDTH;
  if (table.shape === "round") {
    const length = Math.hypot(seat.x, seat.y) || 1;
    outward = { x: seat.x / length, y: seat.y / length };
  } else if (Math.abs(seat.y) > table.depth / 2) {
    const split = splitRectangularSeats(table);
    const count = Math.max(1, seat.y < 0 ? split.top : split.bottom);
    outward = { x: 0, y: Math.sign(seat.y) };
    width = Math.max(40, Math.min(NAME_WIDTH, table.width / count - 6));
  } else {
    outward = { x: Math.sign(seat.x), y: 0 };
  }
  const direction = rotatePoint(outward, table.rotation);
  const reach = SEAT_RADIUS_CM + NAME_GAP;

  if (Math.abs(direction.y) >= Math.abs(direction.x) - 0.01) {
    const below = direction.y > 0;
    return {
      x: -width / 2,
      y: below ? reach : -reach - NAME_HEIGHT,
      width,
      height: NAME_HEIGHT,
      align: "center",
      verticalAlign: below ? "top" : "bottom",
    };
  }
  const right = direction.x > 0;
  return {
    x: right ? reach : -reach - NAME_WIDTH,
    y: -NAME_HEIGHT / 2,
    width: NAME_WIDTH,
    height: NAME_HEIGHT,
    align: right ? "left" : "right",
    verticalAlign: "middle",
  };
}

/**
 * The name written next to a seat: the first name and the initial of the
 * last. A guest with a last name only is written with that name, since an
 * initial alone says nothing.
 */
export function seatName(guest: Guest): string {
  const first = guest.firstName.trim();
  const last = guest.lastName.trim();
  const initial = [...last][0];
  if (first === "") {
    return last;
  }
  return initial ? `${first} ${initial}.` : first;
}
