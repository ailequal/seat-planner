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

let fonts: Promise<{ regular: string; bold: string }> | null = null;

/** Reads a font file and returns it in base64, the form jsPDF takes. */
async function fontAsBase64(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`The font ${url} did not load.`);
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  let binary = "";
  // In pieces, because a call takes a limited number of arguments.
  for (let start = 0; start < bytes.length; start += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  }
  return btoa(binary);
}

function loadFonts(): Promise<{ regular: string; bold: string }> {
  fonts ??= Promise.all([
    fontAsBase64(regularFontUrl),
    fontAsBase64(boldFontUrl),
  ]).then(
    ([regular, bold]) => ({ regular, bold }),
    (error: unknown) => {
      // Forget the failure, so the next export tries again.
      fonts = null;
      throw error;
    },
  );
  return fonts;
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
  doc.addFileToVFS("NotoSans-Regular.ttf", font.regular);
  doc.addFont("NotoSans-Regular.ttf", FONT, "normal");
  doc.addFileToVFS("NotoSans-Bold.ttf", font.bold);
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

/**
 * The layout on one page: the header, the drawing as large as the page
 * allows, and under it the legend of the areas and the totals.
 */
export async function layoutPdf(input: {
  /** The drawing of the venue. */
  canvas: HTMLCanvasElement;
  paper: PaperSize;
  orientation: "portrait" | "landscape";
  header: PdfHeader;
  footer: PdfFooter;
  legend: LegendItem[];
  totals: string;
}): Promise<Blob> {
  const { doc } = await newDocument(input.paper, input.orientation);
  const { width, height } = pageSize(doc);
  const top = drawHeader(doc, input.header);
  const legendY = height - FOOTER_ROOM - 2;

  // The drawing keeps its proportions and is centered in the room it has.
  const room = { width: width - MARGIN * 2, height: legendY - 8 - top };
  const ratio = input.canvas.width / input.canvas.height;
  const imageWidth = Math.min(room.width, room.height * ratio);
  const imageHeight = imageWidth / ratio;
  doc.addImage(
    input.canvas,
    "PNG",
    MARGIN + (room.width - imageWidth) / 2,
    top + (room.height - imageHeight) / 2,
    imageWidth,
    imageHeight,
    undefined,
    "FAST",
  );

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
  /** Such as "Table 4 · Seat 2". Empty for a guest without a table. */
  place: string;
  /** The meal of the guest, printed small at the foot of the card. Empty for none. */
  meal: string;
}

const CARD_COLUMNS = 2;
const CARD_ROWS = 5;
const CARD_MARGIN = 10;
/** The name starts at this size, in points, and shrinks to fit the card. */
const CARD_NAME_SIZE = 20;
/** Below this size a name may take several lines. */
const CARD_NAME_MIN_SIZE = 12;
/** The smallest size a name is ever set in. */
const CARD_NAME_SMALLEST_SIZE = 8;
const CARD_NAME_LINES = 3;
/** How many lines the meal gets at the foot of a card. */
const CARD_MEAL_LINES = 2;
/** How many lines a name gets when it fits in no other way. */
const CARD_LAST_RESORT_LINES = 8;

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

    // The largest size at which the name fits on one line. A long name
    // goes on up to three lines at the smaller sizes.
    const room = card.width - 14;
    doc.setFont(FONT, "bold");
    let size = CARD_NAME_SIZE;
    let lines: string[] = [];
    for (; size >= CARD_NAME_SMALLEST_SIZE; size -= 1) {
      doc.setFontSize(size);
      const wrapped = wrapName(doc, entry.name, room);
      lines = wrapped.lines;
      if (
        wrapped.fits &&
        (lines.length === 1 ||
          (size <= CARD_NAME_MIN_SIZE && lines.length <= CARD_NAME_LINES))
      ) {
        break;
      }
    }
    if (size < CARD_NAME_SMALLEST_SIZE) {
      // Nothing fits: one word is wider than the card, or the name is very
      // long. At the smallest size it is broken wherever the line ends, on
      // as many lines as the card holds, and marked when it is cut.
      size = CARD_NAME_SMALLEST_SIZE;
      doc.setFontSize(size);
      const all = doc.splitTextToSize(entry.name, room) as string[];
      lines = all.slice(0, CARD_LAST_RESORT_LINES);
      if (all.length > lines.length) {
        lines[lines.length - 1] = `${lines.at(-1) ?? ""}…`;
      }
    }
    // Points to millimeters, with the line spacing.
    const lineHeight = size * 0.3528 * 1.15;
    const blockHeight = (lines.length - 1) * lineHeight;
    const nameTop =
      top + card.height / 2 - blockHeight / 2 - (entry.place ? 2 : -2);
    doc.setTextColor(...INK);
    doc.text(lines, center, nameTop, {
      align: "center",
      lineHeightFactor: 1.15,
    });

    if (entry.place) {
      doc.setFont(FONT, "normal");
      doc.setFontSize(10);
      doc.setTextColor(...MUTED);
      doc.text(
        fitted(doc, entry.place, room),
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
      const mealLineHeight = 8 * 0.3528 * 1.15;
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
