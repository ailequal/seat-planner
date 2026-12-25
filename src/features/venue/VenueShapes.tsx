/**
 * The shapes of the venue: areas, fixtures and tables with their seats.
 * https://konvajs.org/docs/react/index.html
 *
 * The venue editor, the Seating step and the exported layout all draw with
 * these, so a table looks the same on screen and on paper. One unit of the
 * drawing is one centimeter.
 */
import type Konva from "konva";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Circle, Group, Rect, Text } from "react-konva";

import type {
  Area,
  Fixture,
  GroupColor,
  Guest,
  Project,
  Table,
} from "@/domain/project.ts";
import {
  type DropTarget,
  initials,
  type TableOccupancy,
} from "@/domain/seating.ts";
import {
  type Point,
  SEAT_RADIUS_CM,
  seatsOfTable,
} from "@/domain/venueGeometry.ts";
import { GROUP_SHADES } from "@/features/guests/groupColors.ts";
import { currentLanguage } from "@/i18n/index.ts";

import { areaLabel } from "./areaLabel.ts";
import {
  AREA_STYLE,
  FIXTURE_STYLE,
  fixtureFontSize,
  HATCH_STYLE,
  NAME_STYLE,
  nameBox,
  SEAT_STYLE,
  seatName,
  TABLE_STYLE,
  tableLabelWidth,
} from "./layoutStyle.ts";
import { COLOR } from "./venueColors.ts";

/**
 * What the canvas needs to show and change seating. When it is given, the
 * layout is locked: nothing can be moved, and the pointer works on guests
 * and tables instead.
 */
export interface SeatingLayer {
  /** Who sits at each table, by table id. */
  occupancy: Map<string, TableOccupancy>;
  selectedGuestId: string | null;
  selectedTableId: string | null;
  /** The color of the group of each guest who is in one, by guest id. */
  groupColors: Map<string, GroupColor>;
  /** The guests whose seat breaks a seating rule. */
  conflictGuestIds: Set<string>;
  /** Where the guest being dragged would land, to highlight it. */
  dropTarget: DropTarget;
  onSelectTable: (tableId: string | null) => void;
  /** A seated guest was pressed: select them and start dragging them. */
  onGuestPointerDown: (guest: Guest, pointer: Point) => void;
}

/** The pointer handlers that make an item selectable and draggable. */
export interface DragProps {
  draggable: boolean;
  onMouseDown?: (event: Konva.KonvaEventObject<MouseEvent>) => void;
  /** A press and a release without a drag in between. */
  onClick?: () => void;
  onDragStart?: () => void;
  onDragMove?: (event: Konva.KonvaEventObject<DragEvent>) => void;
  onDragEnd?: (event: Konva.KonvaEventObject<DragEvent>) => void;
}

/** A diagonal hatch, used to fill covered areas. Built once. */
let hatchPattern: HTMLCanvasElement | null = null;
function coveredPattern(): HTMLCanvasElement {
  if (!hatchPattern) {
    const tile = HATCH_STYLE.tilePixels;
    const canvas = document.createElement("canvas");
    canvas.width = tile;
    canvas.height = tile;
    const context = canvas.getContext("2d");
    if (context) {
      context.fillStyle = COLOR.area.covered.fill;
      context.fillRect(0, 0, tile, tile);
      context.strokeStyle = HATCH_STYLE.color;
      context.lineWidth = HATCH_STYLE.linePixels;
      // One stripe across the tile, and the two halves at its corners that
      // meet the stripes of the tiles next to it.
      context.beginPath();
      context.moveTo(-4, tile + 4);
      context.lineTo(tile + 4, -4);
      context.moveTo(-4, 4);
      context.lineTo(4, -4);
      context.moveTo(tile - 4, tile + 4);
      context.lineTo(tile + 4, tile - 4);
      context.stroke();
    }
    hatchPattern = canvas;
  }
  return hatchPattern;
}

/**
 * An area. Each kind has its own look: indoor is a plain floor, outdoor is
 * green with a dashed border, and covered is hatched.
 */
export function AreaShape({
  area,
  position,
  units,
  selected,
  ...drag
}: {
  area: Area;
  position: Point;
  units: Project["units"];
  selected: boolean;
} & DragProps) {
  const { t } = useTranslation("venue");
  const colors = COLOR.area[area.kind];
  const label = areaLabel(t, area, units, currentLanguage());

  return (
    <Group x={position.x} y={position.y} id={area.id} {...drag}>
      <Rect
        width={area.width}
        height={area.depth}
        {...(area.kind === "covered"
          ? {
              fillPatternImage: coveredPattern() as unknown as HTMLImageElement,
              fillPatternScale: { x: HATCH_STYLE.scale, y: HATCH_STYLE.scale },
            }
          : { fill: colors.fill })}
        stroke={selected ? COLOR.selected : colors.stroke}
        strokeWidth={selected ? 3 : AREA_STYLE.strokeWidth}
        strokeScaleEnabled={false}
        dash={area.kind === "outdoor" ? [...AREA_STYLE.outdoorDash] : undefined}
      />
      <Text
        x={AREA_STYLE.label.x}
        y={AREA_STYLE.label.y}
        text={label}
        fontSize={AREA_STYLE.label.fontSize}
        fontStyle="bold"
        fill={COLOR.textMuted}
        listening={false}
      />
    </Group>
  );
}

