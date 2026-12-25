/**
 * Editing the venue: adding, changing, moving, copying and removing areas,
 * tables and fixtures.
 *
 * Each function takes the project and returns the fields that change, or
 * `null` when there is nothing to do. The caller passes them to the project
 * store, which applies them as one edit and therefore one undo step.
 *
 * Ids are unique across areas, tables and fixtures, so the functions that
 * work on a selection take plain ids and find out what each one is.
 */
import { newId } from "./ids.ts";
import type {
  Area,
  AreaKind,
  Assignment,
  Fixture,
  Project,
  Table,
} from "./project.ts";
import {
  MAX_AREA_SIDE_CM,
  MAX_POSITION_CM,
  MIN_AREA_SIDE_CM,
  MIN_FIXTURE_SIDE_CM,
  TABLE_LIMITS,
  type TableShape,
} from "./tablePresets.ts";
import {
  areaOfTable,
  fixtureFootprint,
  footprintsOverlap,
  type Point,
  tableFootprint,
  venueBounds,
} from "./venueGeometry.ts";

type VenueChange = Partial<
  Pick<Project, "areas" | "tables" | "fixtures" | "assignments">
>;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Keeps a position within a kilometer of the origin. */
function position(value: number): number {
  return clamp(value, -MAX_POSITION_CM, MAX_POSITION_CM);
}

/** Keeps a rotation between 0 and 360 degrees, 360 excluded. */
export function normalizeRotation(degrees: number): number {
  return ((degrees % 360) + 360) % 360;
}

/** What kind of item an id belongs to, or `null` when it belongs to none. */
export function kindOfItem(
  project: Project,
  id: string,
): "area" | "table" | "fixture" | null {
  if (project.tables.some((table) => table.id === id)) return "table";
  if (project.areas.some((area) => area.id === id)) return "area";
  if (project.fixtures.some((fixture) => fixture.id === id)) return "fixture";
  return null;
}

/**
 * The first label of the form "Table 1", "Table 2" that no existing item
 * uses. `prefix` is the word in the interface language. The count starts
 * at `first`: the second "Hall" of a venue is "Hall 2", after a first one
 * that has no number.
 */
export function nextLabel(
  existing: readonly string[],
  prefix: string,
  first = 1,
): string {
  const taken = new Set(existing.map((label) => label.trim().toLowerCase()));
  let number = first;
  while (taken.has(`${prefix} ${number}`.toLowerCase())) {
    number += 1;
  }
  return `${prefix} ${number}`;
}

/** Adds an area. Its position is the top left corner. */
export function addArea(
  project: Project,
  input: { name: string; kind: AreaKind; width: number; depth: number } & Point,
): { change: VenueChange; id: string } {
  const area: Area = {
    id: newId(),
    name: input.name,
    kind: input.kind,
    x: input.x,
    y: input.y,
    width: clamp(input.width, MIN_AREA_SIDE_CM, MAX_AREA_SIDE_CM),
    depth: clamp(input.depth, MIN_AREA_SIDE_CM, MAX_AREA_SIDE_CM),
  };
  return { change: { areas: [...project.areas, area] }, id: area.id };
}

/** Adds a table from a preset. Its position is the center. */
export function addTable(
  project: Project,
  input: { label: string; shape: TableShape } & Point,
): { change: VenueChange; id: string } {
  const table = {
    id: newId(),
    label: input.label,
    x: input.x,
    y: input.y,
    rotation: 0,
    ...input.shape,
  } as Table;
  return { change: { tables: [...project.tables, table] }, id: table.id };
}

/** Adds a fixture. Its position is the center. */
export function addFixture(
  project: Project,
  input: { label: string; width: number; depth: number } & Point,
): { change: VenueChange; id: string } {
  const fixture: Fixture = {
    id: newId(),
    label: input.label,
    x: input.x,
    y: input.y,
    width: clamp(input.width, MIN_FIXTURE_SIDE_CM, MAX_AREA_SIDE_CM),
    depth: clamp(input.depth, MIN_FIXTURE_SIDE_CM, MAX_AREA_SIDE_CM),
    rotation: 0,
  };
  return {
    change: { fixtures: [...project.fixtures, fixture] },
    id: fixture.id,
  };
}

