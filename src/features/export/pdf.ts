/**
 * Builds the PDF files with jsPDF and jsPDF-AutoTable.
 * https://github.com/parallax/jsPDF
 * https://github.com/simonbengtsson/jsPDF-AutoTable
 *
 * Every text arrives here already translated, so this module knows nothing
 * about languages. The text is set in Noto Sans, which is bundled with the
 * application: the standard fonts of a PDF hold basic Latin letters only and
 * would print "Zoë" or "Łukasz" wrong.
 *
 * The libraries and the font are large, so they are loaded on the first
 * export and not when the application starts.
 */
import regularFontUrl from "@expo-google-fonts/noto-sans/400Regular/NotoSans_400Regular.ttf?url";
import boldFontUrl from "@expo-google-fonts/noto-sans/700Bold/NotoSans_700Bold.ttf?url";
import type { jsPDF } from "jspdf";

import type { PaperSize } from "@/domain/units.ts";

const FONT = "NotoSans";
/** The name of the font of the PDF files, for a drawing that goes into one. */
export const PDF_FONT = FONT;
/** White space at every edge of the page, in millimeters. */
const MARGIN = 12;
/** Room kept at the bottom of every page for the footer, in millimeters. */
const FOOTER_ROOM = 16;

const INK: [number, number, number] = [28, 25, 23];
const MUTED: [number, number, number] = [120, 113, 108];
const ACCENT: [number, number, number] = [31, 58, 52];
const SHADE: [number, number, number] = [245, 245, 244];

/** The lines at the top of the first page. */
export interface PdfHeader {
  title: string;
  subtitle: string;
}

/** The line at the bottom of every page. */
export interface PdfFooter {
  text: string;
  /** The page label, such as "Page 2 of 5". */
  page: (page: number, pages: number) => string;
}

/** A font file: its bytes, and the same in base64, the form jsPDF takes. */
interface FontFile {
  bytes: ArrayBuffer;
  base64: string;
}

let fonts: Promise<{ regular: FontFile; bold: FontFile }> | null = null;

/** Reads a font file. */
async function fontFile(url: string): Promise<FontFile> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`The font ${url} did not load.`);
  }
  const buffer = await response.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = "";
  // In pieces, because a call takes a limited number of arguments.
  for (let start = 0; start < bytes.length; start += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  }
  return { bytes: buffer, base64: btoa(binary) };
}

function loadFonts(): Promise<{ regular: FontFile; bold: FontFile }> {
  fonts ??= Promise.all([fontFile(regularFontUrl), fontFile(boldFontUrl)]).then(
    ([regular, bold]) => ({ regular, bold }),
    (error: unknown) => {
      // Forget the failure, so the next export tries again.
      fonts = null;
      throw error;
    },
  );
  return fonts;
}

let pageFont: Promise<void> | null = null;

/**
 * Makes the font of the PDF files known to the page, under the name
 * `PDF_FONT`. The page itself is set in another font and does not need this
 * one. A drawing that goes into a PDF does: where a line of text breaks and
 * where a centered text starts are measured by the browser, and it must
 * measure with the font the PDF prints.
 */
export function loadPdfFontIntoPage(): Promise<void> {
  pageFont ??= loadFonts()
    .then(async (font) => {
      const faces = [
        new FontFace(FONT, font.regular.bytes, { weight: "400" }),
        new FontFace(FONT, font.bold.bytes, { weight: "700" }),
      ];
      await Promise.all(faces.map((face) => face.load()));
      faces.forEach((face) => document.fonts.add(face));
    })
    .catch((error: unknown) => {
      // Forget the failure, so the next export tries again.
      pageFont = null;
      throw error;
    });
  return pageFont;
}

/** A new document with Noto Sans registered, and the table function. */
async function newDocument(
  paper: PaperSize,
  orientation: "portrait" | "landscape",
) {
  const [{ jsPDF: JsPdf }, { autoTable }, font] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
    loadFonts(),
  ]);
  const doc = new JsPdf({ orientation, unit: "mm", format: paper });
  doc.addFileToVFS("NotoSans-Regular.ttf", font.regular.base64);
  doc.addFont("NotoSans-Regular.ttf", FONT, "normal");
  doc.addFileToVFS("NotoSans-Bold.ttf", font.bold.base64);
  doc.addFont("NotoSans-Bold.ttf", FONT, "bold");
  doc.setFont(FONT, "normal");
  return { doc, autoTable };
}

function pageSize(doc: jsPDF) {
  return {
    width: doc.internal.pageSize.getWidth(),
    height: doc.internal.pageSize.getHeight(),
  };
}

/**
 * The text cut to a width at the current font, with a mark where it was
 * cut. A project name or a table label can be longer than its place on the
 * page, and would otherwise run over the text next to it or off the paper.
 */
function fitted(doc: jsPDF, text: string, width: number): string {
  if (doc.getTextWidth(text) <= width) {
    return text;
  }
  let cut = text;
  while (cut.length > 1 && doc.getTextWidth(`${cut}…`) > width) {
    cut = cut.slice(0, -1);
  }
  return `${cut.trimEnd()}…`;
}

/** Writes the header and returns where the content starts. */
/**
 * A line that holds a name, with the name cut until the line has the width
 * at the current font. `line` writes the line for a name. What stands around
 * the name stays whole: on a place card that is the seat, which a guest
 * needs more than the end of a long name of a table.
 */
function fittedAround(
  doc: jsPDF,
  name: string,
  line: (name: string) => string,
  width: number,
): string {
  if (doc.getTextWidth(line(name)) <= width) {
    return line(name);
  }
  let cut = name;
  while (cut.length > 1 && doc.getTextWidth(line(`${cut}…`)) > width) {
    cut = cut.slice(0, -1);
  }
  return line(`${cut.trimEnd()}…`);
}

