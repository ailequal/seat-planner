/**
 * Generators of random but valid projects for property tests.
 *
 * A property test states a rule, such as "a project survives a backup and a
 * restore unchanged", and fast-check tries it on hundreds of generated
 * projects. The names include accents, apostrophes, commas and quotes,
 * because those are the characters that break exports.
 *
 * Test code only. Nothing here ships in the application.
 */
import * as fc from "fast-check";

import {
  type Area,
  type Assignment,
  CURRENT_SCHEMA_VERSION,
  type Fixture,
  type Group,
  GROUP_COLORS,
  type Guest,
  type Project,
  type Rule,
  type Table,
} from "../project.ts";
import { withConsistentRules } from "../rules.ts";
import { withConsistentSeating } from "../seating.ts";

const id = fc.uuid();

const timestamp = fc
  .date({
    min: new Date("2020-01-01T00:00:00.000Z"),
    max: new Date("2035-12-31T23:59:59.999Z"),
    noInvalidDate: true,
  })
  .map((date) => date.toISOString());

const eventDate = timestamp.map((value) => value.slice(0, 10));

/** Names made of the characters that most often break imports and exports. */
export const trickyName = fc.oneof(
  fc.constantFrom(
    "Anna",
    "José",
    "Zoë",
    "D'Angelo",
    "O’Brien",
    "Müller-Lüdenscheidt",
    "De Luca, Jr.",
    'Maria "Mimi"',
    "Nguyễn",
    "Łukasz",
    "Дмитрий",
    "  spaced  ",
    "",
  ),
  fc.string({ maxLength: 20 }),
);

// JSON has no negative zero: -0 is written as 0. A position of -0 would come
// back from a backup as 0 and fail an equality check for no real reason.
const position = fc
  .double({ min: -5000, max: 5000, noNaN: true })
  .map((value) => (Object.is(value, -0) ? 0 : value));
const size = fc.double({ min: 40, max: 1000, noNaN: true });
const rotation = fc.constantFrom(0, 15, 45, 90, 180, 270);

const group: fc.Arbitrary<Group> = fc.record({
  id,
  // A group name needs a visible character.
  name: trickyName.filter((value) => /\S/.test(value)),
  color: fc.constantFrom(...GROUP_COLORS),
});

/** A guest who is in one of the given groups, or in none, with or without details. */
function guestOf(groups: readonly Group[]): fc.Arbitrary<Guest> {
  return fc
    .record({
      id,
      firstName: trickyName,
      lastName: trickyName,
      groupId:
        groups.length === 0
          ? fc.constant(undefined)
          : fc.option(fc.constantFrom(...groups.map((each) => each.id)), {
              nil: undefined,
            }),
      // The details as the application stores them: a text that is not
      // empty, a mark that is on, or nothing.
      meal: fc.option(
        fc.constantFrom("Vegetarian", "No gluten", "Pesce, alla griglia"),
        { nil: undefined },
      ),
      child: fc.option(fc.constant(true), { nil: undefined }),
      reducedMobility: fc.option(fc.constant(true), { nil: undefined }),
      notes: fc.option(fc.constantFrom("High chair", 'Says "no" to nuts'), {
        nil: undefined,
      }),
      reply: fc.option(fc.constantFrom("yes" as const, "no" as const), {
        nil: undefined,
      }),
    })
    .map(withoutUndefined);
}

const area: fc.Arbitrary<Area> = fc.record({
  id,
  name: trickyName,
  kind: fc.constantFrom("indoor", "outdoor", "covered"),
  x: position,
  y: position,
  width: size,
  depth: size,
});

const roundTable: fc.Arbitrary<Table> = fc.record({
  id,
  label: trickyName,
  capacity: fc.integer({ min: 1, max: 30 }),
  x: position,
  y: position,
  rotation,
  shape: fc.constant("round" as const),
  diameter: size,
});

