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
  doc.text(header.subtitle, MARGIN, MARGIN + 10.5);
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
    doc.text(footer.text, MARGIN, height - 7);
    doc.text(footer.page(page, pages), width - MARGIN, height - 7, {
      align: "right",
    });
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
      headStyles: { fontStyle: "bold", fillColor: ACCENT, textColor: 255 },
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
    doc.text(area.name, MARGIN, y + 5);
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
