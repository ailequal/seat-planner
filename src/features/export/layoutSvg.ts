/**
 * The layout as an SVG file: the same drawing as the image, made of shapes
 * and texts that a drawing program can open and change.
 * https://www.w3.org/TR/SVG11/
 *
 * The canvas cannot write SVG, so the drawing is written a second time
 * here, from the same project and the same measures as the canvas shapes in
 * `src/features/venue/VenueShapes.tsx`. An end-to-end test lays the two
 * drawings over each other, so they cannot drift apart unnoticed.
 *
 * The file is written for the programs that will open it, and several of
 * them know only the plain parts of SVG. So it uses no style sheet, no
 * pattern, no clipping and no reference to anything outside itself: a
 * hatch is a set of stripes, an outline around a name is a second text
 * under the first, and every position is a number.
 *
 * This module only builds text. It touches neither the page nor the canvas,
 * so the breaking of a text into lines, which needs the font, comes in as a
 * function.
 */
import type { Area, Fixture, Project, Table } from "@/domain/project.ts";
import type { TableOccupancy } from "@/domain/seating.ts";
import {
  type Bounds,
  type Point,
  SEAT_RADIUS_CM,
  seatsOfTable,
} from "@/domain/venueGeometry.ts";
import {
  AREA_STYLE,
  DRAWING_FONT,
  FIXTURE_STYLE,
  fixtureFontSize,
  HATCH_STYLE,
  NAME_STYLE,
  nameBox,
  SEAT_STYLE,
  seatName,
  TABLE_STYLE,
  tableLabelWidth,
  type TextBox,
} from "@/features/venue/layoutStyle.ts";
import { COLOR } from "@/features/venue/venueColors.ts";

/** A text to break into lines, with the room it has. */
export interface TextRequest {
  text: string;
  fontSize: number;
  bold: boolean;
  /** Height of a line, as a multiple of the font size. */
  lineHeight: number;
  /** The widest a line may be. Without it the text is never broken. */
  width?: number;
  /** The room for all the lines. Without it every line is kept. */
  height?: number;
  /** Whether a text that is cut ends with "…". */
  ellipsis: boolean;
}

/** A text broken into lines. */
export interface TextLines {
  lines: string[];
  /**
   * How far the baseline of a line is below the middle of the line, for
   * this font and size.
   */
  baselineShift: number;
}

/** Breaks a text into lines exactly as the canvas does. */
export type BreakText = (request: TextRequest) => TextLines;

export interface LayoutSvgInput {
  project: Pick<Project, "areas" | "fixtures" | "tables">;
  /** Who sits at each table, by table id. */
  occupancy: Map<string, TableOccupancy>;
  /** The part of the venue to show. */
  bounds: Bounds;
  /** Names the drawing, for a screen reader and for a file browser. */
  title: string;
  /** The label of an area, with its kind and its size, in the user's words. */
  areaLabel: (area: Area) => string;
  /** How full a table is, such as "3/8". */
  occupancyLabel: (seated: number, capacity: number) => string;
  breakText: BreakText;
  /**
   * The fonts the file names for its texts, as CSS writes a list of fonts.
   * Without it the file names the font of the canvas. `breakText` must
   * measure with the first font of the list.
   */
  fontFamily?: string;
}

/**
 * The size of the drawing on the Export screen in a wide window, in pixels.
 * A line width is in pixels, and this is the size at which a line of the
 * file is as wide as it says.
 */
const NOMINAL_SIZE = { width: 940, height: 520 };

/** The width and the height of the SVG file, in pixels. */
export function layoutSvgSize(bounds: Bounds): {
  width: number;
  height: number;
  /** Pixels for each centimeter of the venue. */
  scale: number;
} {
  const width = bounds.right - bounds.left;
  const height = bounds.bottom - bounds.top;
  const scale = Math.min(
    NOMINAL_SIZE.width / width,
    NOMINAL_SIZE.height / height,
  );
  return { width: width * scale, height: height * scale, scale };
}

/** Writes a number with two decimals at most, and never as "-0". */
function number(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return String(rounded === 0 ? 0 : rounded);
}

