/**
 * The sample project: a small finished wedding to look around in.
 *
 * A new user learns the application faster from a plan that already has
 * guests, a venue and seats than from four empty screens. The sample shows
 * every kind of thing the application knows: an indoor, a covered and an
 * outdoor area, round tables and a head table, fixtures, groups of guests,
 * guests with a meal, a child or reduced mobility, guests with a seat,
 * guests at a table without a seat, guests still to be seated, a seating
 * rule that the plan keeps and one that it breaks. It notes no reply to
 * the invitation: every guest of the sample is still to answer.
 *
 * It is an ordinary project. The user can change it, export it or delete
 * it, and nothing marks it as special once it is created.
 *
 * Every name in it is invented.
 */
import { newId } from "./ids.ts";
import {
  type Area,
  type Assignment,
  createProject,
  type Fixture,
  type Group,
  type Guest,
  type Project,
  type Rule,
  type Table,
  type Units,
} from "./project.ts";
import { TABLE_PRESETS } from "./tablePresets.ts";
import { feetAndInchesToCm } from "./units.ts";

/** The words of the sample that depend on the language. */
export interface SampleTexts {
  /** Names of the three areas. */
  hall: string;
  terrace: string;
  garden: string;
  /** The word before a table number, such as "Table". */
  table: string;
  headTable: string;
  danceFloor: string;
  bar: string;
  buffet: string;
  /** Names of the three groups of guests. */
  family: string;
  friends: string;
  colleagues: string;
  /** Two meals and a note. */
  vegetarian: string;
  noGluten: string;
  highChair: string;
}

/** Invented guests. The first five sit at the head table. */
const GUEST_NAMES: readonly (readonly [string, string])[] = [
  ["Anna", "Ferri"],
  ["Marco", "Conti"],
  ["Lucia", "Ferri"],
  ["Paolo", "Conti"],
  ["Elena", "Riva"],
  ["Zoë", "Martin"],
  ["José", "Ortega"],
  ["Chloé", "Dubois"],
  ["Nicolò", "Bassi"],
  ["Greta", "Lang"],
  ["Tomás", "Vidal"],
  ["Irene", "Costa"],
  ["Hugo", "Brandt"],
  ["Sofia", "Marini"],
  ["Luca", "Marini"],
  ["Emma", "Field"],
  ["Noah", "Field"],
  ["Giulia", "Sala"],
  ["Pietro", "Sala"],
  ["Ines", "Moreau"],
  ["Felix", "Moreau"],
  ["Marta", "Villa"],
  ["Diego", "Villa"],
  ["Clara", "Stone"],
  ["Oscar", "Stone"],
  ["Bianca", "Neri"],
  ["Sergio", "Neri"],
  ["Alma", "Keller"],
  ["Jonas", "Keller"],
  ["Viola", "Fabbri"],
  ["Dario", "Fabbri"],
  ["Nora", "West"],
  ["Liam", "West"],
  ["Rita", "Gallo"],
  ["Bruno", "Gallo"],
  ["Ada", "Lindt"],
  ["Emil", "Lindt"],
  ["Teresa", "Monti"],
  ["Carlo", "Monti"],
  ["Mia", "Hart"],
  ["Leo", "Hart"],
  ["Olga", "Brun"],
  ["Ivo", "Brun"],
  ["Cher", ""],
];

/**
 * Builds the sample project.
 *
 * The venue is laid out on a grid of one meter in metric units and of three
 * feet in US units, so the areas have round sizes in the units of the
 * project. Table sizes come from the presets of those units.
 */
