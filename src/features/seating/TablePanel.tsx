import {
  EraserIcon,
  ListOrderedIcon,
  TriangleAlertIcon,
  UserMinusIcon,
  UsersIcon,
} from "lucide-react";
import { memo } from "react";
import { useTranslation } from "react-i18next";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { fullName, isExpected } from "@/domain/guests.ts";
import type { Group, Guest, Project } from "@/domain/project.ts";
import type { RuleStatus } from "@/domain/rules.ts";
import {
  clearTable,
  fillSeatsInOrder,
  seatGroupAtTable,
  type TableOccupancy,
} from "@/domain/seating.ts";
import { areaOfTable } from "@/domain/venueGeometry.ts";
import { GroupDot } from "@/features/guests/GroupDot.tsx";
import { GuestMarks } from "@/features/guests/GuestMarks.tsx";
import { toast } from "@/features/shell/toast.ts";
import { editProject } from "@/store/projectStore.ts";

import { selectGuest, selectTable, unseatGuest } from "./seatingView.ts";

/**
 * The panel on the right of the Seating screen: who sits at the selected
 * table, seat by seat, and the guests who are at the table without a seat.
 * A group with members who have no table yet can be seated here in one
 * step, and the seating rules that the guests of the table break are listed.
 */
export const TablePanel = memo(function TablePanel({
  project,
  occupancy,
  selectedGuestId,
  conflicts,
  readOnly,
}: {
  project: Project;
  occupancy: TableOccupancy | undefined;
  selectedGuestId: string | null;
  /** The broken rules of each guest who is part of one, by guest id. */
  conflicts: Map<string, RuleStatus[]>;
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
  const groups = new Map(project.groups.map((group) => [group.id, group]));
  const groupOf = (guest: Guest) => groups.get(guest.groupId ?? "");

  // The broken rules that a guest of this table is part of, each one once.
  const brokenHere = [
    ...new Set(
      [...bySeat.values(), ...withoutSeat].flatMap(
        (guest) => conflicts.get(guest.id) ?? [],
      ),
    ),
  ];

  // The groups that still have members without a table, with how many.
  const placed = new Set(
    project.assignments.map((assignment) => assignment.guestId),
  );
  const waiting = project.groups
    .map((group) => ({
      group,
      count: project.guests.filter(
        (guest) =>
          guest.groupId === group.id &&
          isExpected(guest) &&
          !placed.has(guest.id),
      ).length,
    }))
    .filter((entry) => entry.count > 0);

  /** Seats the waiting members of a group here, as one undo step. */
  function seatGroup(group: Group) {
    let outcome: { seated: number; left: number } | null = null;
    editProject((current) => {
      const result = seatGroupAtTable(current, group.id, table.id);
      outcome = result;
      return result?.change ?? null;
    });
    const done = outcome as { seated: number; left: number } | null;
    if (done) {
      toast.success(
        [
          t("messages.groupSeated", {
            count: done.seated,
            name: group.name,
            label: table.label,
          }),
          done.left > 0 ? t("messages.groupLeft", { count: done.left }) : "",
        ]
          .join(" ")
          .trim(),
      );
    }
  }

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

      {brokenHere.length > 0 && (
        <section
          className="grid gap-1 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800"
          data-testid="table-conflicts"
        >
          <h3 className="flex items-center gap-1.5 font-medium">
            <TriangleAlertIcon aria-hidden className="size-4" />
            {t("rules.brokenHere", { count: brokenHere.length })}
          </h3>
          <ul className="grid gap-1">
            {brokenHere.map((status) => (
              <li key={status.rule.id}>
                {t(`rules.sentence.${status.rule.kind}`, {
                  first: fullName(status.guests[0]),
                  second: fullName(status.guests[1]),
                })}
              </li>
            ))}
          </ul>
        </section>
      )}

      {project.groups.length > 0 && (
        // The button stays while the project has groups, so the focus has
        // a place to return to after the last group is seated. The menu
        // then says why there is nothing to choose.
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" disabled={readOnly}>
              <UsersIcon />
              {t("tablePanel.seatGroup")}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {free === 0 ? (
              <DropdownMenuItem disabled>
                {t("tablePanel.seatGroupFull")}
              </DropdownMenuItem>
            ) : waiting.length === 0 ? (
              <DropdownMenuItem disabled>
                {t("tablePanel.seatGroupNone")}
              </DropdownMenuItem>
            ) : (
              waiting.map(({ group, count }) => (
                <DropdownMenuItem
                  key={group.id}
                  onSelect={() => seatGroup(group)}
                >
                  <GroupDot color={group.color} />
                  {t("tablePanel.seatGroupOption", {
                    name: group.name,
                    count,
                  })}
                </DropdownMenuItem>
              ))
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      {withoutSeat.length > 0 && (
        // One column that is as wide as the panel and no wider: without it
        // a long name makes the list wider than the panel.
        <section className="grid grid-cols-1 gap-2 rounded-md bg-muted p-3">
          <h3 className="text-sm font-medium">{t("tablePanel.withoutSeat")}</h3>
          <ul className="grid grid-cols-1 gap-1">
            {withoutSeat.map((guest) => (
              <GuestLine
                key={guest.id}
                guest={guest}
                group={groupOf(guest)}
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

      <section className="grid grid-cols-1 gap-1">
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
        <ol className="grid grid-cols-1 gap-1" data-testid="table-seats">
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
                    group={groupOf(guest)}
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
  group,
  selected,
  readOnly,
  inline = false,
}: {
  guest: Guest;
  group: Group | undefined;
  selected: boolean;
  readOnly: boolean;
  inline?: boolean;
}) {
  const { t } = useTranslation("seating");
  const name = fullName(guest);
  const Wrapper = inline ? "span" : "li";

  return (
    <Wrapper className="flex min-w-0 flex-1 items-center gap-1">
      {group && <GroupDot color={group.color} name={group.name} />}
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
      <GuestMarks guest={guest} />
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