/**
 * Makes a text safe to put into the file.
 *
 * The five characters that mean something in XML are written as entities,
 * so a name such as `<b>Ada</b>` stays a name and never becomes part of the
 * drawing. Characters that XML does not allow at all would make the whole
 * file unreadable: a control character is left out, and half of a
 * character pair becomes the mark "\uFFFD" that stands for a character
 * that could not be read, which is also what the canvas draws for it.
 * https://www.w3.org/TR/xml/#charsets
 */
export function xmlText(text: string): string {
  return Array.from(text)
    .map((character) => {
      const codePoint = character.codePointAt(0) ?? 0;
      if (allowedInXml(codePoint)) {
        return character;
      }
      return codePoint >= 0xd800 && codePoint <= 0xdfff ? "\uFFFD" : "";
    })
    .join("")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** Whether XML 1.0 allows a character, given as its code point. */
function allowedInXml(codePoint: number): boolean {
  return (
    codePoint === 0x9 ||
    codePoint === 0xa ||
    codePoint === 0xd ||
    (codePoint >= 0x20 && codePoint <= 0xd7ff) ||
    (codePoint >= 0xe000 && codePoint <= 0xfffd) ||
    codePoint >= 0x10000
  );
}

/** Writes the attributes of an element, leaving out the ones without a value. */
function attributes(
  values: Record<string, string | number | undefined>,
): string {
  return Object.entries(values)
    .filter(([, value]) => value !== undefined)
    .map(
      ([name, value]) =>
        ` ${name}="${typeof value === "number" ? number(value) : xmlText(value ?? "")}"`,
    )
    .join("");
}

/**
 * The radius of the corners of a rectangle, as both of its attributes. The
 * canvas never makes a corner larger than half the shorter side, and it
 * keeps the corner round. SVG would limit each direction by itself and
 * make the corner of a narrow shape an ellipse.
 */
function corners(radius: number, width: number, height: number) {
  const round = Math.min(radius, width / 2, height / 2);
  return { rx: round, ry: round };
}

/** Moves and turns what is inside a group. A turn of zero is left out. */
function transform(position: Point, rotation = 0): string {
  const move = `translate(${number(position.x)} ${number(position.y)})`;
  return rotation === 0 ? move : `${move} rotate(${number(rotation)})`;
}

/** Keeps the part of a shape that is on one side of a line. */
function clip(shape: Point[], inside: (point: Point) => number): Point[] {
  const kept: Point[] = [];
  shape.forEach((current, index) => {
    const next = shape[(index + 1) % shape.length] ?? current;
    const here = inside(current);
    const there = inside(next);
    if (here >= 0) {
      kept.push(current);
    }
    if ((here > 0 && there < 0) || (here < 0 && there > 0)) {
      const share = here / (here - there);
      kept.push({
        x: current.x + (next.x - current.x) * share,
        y: current.y + (next.y - current.y) * share,
      });
    }
  });
  return kept;
}

/** The most stripes one area gets: enough for two kilometers of diagonal. */
const MAX_STRIPES = 5000;

/**
 * The stripes of the hatch of a covered area, each as a shape, from the top
 * left corner of the area.
 *
 * The canvas fills the area with a tile that holds one diagonal stripe. The
 * same stripes are worked out here: each one is the band around a line
 * `x + y = c`, cut to the rectangle of the area.
 */
export function hatchStripes(width: number, depth: number): Point[][] {
  const spacing = HATCH_STYLE.tilePixels * HATCH_STYLE.scale;
  // The application draws areas of 200 meters at most. A file from
  // elsewhere can hold one of any size, and its stripes without end would
  // freeze the page. Such an area keeps its plain floor.
  if (!((width + depth) / spacing <= MAX_STRIPES)) {
    return [];
  }
  // Half the width of a stripe, measured along x + y.
  const reach = (HATCH_STYLE.linePixels * HATCH_STYLE.scale * Math.SQRT2) / 2;
  const area: Point[] = [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: depth },
    { x: 0, y: depth },
  ];
  const stripes: Point[][] = [];
  for (let line = 0; line - reach < width + depth; line += spacing) {
    const stripe = clip(
      clip(area, (point) => point.x + point.y - (line - reach)),
      (point) => line + reach - (point.x + point.y),
    );
    if (stripe.length >= 3) {
      stripes.push(stripe);
    }
  }
  return stripes;
}

