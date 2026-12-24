import { EraserIcon, ListOrderedIcon, UserMinusIcon } from "lucide-react";
import { memo } from "react";
import { useTranslation } from "react-i18next";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { fullName } from "@/domain/guests.ts";
import type { Guest, Project } from "@/domain/project.ts";
import {
  clearTable,
  fillSeatsInOrder,
  type TableOccupancy,
} from "@/domain/seating.ts";
import { areaOfTable } from "@/domain/venueGeometry.ts";
import { editProject } from "@/store/projectStore.ts";
import { toast } from "@/features/shell/toast.ts";

import { selectGuest, selectTable, unseatGuest } from "./seatingView.ts";

/**
 * The panel on the right of the Seating screen: who sits at the selected
 * table, seat by seat, and the guests who are at the table without a seat.
 */
export const TablePanel = memo(function TablePanel({
  project,
  occupancy,
  selectedGuestId,
  readOnly,
}: {
  project: Project;
  occupancy: TableOccupancy | undefined;
  selectedGuestId: string | null;
  readOnly: boolean;
}) {
  const { t } = useTranslation("seating");

  if (!occupancy) {
    return (
      <aside
        aria-label={t("tablePanel.title")}
        data-testid="table-panel"
        className="flex w-64 shrink-0 flex-col gap-3 border-l bg-background p-4"
      >
        <h2 className="font-heading text-base font-semibold">
          {t("tablePanel.title")}
        </h2>
        <TableChooser project={project} selectedId="" />
        <p className="text-sm text-muted-foreground">
          {t("tablePanel.nothingSelected")}
        </p>
      </aside>
    );
  }

  const { table, bySeat, withoutSeat, seated, free } = occupancy;
  const area = areaOfTable(project.areas, table);

  /** Unseats everyone at this table, as one undo step. */
  function clear() {
    if (editProject((current) => clearTable(current, table.id))) {
      toast.success(
        t("messages.cleared", { count: seated, label: table.label }),
      );
    }
  }

  function fill() {
    const count = withoutSeat.length;
    if (editProject((current) => fillSeatsInOrder(current, table.id))) {
      toast.success(
        t("messages.filled", { count: Math.min(count, table.capacity) }),
      );
    }
  }

  return (
    <aside
      aria-label={t("tablePanel.title")}
      data-testid="table-panel"
      className="flex w-64 shrink-0 flex-col gap-3 overflow-y-auto border-l bg-background p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="truncate font-heading text-base font-semibold">
          {table.label}
        </h2>
        {free === 0 && (
          <Badge variant="secondary">{t("tablePanel.full")}</Badge>
        )}
      </div>
      <TableChooser project={project} selectedId={table.id} />
      <div className="grid gap-1 text-sm text-muted-foreground">
        <p data-testid="table-occupancy">
          {t("tablePanel.occupancy", { seated, capacity: table.capacity })}
        </p>
        <p>
          {area
            ? t("tablePanel.inArea", { name: area.name })
            : t("tablePanel.noArea")}
        </p>
      </div>

      {withoutSeat.length > 0 && (
        <section className="grid gap-2 rounded-md bg-muted p-3">
          <h3 className="text-sm font-medium">{t("tablePanel.withoutSeat")}</h3>
          <ul className="grid gap-1">
            {withoutSeat.map((guest) => (
              <GuestLine
                key={guest.id}
                guest={guest}
                selected={guest.id === selectedGuestId}
                readOnly={readOnly}
              />
            ))}
          </ul>
          <Button
            size="sm"
            variant="outline"
            onClick={fill}
            disabled={readOnly}
          >
            <ListOrderedIcon />
            {t("tablePanel.fill")}
          </Button>
          <p className="text-xs text-muted-foreground">
            {t("tablePanel.fillHint")}
          </p>
        </section>
      )}

      <section className="grid gap-1">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-medium">{t("tablePanel.seats")}</h3>
          {seated > 0 && (
            <Button
              variant="ghost"
              size="sm"
              disabled={readOnly}
              onClick={clear}
            >
              <EraserIcon />
              {t("tablePanel.clear")}
            </Button>
          )}
        </div>
        {seated === 0 && (
          <p className="text-sm text-muted-foreground">
            {t("tablePanel.noGuests")}
          </p>
        )}
        <ol className="grid gap-1" data-testid="table-seats">
          {Array.from({ length: table.capacity }, (_, index) => {
            const guest = bySeat.get(index);
            return (
              <li key={index} className="flex items-center gap-2 text-sm">
                <span className="w-6 shrink-0 text-right text-muted-foreground tabular-nums">
                  {t("tablePanel.seatNumber", { number: index + 1 })}
                </span>
                {guest ? (
                  <GuestLine
                    guest={guest}
                    selected={guest.id === selectedGuestId}
                    readOnly={readOnly}
                    inline
                  />
                ) : (
                  <span className="text-muted-foreground">
                    {t("tablePanel.emptySeat")}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </section>
    </aside>
  );
});

/**
 * Chooses the table the panel shows. It does what a click on a table of the
 * layout does, for people who do not use the pointer.
 */
function TableChooser({
  project,
  selectedId,
}: {
  project: Project;
  selectedId: string;
}) {
  const { t } = useTranslation("seating");
  return (
    <select
      aria-label={t("tablePanel.choose")}
      value={selectedId}
      onChange={(event) => selectTable(event.target.value || null)}
      className="h-8 w-full min-w-0 rounded-md border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <option value="">{t("tablePanel.chooseNone")}</option>
      {project.tables.map((table) => (
        <option key={table.id} value={table.id}>
          {table.label}
        </option>
      ))}
    </select>
  );
}

/** One guest of the table, with a button that unseats them. */
function GuestLine({
  guest,
  selected,
  readOnly,
  inline = false,
}: {
  guest: Guest;
  selected: boolean;
  readOnly: boolean;
  inline?: boolean;
}) {
  const { t } = useTranslation("seating");
  const name = fullName(guest);
  const Wrapper = inline ? "span" : "li";

  return (
    <Wrapper className="flex min-w-0 flex-1 items-center gap-1">
      <button
        type="button"
        onClick={() => selectGuest(guest.id)}
        className={`min-w-0 flex-1 truncate rounded px-1 text-left text-sm hover:bg-accent ${
          selected ? "bg-accent font-medium" : ""
        }`}
        title={name}
      >
        {name}
      </button>
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={t("tablePanel.unseat", { name })}
        disabled={readOnly}
        onClick={() => unseatGuest(guest.id)}
      >
        <UserMinusIcon />
      </Button>
    </Wrapper>
  );
}
