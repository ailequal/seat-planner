import { describe, expect, test } from "vitest";

import { groupSizes, withConsistentGroups } from "./groups.ts";
import { guestKey } from "./guests.ts";
import { cateringSheet, exportChecklist } from "./planExport.ts";
import { ProjectSchema } from "./project.ts";
import { ruleStatuses, withConsistentRules } from "./rules.ts";
import { createSampleProject, type SampleTexts } from "./sampleProject.ts";
import { seatingSummary } from "./seating.ts";
import { UNIT_SETTINGS } from "./units.ts";
import { seatsOfTable } from "./venueGeometry.ts";

const texts: SampleTexts = {
  hall: "Hall",
  terrace: "Terrace",
  garden: "Garden",
  table: "Table",
  headTable: "Head table",
  danceFloor: "Dance floor",
  bar: "Bar",
  buffet: "Buffet",
  family: "Family",
  friends: "Friends",
  colleagues: "Colleagues",
  vegetarian: "Vegetarian",
  noGluten: "No gluten",
  highChair: "High chair",
};

describe.each(["metric", "us"] as const)(
  "the sample project in %s units",
  (units) => {
    const project = createSampleProject({
      name: "Sample wedding",
      units,
      texts,
      now: new Date("2026-12-24T10:00:00.000Z"),
    });

    test("is a valid project", () => {
      expect(ProjectSchema.safeParse(project).success).toBe(true);
      expect(project).toMatchObject({
        name: "Sample wedding",
        units,
        revision: 0,
        createdAt: "2026-12-24T10:00:00.000Z",
      });
    });

    test("has one area of each kind, six tables and three fixtures", () => {
      expect(project.areas.map((area) => [area.name, area.kind])).toEqual([
        ["Hall", "indoor"],
        ["Terrace", "covered"],
        ["Garden", "outdoor"],
      ]);
      expect(project.tables.map((table) => table.label)).toEqual([
        "Head table",
        "Table 1",
        "Table 2",
        "Table 3",
        "Table 4",
        "Table 5",
      ]);
      expect(project.fixtures.map((fixture) => fixture.label)).toEqual([
        "Dance floor",
        "Bar",
        "Buffet",
      ]);
    });

    test("has a clean layout: nothing overlaps, sits outside or is tight", () => {
      const checklist = exportChecklist(
        project,
        UNIT_SETTINGS[units].tightSeatingCm,
      );

      expect(checklist).toMatchObject({
        overlapping: 0,
        outsideAreas: 0,
        tightSeating: 0,
        missingSeats: 0,
      });
    });

    test("leaves room for the names between the two rows of tables", () => {
      const [, upper, , lower] = project.tables;
      const reach = (table: (typeof project.tables)[number]) =>
        Math.max(
          ...seatsOfTable(table).map((seat) => Math.abs(seat.y - table.y)),
        );
      // A name stands outside its seat. Two lines of names with some air
      // need about half a meter between the two rows of seats.
      const between =
        (lower?.y ?? 0) -
        (upper?.y ?? 0) -
        (upper ? reach(upper) : 0) -
        (lower ? reach(lower) : 0);

      expect(between).toBeGreaterThanOrEqual(90);
    });

    test("leaves a little to do: guests without a seat and guests without a table", () => {
      const summary = seatingSummary(project);
      // The head table of the US presets has one seat fewer than the metric one.
      const atHeadTable = units === "metric" ? 5 : 4;
      const inHall = atHeadTable + 4 * 8;

      expect(summary).toMatchObject({
        guests: 44,
        seated: inHall + 5,
        unseated: 44 - inHall - 5,
        withoutSeat: 2,
      });
      expect(summary.unseated).toBeGreaterThan(0);
      expect(
        summary.areas.map((area) => [area.name, area.totals.seated]),
      ).toEqual([
        ["Hall", inHall],
        ["Garden", 5],
      ]);
    });

    test("has three groups, and guests in each and in none", () => {
      const sizes = groupSizes(project);

      expect(project.groups.map((group) => group.name)).toEqual([
        "Family",
        "Friends",
        "Colleagues",
      ]);
      expect(project.groups.map((group) => sizes.get(group.id))).toEqual([
        13, 16, 8,
      ]);
      expect(
        project.guests.filter((guest) => guest.groupId === undefined),
      ).toHaveLength(7);
      expect(withConsistentGroups(project)).toBe(project);
    });

    test("notes a meal, a child or reduced mobility on a few guests", () => {
      const sheet = cateringSheet(project);

      expect(sheet.meals).toEqual([
        { meal: "No gluten", count: 2 },
        { meal: "Vegetarian", count: 3 },
      ]);
      expect(sheet).toMatchObject({ children: 2, reducedMobility: 1 });
      expect(
        project.guests.filter((guest) => guest.notes !== undefined),
      ).toMatchObject([{ notes: "High chair", child: true }]);
    });

    test("has a seating rule that is kept and one that is broken", () => {
      expect(
        ruleStatuses(project).map((status) => [status.rule.kind, status.state]),
      ).toEqual([
        ["together", "kept"],
        ["apart", "broken"],
      ]);
      expect(withConsistentRules(project)).toBe(project);
    });

    test("gives every guest a different name and a fresh id", () => {
      const names = project.guests.map(guestKey);
      const ids = project.guests.map((guest) => guest.id);

      expect(new Set(names).size).toBe(names.length);
      expect(new Set(ids).size).toBe(ids.length);
    });

    test("seats nobody twice and no two guests on one seat", () => {
      const guests = project.assignments.map((a) => a.guestId);
      const seats = project.assignments
        .filter((a) => a.seatIndex !== undefined)
        .map((a) => `${a.tableId}:${a.seatIndex}`);

      expect(new Set(guests).size).toBe(guests.length);
      expect(new Set(seats).size).toBe(seats.length);
      for (const table of project.tables) {
        const here = project.assignments.filter((a) => a.tableId === table.id);
        expect(here.length).toBeLessThanOrEqual(table.capacity);
      }
    });
  },
);

test("two samples share no id", () => {
  const first = createSampleProject({ name: "A", units: "metric", texts });
  const second = createSampleProject({ name: "B", units: "metric", texts });

  expect(first.id).not.toBe(second.id);
  expect(first.guests[0]?.id).not.toBe(second.guests[0]?.id);
});
