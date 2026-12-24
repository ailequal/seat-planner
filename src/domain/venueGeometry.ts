/**
 * The geometry of the venue: where seats are, which shapes overlap and which
 * area a table stands in.
 *
 * Everything is in centimeters, in the coordinate system of the canvas: x
 * grows to the right and y grows downwards. A positive rotation therefore
 * turns clockwise on screen.
 *
 * Positions mean different things per item, as each is most natural to edit:
 *
 * - An **area** is positioned by its top left corner. It is never rotated.
 * - A **table** and a **fixture** are positioned by their center, which is
 *   the point they rotate around.
 */
import type { Area, Fixture, Project, Table } from "./project.ts";

/** Radius of the circle that stands for a chair. */
export const SEAT_RADIUS_CM = 22;

/** Distance from the table edge to the center of a chair. */
export const SEAT_OFFSET_CM = 32;

export interface Point {
  x: number;
  y: number;
}

/** A seat of a table, in venue coordinates. */
export interface Seat extends Point {
  /** Position of the seat at its table, counted from 0. Shown as index + 1. */
  index: number;
}

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/** Turns a point around the origin by an angle in degrees, clockwise on screen. */
export function rotatePoint(point: Point, degrees: number): Point {
  const angle = toRadians(degrees);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return {
    x: point.x * cos - point.y * sin,
    y: point.x * sin + point.y * cos,
  };
}

