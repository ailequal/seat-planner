import type Konva from "konva";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Circle, Group, Layer, Rect, Shape, Stage, Text } from "react-konva";

import type { Area, Fixture, Guest, Project, Table } from "@/domain/project.ts";
import {
  type DropTarget,
  initials,
  type TableOccupancy,
} from "@/domain/seating.ts";
import { formatLength, UNIT_SETTINGS } from "@/domain/units.ts";
import { moveItems } from "@/domain/venueEdit.ts";
import {
  type Point,
  SEAT_RADIUS_CM,
  seatsOfTable,
  snapTo,
  type VenueWarnings,
} from "@/domain/venueGeometry.ts";
import { currentLanguage } from "@/i18n/index.ts";
import { editProject } from "@/store/projectStore.ts";

import { select, toggleSelected, useVenueView, zoomAt } from "./venueView.ts";

// Colors of the drawing. They are fixed, so an export looks the same on
// every screen.
const COLOR = {
  grid: "#e7e5e4",
  gridMajor: "#d6d3d1",
  table: "#ffffff",
  tableStroke: "#1f3a34",
  seat: "#f5f5f4",
  seatTight: "#fde68a",
  seatStroke: "#57534e",
  text: "#1c1917",
  textMuted: "#57534e",
  selected: "#2563eb",
  overlap: "#dc2626",
  outside: "#d97706",
  fixture: "#e7e5e4",
  fixtureStroke: "#78716c",
  area: {
    indoor: { fill: "#faf6ee", stroke: "#8a7f6a" },
    outdoor: { fill: "#e8f3e2", stroke: "#5f8f4e" },
    covered: { fill: "#eef2f7", stroke: "#64748b" },
  },
} as const;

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
  /** Where the guest being dragged would land, to highlight it. */
  dropTarget: DropTarget;
  onSelectTable: (tableId: string | null) => void;
  /** A seated guest was pressed: select them and start dragging them. */
  onGuestPointerDown: (guest: Guest, pointer: Point) => void;
}

/** How much one notch of the mouse wheel zooms. */
const WHEEL_ZOOM_FACTOR = 1.1;

/**
 * The venue drawn to scale on a canvas, with Konva.
 * https://konvajs.org/docs/react/index.html
 *
 * One unit of the drawing is one centimeter. The stage is scaled and moved
 * by the view, so every shape below is written in real measures.
 *
 * Dragging an item moves it, together with everything else that is
 * selected. Dragging the background moves the view. The wheel zooms at the
 * pointer.
 */