function drawHeader(doc: jsPDF, header: PdfHeader): number {
  const width = pageSize(doc).width - MARGIN * 2;
  doc.setFont(FONT, "bold");
  doc.setFontSize(16);
  doc.setTextColor(...INK);
  const [title = ""] = doc.splitTextToSize(header.title, width) as string[];
  doc.text(title, MARGIN, MARGIN + 5);
  doc.setFont(FONT, "normal");
  doc.setFontSize(9);
  doc.setTextColor(...MUTED);
  doc.text(fitted(doc, header.subtitle, width), MARGIN, MARGIN + 10.5);
  return MARGIN + 16;
}

/** Writes the footer on every page, once the number of pages is known. */
function drawFooters(doc: jsPDF, footer: PdfFooter): void {
  const { width, height } = pageSize(doc);
  const pages = doc.getNumberOfPages();
  doc.setFont(FONT, "normal");
  doc.setFontSize(8);
  doc.setTextColor(...MUTED);
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    const label = footer.page(page, pages);
    // The name of the project stops before the page number.
    const room = width - MARGIN * 2 - doc.getTextWidth(label) - 6;
    doc.text(fitted(doc, footer.text, room), MARGIN, height - 7);
    doc.text(label, width - MARGIN, height - 7, { align: "right" });
  }
}

/** One entry of the legend under the layout: a color and what it means. */
export interface LegendItem {
  label: string;
  fill: string;
  stroke: string;
}

/** The drawing of the venue as the text of an SVG file, with its size. */
export interface PdfDrawing {
  svg: string;
  width: number;
  height: number;
}

/**
 * True when the font of the PDF files has a glyph for every character of
 * the texts. A character without one would be printed as nothing, and a
 * mark that joins the letter before it, as in a name typed as "e" and then
 * an accent, would be printed next to that letter.
 */