/** How many seats each side of a rectangular table holds. */
export interface RectangularSeatSplit {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/**
 * Splits the seats of a rectangular table over its sides.
 *
 * With end seats, each end takes one seat first. The others go to the long
 * sides: all of them to the top side when only one side is seated, otherwise
 * half each, with the odd one on top.
 */
export function splitRectangularSeats(
  table: Extract<Table, { shape: "rectangular" }>,
): RectangularSeatSplit {
  const ends = table.endSeats ? Math.min(2, table.capacity) : 0;
  const longSides = table.capacity - ends;
  const top =
    table.seatedSides === "one" ? longSides : Math.ceil(longSides / 2);
  return {
    top,
    right: ends >= 1 ? 1 : 0,
    bottom: longSides - top,
    left: ends >= 2 ? 1 : 0,
  };
}

/**
 * The seats of a table, relative to its center and before rotation.
 *
 * Round tables spread the seats evenly, with seat 1 at the top, clockwise.
 * Rectangular tables number them clockwise from the top left: along the top
 * side, the right end, back along the bottom side, then the left end.
 */
function localSeats(table: Table): Point[] {
  if (table.shape === "round") {
    const radius = table.diameter / 2 + SEAT_OFFSET_CM;
    return Array.from({ length: table.capacity }, (_, index) => {
      const angle = toRadians(-90 + (index * 360) / table.capacity);
      return { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
    });
  }

  const split = splitRectangularSeats(table);
  const halfWidth = table.width / 2;
  const halfDepth = table.depth / 2;
  /** Evenly spaced positions along a side of the given length. */
  const along = (count: number, length: number) =>
    Array.from(
      { length: count },
      (_, index) => -length / 2 + (length * (index + 0.5)) / count,
    );

  return [
    ...along(split.top, table.width).map((x) => ({
      x,
      y: -halfDepth - SEAT_OFFSET_CM,
    })),
    ...(split.right ? [{ x: halfWidth + SEAT_OFFSET_CM, y: 0 }] : []),
    ...along(split.bottom, table.width)
      .reverse()
      .map((x) => ({ x, y: halfDepth + SEAT_OFFSET_CM })),
    ...(split.left ? [{ x: -halfWidth - SEAT_OFFSET_CM, y: 0 }] : []),
  ];
}

/**
 * The seats of a table in venue coordinates, in seat order.
 *
 * Seats are never stored. They are computed here from the shape, the size,
 * the capacity and the rotation, so changing any of those can never leave a
 * seat behind.
 */
export function seatsOfTable(table: Table): Seat[] {
  return localSeats(table).map((local, index) => {
    const turned = rotatePoint(local, table.rotation);
    return { index, x: table.x + turned.x, y: table.y + turned.y };
  });
}

/**
 * The length of table edge that the most crowded seat has, in centimeters.
 * A value below the limit of the unit system means tight seating.
 */
export function edgePerSeat(table: Table): number {
  if (table.shape === "round") {
    return (Math.PI * table.diameter) / table.capacity;
  }
  const split = splitRectangularSeats(table);
  const perSide = [
    split.top > 0 ? table.width / split.top : Infinity,
    split.bottom > 0 ? table.width / split.bottom : Infinity,
    split.right > 0 ? table.depth : Infinity,
    split.left > 0 ? table.depth : Infinity,
  ];
  return Math.min(...perSide);
}

/** A shape on the floor, for overlap checks. */
export type Footprint =
  | { kind: "circle"; center: Point; radius: number }
  /** A convex polygon, as a list of corners in order. */
  | { kind: "polygon"; corners: Point[] };

/** How far chairs reach beyond the edge of their table. */
const SEAT_REACH_CM = SEAT_OFFSET_CM + SEAT_RADIUS_CM;

function rectangleFootprint(
  center: Point,
  left: number,
  top: number,
  right: number,
  bottom: number,
  rotation: number,
): Footprint {
  const corners = [
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom },
  ].map((corner) => {
    const turned = rotatePoint(corner, rotation);
    return { x: center.x + turned.x, y: center.y + turned.y };
  });
  return { kind: "polygon", corners };
}

/**
 * The floor a table takes up, chairs included. A side with seats reaches
 * further out than a side without.
 */
export function tableFootprint(table: Table): Footprint {
  const center = { x: table.x, y: table.y };
  if (table.shape === "round") {
    return {
      kind: "circle",
      center,
      radius: table.diameter / 2 + SEAT_REACH_CM,
    };
  }
  const split = splitRectangularSeats(table);
  const reach = (seats: number) => (seats > 0 ? SEAT_REACH_CM : 0);
  return rectangleFootprint(
    center,
    -table.width / 2 - reach(split.left),
    -table.depth / 2 - reach(split.top),
    table.width / 2 + reach(split.right),
    table.depth / 2 + reach(split.bottom),
    table.rotation,
  );
}

/** The floor a fixture takes up. */
export function fixtureFootprint(fixture: Fixture): Footprint {
  return rectangleFootprint(
    { x: fixture.x, y: fixture.y },
    -fixture.width / 2,
    -fixture.depth / 2,
    fixture.width / 2,
    fixture.depth / 2,
    fixture.rotation,
  );
}

/** Shapes closer than this are not reported: they touch, they do not overlap. */
const TOUCH_TOLERANCE_CM = 0.5;

function dot(a: Point, b: Point): number {
  return a.x * b.x + a.y * b.y;
}

/** The extent of a polygon along an axis. */
function project(corners: Point[], axis: Point): [number, number] {
  const values = corners.map((corner) => dot(corner, axis));
  return [Math.min(...values), Math.max(...values)];
}

/** The directions at right angles to the edges of a polygon. */
function edgeNormals(corners: Point[]): Point[] {
  return corners.map((corner, index) => {
    const next = corners[(index + 1) % corners.length] ?? corner;
    const edge = { x: next.x - corner.x, y: next.y - corner.y };
    const length = Math.hypot(edge.x, edge.y) || 1;
    return { x: -edge.y / length, y: edge.x / length };
  });
}

/**
 * Tells whether two shapes overlap by more than a touch.
 *
 * Uses the separating axis test: two convex shapes do not overlap exactly
 * when some line exists onto which their shadows do not overlap.
 */
export function footprintsOverlap(a: Footprint, b: Footprint): boolean {
  if (a.kind === "circle" && b.kind === "circle") {
    const distance = Math.hypot(
      a.center.x - b.center.x,
      a.center.y - b.center.y,
    );
    return distance < a.radius + b.radius - TOUCH_TOLERANCE_CM;
  }

  const axes: Point[] = [];
  for (const shape of [a, b]) {
    if (shape.kind === "polygon") {
      axes.push(...edgeNormals(shape.corners));
    }
  }
  // Between a circle and a polygon, the line from the circle's center to the
  // nearest corner can also separate them.
  const circle = a.kind === "circle" ? a : b.kind === "circle" ? b : null;
  const polygon = a.kind === "polygon" ? a : b.kind === "polygon" ? b : null;
  if (circle && polygon) {
    let nearest = polygon.corners[0] ?? circle.center;
    let nearestDistance = Infinity;
    for (const corner of polygon.corners) {
      const distance = Math.hypot(
        corner.x - circle.center.x,
        corner.y - circle.center.y,
      );
      if (distance < nearestDistance) {
        nearest = corner;
        nearestDistance = distance;
      }
    }
    if (nearestDistance > 0) {
      axes.push({
        x: (nearest.x - circle.center.x) / nearestDistance,
        y: (nearest.y - circle.center.y) / nearestDistance,
      });
    }
  }

  const extent = (shape: Footprint, axis: Point): [number, number] => {
    if (shape.kind === "circle") {
      const center = dot(shape.center, axis);
      return [center - shape.radius, center + shape.radius];
    }
    return project(shape.corners, axis);
  };

  for (const axis of axes) {
    const [minA, maxA] = extent(a, axis);
    const [minB, maxB] = extent(b, axis);
    const overlap = Math.min(maxA, maxB) - Math.max(minA, minB);
    if (overlap <= TOUCH_TOLERANCE_CM) {
      return false;
    }
  }
  return true;
}

/** Tells whether a point lies inside an area, edges included. */
export function areaContains(area: Area, point: Point): boolean {
  return (
    point.x >= area.x &&
    point.x <= area.x + area.width &&
    point.y >= area.y &&
    point.y <= area.y + area.depth
  );
}

/**
 * The area a table stands in: the one that contains the center of the table.
 * When areas overlap, the first one in the list wins. Returns `null` for a
 * table outside every area.
 */
export function areaOfTable(areas: readonly Area[], table: Table): Area | null {
  return areas.find((area) => areaContains(area, table)) ?? null;
}

/** What is wrong with the layout. Each entry holds the ids of the items concerned. */
export interface VenueWarnings {
  /** Tables and fixtures that overlap another table or a fixture. */
  overlapping: Set<string>;
  /** Tables outside every area. Empty while the venue has no area at all. */
  outsideAreas: Set<string>;
  /** Tables whose seats have less edge than the limit. */
  tightSeating: Set<string>;
}

/**
 * Finds the layout problems the user should know about. None of them blocks
 * anything: they are shown on the canvas and listed before export.
 *
 * Two fixtures may overlap each other, for example a stage on a dance floor.
 */
export function venueWarnings(
  project: Pick<Project, "areas" | "tables" | "fixtures">,
  tightSeatingCm: number,
): VenueWarnings {
  const overlapping = new Set<string>();
  const tables = project.tables.map((table) => ({
    id: table.id,
    footprint: tableFootprint(table),
  }));
  const fixtures = project.fixtures.map((fixture) => ({
    id: fixture.id,
    footprint: fixtureFootprint(fixture),
  }));

  for (const [index, table] of tables.entries()) {
    for (const other of [...tables.slice(index + 1), ...fixtures]) {
      if (footprintsOverlap(table.footprint, other.footprint)) {
        overlapping.add(table.id);
        overlapping.add(other.id);
      }
    }
  }

  const outsideAreas = new Set<string>();
  if (project.areas.length > 0) {
    for (const table of project.tables) {
      if (!areaOfTable(project.areas, table)) {
        outsideAreas.add(table.id);
      }
    }
  }

  const tightSeating = new Set<string>();
  for (const table of project.tables) {
    // A small tolerance, so a preset that sits exactly on the limit is fine.
    if (edgePerSeat(table) < tightSeatingCm - 0.01) {
      tightSeating.add(table.id);
    }
  }

  return { overlapping, outsideAreas, tightSeating };
}

/** A rectangle aligned with the axes. */
export interface Bounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function footprintBounds(footprint: Footprint): Bounds {
  if (footprint.kind === "circle") {
    return {
      left: footprint.center.x - footprint.radius,
      top: footprint.center.y - footprint.radius,
      right: footprint.center.x + footprint.radius,
      bottom: footprint.center.y + footprint.radius,
    };
  }
  const xs = footprint.corners.map((corner) => corner.x);
  const ys = footprint.corners.map((corner) => corner.y);
  return {
    left: Math.min(...xs),
    top: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  };
}

/**
 * The smallest rectangle that holds everything in the venue, chairs
 * included. Returns `null` for an empty venue. Used to fit the view and to
 * size exports.
 */
export function venueBounds(
  project: Pick<Project, "areas" | "tables" | "fixtures">,
): Bounds | null {
  const all: Bounds[] = [
    ...project.areas.map((area) => ({
      left: area.x,
      top: area.y,
      right: area.x + area.width,
      bottom: area.y + area.depth,
    })),
    ...project.tables.map((table) => footprintBounds(tableFootprint(table))),
    ...project.fixtures.map((fixture) =>
      footprintBounds(fixtureFootprint(fixture)),
    ),
  ];
  if (all.length === 0) {
    return null;
  }
  return {
    left: Math.min(...all.map((bounds) => bounds.left)),
    top: Math.min(...all.map((bounds) => bounds.top)),
    right: Math.max(...all.map((bounds) => bounds.right)),
    bottom: Math.max(...all.map((bounds) => bounds.bottom)),
  };
}

/** Rounds a value to the nearest multiple of a step. A step of 0 leaves it as it is. */
export function snapTo(value: number, step: number): number {
  return step > 0 ? Math.round(value / step) * step : value;
}