export function createSampleProject(input: {
  name: string;
  units: Units;
  texts: SampleTexts;
  now?: Date;
}): Project {
  const { units, texts } = input;
  const cell = units === "metric" ? 100 : feetAndInchesToCm(3, 0);
  const at = (cells: number) => cells * cell;

  // The head table and the first round table are family, the next two
  // tables are friends and the last one in the hall is colleagues. The
  // guests after that are in no group.
  const groups: Group[] = [
    { id: newId(), name: texts.family, color: "teal" },
    { id: newId(), name: texts.friends, color: "orange" },
    { id: newId(), name: texts.colleagues, color: "purple" },
  ];
  const groupOf = (index: number): Group | undefined =>
    index < 13
      ? groups[0]
      : index < 29
        ? groups[1]
        : index < 37
          ? groups[2]
          : undefined;

  // A few guests have something noted, by their position in the list:
  // two meals, two children, of whom one needs a high chair, and one guest
  // with reduced mobility.
  const details: Record<number, Partial<Guest>> = {
    2: { reducedMobility: true },
    6: { meal: texts.vegetarian },
    9: { meal: texts.noGluten },
    14: { child: true, notes: texts.highChair },
    16: { child: true },
    17: { meal: texts.vegetarian },
    25: { meal: texts.vegetarian },
    30: { meal: texts.noGluten },
  };

  const guests: Guest[] = GUEST_NAMES.map(([firstName, lastName], index) => {
    const group = groupOf(index);
    return {
      id: newId(),
      firstName,
      lastName,
      ...(group ? { groupId: group.id } : {}),
      ...details[index],
    };
  });

  const areas: Area[] = [
    { name: texts.hall, kind: "indoor" as const, x: 0, width: 12 },
    { name: texts.terrace, kind: "covered" as const, x: 12, width: 6 },
    { name: texts.garden, kind: "outdoor" as const, x: 18, width: 8 },
  ].map((area) => ({
    id: newId(),
    name: area.name,
    kind: area.kind,
    x: at(area.x),
    y: 0,
    width: at(area.width),
    depth: at(9),
  }));

  const presets = TABLE_PRESETS[units];
  const roundOfEight = presets.find(
    (preset) => preset.kind === "round" && preset.table.capacity === 8,
  );
  const head = presets.find((preset) => preset.kind === "head");
  if (!roundOfEight || !head) {
    throw new Error("The table presets lack a round of eight or a head table.");
  }

  const tableAt = (
    label: string,
    preset: typeof roundOfEight,
    x: number,
    y: number,
  ): Table => ({
    id: newId(),
    label,
    x: at(x),
    y: at(y),
    rotation: 0,
    ...preset.table,
  });

  const headTable = tableAt(texts.headTable, head, 6, 1.5);
  const rounds = [
    // Four in the hall, around the dance floor, and one in the garden. The
    // two rows stand far enough apart for the names between them: on the
    // tighter grid of the US units, a name under the upper table and one
    // over the lower table were printed on top of each other.
    [2.5, 3.8],
    [9.5, 3.8],
    [2.5, 7.2],
    [9.5, 7.2],
    [22, 4.5],
  ].map(([x = 0, y = 0], index) =>
    tableAt(`${texts.table} ${index + 1}`, roundOfEight, x, y),
  );
  const tables = [headTable, ...rounds];

  const fixtures: Fixture[] = [
    { label: texts.danceFloor, x: 6, y: 5.6, width: 3.6, depth: 3.6 },
    { label: texts.bar, x: 15, y: 1, width: 3, depth: 0.8 },
    { label: texts.buffet, x: 15, y: 8, width: 4, depth: 0.9 },
  ].map((fixture) => ({
    id: newId(),
    label: fixture.label,
    x: at(fixture.x),
    y: at(fixture.y),
    width: at(fixture.width),
    depth: at(fixture.depth),
    rotation: 0,
  }));

  // The head table and the four tables of the hall are full. The garden
  // table has three guests with a seat and two without. The guests that
  // are left, two or three depending on the size of the head table, have
  // no table yet.
  const assignments: Assignment[] = [];
  let next = 0;
  const seat = (table: Table, count: number, withSeat: boolean) => {
    for (let index = 0; index < count; index += 1) {
      const guest = guests[next];
      next += 1;
      if (guest) {
        assignments.push(
          withSeat
            ? { guestId: guest.id, tableId: table.id, seatIndex: index }
            : { guestId: guest.id, tableId: table.id },
        );
      }
    }
  };
  seat(headTable, headTable.capacity, true);
  for (const table of rounds.slice(0, 4)) {
    seat(table, table.capacity, true);
  }
  const garden = rounds[4];
  if (garden) {
    seat(garden, 3, true);
    seat(garden, 2, false);
  }

  // Two rules. The first two guests share the head table, as their rule
  // asks. Two friends who should not share a table do share one, so the
  // sample shows what a broken rule looks like.
  const rule = (kind: Rule["kind"], first: number, second: number): Rule[] => {
    const a = guests[first];
    const b = guests[second];
    return a && b ? [{ id: newId(), kind, guestIds: [a.id, b.id] }] : [];
  };
  const rules: Rule[] = [...rule("together", 0, 1), ...rule("apart", 13, 15)];

  return {
    ...createProject({ name: input.name, units, now: input.now }),
    rules,
    guests,
    groups,
    areas,
    tables,
    fixtures,
    assignments,
  };
}
