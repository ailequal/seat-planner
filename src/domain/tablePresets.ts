/**
 * Table presets: the common table sizes of each unit system, with the number
 * of guests each one seats comfortably.
 *
 * The metric sizes are round numbers in centimeters. The US sizes are the
 * standard rental sizes: rounds of 48, 60 and 72 inches, and rectangles of
 * 6 and 8 feet by 30 inches. A preset is only a starting point. Every value
 * can be changed afterwards.
 */
import type { Table, Units } from "./project.ts";
import { feetAndInchesToCm, inchesToCm } from "./units.ts";

/** The fields of a table that a preset decides. */
export type TableShape =
  | Pick<Extract<Table, { shape: "round" }>, "shape" | "diameter" | "capacity">
  | Pick<
      Extract<Table, { shape: "rectangular" }>,
      "shape" | "width" | "depth" | "capacity" | "seatedSides" | "endSeats"
    >;

export interface TablePreset {
  /** Stable name, used in tests and to tell presets apart. */
  id: string;
  /** What the preset is for. The interface translates it. */
  kind: "round" | "rectangular" | "head";
  table: TableShape;
}

function round(id: string, diameter: number, capacity: number): TablePreset {
  return { id, kind: "round", table: { shape: "round", diameter, capacity } };
}

function rectangular(
  id: string,
  width: number,
  depth: number,
  capacity: number,
  endSeats: boolean,
): TablePreset {
  return {
    id,
    kind: "rectangular",
    table: {
      shape: "rectangular",
      width,
      depth,
      capacity,
      seatedSides: "both",
      endSeats,
    },
  };
}

function head(
  id: string,
  width: number,
  depth: number,
  capacity: number,
): TablePreset {
  return {
    id,
    kind: "head",
    table: {
      shape: "rectangular",
      width,
      depth,
      capacity,
      seatedSides: "one",
      endSeats: false,
    },
  };
}

export const TABLE_PRESETS: Record<Units, readonly TablePreset[]> = {
  metric: [
    round("round-120", 120, 6),
    round("round-150", 150, 8),
    round("round-180", 180, 10),
    round("round-200", 200, 12),
    rectangular("rectangular-120", 120, 80, 4, false),
    rectangular("rectangular-180", 180, 80, 6, false),
    rectangular("rectangular-240", 240, 100, 10, true),
    head("head-300", 300, 80, 5),
  ],
  us: [
    round("round-48", inchesToCm(48), 6),
    round("round-60", inchesToCm(60), 8),
    round("round-72", inchesToCm(72), 10),
    rectangular("rectangular-72", inchesToCm(72), inchesToCm(30), 6, false),
    rectangular("rectangular-96", inchesToCm(96), inchesToCm(30), 10, true),
    head("head-96", inchesToCm(96), inchesToCm(30), 4),
  ],
};

/** Limits that apply to every table, whatever its preset. */
export const TABLE_LIMITS = {
  /** Smallest and largest side or diameter, in centimeters. */
  minSizeCm: 40,
  maxSizeCm: 1000,
  minCapacity: 1,
  maxCapacity: 30,
} as const;

/** The smallest side an area or a fixture may have, in centimeters. */
export const MIN_AREA_SIDE_CM = 100;
export const MIN_FIXTURE_SIDE_CM = 20;

/** The largest side an area or a fixture may have: 200 meters. */
export const MAX_AREA_SIDE_CM = 20_000;

/**
 * How far from the origin an item may be placed, in either direction: one
 * kilometer. No venue is that large. The limit keeps a typing mistake, such
 * as meters typed as centimeters many times over, from sending an item so
 * far away that the venue can no longer be drawn.
 */
export const MAX_POSITION_CM = 100_000;

/** The size of a new area, by unit system: 10 by 8 meters, or 30 by 25 feet. */
export const DEFAULT_AREA_SIZE: Record<
  Units,
  { width: number; depth: number }
> = {
  metric: { width: 1000, depth: 800 },
  us: { width: feetAndInchesToCm(30, 0), depth: feetAndInchesToCm(25, 0) },
};

/** The fixtures offered in the interface, with a sensible first size. */
export const FIXTURE_PRESETS = [
  { id: "dance-floor", width: 400, depth: 400 },
  { id: "stage", width: 500, depth: 250 },
  { id: "bar", width: 300, depth: 80 },
  { id: "buffet", width: 400, depth: 90 },
  { id: "dj", width: 200, depth: 100 },
  { id: "cake", width: 100, depth: 100 },
  { id: "entrance", width: 150, depth: 40 },
  { id: "other", width: 200, depth: 200 },
] as const;

export type FixturePresetId = (typeof FIXTURE_PRESETS)[number]["id"];
