import * as fc from "fast-check";
import { describe, expect, test } from "vitest";

import {
  cmToFeetAndInches,
  cmToInches,
  cmToMeters,
  defaultUnitsForLocale,
  feetAndInchesToCm,
  formatLength,
  inchesToCm,
  metersToCm,
  parseDecimal,
  UNIT_SETTINGS,
} from "./units.ts";

describe("conversion", () => {
  test.each([
    [2.54, 1],
    [152.4, 60],
    [182.88, 72],
  ])("%d cm is %d inches", (cm, inches) => {
    expect(cmToInches(cm)).toBeCloseTo(inches, 10);
    expect(inchesToCm(inches)).toBeCloseTo(cm, 10);
  });

  test("1250 cm is 12.5 meters", () => {
    expect(cmToMeters(1250)).toBe(12.5);
    expect(metersToCm(12.5)).toBe(1250);
  });

  test.each([
    [381, { feet: 12, inches: 6 }],
    [30.48, { feet: 1, inches: 0 }],
    [0, { feet: 0, inches: 0 }],
    // 11.6 inches rounds up to 12, which carries into one foot.
    [29.5, { feet: 1, inches: 0 }],
  ])("%d cm is %j", (cm, expected) => {
    expect(cmToFeetAndInches(cm)).toEqual(expected);
  });

  test("switching to US units and back returns the stored centimeters", async () => {
    await fc.assert(
      fc.property(fc.double({ min: 0, max: 100_000, noNaN: true }), (cm) => {
        expect(inchesToCm(cmToInches(cm))).toBeCloseTo(cm, 6);
        expect(metersToCm(cmToMeters(cm))).toBeCloseTo(cm, 6);
      }),
    );
  });

  test("feet and inches convert back to within half an inch", async () => {
    await fc.assert(
      fc.property(fc.double({ min: 0, max: 100_000, noNaN: true }), (cm) => {
        const { feet, inches } = cmToFeetAndInches(cm);

        expect(inches).toBeGreaterThanOrEqual(0);
        expect(inches).toBeLessThan(12);
        expect(
          Math.abs(feetAndInchesToCm(feet, inches) - cm),
        ).toBeLessThanOrEqual(1.27 + 1e-9);
      }),
    );
  });
});

describe("formatLength", () => {
  test.each([
    [180, "metric", "table", "en", "180 cm"],
    [1250, "metric", "area", "en", "12.5 m"],
    [1250, "metric", "area", "it", "12,5 m"],
    [1200, "metric", "area", "it", "12 m"],
    [152.4, "us", "table", "en", "60 in"],
    [381, "us", "area", "en", "12 ft 6 in"],
    [365.76, "us", "area", "en", "12 ft"],
  ] as const)(
    "%d cm in %s units as a %s in %s is %j",
    (cm, units, kind, locale, expected) => {
      expect(formatLength(cm, units, kind, locale)).toBe(expected);
    },
  );
});

describe("parseDecimal", () => {
  test.each([
    ["12.5", 12.5],
    ["12,5", 12.5],
    [" 180 ", 180],
    ["0", 0],
    ["-3", -3],
  ])("reads %j as %d", (text, expected) => {
    expect(parseDecimal(text)).toBe(expected);
  });

  test.each(["", "abc", "12.5.3", "1,2,3", "12cm", "1e3", "Infinity", "."])(
    "refuses %j",
    (text) => {
      expect(parseDecimal(text)).toBeNull();
    },
  );
});

describe("unit settings", () => {
  test("US steps are whole inches and feet", () => {
    const us = UNIT_SETTINGS.us;

    expect(cmToInches(us.snapCm)).toBeCloseTo(6, 10);
    expect(cmToInches(us.gridMinorCm)).toBeCloseTo(12, 10);
    expect(cmToInches(us.gridMajorCm)).toBeCloseTo(60, 10);
    expect(cmToInches(us.tightSeatingCm)).toBeCloseTo(20, 10);
  });

  test("each region is offered its own paper sizes first", () => {
    expect(UNIT_SETTINGS.metric.paperSizes.slice(0, 2)).toEqual(["a4", "a3"]);
    expect(UNIT_SETTINGS.us.paperSizes.slice(0, 2)).toEqual([
      "letter",
      "tabloid",
    ]);
  });
});

describe("defaultUnitsForLocale", () => {
  test.each([
    ["en-US", "us"],
    ["en-us", "us"],
    ["en-GB", "metric"],
    ["en", "metric"],
    ["it-IT", "metric"],
    [undefined, "metric"],
  ] as const)("%s starts with %s units", (locale, expected) => {
    expect(defaultUnitsForLocale(locale)).toBe(expected);
  });
});