/** A fixture: a labeled rectangle with a dashed border. */
export function FixtureShape({
  fixture,
  position,
  selected,
  overlapping,
  ...drag
}: {
  fixture: Fixture;
  position: Point;
  selected: boolean;
  overlapping: boolean;
} & DragProps) {
  return (
    <Group
      x={position.x}
      y={position.y}
      rotation={fixture.rotation}
      id={fixture.id}
      {...drag}
    >
      <Rect
        x={-fixture.width / 2}
        y={-fixture.depth / 2}
        width={fixture.width}
        height={fixture.depth}
        fill={COLOR.fixture}
        stroke={
          selected
            ? COLOR.selected
            : overlapping
              ? COLOR.overlap
              : COLOR.fixtureStroke
        }
        strokeWidth={selected || overlapping ? 3 : FIXTURE_STYLE.strokeWidth}
        strokeScaleEnabled={false}
        dash={[...FIXTURE_STYLE.dash]}
        cornerRadius={FIXTURE_STYLE.cornerRadius}
      />
      <Text
        x={-fixture.width / 2}
        y={-fixture.depth / 2}
        width={fixture.width}
        height={fixture.depth}
        align="center"
        verticalAlign="middle"
        text={fixture.label}
        fontSize={fixtureFontSize(fixture)}
        fill={COLOR.textMuted}
        listening={false}
      />
    </Group>
  );
}

/** Colors that only the Seating step uses. */
const SEATING_COLOR = {
  occupied: SEAT_STYLE.occupiedFill,
  full: "#ecfdf5",
  target: "#bbf7d0",
  targetStroke: "#16a34a",
} as const;

/** The fill of a taken seat: the shade of the guest's group, when they have one. */
function occupiedFill(color: GroupColor | undefined): string {
  return color ? GROUP_SHADES[color].fill : SEATING_COLOR.occupied;
}

/**
 * A table with its numbered seats. The label and the numbers are turned
 * back by the rotation of the table, so they always read upright.
 *
 * On the Seating step an occupied seat shows the initials of its guest in
 * the color of their group, the seat of a guest who breaks a seating rule
 * has a red outline, a full table is tinted, and the place where a dragged
 * guest would land is highlighted. The names of the guests are drawn by `TableNames`.
 */
