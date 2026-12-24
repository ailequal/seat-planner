/**
 * Finding a free spot for a new table or fixture.
 *
 * A new item appears in the middle of the view. If something is already
 * there, the next spots around the middle are tried, so that adding ten
 * tables in a row gives ten tables next to each other and not a pile.
 */
import type { Project } from "@/domain/project.ts";
import {
  fixtureFootprint,
  type Footprint,
  footprintsOverlap,
  type Point,
  snapTo,
  tableFootprint,
} from "@/domain/venueGeometry.ts";

/** How many rings of spots around the middle are tried before giving up. */
const MAX_RINGS = 12;

/**
 * Returns a position near `wanted` where a new item does not overlap any
 * table or fixture. `footprintAt` builds the footprint of the new item at a
 * given position, and `spacing` is the distance between two spots.
 *
 * Falls back to `wanted` when the surroundings are full.
 */
export function findFreeSpot(
  project: Project,
  wanted: Point,
  spacing: number,
  snapStep: number,
  footprintAt: (position: Point) => Footprint,
): Point {
  const occupied = [
    ...project.tables.map(tableFootprint),
    ...project.fixtures.map(fixtureFootprint),
  ];
  const isFree = (position: Point) => {
    const footprint = footprintAt(position);
    return !occupied.some((other) => footprintsOverlap(footprint, other));
  };

  const start = {
    x: snapTo(wanted.x, snapStep),
    y: snapTo(wanted.y, snapStep),
  };
  if (isFree(start)) {
    return start;
  }
  const step = Math.max(snapStep, snapTo(spacing, snapStep) || spacing);
  for (let ring = 1; ring <= MAX_RINGS; ring += 1) {
    // The spots on the square ring at this distance, nearest first. Among
    // spots at the same distance, the one to the right comes first, then
    // the one below, so new tables line up the way people read.
    const spots: { column: number; row: number }[] = [];
    for (let row = -ring; row <= ring; row += 1) {
      for (let column = -ring; column <= ring; column += 1) {
        if (Math.max(Math.abs(row), Math.abs(column)) === ring) {
          spots.push({ column, row });
        }
      }
    }
    const preference = (spot: { column: number; row: number }) =>
      (spot.column > 0 ? 0 : 2) + (spot.row >= 0 ? 0 : 1);
    spots.sort(
      (a, b) =>
        Math.hypot(a.column, a.row) - Math.hypot(b.column, b.row) ||
        preference(a) - preference(b),
    );
    for (const spot of spots) {
      const candidate = {
        x: start.x + spot.column * step,
        y: start.y + spot.row * step,
      };
      if (isFree(candidate)) {
        return candidate;
      }
    }
  }
  return start;
}