interface TextStyle {
  fill: string;
  bold?: boolean;
  /** An outline under the text, in the units of the drawing. */
  halo?: { color: string; width: number };
}

/**
 * Writes a text into its box, one line under the other.
 *
 * Each line is anchored where the box says, at its left, its middle or its
 * right. The program that opens the file may have another font, and a line
 * that is anchored in the middle stays centered whatever its width is then.
 */
function text(
  request: TextRequest,
  box: Pick<TextBox, "x" | "y" | "align" | "verticalAlign"> & {
    width?: number;
    height?: number;
  },
  style: TextStyle,
  breakText: BreakText,
): string {
  const { lines, baselineShift } = breakText(request);
  if (lines.every((line) => line === "")) {
    return "";
  }
  const lineHeight = request.lineHeight * request.fontSize;
  const free =
    (box.height ?? lines.length * lineHeight) - lines.length * lineHeight;
  const top =
    box.y +
    (box.verticalAlign === "middle"
      ? free / 2
      : box.verticalAlign === "bottom"
        ? free
        : 0);
  const width = box.width ?? 0;
  const x =
    box.x +
    (box.align === "center" ? width / 2 : box.align === "right" ? width : 0);
  const anchor =
    box.align === "center"
      ? "middle"
      : box.align === "right"
        ? "end"
        : undefined;

  const placed = lines
    .map((line, index) => ({
      line,
      y: top + index * lineHeight + lineHeight / 2 + baselineShift,
    }))
    .filter(({ line }) => line !== "");
  const [only] = placed;
  const content =
    placed.length === 1 && only
      ? { at: { x, y: only.y }, inner: xmlText(only.line) }
      : {
          at: {},
          inner: placed
            .map(
              ({ line, y }) =>
                `<tspan${attributes({ x, y })}>${xmlText(line)}</tspan>`,
            )
            .join(""),
        };
  const shared = {
    ...content.at,
    // A text keeps its spaces, also at its start and its end, as it does on
    // the canvas. Browsers read this on the text itself, not on a group
    // around it.
    "xml:space": "preserve",
    "font-size": request.fontSize,
    "font-weight": style.bold ? "bold" : undefined,
    "text-anchor": anchor,
  };
  const fill = `<text${attributes({ ...shared, fill: style.fill })}>${content.inner}</text>`;
  if (!style.halo) {
    return fill;
  }
  // The outline is a text of its own under the filled one. Painting the
  // outline of one text first is not something every program can do.
  const halo = `<text${attributes({
    ...shared,
    fill: "none",
    stroke: style.halo.color,
    "stroke-width": style.halo.width,
    "stroke-linejoin": "miter",
    "stroke-miterlimit": 2,
  })}>${content.inner}</text>`;
  return `<g>${halo}${fill}</g>`;
}