const rectangularTable: fc.Arbitrary<Table> = fc.record({
  id,
  label: trickyName,
  capacity: fc.integer({ min: 1, max: 30 }),
  x: position,
  y: position,
  rotation,
  shape: fc.constant("rectangular" as const),
  width: size,
  depth: size,
  seatedSides: fc.constantFrom("both", "one"),
  endSeats: fc.boolean(),
});

const fixture: fc.Arbitrary<Fixture> = fc.record({
  id,
  label: trickyName,
  x: position,
  y: position,
  width: size,
  depth: size,
  rotation,
});

/**
 * A valid project of any shape: empty or full, in either unit system, with
 * or without the optional fields. Its seating keeps the rules: no guest
 * sits twice, no seat holds two guests and no table is overfilled. Every
 * guest with a group is in a group that exists, and every rule is about two
 * different guests who exist.
 */
export const project: fc.Arbitrary<Project> = fc
  .uniqueArray(group, { maxLength: 3, selector: (each) => each.id })
  .chain((groups) =>
    fc.record({
      groups: fc.constant(groups),
      guests: fc.array(guestOf(groups), { maxLength: 12 }),
    }),
  )
  .chain((people) => projectAround(people));

function projectAround(people: {
  groups: Group[];
  guests: Guest[];
}): fc.Arbitrary<Project> {
  return fc
    .record({
      groups: fc.constant(people.groups),
      id,
      revision: fc.nat({ max: 100_000 }),
      // A project name needs a visible character.
      name: fc
        .string({ minLength: 1, maxLength: 40 })
        .filter((value) => /\S/.test(value)),
      units: fc.constantFrom("metric", "us"),
      eventDate: fc.option(eventDate, { nil: undefined }),
      createdAt: timestamp,
      updatedAt: timestamp,
      lastBackupAt: fc.option(timestamp, { nil: undefined }),
      lastExportAt: fc.option(timestamp, { nil: undefined }),
      guests: fc.constant(people.guests),
      areas: fc.array(area, { maxLength: 4 }),
      tables: fc.array(fc.oneof(roundTable, rectangularTable), {
        maxLength: 6,
      }),
      fixtures: fc.array(fixture, { maxLength: 4 }),
    })
    .chain((base) => {
      // Assignments must point at guests and tables that exist.
      const assignments: fc.Arbitrary<Assignment[]> =
        base.guests.length === 0 || base.tables.length === 0
          ? fc.constant([])
          : fc.array(
              fc.record({
                guestId: fc.constantFrom(...base.guests.map((g) => g.id)),
                tableId: fc.constantFrom(...base.tables.map((t) => t.id)),
                seatIndex: fc.option(fc.integer({ min: 0, max: 29 }), {
                  nil: undefined,
                }),
              }),
              { maxLength: base.guests.length },
            );
      // Rules are about guests. Some name one guest twice or a guest who
      // does not exist, and are dropped below.
      const guestId = fc.constantFrom(...base.guests.map((g) => g.id), "gone");
      const rules: fc.Arbitrary<Rule[]> = fc.array(
        fc.record({
          id,
          kind: fc.constantFrom("together", "apart"),
          guestIds: fc.tuple(guestId, guestId),
        }),
        { maxLength: 4 },
      );
      return fc.tuple(assignments, rules).map(([list, pairs]) =>
        // The random assignments may seat a guest twice or overfill a
        // table, and a random rule may be about nobody. The rules of the
        // application are applied, as they are to any project that is read.
        withConsistentRules(
          withConsistentSeating(
            withoutUndefined({
              ...base,
              schemaVersion: CURRENT_SCHEMA_VERSION,
              assignments: list.map(withoutUndefined),
              rules: pairs,
            }) as Project,
          ),
        ),
      );
    });
}

/**
 * Drops keys whose value is `undefined`. JSON has no `undefined`, so a
 * project that went through a file comes back without those keys. Removing
 * them up front lets a test compare the two with plain equality.
 */
function withoutUndefined<T extends object>(value: T): T {
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined),
  ) as T;
}