export function TableShape({
  table,
  position,
  seated,
  selected,
  overlapping,
  outside,
  tight,
  occupancy,
  seating,
  seatText = "initials",
  ...drag
}: {
  table: Table;
  position: Point;
  seated: number;
  selected: boolean;
  overlapping: boolean;
  outside: boolean;
  tight: boolean;
  /** Who sits at the table. Left out on the Venue step, which shows no guests. */
  occupancy?: TableOccupancy;
  /** The interactions of the Seating step. Left out everywhere else. */
  seating?: SeatingLayer;
  /**
   * What an occupied seat shows: the initials of its guest, or its number.
   * A printed layout shows the number, which the list of tables refers to.
   */
  seatText?: "initials" | "number";
} & DragProps) {
  const { t } = useTranslation("venue");
  // Seats relative to the center, before rotation. The group rotates them.
  const seats = useMemo(
    () => seatsOfTable({ ...table, x: 0, y: 0, rotation: 0 }),
    [table],
  );
  const target =
    seating?.dropTarget?.tableId === table.id ? seating.dropTarget : null;
  const isTableTarget = target !== null && !("seatIndex" in target);
  const isFull = seating !== undefined && seated >= table.capacity;

  const stroke = isTableTarget
    ? SEATING_COLOR.targetStroke
    : selected
      ? COLOR.selected
      : overlapping
        ? COLOR.overlap
        : outside
          ? COLOR.outside
          : COLOR.tableStroke;
  const strokeWidth =
    isTableTarget || selected || overlapping || outside
      ? 3
      : TABLE_STYLE.strokeWidth;
  const fill = isTableTarget
    ? SEATING_COLOR.target
    : isFull
      ? SEATING_COLOR.full
      : COLOR.table;
  const dashed = outside && !selected && !overlapping && !isTableTarget;
  const labelWidth = tableLabelWidth(table);

  return (
    <Group
      x={position.x}
      y={position.y}
      rotation={table.rotation}
      id={table.id}
      onClick={seating ? () => seating.onSelectTable(table.id) : undefined}
      {...drag}
    >
      {seats.map((seat) => {
        const guest = occupancy?.bySeat.get(seat.index);
        const isSeatTarget =
          target !== null &&
          "seatIndex" in target &&
          target.seatIndex === seat.index;
        const isSelectedGuest =
          guest !== undefined && guest.id === seating?.selectedGuestId;
        const inConflict =
          guest !== undefined &&
          seating?.conflictGuestIds.has(guest.id) === true;
        return (
          <Group
            key={seat.index}
            x={seat.x}
            y={seat.y}
            // Turned back, so the text reads upright.
            rotation={-table.rotation}
            listening={seating !== undefined}
            onMouseDown={
              seating && guest
                ? (event) => {
                    // The main button only: another button opens a menu
                    // that would swallow the release of the drag.
                    if (event.evt.button !== 0 || event.evt.ctrlKey) {
                      return;
                    }
                    // The press drags the guest, so it must not pan the view.
                    event.cancelBubble = true;
                    seating.onSelectTable(table.id);
                    seating.onGuestPointerDown(guest, {
                      x: event.evt.clientX,
                      y: event.evt.clientY,
                    });
                  }
                : undefined
            }
          >
            <Circle
              radius={SEAT_RADIUS_CM}
              fill={
                isSeatTarget
                  ? SEATING_COLOR.target
                  : guest
                    ? occupiedFill(seating?.groupColors.get(guest.id))
                    : tight
                      ? COLOR.seatTight
                      : COLOR.seat
              }
              stroke={
                isSeatTarget
                  ? SEATING_COLOR.targetStroke
                  : isSelectedGuest
                    ? COLOR.selected
                    : inConflict
                      ? COLOR.overlap
                      : COLOR.seatStroke
              }
              strokeWidth={
                isSeatTarget || isSelectedGuest || inConflict
                  ? 3
                  : SEAT_STYLE.strokeWidth
              }
              strokeScaleEnabled={false}
            />
            <Text
              x={-SEAT_RADIUS_CM}
              y={-SEAT_RADIUS_CM}
              width={SEAT_RADIUS_CM * 2}
              height={SEAT_RADIUS_CM * 2}
              align="center"
              verticalAlign="middle"
              text={
                guest && seatText === "initials"
                  ? initials(guest)
                  : String(seat.index + 1)
              }
              fontSize={
                guest && seatText === "initials"
                  ? SEAT_STYLE.initialsFontSize
                  : SEAT_STYLE.numberFontSize
              }
              fontStyle={guest ? "bold" : "normal"}
              fill={guest ? COLOR.text : COLOR.textMuted}
              listening={false}
            />
          </Group>
        );
      })}
      {table.shape === "round" ? (
        <Circle
          radius={table.diameter / 2}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeScaleEnabled={false}
          dash={dashed ? [8, 5] : undefined}
        />
      ) : (
        <Rect
          x={-table.width / 2}
          y={-table.depth / 2}
          width={table.width}
          height={table.depth}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeScaleEnabled={false}
          cornerRadius={TABLE_STYLE.cornerRadius}
          dash={dashed ? [8, 5] : undefined}
        />
      )}
      <Text
        // Centered on the table and turned back, so it reads upright.
        rotation={-table.rotation}
        offsetX={labelWidth / 2}
        offsetY={TABLE_STYLE.label.height / 2}
        width={labelWidth}
        height={TABLE_STYLE.label.height}
        align="center"
        verticalAlign="middle"
        text={`${table.label}\n${t("canvas.occupancy", { seated, capacity: table.capacity })}`}
        fontSize={TABLE_STYLE.label.fontSize}
        lineHeight={TABLE_STYLE.label.lineHeight}
        fill={COLOR.text}
        listening={false}
      />
    </Group>
  );
}

/**
 * The names of the guests of a table, each next to its seat.
 *
 * They are a shape of their own, drawn after every table, so the chairs of
 * a neighboring table never cover a name. A white outline keeps a name
 * readable where it crosses a line of the drawing.
 */
export function TableNames({
  table,
  occupancy,
}: {
  table: Table;
  occupancy: TableOccupancy | undefined;
}) {
  const seats = useMemo(
    () => seatsOfTable({ ...table, x: 0, y: 0, rotation: 0 }),
    [table],
  );
  if (!occupancy || occupancy.bySeat.size === 0) {
    return null;
  }
  return (
    <Group x={table.x} y={table.y} rotation={table.rotation} listening={false}>
      {seats.map((seat) => {
        const guest = occupancy.bySeat.get(seat.index);
        return guest ? (
          <Group
            key={seat.index}
            x={seat.x}
            y={seat.y}
            // Turned back, so the text reads upright.
            rotation={-table.rotation}
          >
            <Text
              {...nameBox(table, seat)}
              text={seatName(guest)}
              fontSize={NAME_STYLE.fontSize}
              lineHeight={NAME_STYLE.lineHeight}
              wrap="word"
              ellipsis
              fill={COLOR.text}
              stroke={NAME_STYLE.haloColor}
              strokeWidth={NAME_STYLE.haloWidth}
              fillAfterStrokeEnabled
            />
          </Group>
        ) : null;
      })}
    </Group>
  );
}
