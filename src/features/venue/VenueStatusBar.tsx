import { CircleCheckIcon, TriangleAlertIcon } from "lucide-react";
import { useTranslation } from "react-i18next";

import { expectedGuests } from "@/domain/guests.ts";
import type { Project } from "@/domain/project.ts";
import type { VenueWarnings } from "@/domain/venueGeometry.ts";

/**
 * The line under the canvas: how many areas, tables and seats the venue
 * has, whether the seats are enough for the guests, and what is wrong with
 * the layout.
 */
export function VenueStatusBar({
  project,
  warnings,
}: {
  project: Project;
  warnings: VenueWarnings;
}) {
  const { t } = useTranslation("venue");
  const seats = project.tables.reduce(
    (total, table) => total + table.capacity,
    0,
  );
  // A guest who is not coming needs no seat.
  const guests = expectedGuests(project).length;
  const missing = Math.max(0, guests - seats);

  const problems = [
    missing > 0 ? t("status.seatsMissing", { count: missing }) : null,
    warnings.overlapping.size > 0
      ? t("warnings.summaryOverlap", { count: warnings.overlapping.size })
      : null,
    warnings.outsideAreas.size > 0
      ? t("warnings.summaryOutside", { count: warnings.outsideAreas.size })
      : null,
    warnings.tightSeating.size > 0
      ? t("warnings.summaryTight", { count: warnings.tightSeating.size })
      : null,
  ].filter((problem): problem is string => problem !== null);

  return (
    <footer
      role="status"
      data-testid="venue-status"
      className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t bg-background px-4 py-2 text-sm text-muted-foreground"
    >
      <span>{t("status.areas", { count: project.areas.length })}</span>
      <span>{t("status.tables", { count: project.tables.length })}</span>
      <span>
        {t("status.seats", {
          seats: t("status.seatCount", { count: seats }),
          guests: t("status.guestCount", { count: guests }),
        })}
      </span>
      <span className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1">
        {problems.length === 0 ? (
          <span className="flex items-center gap-1.5">
            <CircleCheckIcon aria-hidden className="size-4" />
            {t("status.noWarnings")}
          </span>
        ) : (
          problems.map((problem) => (
            <span
              key={problem}
              className="flex items-center gap-1.5 text-amber-700"
            >
              <TriangleAlertIcon aria-hidden className="size-4" />
              {problem}
            </span>
          ))
        )}
      </span>
    </footer>
  );
}
