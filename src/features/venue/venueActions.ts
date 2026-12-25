/**
 * The actions of the venue editor. The toolbar, the properties panel and
 * the keyboard shortcuts all call these, so each action behaves the same
 * wherever it is started from.
 *
 * Every action is one edit of the project, and therefore one undo step.
 */
import type { AreaKind, Project } from "@/domain/project.ts";
import { DEFAULT_AREA_SIZE, type TablePreset } from "@/domain/tablePresets.ts";
import { UNIT_SETTINGS } from "@/domain/units.ts";
import {
  addArea,
  addFixture,
  addTable,
  duplicateItems,
  duplicateOffset,
  moveItems,
  nextLabel,
  removeItems,
  rotateItems,
  seatedAt,
} from "@/domain/venueEdit.ts";
import {
  fixtureFootprint,
  snapTo,
  tableFootprint,
} from "@/domain/venueGeometry.ts";
import { editProject, useProjectStore } from "@/store/projectStore.ts";

import { findFreeSpot } from "./placement.ts";
import { centerOfView, select, useVenueView } from "./venueView.ts";

/** Room left between a selection and its copy, in grid steps. */
const DUPLICATE_GAP_STEPS = 2;

function currentProject(): Project | null {
  return useProjectStore.getState().project;
}

function snapStep(project: Project): number {
  return useVenueView.getState().snap ? UNIT_SETTINGS[project.units].snapCm : 0;
}

/**
 * Adds an area of the default size around the middle of the view and
 * selects it. `name` is the default name in the interface language.
 */
export function addAreaOfKind(kind: AreaKind, name: string): void {
  const project = currentProject();
  if (!project) {
    return;
  }
  const size = DEFAULT_AREA_SIZE[project.units];
  const center = centerOfView();
  const step = snapStep(project);
  // Next to the last area, so a second area never hides the first.
  const last = project.areas.at(-1);
  const position = last
    ? { x: last.x + last.width, y: last.y }
    : {
        x: snapTo(center.x - size.width / 2, step),
        y: snapTo(center.y - size.depth / 2, step),
      };
  const names = project.areas.map((area) => area.name);
  const { change, id } = addArea(project, {
    kind,
    name: names.includes(name) ? nextLabel(names, name, 2) : name,
    ...position,
    ...size,
  });
  editProject(() => change);
  select([id]);
}

/**
 * Adds a table from a preset at a free spot near the middle of the view and
 * selects it. `labelPrefix` is the word "Table" in the interface language.
 */
export function addTableFromPreset(
  preset: TablePreset,
  labelPrefix: string,
): void {
  const project = currentProject();
  if (!project) {
    return;
  }
  const shape = preset.table;
  const reach = shape.shape === "round" ? shape.diameter : shape.width;
  const draft = {
    id: "new",
    label: "",
    x: 0,
    y: 0,
    rotation: 0,
    ...shape,
  };
  const position = findFreeSpot(
    project,
    centerOfView(),
    reach + 140,
    snapStep(project),
    (at) => tableFootprint({ ...draft, ...at }),
  );
  const { change, id } = addTable(project, {
    label: nextLabel(
      project.tables.map((table) => table.label),
      labelPrefix,
    ),
    shape,
    ...position,
  });
  editProject(() => change);
  select([id]);
}

/** Adds a fixture at a free spot near the middle of the view and selects it. */
export function addFixtureOfSize(
  label: string,
  size: { width: number; depth: number },
): void {
  const project = currentProject();
  if (!project) {
    return;
  }
  const position = findFreeSpot(
    project,
    centerOfView(),
    size.width + 60,
    snapStep(project),
    (at) => fixtureFootprint({ id: "new", label, rotation: 0, ...size, ...at }),
  );
  const { change, id } = addFixture(project, { label, ...size, ...position });
  editProject(() => change);
  select([id]);
}

/** Copies the selection into a free place beside itself and selects the copies. */
export function duplicateSelection(tableLabelPrefix: string): void {
  const project = currentProject();
  const { selection } = useVenueView.getState();
  if (!project || selection.length === 0) {
    return;
  }
  const { snapCm } = UNIT_SETTINGS[project.units];
  const result = duplicateItems(
    project,
    selection,
    duplicateOffset(project, selection, snapCm * DUPLICATE_GAP_STEPS, snapCm),
    tableLabelPrefix,
  );
  if (result) {
    editProject(() => result.change);
    select(result.ids);
  }
}

/** How many guests would lose their place if the selection were deleted. */
export function guestsSeatedInSelection(): number {
  const project = currentProject();
  return project ? seatedAt(project, useVenueView.getState().selection) : 0;
}

/** Deletes the selection. Guests at deleted tables are unseated. */
export function deleteSelection(): void {
  const { selection } = useVenueView.getState();
  if (editProject((project) => removeItems(project, selection))) {
    select([]);
  }
}

/** Turns the selected tables and fixtures by an angle in degrees. */
export function rotateSelection(degrees: number): void {
  const { selection } = useVenueView.getState();
  editProject((project) => rotateItems(project, selection, degrees));
}

/**
 * Moves the selection by a number of steps. One step is the nudge distance
 * of the project's units, or the large one.
 */
export function nudgeSelection(
  direction: { x: number; y: number },
  large: boolean,
): void {
  const { selection } = useVenueView.getState();
  editProject((project) => {
    const settings = UNIT_SETTINGS[project.units];
    const distance = large ? settings.nudgeLargeCm : settings.nudgeCm;
    return moveItems(project, selection, {
      x: direction.x * distance,
      y: direction.y * distance,
    });
  });
}

/** Selects every table. */
export function selectAllTables(): void {
  const project = currentProject();
  if (project) {
    select(project.tables.map((table) => table.id));
  }
}