/**
 * Changes the name, kind, position or size of an area. Sizes and positions
 * are kept within the limits.
 */
export function updateArea(
  project: Project,
  id: string,
  change: Partial<Omit<Area, "id">>,
): VenueChange | null {
  const area = project.areas.find((candidate) => candidate.id === id);
  if (!area) {
    return null;
  }
  const updated: Area = {
    ...area,
    ...change,
    x: position(change.x ?? area.x),
    y: position(change.y ?? area.y),
    width: clamp(
      change.width ?? area.width,
      MIN_AREA_SIDE_CM,
      MAX_AREA_SIDE_CM,
    ),
    depth: clamp(
      change.depth ?? area.depth,
      MIN_AREA_SIDE_CM,
      MAX_AREA_SIDE_CM,
    ),
  };
  return {
    areas: project.areas.map((candidate) =>
      candidate.id === id ? updated : candidate,
    ),
  };
}

/** Changes the label, position, size or rotation of a fixture. */
export function updateFixture(
  project: Project,
  id: string,
  change: Partial<Omit<Fixture, "id">>,
): VenueChange | null {
  const fixture = project.fixtures.find((candidate) => candidate.id === id);
  if (!fixture) {
    return null;
  }
  const updated: Fixture = {
    ...fixture,
    ...change,
    x: position(change.x ?? fixture.x),
    y: position(change.y ?? fixture.y),
    width: clamp(
      change.width ?? fixture.width,
      MIN_FIXTURE_SIDE_CM,
      MAX_AREA_SIDE_CM,
    ),
    depth: clamp(
      change.depth ?? fixture.depth,
      MIN_FIXTURE_SIDE_CM,
      MAX_AREA_SIDE_CM,
    ),
    rotation: normalizeRotation(change.rotation ?? fixture.rotation),
  };
  return {
    fixtures: project.fixtures.map((candidate) =>
      candidate.id === id ? updated : candidate,
    ),
  };
}

/** The fields of a table that can be edited, whatever its shape. */
export interface TableChange {
  label?: string;
  x?: number;
  y?: number;
  rotation?: number;
  capacity?: number;
  diameter?: number;
  width?: number;
  depth?: number;
  seatedSides?: "both" | "one";
  endSeats?: boolean;
}

export type TableUpdate =
  | { ok: true; change: VenueChange }
  /** The table does not exist. */
  | { ok: false; reason: "not-found" }
  /** Fewer seats were asked for than guests sit at the table. */
  | { ok: false; reason: "guests-seated"; seated: number };

/**
 * Changes a table. Sizes, the position and a new seat count are kept
 * within the limits.
 *
 * The seat count cannot go below the number of guests at the table: the
 * guests must be unseated first, so that nobody loses a place by accident.
 * A guest whose seat number no longer exists stays at the table without a
 * seat.
 */
export function updateTable(
  project: Project,
  id: string,
  change: TableChange,
): TableUpdate {
  const table = project.tables.find((candidate) => candidate.id === id);
  if (!table) {
    return { ok: false, reason: "not-found" };
  }

  const seated = project.assignments.filter(
    (assignment) => assignment.tableId === id,
  ).length;
  // The limits apply to a seat count that is being set. A table that came
  // from a file with more seats keeps them when something else changes,
  // such as its label.
  const capacity =
    change.capacity === undefined
      ? table.capacity
      : Math.round(
          clamp(
            change.capacity,
            TABLE_LIMITS.minCapacity,
            TABLE_LIMITS.maxCapacity,
          ),
        );
  if (capacity < seated) {
    return { ok: false, reason: "guests-seated", seated };
  }

  const size = (value: number) =>
    clamp(value, TABLE_LIMITS.minSizeCm, TABLE_LIMITS.maxSizeCm);
  const common = {
    label: change.label ?? table.label,
    x: position(change.x ?? table.x),
    y: position(change.y ?? table.y),
    rotation: normalizeRotation(change.rotation ?? table.rotation),
    capacity,
  };
  const updated: Table =
    table.shape === "round"
      ? {
          ...table,
          ...common,
          diameter: size(change.diameter ?? table.diameter),
        }
      : {
          ...table,
          ...common,
          width: size(change.width ?? table.width),
          depth: size(change.depth ?? table.depth),
          seatedSides: change.seatedSides ?? table.seatedSides,
          endSeats: change.endSeats ?? table.endSeats,
        };

  const result: VenueChange = {
    tables: project.tables.map((candidate) =>
      candidate.id === id ? updated : candidate,
    ),
  };
  if (capacity < table.capacity) {
    result.assignments = project.assignments.map((assignment) =>
      assignment.tableId === id &&
      assignment.seatIndex !== undefined &&
      assignment.seatIndex >= capacity
        ? withoutSeat(assignment)
        : assignment,
    );
  }
  return { ok: true, change: result };
}