export function VenueCanvas({
  project,
  warnings,
  readOnly,
  label,
  seating,
}: {
  project: Project;
  warnings: VenueWarnings;
  readOnly: boolean;
  /** Describes the canvas to screen readers. */
  label: string;
  /** Present on the Seating step, where the layout is locked. */
  seating?: SeatingLayer;
}) {
  const container = useRef<HTMLDivElement>(null);
  const scale = useVenueView((view) => view.scale);
  const offset = useVenueView((view) => view.offset);
  const size = useVenueView((view) => view.size);
  const selection = useVenueView((view) => view.selection);
  const snap = useVenueView((view) => view.snap);
  const settings = UNIT_SETTINGS[project.units];
  const snapStep = snap ? settings.snapCm : 0;

  /** While an item is dragged: its id and how far it has moved. */
  const [drag, setDrag] = useState<{ id: string; delta: Point } | null>(null);

  // Keep the stage as large as the space it is given.
  useEffect(() => {
    const element = container.current;
    if (!element) {
      return;
    }
    const observer = new ResizeObserver(([entry]) => {
      if (entry) {
        useVenueView.setState({
          size: {
            width: Math.floor(entry.contentRect.width),
            height: Math.floor(entry.contentRect.height),
          },
        });
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const selected = useMemo(() => new Set(selection), [selection]);

  /** Where an item is drawn: moved along while another selected item is dragged. */
  function shown<T extends { id: string } & Point>(item: T): Point {
    const follows =
      drag !== null && drag.id !== item.id && selected.has(item.id);
    return follows
      ? { x: item.x + drag.delta.x, y: item.y + drag.delta.y }
      : { x: item.x, y: item.y };
  }

  /** The drag handlers shared by areas, tables and fixtures. */
  function dragHandlers(item: { id: string } & Point): DragProps {
    if (seating) {
      // The layout is locked on the Seating step.
      return { draggable: false };
    }
    return {
      draggable: !readOnly,
      onMouseDown: (event: Konva.KonvaEventObject<MouseEvent>) => {
        const additive =
          event.evt.shiftKey || event.evt.metaKey || event.evt.ctrlKey;
        if (additive) {
          toggleSelected(item.id);
        } else if (!selected.has(item.id)) {
          select([item.id]);
        }
      },
      onDragStart: () => {
        if (!useVenueView.getState().selection.includes(item.id)) {
          select([item.id]);
        }
        setDrag({ id: item.id, delta: { x: 0, y: 0 } });
      },
      onDragMove: (event: Konva.KonvaEventObject<DragEvent>) => {
        const node = event.target;
        const position = {
          x: snapTo(node.x(), snapStep),
          y: snapTo(node.y(), snapStep),
        };
        node.position(position);
        setDrag({
          id: item.id,
          delta: { x: position.x - item.x, y: position.y - item.y },
        });
      },
      onDragEnd: (event: Konva.KonvaEventObject<DragEvent>) => {
        const node = event.target;
        const delta = { x: node.x() - item.x, y: node.y() - item.y };
        setDrag(null);
        const moved = editProject((current) =>
          moveItems(current, useVenueView.getState().selection, delta),
        );
        if (!moved) {
          // Nothing changed, so put the node back where the project has it.
          node.position({ x: item.x, y: item.y });
        }
      },
    };
  }

  function onWheel(event: Konva.KonvaEventObject<WheelEvent>) {
    event.evt.preventDefault();
    const pointer = event.target.getStage()?.getPointerPosition();
    if (!pointer) {
      return;
    }
    // Scrolling up, or spreading two fingers on a trackpad, zooms in.
    const zoomIn = event.evt.deltaY < 0;
    zoomAt(pointer, zoomIn ? WHEEL_ZOOM_FACTOR : 1 / WHEEL_ZOOM_FACTOR);
  }

  return (
    <div
      ref={container}
      role="img"
      aria-label={label}
      data-testid="venue-canvas"
      data-scale={scale}
      data-offset-x={offset.x}
      data-offset-y={offset.y}
      className="absolute inset-0 overflow-hidden bg-stone-50"
    >
      {size.width > 0 && size.height > 0 && (
        <Stage
          width={size.width}
          height={size.height}
          scaleX={scale}
          scaleY={scale}
          x={offset.x}
          y={offset.y}
          draggable
          onWheel={onWheel}
          onMouseDown={(event) => {
            if (event.target === event.target.getStage()) {
              if (seating) {
                seating.onSelectTable(null);
              } else {
                select([]);
              }
            }
          }}
          onDragEnd={(event) => {
            const stage = event.target.getStage();
            if (stage && event.target === stage) {
              useVenueView.setState({ offset: { x: stage.x(), y: stage.y() } });
            }
          }}
        >
          <Layer listening={false}>
            <Grid
              scale={scale}
              offset={offset}
              size={size}
              minor={settings.gridMinorCm}
              major={settings.gridMajorCm}
            />
          </Layer>
          <Layer>
            {project.areas.map((area) => (
              <AreaShape
                key={area.id}
                area={area}
                position={shown(area)}
                units={project.units}
                selected={selected.has(area.id)}
                {...dragHandlers(area)}
              />
            ))}
            {project.fixtures.map((fixture) => (
              <FixtureShape
                key={fixture.id}
                fixture={fixture}
                position={shown(fixture)}
                selected={selected.has(fixture.id)}
                overlapping={warnings.overlapping.has(fixture.id)}
                {...dragHandlers(fixture)}
              />
            ))}
            {project.tables.map((table) => (
              <TableShape
                key={table.id}
                table={table}
                position={shown(table)}
                seated={
                  project.assignments.filter(
                    (assignment) => assignment.tableId === table.id,
                  ).length
                }
                selected={
                  seating
                    ? seating.selectedTableId === table.id
                    : selected.has(table.id)
                }
                overlapping={warnings.overlapping.has(table.id)}
                outside={warnings.outsideAreas.has(table.id)}
                tight={warnings.tightSeating.has(table.id)}
                seating={seating}
                showNames={scale >= 1}
                {...dragHandlers(table)}
              />
            ))}
          </Layer>
        </Stage>
      )}
    </div>
  );
}

/** The pointer handlers that make an item selectable and draggable. */
interface DragProps {
  draggable: boolean;
  onMouseDown?: (event: Konva.KonvaEventObject<MouseEvent>) => void;
  onDragStart?: () => void;
  onDragMove?: (event: Konva.KonvaEventObject<DragEvent>) => void;
  onDragEnd?: (event: Konva.KonvaEventObject<DragEvent>) => void;
}

/**
 * The grid, drawn only for the part of the venue that is visible. Thin lines
 * are left out when they would be closer than a few pixels.
 */
function Grid({
  scale,
  offset,
  size,
  minor,
  major,
}: {
  scale: number;
  offset: Point;
  size: { width: number; height: number };
  minor: number;
  major: number;
}) {
  const left = -offset.x / scale;
  const top = -offset.y / scale;
  const right = left + size.width / scale;
  const bottom = top + size.height / scale;

  function lines(step: number, color: string) {
    if (step * scale < 6) {
      return null;
    }
    return (
      <Shape
        key={`${step}-${color}`}
        stroke={color}
        strokeWidth={1}
        strokeScaleEnabled={false}
        sceneFunc={(context, shape) => {
          context.beginPath();
          for (let x = Math.ceil(left / step) * step; x <= right; x += step) {
            context.moveTo(x, top);
            context.lineTo(x, bottom);
          }
          for (let y = Math.ceil(top / step) * step; y <= bottom; y += step) {
            context.moveTo(left, y);
            context.lineTo(right, y);
          }
          context.strokeShape(shape);
        }}
      />
    );
  }

  return (
    <>
      {lines(minor, COLOR.grid)}
      {lines(major, COLOR.gridMajor)}
    </>
  );
}

/** A diagonal hatch, used to fill covered areas. Built once. */
let hatchPattern: HTMLCanvasElement | null = null;
function coveredPattern(): HTMLCanvasElement {
  if (!hatchPattern) {
    const canvas = document.createElement("canvas");
    canvas.width = 16;
    canvas.height = 16;
    const context = canvas.getContext("2d");
    if (context) {
      context.fillStyle = COLOR.area.covered.fill;
      context.fillRect(0, 0, 16, 16);
      context.strokeStyle = "#cbd5e1";
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(-4, 20);
      context.lineTo(20, -4);
      context.moveTo(-4, 4);
      context.lineTo(4, -4);
      context.moveTo(12, 20);
      context.lineTo(20, 12);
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
function AreaShape({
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
  const language = currentLanguage();
  const colors = COLOR.area[area.kind];
  const label = t("canvas.areaLabel", {
    name: area.name,
    kind: t(`areaKinds.${area.kind}`),
    width: formatLength(area.width, units, "area", language),
    depth: formatLength(area.depth, units, "area", language),
  });

  return (
    <Group x={position.x} y={position.y} id={area.id} {...drag}>
      <Rect
        width={area.width}
        height={area.depth}
        {...(area.kind === "covered"
          ? {
              fillPatternImage: coveredPattern() as unknown as HTMLImageElement,
              // One tile of the pattern covers 40 centimeters.
              fillPatternScale: { x: 2.5, y: 2.5 },
            }
          : { fill: colors.fill })}
        stroke={selected ? COLOR.selected : colors.stroke}
        strokeWidth={selected ? 3 : 2}
        strokeScaleEnabled={false}
        dash={area.kind === "outdoor" ? [10, 6] : undefined}
      />
      <Text
        x={12}
        y={12}
        text={label}
        fontSize={24}
        fontStyle="bold"
        fill={COLOR.textMuted}
        listening={false}
      />
    </Group>
  );
}

/** A fixture: a labeled rectangle with a dashed border. */
function FixtureShape({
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
        strokeWidth={selected || overlapping ? 3 : 1.5}
        strokeScaleEnabled={false}
        dash={[8, 5]}
        cornerRadius={6}
      />
      <Text
        x={-fixture.width / 2}
        y={-fixture.depth / 2}
        width={fixture.width}
        height={fixture.depth}
        align="center"
        verticalAlign="middle"
        text={fixture.label}
        fontSize={Math.min(26, fixture.depth * 0.4)}
        fill={COLOR.textMuted}
        listening={false}
      />
    </Group>
  );
}

/** Colors that only the Seating step uses. */
const SEATING_COLOR = {
  occupied: "#dbeafe",
  full: "#ecfdf5",
  target: "#bbf7d0",
  targetStroke: "#16a34a",
} as const;

/**
 * A table with its numbered seats. The label and the numbers are turned
 * back by the rotation of the table, so they always read upright.
 *
 * On the Seating step an occupied seat shows the initials of its guest, a
 * full table is tinted, and the place where a dragged guest would land is
 * highlighted.
 */
function TableShape({
  table,
  position,
  seated,
  selected,
  overlapping,
  outside,
  tight,
  seating,
  showNames,
  ...drag
}: {
  table: Table;
  position: Point;
  seated: number;
  selected: boolean;
  overlapping: boolean;
  outside: boolean;
  tight: boolean;
  seating?: SeatingLayer;
  /** Whether the zoom is large enough to write names next to the seats. */
  showNames: boolean;
} & DragProps) {
  const { t } = useTranslation("venue");
  // Seats relative to the center, before rotation. The group rotates them.
  const seats = useMemo(
    () => seatsOfTable({ ...table, x: 0, y: 0, rotation: 0 }),
    [table],
  );
  const occupancy = seating?.occupancy.get(table.id);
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
    isTableTarget || selected || overlapping || outside ? 3 : 1.5;
  const fill = isTableTarget
    ? SEATING_COLOR.target
    : isFull
      ? SEATING_COLOR.full
      : COLOR.table;
  const dashed = outside && !selected && !overlapping && !isTableTarget;
  const labelWidth =
    table.shape === "round" ? table.diameter : Math.max(table.width, 120);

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
                    ? SEATING_COLOR.occupied
                    : tight
                      ? COLOR.seatTight
                      : COLOR.seat
              }
              stroke={
                isSeatTarget
                  ? SEATING_COLOR.targetStroke
                  : isSelectedGuest
                    ? COLOR.selected
                    : COLOR.seatStroke
              }
              strokeWidth={isSeatTarget || isSelectedGuest ? 3 : 1}
              strokeScaleEnabled={false}
            />
            <Text
              x={-SEAT_RADIUS_CM}
              y={-SEAT_RADIUS_CM}
              width={SEAT_RADIUS_CM * 2}
              height={SEAT_RADIUS_CM * 2}
              align="center"
              verticalAlign="middle"
              text={guest ? initials(guest) : String(seat.index + 1)}
              fontSize={guest ? 16 : 18}
              fontStyle={guest ? "bold" : "normal"}
              fill={guest ? COLOR.text : COLOR.textMuted}
              listening={false}
            />
            {guest && showNames && (
              <Text
                x={-70}
                y={SEAT_RADIUS_CM + 2}
                width={140}
                align="center"
                text={seatName(guest)}
                fontSize={13}
                fill={COLOR.text}
                listening={false}
              />
            )}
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
          cornerRadius={4}
          dash={dashed ? [8, 5] : undefined}
        />
      )}
      <Text
        // Centered on the table and turned back, so it reads upright.
        rotation={-table.rotation}
        offsetX={labelWidth / 2}
        offsetY={24}
        width={labelWidth}
        height={48}
        align="center"
        verticalAlign="middle"
        text={`${table.label}\n${t("canvas.occupancy", { seated, capacity: table.capacity })}`}
        fontSize={20}
        lineHeight={1.15}
        fill={COLOR.text}
        listening={false}
      />
    </Group>
  );
}

/** The name written next to a seat: the first name and the initial of the last. */
function seatName(guest: Guest): string {
  const last = [...guest.lastName.trim()][0];
  return last ? `${guest.firstName} ${last}.`.trim() : guest.firstName;
}
