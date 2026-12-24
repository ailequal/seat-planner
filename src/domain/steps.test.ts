import { describe, expect, test } from "vitest";

import { createProject, type Project, type Table } from "./project.ts";
import { completedSteps } from "./steps.ts";

const empty = createProject({ name: "Garden party", units: "metric" });

function guest(id: string) {
  return { id, firstName: "Guest", lastName: id };
}

function table(id: string, capacity: number): Table {
  return {
    id,
    label: id,
    capacity,
    x: 0,
    y: 0,
    rotation: 0,
    shape: "round",
    diameter: 150,
  };
}

function project(change: Partial<Project>): Project {
  return { ...empty, ...change };
}

describe("completedSteps", () => {
  test("an empty project has no complete step", () => {
    expect(completedSteps(empty)).toEqual({
      guests: false,
      venue: false,
      seating: false,
      export: false,
    });
  });

  test("guests is complete with at least one guest", () => {
    expect(completedSteps(project({ guests: [guest("a")] })).guests).toBe(true);
  });

  test("venue needs a table", () => {
    expect(completedSteps(empty).venue).toBe(false);
    expect(completedSteps(project({ tables: [table("t", 8)] })).venue).toBe(
      true,
    );
  });

  test("venue needs at least as many seats as guests", () => {
    const guests = [guest("a"), guest("b"), guest("c")];

    expect(
      completedSteps(project({ guests, tables: [table("t", 2)] })).venue,
    ).toBe(false);
    expect(
      completedSteps(project({ guests, tables: [table("t", 3)] })).venue,
    ).toBe(true);
    expect(
      completedSteps(
        project({ guests, tables: [table("t", 2), table("u", 2)] }),
      ).venue,
    ).toBe(true);
  });

  test("seating is complete when every guest is at a table", () => {
    const guests = [guest("a"), guest("b")];
    const tables = [table("t", 8)];

    expect(
      completedSteps(
        project({
          guests,
          tables,
          assignments: [{ guestId: "a", tableId: "t", seatIndex: 0 }],
        }),
      ).seating,
    ).toBe(false);
    expect(
      completedSteps(
        project({
          guests,
          tables,
          assignments: [
            { guestId: "a", tableId: "t", seatIndex: 0 },
            // At the table without a seat still counts as seated.
            { guestId: "b", tableId: "t" },
          ],
        }),
      ).seating,
    ).toBe(true);
  });

  test("seating is not complete without guests", () => {
    expect(completedSteps(project({ tables: [table("t", 8)] })).seating).toBe(
      false,
    );
  });
});

describe("the export step", () => {
  test("is complete once a file was downloaded", () => {
    const project = createProject({ name: "Garden party", units: "metric" });

    expect(completedSteps(project).export).toBe(false);
    expect(
      completedSteps({ ...project, lastExportAt: "2026-12-24T10:00:00.000Z" })
        .export,
    ).toBe(true);
  });
});