function withoutSeat(assignment: Assignment): Assignment {
  return { guestId: assignment.guestId, tableId: assignment.tableId };
}

/** Applies a function to every selected area, table and fixture. */
function mapSelected(
  project: Project,
  ids: readonly string[],
  each: <T extends Area | Table | Fixture>(item: T) => T,
): VenueChange | null {
  const selected = new Set(ids);
  let touched = false;
  const apply = <T extends Area | Table | Fixture>(items: T[]): T[] =>
    items.map((item) => {
      if (!selected.has(item.id)) {
        return item;
      }
      touched = true;
      return each(item);
    });
  const change: VenueChange = {
    areas: apply(project.areas),
    tables: apply(project.tables),
    fixtures: apply(project.fixtures),
  };
  return touched ? change : null;
}

/** Moves the selected items by the same distance. */
export function moveItems(
  project: Project,
  ids: readonly string[],
  delta: Point,
): VenueChange | null {
  if (delta.x === 0 && delta.y === 0) {
    return null;
  }
  return mapSelected(project, ids, (item) => ({
    ...item,
    x: position(item.x + delta.x),
    y: position(item.y + delta.y),
  }));
}

/**
 * Turns the selected tables and fixtures by an angle in degrees, each around
 * its own center. Areas are never rotated.
 */
export function rotateItems(
  project: Project,
  ids: readonly string[],
  degrees: number,
): VenueChange | null {
  const rotatable = ids.filter((id) => {
    const kind = kindOfItem(project, id);
    return kind === "table" || kind === "fixture";
  });
  return mapSelected(project, rotatable, (item) =>
    "rotation" in item
      ? { ...item, rotation: normalizeRotation(item.rotation + degrees) }
      : item,
  );
}

/**
 * Copies the selected items next to the originals and returns the ids of the
 * copies. A copied table gets the next free label and no guests.
 */
export function duplicateItems(
  project: Project,
  ids: readonly string[],
  offset: Point,
  tableLabelPrefix: string,
): { change: VenueChange; ids: string[] } | null {
  const selected = new Set(ids);
  const copies: string[] = [];
  const place = <T extends Area | Table | Fixture>(item: T): T => {
    const copy = {
      ...item,
      id: newId(),
      x: item.x + offset.x,
      y: item.y + offset.y,
    };
    copies.push(copy.id);
    return copy;
  };

  const labels = project.tables.map((table) => table.label);
  const tableCopies = project.tables
    .filter((table) => selected.has(table.id))
    .map((table) => {
      const label = nextLabel(labels, tableLabelPrefix);
      labels.push(label);
      return { ...place(table), label };
    });
  const areaCopies = project.areas
    .filter((area) => selected.has(area.id))
    .map(place);
  const fixtureCopies = project.fixtures
    .filter((fixture) => selected.has(fixture.id))
    .map(place);

  if (copies.length === 0) {
    return null;
  }
  return {
    change: {
      areas: [...project.areas, ...areaCopies],
      tables: [...project.tables, ...tableCopies],
      fixtures: [...project.fixtures, ...fixtureCopies],
    },
    ids: copies,
  };
}

/**
 * Removes the selected items. Removing a table unseats its guests: they stay
 * in the guest list and lose their place.
 */
