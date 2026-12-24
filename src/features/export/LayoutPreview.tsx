import type Konva from "konva";
import {
  type Ref,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { Layer, Rect, Stage } from "react-konva";

import type { Project } from "@/domain/project.ts";
import type { TableOccupancy } from "@/domain/seating.ts";
import type { Bounds } from "@/domain/venueGeometry.ts";
import {
  AreaShape,
  FixtureShape,
  TableNames,
  TableShape,
} from "@/features/venue/VenueShapes.tsx";

/** The tallest the preview gets on screen, in pixels. */
const MAX_PREVIEW_HEIGHT = 520;
/** How sharp the exported drawing is: three pixels for each centimeter. */
const EXPORT_PIXELS_PER_CM = 3;
/** The longest side of the exported drawing, which keeps the file a sane size. */
const MAX_EXPORT_PIXELS = 8000;

/** What the Export screen asks of the preview. */
export interface LayoutPreviewHandle {
  /** Draws the layout at print resolution. `null` before the first render. */
  toCanvas: () => HTMLCanvasElement | null;
}

/**
 * The layout as it is exported: the whole venue on white, without the grid,
 * with the seat numbers and the name of each guest next to their seat.
 *
 * What is on screen is the same drawing that goes into the image and the
 * PDF, only at a lower resolution, so the user sees the file before
 * downloading it.
 */
export function LayoutPreview({
  project,
  occupancy,
  bounds,
  label,
  ref,
}: {
  project: Project;
  occupancy: Map<string, TableOccupancy>;
  /** The part of the venue to show. */
  bounds: Bounds;
  /** Describes the drawing to screen readers. */
  label: string;
  ref: Ref<LayoutPreviewHandle>;
}) {
  const container = useRef<HTMLDivElement>(null);
  const stage = useRef<Konva.Stage>(null);
  const [available, setAvailable] = useState(0);

  useEffect(() => {
    const element = container.current;
    if (!element) {
      return;
    }
    const observer = new ResizeObserver(([entry]) => {
      if (entry) {
        setAvailable(Math.floor(entry.contentRect.width));
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const venue = {
    width: bounds.right - bounds.left,
    height: bounds.bottom - bounds.top,
  };
  const scale = Math.min(
    available / venue.width,
    MAX_PREVIEW_HEIGHT / venue.height,
  );
  const size = {
    width: Math.round(venue.width * scale),
    height: Math.round(venue.height * scale),
  };

  useImperativeHandle(
    ref,
    () => ({
      toCanvas: () => {
        if (!stage.current || scale <= 0) {
          return null;
        }
        const pixelsPerCm = Math.min(
          EXPORT_PIXELS_PER_CM,
          MAX_EXPORT_PIXELS / Math.max(venue.width, venue.height),
        );
        return stage.current.toCanvas({ pixelRatio: pixelsPerCm / scale });
      },
    }),
    [scale, venue.width, venue.height],
  );

  return (
    <div
      ref={container}
      role="img"
      aria-label={label}
      data-testid="layout-preview"
      className="flex justify-center overflow-hidden rounded-md border bg-white"
    >
      {size.width > 0 && size.height > 0 && (
        <Stage
          ref={stage}
          width={size.width}
          height={size.height}
          scaleX={scale}
          scaleY={scale}
          x={-bounds.left * scale}
          y={-bounds.top * scale}
          listening={false}
        >
          <Layer listening={false}>
            <Rect
              x={bounds.left}
              y={bounds.top}
              width={venue.width}
              height={venue.height}
              fill="#ffffff"
            />
            {project.areas.map((area) => (
              <AreaShape
                key={area.id}
                area={area}
                position={area}
                units={project.units}
                selected={false}
                draggable={false}
              />
            ))}
            {project.fixtures.map((fixture) => (
              <FixtureShape
                key={fixture.id}
                fixture={fixture}
                position={fixture}
                selected={false}
                overlapping={false}
                draggable={false}
              />
            ))}
            {project.tables.map((table) => (
              <TableShape
                key={table.id}
                table={table}
                position={table}
                seated={occupancy.get(table.id)?.seated ?? 0}
                selected={false}
                overlapping={false}
                outside={false}
                tight={false}
                occupancy={occupancy.get(table.id)}
                seatText="number"
                draggable={false}
              />
            ))}
            {project.tables.map((table) => (
              <TableNames
                key={table.id}
                table={table}
                occupancy={occupancy.get(table.id)}
              />
            ))}
          </Layer>
        </Stage>
      )}
    </div>
  );
}
