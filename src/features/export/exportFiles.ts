/**
 * Builds each exported file from the project and the translated texts.
 *
 * The content comes from `src/domain/planExport.ts`. This module adds the
 * words of the current language and hands the result to the PDF builders.
 */
import type { TFunction } from "i18next";

import { fullName, guestDetails } from "@/domain/guests.ts";
import {
  type CateringGuest,
  cateringSheet,
  guestListRows,
  layoutOrientation,
  placeCards,
  seatingChart,
  seatingCsv,
  tableCards,
  tablesByArea,
} from "@/domain/planExport.ts";
import type { Area, Project } from "@/domain/project.ts";
import { seatingSummary, type TableOccupancy } from "@/domain/seating.ts";
import type { PaperSize } from "@/domain/units.ts";
import type { Bounds } from "@/domain/venueGeometry.ts";
import { COLOR } from "@/features/venue/venueColors.ts";

import { breakTextIn, breakTextLikeCanvas } from "./konvaText.ts";
import { layoutSvg, layoutSvgSize } from "./layoutSvg.ts";
import {
  cateringPdf,
  type CateringPdfBlock,
  guestListPdf,
  layoutPdf,
  type LegendItem,
  loadPdfFontIntoPage,
  PDF_FONT,
  type PdfDrawing,
  type PdfFooter,
  type PdfHeader,
  placeCardsPdf,
  seatingChartPdf,
  tableCardsPdf,
  tableListPdf,
} from "./pdf.ts";

/** The words and the language the files are written in. */
export interface ExportContext {
  t: TFunction<"export">;
  /** The names of the kinds of area, for the legend. */
  areaKinds: Record<"indoor" | "outdoor" | "covered", string>;
  /** The label of an area on the drawing, with its kind and its size. */
  areaLabel: (area: Area) => string;
  /** How full a table is, as the drawing says it, such as "3/8". */
  occupancyLabel: (seated: number, capacity: number) => string;
  /** Such as "en" or "it". Decides how names are sorted. */
  language: string;
  /** Such as "en-GB". Decides how dates are written. */
  locale: string;
}

/** The lists are for reading, so they print on the small size of each family. */
function listPaper(paper: PaperSize): PaperSize {
  return paper === "a3" ? "a4" : paper === "tabloid" ? "letter" : paper;
}

function longDate(date: Date, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(date);
}

/**
 * What a list of guests prints when it has nobody to list: the project has
 * no guests, or every guest said no to the invitation.
 */
function noGuestsText(project: Project, t: ExportContext["t"]): string {
  return project.guests.length > 0 ? t("pdf.nobodyComing") : t("pdf.noGuests");
}

/** The date of the event as it is printed, or `null` when it is not set. */
function eventDateText(project: Project, locale: string): string | null {
  return project.eventDate
    ? // A date without a time is read in local time, so the day stays the same.
      longDate(new Date(`${project.eventDate}T00:00:00`), locale)
    : null;
}

function frame(
  project: Project,
  documentTitle: string,
  { t, locale }: ExportContext,
): { header: PdfHeader; footer: PdfFooter } {
  const eventDate = eventDateText(project, locale);
  return {
    header: {
      title: project.name,
      subtitle: [
        documentTitle,
        eventDate,
        t("pdf.exportedOn", { date: longDate(new Date(), locale) }),
      ]
        .filter((part) => part !== null)
        .join("  ·  "),
    },
    footer: {
      text: `${project.name}  ·  ${documentTitle}`,
      page: (page, pages) => t("pdf.page", { page, pages }),
    },
  };
}

/** The layout as a PNG image, from the drawing at print resolution. */
export function layoutImage(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error("The browser did not produce the image."));
      }
    }, "image/png");
  });
}

/**
 * The layout as an SVG file: a drawing that stays sharp at any size and
 * that a drawing program can open and change.
 */
export function layoutDrawing(
  project: Project,
  occupancy: Map<string, TableOccupancy>,
  bounds: Bounds,
  context: ExportContext,
): Blob {
  const svg = layoutSvg({
    project,
    occupancy,
    bounds,
    title: `${project.name}  ·  ${context.t("pdf.layoutTitle")}`,
    areaLabel: context.areaLabel,
    occupancyLabel: context.occupancyLabel,
    breakText: breakTextLikeCanvas,
  });
  return new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
}

/**
 * The drawing of the layout for the PDF: the same SVG file as the download,
 * set in the font of the PDF files. `null` when it cannot be made, and the
 * PDF then holds the picture.
 */