export function removeItems(
  project: Project,
  ids: readonly string[],
): VenueChange | null {
  const removed = new Set(ids);
  const keep = <T extends { id: string }>(items: T[]) =>
    items.filter((item) => !removed.has(item.id));
  const areas = keep(project.areas);
  const tables = keep(project.tables);
  const fixtures = keep(project.fixtures);
  const nothingRemoved =
    areas.length === project.areas.length &&
    tables.length === project.tables.length &&
    fixtures.length === project.fixtures.length;
  if (nothingRemoved) {
    return null;
  }
  return {
    areas,
    tables,
    fixtures,
    assignments: project.assignments.filter(
      (assignment) => !removed.has(assignment.tableId),
    ),
  };
}

/** How many guests sit at the given tables. Shown before the tables are deleted. */
export function seatedAt(
  project: Project,
  tableIds: readonly string[],
): number {
  const tables = new Set(tableIds);
  return project.assignments.filter((assignment) =>
    tables.has(assignment.tableId),
  ).length;
}

/** How many places to the right, then below, are tried for a copy. */
const DUPLICATE_ATTEMPTS = 8;

/**
 * Finds where the copies of the selected items go: how far to move them
 * from the originals.
 *
 * The copies keep their arrangement and land beside the selection: to its
 * right when there is room, otherwise below, to the left or above. A place
 * counts as free when no copied table or fixture, chairs included, overlaps
 * anything that is already there. A place where the copied tables stay
 * inside an area is taken before one where they do not. `gap` is the room
 * left between the selection and its copy.
 *
 * When every place that is tried is taken, the first one to the right is
 * used, and the overlap warnings show what to move.
 */
export function duplicateOffset(
  project: Project,
  ids: readonly string[],
  gap: number,
  snapStep: number,
): Point {
  const selected = new Set(ids);
  const tables = project.tables.filter((table) => selected.has(table.id));
  const fixtures = project.fixtures.filter((fixture) =>
    selected.has(fixture.id),
  );
  const bounds = venueBounds({
    areas: project.areas.filter((area) => selected.has(area.id)),
    tables,
    fixtures,
  });
  if (!bounds) {
    return { x: 0, y: 0 };
  }
  // A whole number of grid steps, so a copy stays on the grid of its original.
  const stepFor = (length: number) => {
    const wanted = length + gap;
    return snapStep > 0 ? Math.ceil(wanted / snapStep) * snapStep : wanted;
  };
  const step = {
    x: stepFor(bounds.right - bounds.left),
    y: stepFor(bounds.bottom - bounds.top),
  };

  const occupied = [
    ...project.tables.map(tableFootprint),
    ...project.fixtures.map(fixtureFootprint),
  ];
  const isFree = (offset: Point) => {
    const moved = [
      ...tables.map((table) =>
        tableFootprint({
          ...table,
          x: table.x + offset.x,
          y: table.y + offset.y,
        }),
      ),
      ...fixtures.map((fixture) =>
        fixtureFootprint({
          ...fixture,
          x: fixture.x + offset.x,
          y: fixture.y + offset.y,
        }),
      ),
    ];
    return !moved.some((footprint) =>
      occupied.some((other) => footprintsOverlap(footprint, other)),
    );
  };

  // A table that stands in an area should have its copy in an area too.
  const inside = tables.filter(
    (table) => areaOfTable(project.areas, table) !== null,
  );
  const staysInside = (offset: Point) =>
    inside.every(
      (table) =>
        areaOfTable(project.areas, {
          ...table,
          x: table.x + offset.x,
          y: table.y + offset.y,
        }) !== null,
    );

  // To the right first, then below, then to the left, then above.
  const candidates: Point[] = [];
  for (const direction of [
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    { x: -1, y: 0 },
    { x: 0, y: -1 },
  ]) {
    for (let count = 1; count <= DUPLICATE_ATTEMPTS; count += 1) {
      candidates.push({
        x: direction.x * count * step.x,
        y: direction.y * count * step.y,
      });
    }
  }
  return (
    candidates.find((offset) => isFree(offset) && staysInside(offset)) ??
    candidates.find(isFree) ?? { x: step.x, y: 0 }
  );
}
