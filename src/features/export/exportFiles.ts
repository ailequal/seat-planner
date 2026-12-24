/**
 * Builds each exported file from the project and the translated texts.
 *
 * The content comes from `src/domain/planExport.ts`. This module adds the
 * words of the current language and hands the result to the PDF builders.
 */
import type { TFunction } from "i18next";

import { fullName } from "@/domain/guests.ts";
import {
  guestListRows,
  layoutOrientation,
  placeCards,
  seatingCsv,
  tablesByArea,
} from "@/domain/planExport.ts";
import type { Project } from "@/domain/project.ts";
import { seatingSummary } from "@/domain/seating.ts";
import type { PaperSize } from "@/domain/units.ts";
import type { Bounds } from "@/domain/venueGeometry.ts";
import { COLOR } from "@/features/venue/venueColors.ts";

import {
  guestListPdf,
  layoutPdf,
  type LegendItem,
  type PdfFooter,
  type PdfHeader,
  placeCardsPdf,
  tableListPdf,
} from "./pdf.ts";

/** The words and the language the files are written in. */
export interface ExportContext {
  t: TFunction<"export">;
  /** The names of the kinds of area, for the legend. */
  areaKinds: Record<"indoor" | "outdoor" | "covered", string>;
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

function frame(
  project: Project,
  documentTitle: string,
  { t, locale }: ExportContext,
): { header: PdfHeader; footer: PdfFooter } {
  const eventDate = project.eventDate
    ? // A date without a time is read in local time, so the day stays the same.
      longDate(new Date(`${project.eventDate}T00:00:00`), locale)
    : null;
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

/** The layout as a one-page PDF on the chosen paper. */
export function layoutDocument(
  project: Project,
  canvas: HTMLCanvasElement,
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
    canvas,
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
    emptyText: t("pdf.noGuests"),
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

/** A place card for each guest, in the order of the tables, as a PDF. */
export function placeCardsDocument(
  project: Project,
  paper: PaperSize,
  context: ExportContext,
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
    })),
    emptyText: t("pdf.noGuests"),
  });
}

/** The seating as a CSV file. */
export function seatingSpreadsheet(project: Project): Blob {
  return new Blob([seatingCsv(project)], { type: "text/csv;charset=utf-8" });
}