async function pdfDrawing(
  project: Project,
  occupancy: Map<string, TableOccupancy>,
  bounds: Bounds,
  context: ExportContext,
): Promise<PdfDrawing | null> {
  try {
    // The lines of a text are broken by the browser, which must know the
    // font before it measures with it.
    await loadPdfFontIntoPage();
    const { width, height } = layoutSvgSize(bounds);
    return {
      svg: layoutSvg({
        project,
        occupancy,
        bounds,
        title: context.t("pdf.layoutTitle"),
        areaLabel: context.areaLabel,
        occupancyLabel: context.occupancyLabel,
        breakText: breakTextIn(PDF_FONT),
        fontFamily: PDF_FONT,
      }),
      width,
      height,
    };
  } catch (error) {
    console.error(error);
    return null;
  }
}

/**
 * The layout as a one-page PDF on the chosen paper. `picture` draws the
 * layout as a picture, for a plan whose texts the PDF cannot print.
 */
export async function layoutDocument(
  project: Project,
  occupancy: Map<string, TableOccupancy>,
  picture: () => HTMLCanvasElement,
  bounds: Bounds,
  paper: PaperSize,
  context: ExportContext,
): Promise<Blob> {
  const summary = seatingSummary(project);
  const kinds = (["indoor", "outdoor", "covered"] as const).filter((kind) =>
    project.areas.some((area) => area.kind === kind),
  );
  const legend: LegendItem[] = kinds.map((kind) => ({
    label: context.areaKinds[kind],
    ...COLOR.area[kind],
  }));
  return layoutPdf({
    drawing: await pdfDrawing(project, occupancy, bounds, context),
    picture,
    paper,
    orientation: layoutOrientation(bounds),
    ...frame(project, context.t("pdf.layoutTitle"), context),
    legend,
    totals: context.t("pdf.totals", {
      guests: summary.guests,
      seated: summary.seated,
      tables: summary.total.tables,
      seats: summary.total.seats,
    }),
  });
}

/** The guest list as a PDF. */
export function guestListDocument(
  project: Project,
  paper: PaperSize,
  context: ExportContext,
): Promise<Blob> {
  const { t } = context;
  return guestListPdf({
    paper: listPaper(paper),
    ...frame(project, t("pdf.guestsTitle"), context),
    columns: [
      t("pdf.lastName"),
      t("pdf.firstName"),
      t("pdf.area"),
      t("pdf.table"),
      t("pdf.seat"),
    ],
    rows: guestListRows(project, context.language).map((row) => ({
      cells: [
        row.guest.lastName,
        row.guest.firstName,
        row.area?.name ?? "",
        row.table?.label ?? t("pdf.unseated"),
        row.seatNumber === null ? "" : String(row.seatNumber),
      ],
      muted: row.table === null,
    })),
    emptyText: noGuestsText(project, t),
  });
}

/** The tables, grouped by area, as a PDF. */
export function tableListDocument(
  project: Project,
  paper: PaperSize,
  context: ExportContext,
): Promise<Blob> {
  const { t } = context;
  return tableListPdf({
    paper: listPaper(paper),
    ...frame(project, t("pdf.tablesTitle"), context),
    areas: tablesByArea(project).map((block) => ({
      name: block.area?.name ?? t("pdf.noArea"),
      tables: block.tables.map(({ table, seats, withoutSeat }) => ({
        heading: t("pdf.tableHeading", {
          label: table.label,
          seated:
            seats.filter((guest) => guest !== null).length + withoutSeat.length,
          capacity: table.capacity,
        }),
        seats: seats.map((guest, index) => ({
          number: String(index + 1),
          name: guest ? fullName(guest) : t("pdf.free"),
          muted: guest === null,
        })),
        withoutSeat: withoutSeat.map(fullName),
      })),
    })),
    withoutSeatLabel: t("pdf.withoutSeat"),
    emptyText: t("pdf.noTables"),
  });
}

/**
 * The catering sheet as a PDF: the totals, then each table with the meal,
 * the marks and the notes of its guests.
 */
