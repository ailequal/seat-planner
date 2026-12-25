import { CircleCheckIcon, TriangleAlertIcon } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { SeatingSummary } from "@/domain/seating.ts";

/**
 * The line under the layout: how many guests are seated, how many are not,
 * how many seats are free, the same count for each area, and how many
 * seating rules the plan breaks.
 */
export function SeatingStatusBar({
  summary,
  refusedTable,
  brokenRules,
}: {
  summary: SeatingSummary;
  /** The label of the table that just refused a guest because it is full. */
  refusedTable: string | null;
  /** How many seating rules the plan breaks. */
  brokenRules: number;
}) {
  const { t } = useTranslation("seating");
  const everyoneSeated = summary.guests > 0 && summary.unseated === 0;

  return (
    <footer
      data-testid="seating-status"
      className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t bg-background px-4 py-2 text-sm text-muted-foreground"
    >
      <span role="status" className="flex flex-wrap gap-x-4 gap-y-1">
        <span>{t("status.guests", { count: summary.guests })}</span>
        {summary.notComing > 0 && (
          <span data-testid="not-coming-count">
            {t("status.notComing", { count: summary.notComing })}
          </span>
        )}
        <span data-testid="seated-count">
          {t("status.seated", { count: summary.seated })}
        </span>
        <span data-testid="unseated-count">
          {t("status.unseated", { count: summary.unseated })}
        </span>
        <span>{t("status.freeSeats", { count: summary.total.freeSeats })}</span>
        {summary.areas.map((area) => (
          <span key={area.id} data-testid="area-count">
            {t("status.area", {
              name: area.name,
              seated: area.totals.seated,
              seats: area.totals.seats,
            })}
          </span>
        ))}
        {summary.noArea && (
          <span data-testid="area-count">
            {t("status.noArea", {
              seated: summary.noArea.seated,
              seats: summary.noArea.seats,
            })}
          </span>
        )}
      </span>
      <span className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1">
        {refusedTable !== null && (
          <span role="alert" className="flex items-center gap-1.5 text-red-700">
            <TriangleAlertIcon aria-hidden className="size-4" />
            {t("messages.tableFull", { label: refusedTable })}
          </span>
        )}
        {/* Always there, so a screen reader is told when a rule breaks. */}
        <span role="status">
          {brokenRules > 0 && (
            <span
              data-testid="broken-rules"
              className="flex items-center gap-1.5 text-red-700"
            >
              <TriangleAlertIcon aria-hidden className="size-4" />
              {t("status.brokenRules", { count: brokenRules })}
            </span>
          )}
        </span>
        {summary.withoutSeat > 0 && (
          <span className="flex items-center gap-1.5 text-amber-700">
            <TriangleAlertIcon aria-hidden className="size-4" />
            {t("status.withoutSeat", { count: summary.withoutSeat })}
          </span>
        )}
        {everyoneSeated && (
          <span className="flex items-center gap-1.5">
            <CircleCheckIcon aria-hidden className="size-4" />
            {t("status.allSeated")}
          </span>
        )}
      </span>
    </footer>
  );
}
