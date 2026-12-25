import { Link } from "@tanstack/react-router";
import { CircleCheckIcon, TriangleAlertIcon } from "lucide-react";
import { useTranslation } from "react-i18next";

import {
  type ExportChecklist as Checklist,
  isPlanComplete,
} from "@/domain/planExport.ts";
import { STEP_ROUTES } from "@/features/shell/stepRoutes.ts";

type Target = "guests" | "venue" | "seating";

/**
 * What is still unfinished in the plan, shown before the downloads. Each
 * line links to the step where it is fixed. Nothing here blocks an export.
 */
export function ExportChecklist({
  checklist,
  projectId,
}: {
  checklist: Checklist;
  projectId: string;
}) {
  const { t } = useTranslation("export");

  const items: { key: string; text: string; target: Target }[] = [];
  const add = (key: string, text: string, target: Target) =>
    items.push({ key, text, target });

  if (checklist.guests === 0) {
    // A list where everyone said no is not an empty list.
    add(
      "noGuests",
      checklist.notComing > 0
        ? t("checklist.nobodyComing")
        : t("checklist.noGuests"),
      "guests",
    );
  }
  if (checklist.tables === 0) {
    add("noTables", t("checklist.noTables"), "venue");
  }
  if (checklist.withoutReply > 0) {
    add(
      "withoutReply",
      t("checklist.withoutReply", { count: checklist.withoutReply }),
      "guests",
    );
  }
  if (checklist.missingSeats > 0 && checklist.tables > 0) {
    add(
      "missingSeats",
      t("checklist.missingSeats", { count: checklist.missingSeats }),
      "venue",
    );
  }
  if (checklist.unseated > 0 && checklist.tables > 0) {
    add(
      "unseated",
      t("checklist.unseated", { count: checklist.unseated }),
      "seating",
    );
  }
  if (checklist.withoutSeat > 0) {
    add(
      "withoutSeat",
      t("checklist.withoutSeat", { count: checklist.withoutSeat }),
      "seating",
    );
  }
  if (checklist.brokenRules > 0) {
    add(
      "brokenRules",
      t("checklist.brokenRules", { count: checklist.brokenRules }),
      "seating",
    );
  }
  if (checklist.outsideAreas > 0) {
    add(
      "outsideAreas",
      t("checklist.outsideAreas", { count: checklist.outsideAreas }),
      "venue",
    );
  }
  if (checklist.overlapping > 0) {
    add(
      "overlapping",
      t("checklist.overlapping", { count: checklist.overlapping }),
      "venue",
    );
  }
  if (checklist.tightSeating > 0) {
    add(
      "tightSeating",
      t("checklist.tightSeating", { count: checklist.tightSeating }),
      "venue",
    );
  }

  const linkText: Record<Target, string> = {
    guests: t("checklist.goToGuests"),
    venue: t("checklist.goToVenue"),
    seating: t("checklist.goToSeating"),
  };

  return (
    <section
      aria-labelledby="checklist-title"
      data-testid="export-checklist"
      data-complete={isPlanComplete(checklist)}
      className="grid gap-3 rounded-lg border p-4"
    >
      <h2 id="checklist-title" className="font-heading text-lg font-semibold">
        {t("checklist.title")}
      </h2>
      {items.length === 0 ? (
        <p className="flex items-center gap-2 text-sm">
          <CircleCheckIcon aria-hidden className="size-4 text-emerald-700" />
          {t("checklist.complete")}
        </p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {t("checklist.intro")}
          </p>
          <ul className="grid gap-2">
            {items.map((item) => (
              <li
                key={item.key}
                data-testid="checklist-item"
                className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm"
              >
                <TriangleAlertIcon
                  aria-hidden
                  className="size-4 shrink-0 text-amber-700"
                />
                <span>{item.text}</span>
                <Link
                  to={STEP_ROUTES[item.target]}
                  params={{ projectId }}
                  className="font-medium underline underline-offset-4"
                >
                  {linkText[item.target]}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
