/**
 * Metric and US units.
 *
 * Every length is stored in centimeters. This module converts centimeters to
 * what the user reads and types, and back. Because storage never changes,
 * switching a project between metric and US units moves nothing.
 */
import type { Units } from "./project.ts";

const CM_PER_INCH = 2.54;
const INCHES_PER_FOOT = 12;
const CM_PER_METER = 100;

/** Converts centimeters to inches. */
export function cmToInches(cm: number): number {
  return cm / CM_PER_INCH;
}

/** Converts inches to centimeters. */
export function inchesToCm(inches: number): number {
  return inches * CM_PER_INCH;
}

/** Converts centimeters to meters. */
export function cmToMeters(cm: number): number {
  return cm / CM_PER_METER;
}

/** Converts meters to centimeters. */
export function metersToCm(meters: number): number {
  return meters * CM_PER_METER;
}

/**
 * Splits a length into whole feet and whole inches, rounded to the nearest
 * inch. 381 cm is 12 ft 6 in. A result of 12 inches carries into the feet.
 */
export function cmToFeetAndInches(cm: number): {
  feet: number;
  inches: number;
} {
  const totalInches = Math.round(cmToInches(cm));
  return {
    feet: Math.trunc(totalInches / INCHES_PER_FOOT),
    inches: totalInches % INCHES_PER_FOOT,
  };
}

/** Converts feet and inches to centimeters. */
export function feetAndInchesToCm(feet: number, inches: number): number {
  return inchesToCm(feet * INCHES_PER_FOOT + inches);
}

/**
 * What a length measures. Tables are small and shown in centimeters or
 * inches. Areas are large and shown in meters or in feet and inches.
 */
export type LengthKind = "table" | "area";

/**
 * Formats a stored length for display, in the project's units and the
 * interface language. Italian writes "12,5 m" where English writes "12.5 m".
 */
export function formatLength(
  cm: number,
  units: Units,
  kind: LengthKind,
  locale: string,
): string {
  if (units === "metric") {
    if (kind === "table") {
      return `${formatNumber(cm, locale, 1)} cm`;
    }
    return `${formatNumber(cmToMeters(cm), locale, 2)} m`;
  }

  if (kind === "table") {
    return `${formatNumber(cmToInches(cm), locale, 1)} in`;
  }
  const { feet, inches } = cmToFeetAndInches(cm);
  return inches === 0 ? `${feet} ft` : `${feet} ft ${inches} in`;
}

function formatNumber(
  value: number,
  locale: string,
  maximumFractionDigits: number,
): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits }).format(value);
}

/**
 * Reads a number typed by the user. Accepts both "12.5" and "12,5", because
 * Italian keyboards and habits use the comma. Returns `null` for anything
 * that is not a plain number, so the form can show a message instead of
 * storing a wrong value.
 */
export function parseDecimal(text: string): number | null {
  const normalized = text.trim().replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) {
    return null;
  }
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

/** Steps, limits and paper sizes that depend on the measurement system. */
export interface UnitSettings {
  /** Distance between thin grid lines, in centimeters. */
  gridMinorCm: number;
  /** Distance between strong grid lines, in centimeters. */
  gridMajorCm: number;
  /** Step that positions snap to, in centimeters. */
  snapCm: number;
  /** Distance an arrow key moves the selection, in centimeters. */
  nudgeCm: number;
  /** Distance an arrow key moves the selection with Shift, in centimeters. */
  nudgeLargeCm: number;
  /** A seat with less table edge than this is marked as tight, in centimeters. */
  tightSeatingCm: number;
  /** Paper sizes offered for export, the usual ones for the region first. */
  paperSizes: readonly PaperSize[];
}

export type PaperSize = "a4" | "a3" | "letter" | "tabloid";

export const UNIT_SETTINGS: Record<Units, UnitSettings> = {
  metric: {
    gridMinorCm: 50,
    gridMajorCm: 100,
    snapCm: 10,
    nudgeCm: 10,
    nudgeLargeCm: 50,
    tightSeatingCm: 50,
    paperSizes: ["a4", "a3", "letter", "tabloid"],
  },
  us: {
    gridMinorCm: feetAndInchesToCm(1, 0),
    gridMajorCm: feetAndInchesToCm(5, 0),
    snapCm: inchesToCm(6),
    nudgeCm: inchesToCm(6),
    nudgeLargeCm: feetAndInchesToCm(2, 0),
    tightSeatingCm: inchesToCm(20),
    paperSizes: ["letter", "tabloid", "a4", "a3"],
  },
};

/**
 * Picks the units a new project starts with. Only a browser set to United
 * States English gets US units. Everyone else, including British English,
 * gets metric.
 */
export function defaultUnitsForLocale(locale: string | undefined): Units {
  return locale?.toLowerCase() === "en-us" ? "us" : "metric";
}
