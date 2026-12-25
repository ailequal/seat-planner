import type Konva from "konva";
import { useEffect, useMemo, useRef, useState } from "react";
import { Layer, Shape, Stage } from "react-konva";

import type { Project } from "@/domain/project.ts";
import { UNIT_SETTINGS } from "@/domain/units.ts";
import { moveItems } from "@/domain/venueEdit.ts";
import {
  type Point,
  snapTo,
  type VenueWarnings,
} from "@/domain/venueGeometry.ts";
import { editProject } from "@/store/projectStore.ts";

import { COLOR } from "./venueColors.ts";
import {
  AreaShape,
  type DragProps,
  FixtureShape,
  type SeatingLayer,
  TableNames,
  TableShape,
} from "./VenueShapes.tsx";
import { select, toggleSelected, useVenueView, zoomAt } from "./venueView.ts";

/** How fast the wheel zooms, per unit of scroll. */
const WHEEL_ZOOM_SPEED = 0.0025;
/** The smallest and the largest scroll one wheel event counts for: 2.5% to 13%. */
const MIN_WHEEL_DELTA = 10;
const MAX_WHEEL_DELTA = 50;
/** How fast a pinch on a trackpad zooms, per unit of scroll. */
const PINCH_ZOOM_SPEED = 0.01;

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
    return () => {
      observer.disconnect();
      // The next canvas has its own size. Until it reports it, there is
      // none, and the remembered view waits for it.
      useVenueView.setState({ size: { width: 0, height: 0 } });
    };
  }, []);

  const selected = useMemo(() => new Set(selection), [selection]);
  /** The selected item that was pressed with Shift, until the release. */
  const leavesOnRelease = useRef<string | null>(null);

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
        leavesOnRelease.current = null;
        if (additive && selected.has(item.id)) {
          // The press may start a drag of the whole selection. The item
          // leaves the selection on release, if nothing was dragged.
          leavesOnRelease.current = item.id;
        } else if (additive) {
          toggleSelected(item.id);
        } else if (!selected.has(item.id)) {
          select([item.id]);
        }
      },
      onClick: () => {
        if (leavesOnRelease.current === item.id) {
          toggleSelected(item.id);
        }
        leavesOnRelease.current = null;
      },
      onDragStart: () => {
        leavesOnRelease.current = null;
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
    const { deltaX, deltaY, ctrlKey } = event.evt;
    if (ctrlKey) {
      // A pinch on a trackpad arrives as a wheel event with Control. Its
      // steps are small and exact, so the zoom follows them as they are.
      if (deltaY !== 0) {
        zoomAt(pointer, Math.exp(-deltaY * PINCH_ZOOM_SPEED));
      }
      return;
    }
    // A sideways swipe is not a zoom.
    if (deltaY === 0 || Math.abs(deltaY) < Math.abs(deltaX)) {
      return;
    }
    // A wheel reports 100 for one notch on one system and 4 on another,
    // and a trackpad sends dozens of small steps. Each event zooms by at
    // least a little and at most by one notch, whatever size it claims.
    const size = Math.min(
      MAX_WHEEL_DELTA,
      Math.max(MIN_WHEEL_DELTA, Math.abs(deltaY)),
    );
    zoomAt(pointer, Math.exp(-Math.sign(deltaY) * size * WHEEL_ZOOM_SPEED));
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
                occupancy={seating?.occupancy.get(table.id)}
                seating={seating}
                {...dragHandlers(table)}
              />
            ))}
            {
              // Names are written only when the zoom leaves room for them.
              seating &&
                scale >= 1 &&
                project.tables.map((table) => (
                  <TableNames
                    key={table.id}
                    table={table}
                    occupancy={seating.occupancy.get(table.id)}
                  />
                ))
            }
          </Layer>
        </Stage>
      )}
    </div>
  );
}

/**
 * The grid, drawn for the part of the venue that is visible and for what
 * a drag of the view can bring into sight. Thin lines are left out when
 * they would be closer than a few pixels.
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
  // One more view in every direction. While the view is dragged, the
  // position reaches this component only at the end, and the part that
  // comes into sight must have its lines already.
  const width = size.width / scale;
  const height = size.height / scale;
  const left = -offset.x / scale - width;
  const top = -offset.y / scale - height;
  const right = left + 3 * width;
  const bottom = top + 3 * height;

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