/** The layout as the text of an SVG file. */
export function layoutSvg(input: LayoutSvgInput): string {
  const { project, occupancy, bounds, breakText } = input;
  const size = layoutSvgSize(bounds);
  // A file from elsewhere can place something so far away that the size of
  // the venue is no number any more, and a venue can have no size at all.
  // No drawing can show either, and a file full of "NaN" would open nowhere.
  if (
    !(size.scale > 0 && Number.isFinite(size.scale)) ||
    !(size.width > 0 && Number.isFinite(size.width)) ||
    !(size.height > 0 && Number.isFinite(size.height))
  ) {
    throw new Error("The venue has no size that can be drawn.");
  }
  const venue = {
    width: bounds.right - bounds.left,
    height: bounds.bottom - bounds.top,
  };
  /** A length in pixels as a length of the drawing. */
  const pixels = (length: number) => length / size.scale;
  const dash = (pattern: readonly number[]) =>
    pattern.map((length) => number(pixels(length))).join(" ");

  function area(item: Area, index: number): string {
    const colors = COLOR.area[item.kind];
    const border = {
      width: item.width,
      height: item.depth,
      stroke: colors.stroke,
      "stroke-width": pixels(AREA_STYLE.strokeWidth),
      "stroke-dasharray":
        item.kind === "outdoor" ? dash(AREA_STYLE.outdoorDash) : undefined,
    };
    const floor =
      item.kind === "covered"
        ? [
            `<rect${attributes({ width: item.width, height: item.depth, fill: colors.fill })}/>`,
            `<path${attributes({
              d: hatchStripes(item.width, item.depth)
                .map(
                  (stripe) =>
                    `M${stripe.map((point) => `${number(point.x)} ${number(point.y)}`).join("L")}Z`,
                )
                .join(""),
              fill: HATCH_STYLE.color,
            })}/>`,
            `<rect${attributes({ ...border, fill: "none" })}/>`,
          ].join("")
        : `<rect${attributes({ ...border, fill: colors.fill })}/>`;
    const label = text(
      {
        text: input.areaLabel(item),
        fontSize: AREA_STYLE.label.fontSize,
        bold: true,
        lineHeight: 1,
        ellipsis: false,
      },
      { ...AREA_STYLE.label, align: "left", verticalAlign: "top" },
      { fill: COLOR.textMuted, bold: true },
      breakText,
    );
    return `<g${attributes({ id: `area-${index + 1}`, transform: transform(item) })}><title>${xmlText(item.name)}</title>${floor}${label}</g>`;
  }

  function fixture(item: Fixture, index: number): string {
    const box = {
      x: -item.width / 2,
      y: -item.depth / 2,
      width: item.width,
      height: item.depth,
    };
    const fontSize = fixtureFontSize(item);
    const label = text(
      {
        text: item.label,
        fontSize,
        bold: false,
        lineHeight: 1,
        width: item.width,
        height: item.depth,
        ellipsis: false,
      },
      { ...box, align: "center", verticalAlign: "middle" },
      { fill: COLOR.textMuted },
      breakText,
    );
    return `<g${attributes({
      id: `fixture-${index + 1}`,
      transform: transform(item, item.rotation),
    })}><title>${xmlText(item.label)}</title><rect${attributes({
      ...box,
      ...corners(FIXTURE_STYLE.cornerRadius, item.width, item.depth),
      fill: COLOR.fixture,
      stroke: COLOR.fixtureStroke,
      "stroke-width": pixels(FIXTURE_STYLE.strokeWidth),
      "stroke-dasharray": dash(FIXTURE_STYLE.dash),
    })}/>${label}</g>`;
  }

  /** The seats of a table around its center, before the table is turned. */
  const seatsAround = (item: Table) =>
    seatsOfTable({ ...item, x: 0, y: 0, rotation: 0 });

  function table(item: Table, index: number): string {
    const guests = occupancy.get(item.id);
    const seats = seatsAround(item)
      .map((seat) => {
        const taken = guests?.bySeat.has(seat.index) === true;
        const circle = `<circle${attributes({
          r: SEAT_RADIUS_CM,
          fill: taken ? SEAT_STYLE.occupiedFill : COLOR.seat,
          stroke: COLOR.seatStroke,
          "stroke-width": pixels(SEAT_STYLE.strokeWidth),
        })}/>`;
        const seatNumber = text(
          {
            text: String(seat.index + 1),
            fontSize: SEAT_STYLE.numberFontSize,
            bold: taken,
            lineHeight: 1,
            width: SEAT_RADIUS_CM * 2,
            height: SEAT_RADIUS_CM * 2,
            ellipsis: false,
          },
          {
            x: -SEAT_RADIUS_CM,
            y: -SEAT_RADIUS_CM,
            width: SEAT_RADIUS_CM * 2,
            height: SEAT_RADIUS_CM * 2,
            align: "center",
            verticalAlign: "middle",
          },
          { fill: taken ? COLOR.text : COLOR.textMuted, bold: taken },
          breakText,
        );
        // Turned back, so the number reads upright.
        return `<g${attributes({ transform: transform(seat, -item.rotation) })}>${circle}${seatNumber}</g>`;
      })
      .join("");

    const outline = {
      fill: COLOR.table,
      stroke: COLOR.tableStroke,
      "stroke-width": pixels(TABLE_STYLE.strokeWidth),
    };
    const top =
      item.shape === "round"
        ? `<circle${attributes({ r: item.diameter / 2, ...outline })}/>`
        : `<rect${attributes({
            x: -item.width / 2,
            y: -item.depth / 2,
            width: item.width,
            height: item.depth,
            ...corners(TABLE_STYLE.cornerRadius, item.width, item.depth),
            ...outline,
          })}/>`;

    const labelWidth = tableLabelWidth(item);
    const labelBox = {
      x: -labelWidth / 2,
      y: -TABLE_STYLE.label.height / 2,
      width: labelWidth,
      height: TABLE_STYLE.label.height,
    };
    const label = text(
      {
        text: `${item.label}\n${input.occupancyLabel(guests?.seated ?? 0, item.capacity)}`,
        fontSize: TABLE_STYLE.label.fontSize,
        bold: false,
        lineHeight: TABLE_STYLE.label.lineHeight,
        width: labelBox.width,
        height: labelBox.height,
        ellipsis: false,
      },
      { ...labelBox, align: "center", verticalAlign: "middle" },
      { fill: COLOR.text },
      breakText,
    );
    const upright =
      item.rotation === 0 || label === ""
        ? label
        : `<g transform="rotate(${number(-item.rotation)})">${label}</g>`;

    return `<g${attributes({
      id: `table-${index + 1}`,
      transform: transform(item, item.rotation),
    })}><title>${xmlText(item.label)}</title>${seats}${top}${upright}</g>`;
  }

  /** The names of the guests of a table, each next to its seat. */
  function names(item: Table): string {
    const guests = occupancy.get(item.id);
    if (!guests || guests.bySeat.size === 0) {
      return "";
    }
    const written = seatsAround(item)
      .map((seat) => {
        const guest = guests.bySeat.get(seat.index);
        if (!guest) {
          return "";
        }
        const box = nameBox(item, seat);
        const name = text(
          {
            text: seatName(guest),
            fontSize: NAME_STYLE.fontSize,
            bold: false,
            lineHeight: NAME_STYLE.lineHeight,
            width: box.width,
            height: box.height,
            ellipsis: true,
          },
          box,
          {
            fill: COLOR.text,
            halo: { color: NAME_STYLE.haloColor, width: NAME_STYLE.haloWidth },
          },
          breakText,
        );
        return name === ""
          ? ""
          : `<g${attributes({ transform: transform(seat, -item.rotation) })}>${name}</g>`;
      })
      .join("");
    return written === ""
      ? ""
      : `<g${attributes({ transform: transform(item, item.rotation) })}>${written}</g>`;
  }

  /** A named group of the drawing, left out when it is empty. */
  const group = (id: string, parts: string[]) => {
    const content = parts.join("");
    return content === "" ? "" : `<g id="${id}">${content}</g>`;
  };

  return [
    '<?xml version="1.0" encoding="UTF-8"?>\n',
    `<svg${attributes({
      xmlns: "http://www.w3.org/2000/svg",
      width: size.width,
      height: size.height,
      viewBox: [bounds.left, bounds.top, venue.width, venue.height]
        .map(number)
        .join(" "),
      "font-family":
        input.fontFamily ?? `${DRAWING_FONT}, Helvetica, sans-serif`,
      role: "img",
    })}>`,
    `<title>${xmlText(input.title)}</title>`,
    `<rect${attributes({
      x: bounds.left,
      y: bounds.top,
      width: venue.width,
      height: venue.height,
      fill: "#ffffff",
    })}/>`,
    group("areas", project.areas.map(area)),
    group("fixtures", project.fixtures.map(fixture)),
    group("tables", project.tables.map(table)),
    group("names", project.tables.map(names)),
    "</svg>\n",
  ].join("");
}