function fontCovers(doc: jsPDF, texts: string[]): boolean {
  doc.setFont(FONT, "normal");
  const { metadata } = doc.getFont() as unknown as {
    metadata?: { characterToGlyph?: (code: number) => number };
  };
  if (typeof metadata?.characterToGlyph !== "function") {
    return false;
  }
  for (const text of texts) {
    for (let index = 0; index < text.length; index += 1) {
      const code = text.charCodeAt(index);
      const joins = code >= 0x0300 && code <= 0x036f;
      if (joins || !metadata.characterToGlyph(code)) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Gives the outline of every outlined text the width it has on a page where
 * the drawing is `pageWidth` wide.
 *
 * svg2pdf.js draws a shape in the measures of the drawing and a text in the
 * measures of the page: it scales a text through the text matrix of the PDF,
 * which changes the size of the letters and not the width of a line. An
 * outline of 3 in a drawing of 25 meters would be 3 mm wide on the page, ten
 * times too much, and the white around a name would hide the seats next to
 * it. https://github.com/yWorks/svg2pdf.js
 */
function scaleTextOutlines(svg: Element, pageWidth: number): void {
  const drawingWidth = Number(
    svg
      .getAttribute("viewBox")
      ?.trim()
      .split(/[\s,]+/)[2],
  );
  if (!(drawingWidth > 0)) {
    return;
  }
  const scale = pageWidth / drawingWidth;
  for (const text of svg.querySelectorAll("text[stroke-width]")) {
    const width = Number(text.getAttribute("stroke-width"));
    if (width > 0) {
      text.setAttribute("stroke-width", String(width * scale));
    }
  }
}

/** What the layout PDF is made from. */
interface LayoutPdfInput {
  /**
   * The drawing as an SVG file that names `PDF_FONT`, or `null` when it
   * could not be made.
   */
  drawing: PdfDrawing | null;
  /** The drawing as a picture, made only when it is needed. */
  picture: () => HTMLCanvasElement;
  paper: PaperSize;
  orientation: "portrait" | "landscape";
  header: PdfHeader;
  footer: PdfFooter;
  legend: LegendItem[];
  totals: string;
}

/**
 * The layout on one page: the header, the drawing as large as the page
 * allows, and under it the legend of the areas and the totals.
 *
 * The drawing goes in as shapes and texts, converted from its SVG file by
 * svg2pdf.js, so the page stays sharp at any size and its names can be
 * searched. https://github.com/yWorks/svg2pdf.js
 *
 * The drawing goes in as a picture, in which the browser has drawn every
 * character with a font of the computer, in two cases: a text of the
 * drawing has a character that the font of the PDF does not have, or the
 * converter did not load or failed. The user gets a file either way.
 */
export async function layoutPdf(input: LayoutPdfInput): Promise<Blob> {
  const element = input.drawing
    ? new DOMParser().parseFromString(input.drawing.svg, "image/svg+xml")
        .documentElement
    : null;
  if (element?.localName === "svg") {
    try {
      return await layoutPage(input, element);
    } catch (error) {
      // The converter is fetched when it is first needed, which fails
      // without a connection. The page is started again with the picture.
      console.error(error);
    }
  }
  return layoutPage(input, null);
}

/** Builds the page, with the drawing from `svg` or else as a picture. */
async function layoutPage(
  input: LayoutPdfInput,
  svg: Element | null,
): Promise<Blob> {
  const { doc } = await newDocument(input.paper, input.orientation);
  const { width, height } = pageSize(doc);
  const top = drawHeader(doc, input.header);
  const legendY = height - FOOTER_ROOM - 2;

  // The drawing keeps its proportions and is centered in the room it has.
  const room = { width: width - MARGIN * 2, height: legendY - 8 - top };
  const placed = (ratio: number) => {
    const drawingWidth = Math.min(room.width, room.height * ratio);
    const drawingHeight = drawingWidth / ratio;
    return {
      x: MARGIN + (room.width - drawingWidth) / 2,
      y: top + (room.height - drawingHeight) / 2,
      width: drawingWidth,
      height: drawingHeight,
    };
  };

  if (
    svg &&
    input.drawing &&
    fontCovers(
      doc,
      [...svg.querySelectorAll("text")].map((text) => text.textContent),
    )
  ) {
    const { svg2pdf } = await import("svg2pdf.js");
    const box = placed(input.drawing.width / input.drawing.height);
    scaleTextOutlines(svg, box.width);
    await svg2pdf(svg, doc, box);
  } else {
    const canvas = input.picture();
    const box = placed(canvas.width / canvas.height);
    doc.addImage(
      canvas,
      "PNG",
      box.x,
      box.y,
      box.width,
      box.height,
      undefined,
      "FAST",
    );
  }

  doc.setFont(FONT, "normal");
  doc.setFontSize(9);
  doc.setTextColor(...INK);
  let x = MARGIN;
  for (const item of input.legend) {
    doc.setFillColor(item.fill);
    doc.setDrawColor(item.stroke);
    doc.setLineWidth(0.3);
    doc.rect(x, legendY - 3.2, 4, 4, "FD");
    doc.text(item.label, x + 5.5, legendY);
    x += 5.5 + doc.getTextWidth(item.label) + 6;
  }
  doc.text(input.totals, width - MARGIN, legendY, { align: "right" });

  drawFooters(doc, input.footer);
  return doc.output("blob");
}

/** A row of the guest list. A muted row is printed in gray. */
export interface GuestListPdfRow {
  cells: [string, string, string, string, string];
  muted: boolean;
}

/** The guest list as a table that continues over as many pages as it needs. */
export async function guestListPdf(input: {
  paper: PaperSize;
  header: PdfHeader;
  footer: PdfFooter;
  columns: [string, string, string, string, string];
  rows: GuestListPdfRow[];
  /** Printed in place of the table when there are no guests. */
  emptyText: string;
}): Promise<Blob> {
  const { doc, autoTable } = await newDocument(input.paper, "portrait");
  const top = drawHeader(doc, input.header);

  if (input.rows.length === 0) {
    doc.setFontSize(10);
    doc.text(input.emptyText, MARGIN, top + 4);
  } else {
    autoTable(doc, {
      startY: top,
      head: [input.columns],
      body: input.rows.map((row) => row.cells),
      theme: "striped",
      styles: {
        font: FONT,
        fontSize: 10,
        cellPadding: 1.6,
        textColor: INK,
        overflow: "linebreak",
      },
      headStyles: { fontStyle: "bold", fillColor: ACCENT, textColor: 255 },
      columnStyles: { 4: { halign: "right", cellWidth: 18 } },
      margin: {
        left: MARGIN,
        right: MARGIN,
        top: MARGIN,
        bottom: FOOTER_ROOM,
      },
      rowPageBreak: "avoid",
      didParseCell: (data) => {
        if (data.section === "body" && input.rows[data.row.index]?.muted) {
          data.cell.styles.textColor = MUTED;
        }
      },
    });
  }

  drawFooters(doc, input.footer);
  return doc.output("blob");
}

/** One table of the tables list. */
export interface TablePdfBlock {
  /** Such as "Table 4: 6 of 8". */
  heading: string;
  /** One row per seat. A free seat is muted. */
  seats: { number: string; name: string; muted: boolean }[];
  /** Names of the guests at the table who have no seat. */
  withoutSeat: string[];
}

/** The tables of one area. */
export interface AreaPdfBlock {
  name: string;
  tables: TablePdfBlock[];
}

/** Height of a seat row and of a table heading, in millimeters. Estimates on the safe side. */
const TABLE_ROW_HEIGHT = 6;
const TABLE_HEAD_HEIGHT = 7;
const AREA_HEADING_HEIGHT = 9;
const BLOCK_GAP = 5;
const GUTTER = 8;

/**
 * The tables, grouped by area, as blocks in two columns. A block is never
 * split over two pages, so a table can be cut out or read at a glance.
 */
export async function tableListPdf(input: {
  paper: PaperSize;
  header: PdfHeader;
  footer: PdfFooter;
  areas: AreaPdfBlock[];
  /** Label of the rows for guests without a seat. */
  withoutSeatLabel: string;
  /** Printed in place of the blocks when there are no tables. */
  emptyText: string;
}): Promise<Blob> {
  const { doc, autoTable } = await newDocument(input.paper, "portrait");
  const { width, height } = pageSize(doc);
  const columnWidth = (width - MARGIN * 2 - GUTTER) / 2;
  const bottom = height - FOOTER_ROOM;
  let y = drawHeader(doc, input.header);

  const heightOf = (block: TablePdfBlock) =>
    TABLE_HEAD_HEIGHT +
    (block.seats.length +
      (block.withoutSeat.length > 0 ? block.withoutSeat.length + 1 : 0)) *
      TABLE_ROW_HEIGHT;

  /** Starts a new page when the given height does not fit under `y`. */
  const makeRoom = (needed: number) => {
    if (y + needed > bottom && y > MARGIN) {
      doc.addPage();
      y = MARGIN;
    }
  };

  /** Draws one block in a column and returns where it ends. */
  const drawBlock = (block: TablePdfBlock, column: 0 | 1): number => {
    const left = MARGIN + column * (columnWidth + GUTTER);
    autoTable(doc, {
      startY: y,
      tableWidth: columnWidth,
      margin: { left, top: MARGIN, bottom: FOOTER_ROOM },
      head: [[{ content: block.heading, colSpan: 2 }]],
      body: [
        ...block.seats.map((seat) => [seat.number, seat.name]),
        ...(block.withoutSeat.length > 0
          ? [
              [
                {
                  content: input.withoutSeatLabel,
                  colSpan: 2,
                  styles: {
                    fillColor: SHADE,
                    fontStyle: "bold" as const,
                    fontSize: 8,
                    halign: "left" as const,
                  },
                },
              ],
              ...block.withoutSeat.map((name) => ["", name]),
            ]
          : []),
      ],
      theme: "grid",
      styles: {
        font: FONT,
        fontSize: 9,
        cellPadding: 1.1,
        textColor: INK,
        lineColor: [214, 211, 209],
        lineWidth: 0.1,
        overflow: "ellipsize",
      },
      // A long label goes on a second line, so the count after it stays.
      headStyles: {
        fontStyle: "bold",
        fillColor: ACCENT,
        textColor: 255,
        overflow: "linebreak",
      },
      columnStyles: { 0: { cellWidth: 9, halign: "right" } },
      pageBreak: "avoid",
      rowPageBreak: "avoid",
      didParseCell: (data) => {
        if (
          data.section === "body" &&
          block.seats[data.row.index]?.muted === true
        ) {
          data.cell.styles.textColor = MUTED;
        }
      },
    });
    return (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable
      .finalY;
  };

  if (input.areas.length === 0) {
    doc.setFontSize(10);
    doc.setTextColor(...INK);
    doc.text(input.emptyText, MARGIN, y + 4);
  }

  for (const area of input.areas) {
    const [first] = area.tables;
    makeRoom(AREA_HEADING_HEIGHT + (first ? heightOf(first) : 0));
    doc.setFont(FONT, "bold");
    doc.setFontSize(12);
    doc.setTextColor(...INK);
    doc.text(fitted(doc, area.name, width - MARGIN * 2), MARGIN, y + 5);
    y += AREA_HEADING_HEIGHT;

    // Two blocks side by side, then the next two under the taller one.
    for (let index = 0; index < area.tables.length; index += 2) {
      const left = area.tables[index];
      const right = area.tables[index + 1];
      if (!left) {
        break;
      }
      makeRoom(Math.max(heightOf(left), right ? heightOf(right) : 0));
      const leftEnd = drawBlock(left, 0);
      const rightEnd = right ? drawBlock(right, 1) : y;
      y = Math.max(leftEnd, rightEnd) + BLOCK_GAP;
    }
    y += 2;
  }

  drawFooters(doc, input.footer);
  return doc.output("blob");
}

/**
 * Breaks a name into lines no wider than `room`, at the current font size.
 * A line ends at a space or after a hyphen, never inside a word. `fits` is
 * false when one word alone is wider than the room.
 */
function wrapName(
  doc: jsPDF,
  name: string,
  room: number,
): { lines: string[]; fits: boolean } {
  // "Anna-Maria De Luca" gives "Anna-", "Maria ", "De ", "Luca".
  const parts = name.match(/[^ -]*[ -]?/g)?.filter((part) => part !== "") ?? [];
  const lines: string[] = [];
  let line = "";
  for (const part of parts) {
    if (line !== "" && doc.getTextWidth((line + part).trimEnd()) > room) {
      lines.push(line.trimEnd());
      line = part;
    } else {
      line += part;
    }
  }
  if (line.trim() !== "") {
    lines.push(line.trimEnd());
  }
  return {
    lines,
    fits: lines.every((each) => doc.getTextWidth(each) <= room),
  };
}

/** One table of the catering sheet, or the guests without a table. */
export interface CateringPdfBlock {
  /** Such as "Table 4  ·  Hall  ·  6 guests". */
  heading: string;
  /** Such as "2 × Vegetarian  ·  1 child". Empty when there is nothing to count. */
  summary: string;
  /** One row per guest: seat, name, meal, and the marks with the notes. */
  rows: [string, string, string, string][];
}

/**
 * The catering sheet: the totals of the plan, then one block per table with
 * what the kitchen and the service need to know about each guest. A block
 * is not split over two pages unless it is longer than a page.
 */
export async function cateringPdf(input: {
  paper: PaperSize;
  header: PdfHeader;
  footer: PdfFooter;
  /** The heading of the totals. */
  totalsTitle: string;
  /** The totals: a label and a number per line. */
  totals: [string, string][];
  /** The headings of the four columns of a block. */
  columns: [string, string, string, string];
  blocks: CateringPdfBlock[];
  /** Printed in place of everything when there are no guests. */
  emptyText: string;
}): Promise<Blob> {
  const { doc, autoTable } = await newDocument(input.paper, "portrait");
  const top = drawHeader(doc, input.header);
  const margin = {
    left: MARGIN,
    right: MARGIN,
    top: MARGIN,
    bottom: FOOTER_ROOM,
  };
  const endOfLastTable = () =>
    (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  const base = {
    font: FONT,
    textColor: INK,
    lineColor: [214, 211, 209] as [number, number, number],
    lineWidth: 0.1,
    overflow: "linebreak" as const,
  };

  if (input.totals.length === 0) {
    doc.setFontSize(10);
    doc.setTextColor(...INK);
    doc.text(input.emptyText, MARGIN, top + 4);
  } else {
    autoTable(doc, {
      startY: top,
      tableWidth: 80,
      margin,
      head: [[{ content: input.totalsTitle, colSpan: 2 }]],
      body: input.totals,
      theme: "grid",
      styles: { ...base, fontSize: 10, cellPadding: 1.4 },
      headStyles: { fontStyle: "bold", fillColor: ACCENT, textColor: 255 },
      columnStyles: { 1: { halign: "right", cellWidth: 18 } },
    });

    for (const block of input.blocks) {
      autoTable(doc, {
        startY: endOfLastTable() + BLOCK_GAP,
        margin,
        head: [
          [{ content: block.heading, colSpan: 4 }],
          ...(block.summary
            ? [
                [
                  {
                    content: block.summary,
                    colSpan: 4,
                    styles: {
                      fillColor: SHADE,
                      textColor: INK,
                      fontStyle: "normal" as const,
                      fontSize: 8,
                    },
                  },
                ],
              ]
            : []),
          input.columns.map((content) => ({
            content,
            styles: {
              fillColor: [255, 255, 255] as [number, number, number],
              textColor: MUTED,
              fontStyle: "bold" as const,
              fontSize: 8,
            },
          })),
        ],
        body: block.rows,
        theme: "grid",
        styles: { ...base, fontSize: 9, cellPadding: 1.2 },
        headStyles: { fontStyle: "bold", fillColor: ACCENT, textColor: 255 },
        columnStyles: {
          0: { cellWidth: 12, halign: "right" },
          1: { cellWidth: 55 },
          2: { cellWidth: 40 },
        },
        // The heading is not repeated when a long block continues.
        showHead: "firstPage",
        pageBreak: "avoid",
        rowPageBreak: "avoid",
      });
    }
  }

  drawFooters(doc, input.footer);
  return doc.output("blob");
}

/** One place card: the name of a guest and where they sit. */
export interface PlaceCard {
  name: string;
  /** The name of the table. Empty for a guest without a table. */
  table: string;
  /**
   * The line under the name for a name of the table, such as
   * "Table 4 · Seat 2". It is asked again with a shorter name when the line
   * is too wide, so a long name is cut and the seat stays on the card.
   */
  place: (table: string) => string;
  /** The meal of the guest, printed small at the foot of the card. Empty for none. */
  meal: string;
}

/** How a text on a card shrinks to fit. Sizes are in points. */
interface CardFit {
  /** The text starts at this size. */
  start: number;
  /** The size goes down by this much at a time. */
  step: number;
  /** At this size and below, the text may take several lines. */
  wrapFrom: number;
  /** The smallest size the text is ever set in. */
  smallest: number;
  /** How many lines the text may take. */
  lines: number;
  /** How many lines the text gets when it fits in no other way. */
  lastResortLines: number;
}

/**
 * The largest size at which a text fits a card, with its lines. The text
 * stays on one line while it can. At the smaller sizes it goes on several
 * lines, broken at a space or after a hyphen.
 *
 * When nothing fits, because one word is wider than the card or the text is
 * very long, the text is set at the smallest size, broken wherever a line
 * ends, and marked where it is cut. The font of the document must be set.
 */
function fitOnCard(
  doc: jsPDF,
  text: string,
  room: number,
  fit: CardFit,
): { size: number; lines: string[] } {
  for (let size = fit.start; size >= fit.smallest; size -= fit.step) {
    doc.setFontSize(size);
    const wrapped = wrapName(doc, text, room);
    if (
      wrapped.fits &&
      (wrapped.lines.length === 1 ||
        (size <= fit.wrapFrom && wrapped.lines.length <= fit.lines))
    ) {
      return { size, lines: wrapped.lines };
    }
  }
  doc.setFontSize(fit.smallest);
  const all = doc.splitTextToSize(text, room) as string[];
  const lines = all.slice(0, fit.lastResortLines);
  if (all.length > lines.length) {
    lines[lines.length - 1] = `${lines.at(-1) ?? ""}…`;
  }
  return { size: fit.smallest, lines };
}

/** The length of one point in millimeters. */
const MM_PER_POINT = 0.3528;

const CARD_COLUMNS = 2;
const CARD_ROWS = 5;
const CARD_MARGIN = 10;
/** A name starts at 20 points, and may take three lines from 12 points down. */
const CARD_NAME_FIT: CardFit = {
  start: 20,
  step: 1,
  wrapFrom: 12,
  smallest: 8,
  lines: 3,
  lastResortLines: 8,
};
/** How many lines the meal gets at the foot of a card. */
const CARD_MEAL_LINES = 2;

/**
 * Place cards, ten to a page, with dashed lines to cut along. Each card
 * holds the name of a guest and, under it, their table and seat. A meal is
 * printed small at the foot of the card, where the service reads it.
 *
 * A name that is too wide for the card is set smaller, and on up to three
 * lines when it is still too wide.
 */
export async function placeCardsPdf(input: {
  paper: PaperSize;
  cards: PlaceCard[];
  /** Printed in place of the cards when there are no guests. */
  emptyText: string;
}): Promise<Blob> {
  const { doc } = await newDocument(input.paper, "portrait");
  const { width, height } = pageSize(doc);
  const card = {
    width: (width - CARD_MARGIN * 2) / CARD_COLUMNS,
    height: (height - CARD_MARGIN * 2) / CARD_ROWS,
  };
  const perPage = CARD_COLUMNS * CARD_ROWS;

  if (input.cards.length === 0) {
    doc.setFontSize(10);
    doc.setTextColor(...INK);
    doc.text(input.emptyText, MARGIN, MARGIN + 5);
  }

  input.cards.forEach((entry, index) => {
    if (index > 0 && index % perPage === 0) {
      doc.addPage();
    }
    const slot = index % perPage;
    const left = CARD_MARGIN + (slot % CARD_COLUMNS) * card.width;
    const top = CARD_MARGIN + Math.floor(slot / CARD_COLUMNS) * card.height;
    const center = left + card.width / 2;

    doc.setDrawColor(190, 185, 180);
    doc.setLineWidth(0.2);
    doc.setLineDashPattern([1.5, 1.5], 0);
    doc.rect(left, top, card.width, card.height);
    doc.setLineDashPattern([], 0);

    const room = card.width - 14;
    doc.setFont(FONT, "bold");
    const { size, lines } = fitOnCard(doc, entry.name, room, CARD_NAME_FIT);
    doc.setFontSize(size);
    // Points to millimeters, with the line spacing.
    const lineHeight = size * MM_PER_POINT * 1.15;
    const blockHeight = (lines.length - 1) * lineHeight;
    const nameTop =
      top + card.height / 2 - blockHeight / 2 - (entry.table ? 2 : -2);
    doc.setTextColor(...INK);
    doc.text(lines, center, nameTop, {
      align: "center",
      lineHeightFactor: 1.15,
    });

    if (entry.table) {
      doc.setFont(FONT, "normal");
      doc.setFontSize(10);
      doc.setTextColor(...MUTED);
      doc.text(
        fittedAround(doc, entry.table, entry.place, room),
        center,
        nameTop + blockHeight + 8,
        {
          align: "center",
        },
      );
    }

    if (entry.meal) {
      doc.setFont(FONT, "normal");
      doc.setFontSize(8);
      doc.setTextColor(...MUTED);
      // Two lines at most. A longer meal is marked where it is cut.
      const all = doc.splitTextToSize(entry.meal, room) as string[];
      const meal = all.slice(0, CARD_MEAL_LINES);
      if (all.length > meal.length) {
        meal[meal.length - 1] = `${meal.at(-1) ?? ""}…`;
      }
      const mealLineHeight = 8 * MM_PER_POINT * 1.15;
      doc.text(
        meal,
        center,
        top + card.height - 5 - (meal.length - 1) * mealLineHeight,
        { align: "center", lineHeightFactor: 1.15 },
      );
    }
  });

  return doc.output("blob");
}

/** Two table cards to a page, one above the other. */
const TABLE_CARDS_PER_PAGE = 2;
/** White space beside the name on a table card, in millimeters. */
const TABLE_CARD_SIDE = 20;
/** A table name starts at 80 points, and may take two lines from 44 points down. */
const TABLE_CARD_FIT: CardFit = {
  start: 80,
  step: 2,
  wrapFrom: 44,
  smallest: 18,
  lines: 2,
  lastResortLines: 3,
};
/** How tall a capital letter of Noto Sans is, as a part of the font size. */
const CAP_HEIGHT = 0.714;

/**
 * Table cards, two to a page. A card is cut out along the dashed line and
 * folded in half along the marks at its edges, so it stands on the table
 * like a tent. The name of the table is printed on both halves, and upside
 * down on the upper one, so it reads from both sides of the table.
 *
 * A name that is too wide for the card is set smaller, and on two lines
 * when it is still too wide.
 */
export async function tableCardsPdf(input: {
  paper: PaperSize;
  /** The name of each table, in the order of the cards. */
  labels: string[];
  /** Printed in place of the cards when there are no tables. */
  emptyText: string;
}): Promise<Blob> {
  const { doc } = await newDocument(input.paper, "portrait");
  const { width, height } = pageSize(doc);
  const cardHeight = height / TABLE_CARDS_PER_PAGE;
  /** One half of a folded card. */
  const faceHeight = cardHeight / 2;
  const center = width / 2;

  if (input.labels.length === 0) {
    doc.setFontSize(10);
    doc.setTextColor(...INK);
    doc.text(input.emptyText, MARGIN, MARGIN + 5);
  }

  input.labels.forEach((label, index) => {
    const slot = index % TABLE_CARDS_PER_PAGE;
    if (index > 0 && slot === 0) {
      doc.addPage();
    }
    const top = slot * cardHeight;

    doc.setDrawColor(190, 185, 180);
    doc.setLineWidth(0.2);
    if (slot === 0) {
      // The line to cut along, between the two cards of the page.
      doc.setLineDashPattern([1.5, 1.5], 0);
      doc.line(0, cardHeight, width, cardHeight);
      doc.setLineDashPattern([], 0);
    }
    // The fold, marked at both edges so no line crosses the card.
    const fold = top + faceHeight;
    doc.line(0, fold, 8, fold);
    doc.line(width - 8, fold, width, fold);

    doc.setFont(FONT, "bold");
    const { size, lines } = fitOnCard(
      doc,
      label,
      width - TABLE_CARD_SIDE * 2,
      TABLE_CARD_FIT,
    );
    doc.setFontSize(size);
    doc.setTextColor(...INK);
    const lineHeight = size * MM_PER_POINT * 1.15;
    // Where the first line stands for the name to be in the middle of a
    // half, counted from the middle of that half.
    const first =
      (size * MM_PER_POINT * CAP_HEIGHT - (lines.length - 1) * lineHeight) / 2;

    lines.forEach((line, row) => {
      const offset = first + row * lineHeight;
      // The lower half, read from the front of the standing card.
      doc.text(line, center, fold + faceHeight / 2 + offset, {
        align: "center",
      });
      // The upper half, turned around the middle of that half. A turned
      // text starts at its right end, so it is placed without an alignment.
      doc.text(
        line,
        center + doc.getTextWidth(line) / 2,
        top + faceHeight / 2 - offset,
        { angle: 180 },
      );
    });
  });

  return doc.output("blob");
}

/** One table of the seating chart. */
export interface ChartPdfBlock {
  /** The name of the table. */
  heading: string;
  /** The names of its guests. */
  names: string[];
}

/** The sizes of the names on the seating chart, in points, for an A4 page. */
const CHART_LARGEST_SIZE = 24;
const CHART_SMALLEST_SIZE = 6;
/** The size a chart is set in when it takes several pages. */
const CHART_PAGES_SIZE = 8;
/** How much larger than a name the name of a table is. */
const CHART_HEADING_RATIO = 1.3;
const CHART_LINE_HEIGHT = 1.3;
/**
 * The line under the name of a table, as parts of a line of names: how far
 * under the name it is drawn, and the room it takes before the first guest.
 * The line stays clear of the letters that reach under their line, such as
 * the g and the p of "Tavolo degli sposi".
 */
const CHART_RULE_DROP = 0.2;
const CHART_RULE_ROOM = 0.55;
const CHART_MOST_COLUMNS = 12;
/** How many lines a long name and a long name of a table may take. */
const CHART_NAME_LINES = 3;
const CHART_HEADING_LINES = 2;
/**
 * A text of the chart may take several lines only when it is this much
 * wider than the usual one of its kind. Without the limit the largest text
 * would win by breaking every name in two.
 */
const CHART_LONG_TEXT = 1.8;

/** One table of the chart with its texts broken into lines. */
interface ChartBlock {
  heading: string[];
  /** The lines of each name. */
  names: string[][];
}

/** How the tables of the chart are set on the page. Lengths in millimeters. */
interface ChartGrid {
  /** The size of the names, in points. */
  size: number;
  columns: number;
  /** Where the first column starts. */
  left: number;
  columnWidth: number;
  gutter: number;
  /** The height of a line of names and of the name of a table. */
  line: number;
  headingLine: number;
  /** The space between two rows of tables. */
  rowGap: number;
}

/**
 * The seating chart that hangs at the entrance: the name of the plan, then
 * every table with the names of its guests, in columns.
 *
 * The chart takes one page. The names are as large as the page allows, and
 * the number of columns follows from that size. A name that is much longer
 * than the others goes on up to three lines, so one long name does not make
 * the whole chart small. A name of usual length is never broken. Only a plan that does not fit at the smallest readable
 * size continues on more pages.
 */
export async function seatingChartPdf(input: {
  paper: PaperSize;
  /** The name of the plan, at the top of the page. */
  title: string;
  /** The line under the name, such as the date. Empty for none. */
  subtitle: string;
  blocks: ChartPdfBlock[];
  /** Printed in place of the tables when no guest has a table. */
  emptyText: string;
}): Promise<Blob> {
  const { doc } = await newDocument(input.paper, "landscape");
  const { width, height } = pageSize(doc);
  // A larger page gets larger text. An A4 page is 297 millimeters wide.
  const scale = width / 297;
  const center = width / 2;

  doc.setFont(FONT, "bold");
  doc.setFontSize(26 * scale);
  doc.setTextColor(...INK);
  doc.text(
    fitted(doc, input.title, width - MARGIN * 2),
    center,
    MARGIN + 9 * scale,
    { align: "center" },
  );
  let top = MARGIN + 15 * scale;
  if (input.subtitle !== "") {
    doc.setFont(FONT, "normal");
    doc.setFontSize(11 * scale);
    doc.setTextColor(...MUTED);
    doc.text(
      fitted(doc, input.subtitle, width - MARGIN * 2),
      center,
      MARGIN + 16 * scale,
      { align: "center" },
    );
    top = MARGIN + 22 * scale;
  }

  if (input.blocks.length === 0) {
    doc.setFont(FONT, "normal");
    doc.setFontSize(10 * scale);
    doc.setTextColor(...INK);
    doc.text(input.emptyText, center, top + 8 * scale, { align: "center" });
    return doc.output("blob");
  }

  const room = { width: width - MARGIN * 2, height: height - MARGIN - top };

  // The width of a text at a size of one point. Each text is measured once.
  const measured = {
    normal: new Map<string, number>(),
    bold: new Map<string, number>(),
  };
  const unitsOf = (text: string, style: "normal" | "bold"): number => {
    const known = measured[style].get(text);
    if (known !== undefined) {
      return known;
    }
    doc.setFont(FONT, style);
    const units = doc.getStringUnitWidth(text);
    measured[style].set(text, units);
    return units;
  };
  const widestName = Math.max(
    0,
    ...input.blocks.flatMap((block) =>
      block.names.map((name) => unitsOf(name, "normal")),
    ),
  );
  const widestHeading = Math.max(
    ...input.blocks.map((block) => unitsOf(block.heading, "bold")),
  );
  /** The width in the middle of a list of widths. */
  const usual = (widths: number[]) =>
    [...widths].sort((a, b) => a - b)[Math.floor(widths.length / 2)] ?? 0;
  const usualName = usual(
    input.blocks.flatMap((block) =>
      block.names.map((name) => unitsOf(name, "normal")),
    ),
  );
  const usualHeading = usual(
    input.blocks.map((block) => unitsOf(block.heading, "bold")),
  );

  const grid = (size: number, columns: number): ChartGrid => {
    const gutter = size * MM_PER_POINT * 2.5;
    // A column is no wider than its widest text needs with some air, so
    // the tables of a small plan stand together in the middle of the page.
    const columnWidth = Math.min(
      (room.width - (columns - 1) * gutter) / columns,
      Math.max(widestName, widestHeading * CHART_HEADING_RATIO) *
        size *
        MM_PER_POINT *
        1.25,
    );
    return {
      size,
      columns,
      left:
        MARGIN +
        (room.width - columns * columnWidth - (columns - 1) * gutter) / 2,
      columnWidth,
      gutter,
      line: size * MM_PER_POINT * CHART_LINE_HEIGHT,
      headingLine:
        size * CHART_HEADING_RATIO * MM_PER_POINT * CHART_LINE_HEIGHT,
      rowGap: size * MM_PER_POINT * 1.6,
    };
  };

  /**
   * The lines of a text in a column that holds `width` at a size of one
   * point. A line ends at a space or after a hyphen. `null` when a word
   * alone is wider than the column, or the text needs more than `most`
   * lines.
   */
  const broken = (
    text: string,
    style: "normal" | "bold",
    width: number,
    most: number,
  ): string[] | null => {
    if (unitsOf(text, style) <= width) {
      return [text];
    }
    // A text of usual length stays on one line: the column is too narrow.
    const long =
      unitsOf(text, style) >
      (style === "bold" ? usualHeading : usualName) * CHART_LONG_TEXT;
    if (!long) {
      return null;
    }
    const parts =
      text.match(/[^ -]*[ -]?/g)?.filter((part) => part !== "") ?? [];
    const lines: string[] = [];
    let line = "";
    for (const part of parts) {
      if (line !== "" && unitsOf((line + part).trimEnd(), style) > width) {
        lines.push(line.trimEnd());
        line = part;
      } else {
        line += part;
      }
    }
    if (line.trim() !== "") {
      lines.push(line.trimEnd());
    }
    return lines.length <= most &&
      lines.every((each) => unitsOf(each, style) <= width)
      ? lines
      : null;
  };
  /** The tables with their texts broken for a grid, or `null` when one does not fit. */
  const setIn = (at: ChartGrid): ChartBlock[] | null => {
    const width = at.columnWidth / (at.size * MM_PER_POINT);
    const blocks: ChartBlock[] = [];
    for (const block of input.blocks) {
      const heading = broken(
        block.heading,
        "bold",
        width / CHART_HEADING_RATIO,
        CHART_HEADING_LINES,
      );
      if (!heading) {
        return null;
      }
      const names: string[][] = [];
      for (const name of block.names) {
        const lines = broken(name, "normal", width, CHART_NAME_LINES);
        if (!lines) {
          return null;
        }
        names.push(lines);
      }
      blocks.push({ heading, names });
    }
    return blocks;
  };

  const blockHeight = (at: ChartGrid, block: ChartBlock) =>
    block.heading.length * at.headingLine +
    at.line * CHART_RULE_ROOM +
    block.names.reduce((lines, name) => lines + name.length, 0) * at.line;
  /** The blocks in rows of as many as there are columns. */
  const rowsOf = (blocks: ChartBlock[], at: ChartGrid) => {
    const rows: ChartBlock[][] = [];
    for (let index = 0; index < blocks.length; index += at.columns) {
      rows.push(blocks.slice(index, index + at.columns));
    }
    return rows;
  };
  const rowHeight = (at: ChartGrid, row: ChartBlock[]) =>
    Math.max(...row.map((block) => blockHeight(at, block)));
  const totalHeight = (at: ChartGrid, blocks: ChartBlock[]) => {
    const rows = rowsOf(blocks, at);
    return (
      rows.reduce((total, row) => total + rowHeight(at, row), 0) +
      (rows.length - 1) * at.rowGap
    );
  };

  /** Draws one row of tables with its top at `y`. */
  const drawRow = (at: ChartGrid, row: ChartBlock[], y: number) => {
    // A row that is not full stands in the middle of the page.
    const left =
      at.left + ((at.columns - row.length) * (at.columnWidth + at.gutter)) / 2;
    row.forEach((block, column) => {
      const middle =
        left + column * (at.columnWidth + at.gutter) + at.columnWidth / 2;
      doc.setFont(FONT, "bold");
      doc.setFontSize(at.size * CHART_HEADING_RATIO);
      doc.setTextColor(...ACCENT);
      block.heading.forEach((line, index) => {
        doc.text(line, middle, y + (index + 0.78) * at.headingLine, {
          align: "center",
        });
      });
      const headingEnd = y + block.heading.length * at.headingLine;
      const rule = Math.min(at.columnWidth, at.size * MM_PER_POINT * 6) / 2;
      doc.setDrawColor(...ACCENT);
      doc.setLineWidth(at.size * MM_PER_POINT * 0.06);
      doc.line(
        middle - rule,
        headingEnd + at.line * CHART_RULE_DROP,
        middle + rule,
        headingEnd + at.line * CHART_RULE_DROP,
      );
      doc.setFont(FONT, "normal");
      doc.setFontSize(at.size);
      doc.setTextColor(...INK);
      block.names.flat().forEach((line, index) => {
        doc.text(
          line,
          middle,
          headingEnd + at.line * CHART_RULE_ROOM + (index + 0.78) * at.line,
          { align: "center" },
        );
      });
    });
  };

  // The largest size at which everything fits on the page. Of the numbers
  // of columns that fit at that size, the one whose rows and columns are
  // closest to the shape of the page.
  let chosen: { at: ChartGrid; blocks: ChartBlock[] } | null = null;
  for (
    let size = CHART_LARGEST_SIZE * scale;
    size >= CHART_SMALLEST_SIZE && chosen === null;
    size -= 0.5
  ) {
    let closest = Infinity;
    for (let columns = 1; columns <= CHART_MOST_COLUMNS; columns += 1) {
      const at = grid(size, columns);
      const blocks = setIn(at);
      if (!blocks || totalHeight(at, blocks) > room.height) {
        continue;
      }
      const rows = Math.ceil(blocks.length / columns);
      const distance = Math.abs(
        Math.log(columns / rows / (room.width / room.height)),
      );
      if (distance < closest) {
        closest = distance;
        chosen = { at, blocks };
      }
    }
  }

  if (chosen) {
    const { at, blocks } = chosen;
    // What is left of the page is shared above and below the tables.
    let y = top + (room.height - totalHeight(at, blocks)) / 2;
    for (const row of rowsOf(blocks, at)) {
      drawRow(at, row, y);
      y += rowHeight(at, row) + at.rowGap;
    }
    return doc.output("blob");
  }

  // The plan is too large for one page: it continues on as many as it
  // needs, with as many columns as the widest name allows. Every text
  // takes one line here, and is cut when even that is too wide.
  let at = grid(CHART_PAGES_SIZE, 1);
  for (let columns = 2; columns <= CHART_MOST_COLUMNS; columns += 1) {
    const narrower = grid(CHART_PAGES_SIZE, columns);
    if (
      Math.max(widestName, widestHeading * CHART_HEADING_RATIO) *
        narrower.size *
        MM_PER_POINT >
      narrower.columnWidth
    ) {
      break;
    }
    at = narrower;
  }
  const oneLine = (text: string, style: "normal" | "bold", size: number) => {
    doc.setFont(FONT, style);
    doc.setFontSize(size);
    return fitted(doc, text, at.columnWidth);
  };
  // A table with more guests than a page holds goes on in a second block.
  // The first page holds the fewest, under the name of the plan.
  const namesPerBlock = Math.max(
    1,
    Math.floor(
      (room.height - at.headingLine - at.line * CHART_RULE_ROOM) / at.line,
    ),
  );
  const blocks = input.blocks.flatMap((block) => {
    const heading = [
      oneLine(block.heading, "bold", at.size * CHART_HEADING_RATIO),
    ];
    const parts: ChartBlock[] = [];
    for (let from = 0; from < block.names.length; from += namesPerBlock) {
      parts.push({
        heading,
        names: block.names
          .slice(from, from + namesPerBlock)
          .map((name) => [oneLine(name, "normal", at.size)]),
      });
    }
    return parts;
  });
  let y = top;
  for (const row of rowsOf(blocks, at)) {
    if (y + rowHeight(at, row) > height - MARGIN && y > MARGIN) {
      doc.addPage();
      y = MARGIN;
    }
    drawRow(at, row, y);
    y += rowHeight(at, row) + at.rowGap;
  }
  return doc.output("blob");
}