export function cateringDocument(
  project: Project,
  paper: PaperSize,
  context: ExportContext,
): Promise<Blob> {
  const { t } = context;
  const sheet = cateringSheet(project, context.language);

  const row = (place: CateringGuest): CateringPdfBlock["rows"][number] => {
    const details = guestDetails(place.guest);
    return [
      place.seatNumber === null ? "" : String(place.seatNumber),
      fullName(place.guest),
      place.meal,
      [
        details.child ? t("pdf.child") : "",
        details.reducedMobility ? t("pdf.reducedMobility") : "",
        details.notes,
      ]
        .filter((part) => part !== "")
        .join("  ·  "),
    ];
  };
  /** Such as "2 × Vegetarian  ·  1 child". */
  const summary = (counts: {
    meals: { meal: string; count: number }[];
    children: number;
    reducedMobility: number;
  }) =>
    [
      ...counts.meals.map((entry) => t("pdf.mealCount", entry)),
      counts.children > 0
        ? t("pdf.childCount", { count: counts.children })
        : "",
      counts.reducedMobility > 0
        ? t("pdf.reducedMobilityCount", { count: counts.reducedMobility })
        : "",
    ]
      .filter((part) => part !== "")
      .join("  ·  ");

  const blocks: CateringPdfBlock[] = sheet.tables.map((entry) => ({
    heading: [
      entry.table.label,
      entry.area?.name ?? null,
      t("pdf.guestCount", { count: entry.guests.length }),
    ]
      .filter((part) => part !== null)
      .join("  ·  "),
    summary: summary(entry),
    rows: entry.guests.map(row),
  }));
  if (sheet.unseated.length > 0) {
    blocks.push({
      heading: [
        t("pdf.unseated"),
        t("pdf.guestCount", { count: sheet.unseated.length }),
      ].join("  ·  "),
      summary: "",
      rows: sheet.unseated.map(row),
    });
  }

  return cateringPdf({
    paper: listPaper(paper),
    ...frame(project, t("pdf.cateringTitle"), context),
    totalsTitle: t("pdf.totalsTitle"),
    totals:
      sheet.guests === 0
        ? []
        : [
            [t("pdf.guests"), String(sheet.guests)],
            ...sheet.meals.map((entry): [string, string] => [
              entry.meal,
              String(entry.count),
            ]),
            [t("pdf.withoutMeal"), String(sheet.withoutMeal)],
            [t("pdf.children"), String(sheet.children)],
            [t("pdf.reducedMobility"), String(sheet.reducedMobility)],
          ],
    columns: [t("pdf.seat"), t("pdf.guest"), t("pdf.meal"), t("pdf.notes")],
    blocks,
    emptyText: noGuestsText(project, t),
  });
}

/**
 * A place card for each guest, in the order of the tables, as a PDF. With
 * `withMeal`, the meal of a guest is printed at the foot of their card.
 */
export function placeCardsDocument(
  project: Project,
  paper: PaperSize,
  context: ExportContext,
  withMeal = true,
): Promise<Blob> {
  const { t } = context;
  return placeCardsPdf({
    paper: listPaper(paper),
    cards: placeCards(project).map((card) => ({
      name: fullName(card.guest),
      place: card.table
        ? card.seatNumber === null
          ? card.table.label
          : t("pdf.cardPlace", {
              table: card.table.label,
              seat: card.seatNumber,
            })
        : "",
      meal: withMeal ? guestDetails(card.guest).meal : "",
    })),
    emptyText: noGuestsText(project, t),
  });
}

/**
 * A card for each table with its name, as a PDF. A card folds in half and
 * stands on the table.
 */
export function tableCardsDocument(
  project: Project,
  paper: PaperSize,
  context: ExportContext,
): Promise<Blob> {
  return tableCardsPdf({
    paper: listPaper(paper),
    labels: tableCards(project).map((table) => table.label),
    // A table without a name gets no card, so a venue can have tables and
    // no card.
    emptyText:
      project.tables.length > 0
        ? context.t("pdf.noNamedTables")
        : context.t("pdf.noTables"),
  });
}

/**
 * The seating chart for the entrance as a PDF: one page of the chosen paper
 * with every occupied table and the names of its guests.
 */
export function seatingChartDocument(
  project: Project,
  paper: PaperSize,
  context: ExportContext,
): Promise<Blob> {
  return seatingChartPdf({
    paper,
    title: project.name,
    subtitle: eventDateText(project, context.locale) ?? "",
    blocks: seatingChart(project, context.language).map((entry) => ({
      heading: entry.table.label,
      names: entry.guests.map(fullName),
    })),
    emptyText: context.t("pdf.noSeated"),
  });
}

/** The seating as a CSV file. */
export function seatingSpreadsheet(project: Project): Blob {
  return new Blob([seatingCsv(project)], { type: "text/csv;charset=utf-8" });
}
