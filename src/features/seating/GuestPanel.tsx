import {
  GripVerticalIcon,
  SearchIcon,
  TriangleAlertIcon,
  WandSparklesIcon,
} from "lucide-react";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { comparableName, fullName, isExpected } from "@/domain/guests.ts";
import type { Group, Guest, Project } from "@/domain/project.ts";
import type { RuleStatus } from "@/domain/rules.ts";
import { clearSeat, freeSeats, seatRemainingGuests } from "@/domain/seating.ts";
import { GroupDot } from "@/features/guests/GroupDot.tsx";
import { GuestMarks } from "@/features/guests/GuestMarks.tsx";
import { toast } from "@/features/shell/toast.ts";
import { SELECT_CLASS } from "@/lib/selectClass.ts";
import { editProject, useProject } from "@/store/projectStore.ts";

import {
  DROP_ZONE_ATTRIBUTE,
  placeGuest,
  selectGuest,
  startGuestDrag,
  unseatGuest,
  useSeatingView,
} from "./seatingView.ts";

type Filter = "all" | "unseated" | "seated" | "conflicts";

/** The choice of the group list that shows the guests without a group. */
const NO_GROUP = "none";

/**
 * The guest list of the Seating screen.
 *
 * Every guest has two ways to be seated. The handle on the left drags the
 * guest onto the layout. The two lists on the right choose the table and
 * the seat, which works with the keyboard and is faster for many guests.
 *
 * The list can be narrowed to one group, and the counts of the filter then
 * speak of that group. While the plan breaks a seating rule, the filter
 * also offers the guests of the broken rules.
 *
 * Dropping a guest on this panel unseats them.
 */
export const GuestPanel = memo(function GuestPanel({
  project,
  conflicts,
  readOnly,
}: {
  project: Project;
  /** The broken rules of each guest who is part of one, by guest id. */
  conflicts: Map<string, RuleStatus[]>;
  readOnly: boolean;
}) {
  const { t } = useTranslation("seating");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [chosenGroup, setChosenGroup] = useState("");
  const selectedGuestId = useSeatingView((state) => state.selectedGuestId);
  const overListWith = useSeatingView((state) =>
    state.drag?.active === true && state.drag.target === "unseat"
      ? state.drag.guestId
      : null,
  );

  const placeByGuest = useMemo(
    () =>
      new Map(
        project.assignments.map((assignment) => [
          assignment.guestId,
          assignment,
        ]),
      ),
    [project.assignments],
  );
  const tableLabels = useMemo(
    () => new Map(project.tables.map((table) => [table.id, table.label])),
    [project.tables],
  );
  // Dropping a guest on this list unseats them, which means something
  // only for a guest who has a place.
  const isUnseatTarget =
    overListWith !== null && placeByGuest.has(overListWith);
  const groupById = useMemo(
    () => new Map(project.groups.map((group) => [group.id, group])),
    [project.groups],
  );
  // A group can disappear while it is chosen, for example through Undo.
  const groupFilter =
    chosenGroup === NO_GROUP || groupById.has(chosenGroup) ? chosenGroup : "";
  const inGroup = (guest: Guest) =>
    groupFilter === "" ||
    (groupFilter === NO_GROUP
      ? guest.groupId === undefined
      : guest.groupId === groupFilter);
  // A guest who is not coming is no guest to seat, and is not listed.
  const expected = useMemo(
    () => project.guests.filter(isExpected),
    [project.guests],
  );
  const notComing = project.guests.length - expected.length;
  const ofGroup = expected.filter(inGroup);
  const seatedCount = ofGroup.filter((guest) =>
    placeByGuest.has(guest.id),
  ).length;
  const counts = {
    all: ofGroup.length,
    seated: seatedCount,
    unseated: ofGroup.length - seatedCount,
    conflicts: ofGroup.filter((guest) => conflicts.has(guest.id)).length,
  };
  // The filter for broken rules is offered while there is one, and stays
  // while it is in use, so the list does not jump when the last one is fixed.
  const filters: Filter[] =
    conflicts.size > 0 || filter === "conflicts"
      ? ["all", "unseated", "seated", "conflicts"]
      : ["all", "unseated", "seated"];

  /** What is wrong with the seat of a guest, in words, or nothing. */
  const conflictText = (guest: Guest): string | undefined =>
    conflicts
      .get(guest.id)
      ?.map((status) => {
        const other = status.guests.find((each) => each.id !== guest.id);
        return t(`rules.should.${status.rule.kind}`, {
          name: other ? fullName(other) : "",
        });
      })
      .join(" ");
  const unseatedInAll = expected.length - placeByGuest.size;

  /** The guest whose row has the keyboard focus, if any. */
  const [activeGuestId, setActiveGuestId] = useState<string | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const searchField = useRef<HTMLInputElement>(null);
  /** The control of the list that has the focus, and the position of its row. */
  const focused = useRef<{
    index: number;
    control: string;
    element: HTMLElement;
  } | null>(null);

  // A row can leave the list while a control in it has the focus: the
  // guest is unseated with the filter on "Seated", or removed by Undo. The
  // focus would be lost with the row, and a person who works with the
  // keyboard would have to start from the top of the page. The focus goes
  // to the same control of the row that took its place.
  useEffect(() => {
    const last = focused.current;
    if (!last || last.element.isConnected) {
      return;
    }
    focused.current = null;
    const rows = list.current?.children;
    const row = rows?.[Math.min(last.index, rows.length - 1)];
    const controls = [last.control, "table"].map((control) =>
      row?.querySelector<HTMLSelectElement | HTMLButtonElement>(
        `[data-control="${control}"]:not(:disabled)`,
      ),
    );
    (controls.find((control) => control) ?? searchField.current)?.focus();
  });

  const freePlaces = project.tables.reduce(
    (total, table) => total + table.capacity,
    -project.assignments.length,
  );

  /** Gives the free seats to the guests without a table, as one undo step. */
  function seatTheRest() {
    let seated = 0;
    editProject((current) => {
      const result = seatRemainingGuests(current);
      seated = result?.seated ?? 0;
      return result?.change ?? null;
    });
    if (seated > 0) {
      toast.success(t("messages.seatedRemaining", { count: seated }));
    }
  }

  const query = comparableName(search);
  const shown = ofGroup.filter((guest) => {
    const isSeated = placeByGuest.has(guest.id);
    // The guest whose lists are in use stays, whatever the filter says.
    // Otherwise a guest would vanish at the first arrow key in their list
    // of tables, before the user could pick another table or a seat.
    const inUse = guest.id === activeGuestId;
    if (filter === "seated" && !isSeated && !inUse) return false;
    if (filter === "unseated" && isSeated && !inUse) return false;
    if (filter === "conflicts" && !conflicts.has(guest.id) && !inUse) {
      return false;
    }
    return query === "" || comparableName(fullName(guest)).includes(query);
  });

  return (
    <aside
      aria-label={t("guestPanel.title")}
      data-testid="guest-panel"
      {...{ [DROP_ZONE_ATTRIBUTE]: "unseat" }}
      className={`flex w-80 shrink-0 flex-col border-r bg-background ${
        isUnseatTarget ? "ring-2 ring-inset ring-primary" : ""
      }`}
    >
      <div className="grid gap-2 border-b p-3">
        <h2 className="font-heading text-sm font-semibold">
          {isUnseatTarget ? t("drag.unseat") : t("guestPanel.title")}
        </h2>
        <div className="relative">
          <SearchIcon
            aria-hidden
            className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            aria-label={t("guestPanel.search")}
            placeholder={t("guestPanel.searchPlaceholder")}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="h-8 pl-8"
            ref={searchField}
          />
        </div>
        <div
          role="group"
          aria-label={t("guestPanel.filter")}
          className="flex flex-wrap gap-1"
        >
          {filters.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={filter === option}
              onClick={() => setFilter(option)}
              className={`rounded-md px-1.5 py-1 text-[13px] whitespace-nowrap ${
                filter === option
                  ? "bg-accent font-medium"
                  : "text-muted-foreground hover:bg-accent"
              }`}
            >
              {t(`guestPanel.${option}`, { count: counts[option] })}
            </button>
          ))}
        </div>
        {project.groups.length > 0 && (
          <select
            aria-label={t("guestPanel.group")}
            value={groupFilter}
            onChange={(event) => setChosenGroup(event.target.value)}
            className={SELECT_CLASS}
          >
            <option value="">{t("guestPanel.allGroups")}</option>
            {project.groups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.name}
              </option>
            ))}
            <option value={NO_GROUP}>{t("guestPanel.noGroup")}</option>
          </select>
        )}
      </div>

      {unseatedInAll > 0 && freePlaces > 0 && (
        <div className="grid gap-1 border-b p-3">
          <Button
            variant="outline"
            size="sm"
            disabled={readOnly}
            onClick={seatTheRest}
          >
            <WandSparklesIcon />
            {t("guestPanel.seatRemaining")}
          </Button>
          <p className="text-xs text-muted-foreground">
            {t("guestPanel.seatRemainingHint")}
          </p>
        </div>
      )}

      {shown.length === 0 ? (
        <p className="p-4 text-sm text-muted-foreground">
          {
            // The two sentences speak of every guest, so they are said only
            // when they are true of every guest, not of one group.
            filter === "unseated" &&
            query === "" &&
            expected.length > 0 &&
            unseatedInAll === 0
              ? t("guestPanel.allSeated")
              : filter === "conflicts" && query === "" && conflicts.size === 0
                ? t("guestPanel.noConflicts")
                : t("guestPanel.none")
          }
        </p>
      ) : (
        <ul
          ref={list}
          className="min-h-0 flex-1 overflow-y-auto"
          onFocus={(event) => {
            const control = event.target.dataset.control;
            const row = event.target.closest("li");
            if (control && row) {
              focused.current = {
                index: [...event.currentTarget.children].indexOf(row),
                control,
                element: event.target,
              };
            }
          }}
          onBlur={(event) => {
            // The focus moved out of the list by itself. A row that
            // disappears takes the focus with it, and that case is handled
            // after the next drawing.
            if (
              event.target.isConnected &&
              !event.currentTarget.contains(event.relatedTarget)
            ) {
              focused.current = null;
            }
          }}
        >
          {shown.map((guest) => (
            <GuestRow
              key={guest.id}
              guest={guest}
              group={groupById.get(guest.groupId ?? "")}
              conflict={conflictText(guest)}
              tableId={placeByGuest.get(guest.id)?.tableId}
              tableLabel={tableLabels.get(
                placeByGuest.get(guest.id)?.tableId ?? "",
              )}
              seatIndex={placeByGuest.get(guest.id)?.seatIndex}
              selected={guest.id === selectedGuestId}
              readOnly={readOnly}
              onActive={setActiveGuestId}
            />
          ))}
        </ul>
      )}
      {notComing > 0 && (
        <p
          data-testid="not-coming-note"
          className="border-t px-4 py-2 text-xs text-muted-foreground"
        >
          {t("guestPanel.notComing", { count: notComing })}
        </p>
      )}
    </aside>
  );
});

/**
 * One guest with the handle, the name and the two lists.
 *
 * A long guest list has hundreds of rows, and a venue has dozens of tables.
 * Filling the lists of every row would build tens of thousands of options
 * that nobody looks at, and would build them again after every change. So
 * a list holds only its current choice until the user reaches for it. The
 * row then fills both lists, and empties them again when the focus leaves.
 *
 * The row is drawn again only when its own guest changes, which keeps an
 * assignment fast however long the list is.
 */
const GuestRow = memo(function GuestRow({
  guest,
  group,
  conflict,
  tableId,
  tableLabel,
  seatIndex,
  selected,
  readOnly,
  onActive,
}: {
  guest: Guest;
  group: Group | undefined;
  /** The seating rules this guest breaks, in words. */
  conflict: string | undefined;
  tableId: string | undefined;
  /** The label of the guest's table, shown while the list is not filled. */
  tableLabel: string | undefined;
  seatIndex: number | undefined;
  selected: boolean;
  readOnly: boolean;
  /** Told the id of the guest when the focus enters the row, `null` when it leaves. */
  onActive: (guestId: string | null) => void;
}) {
  const { t } = useTranslation("seating");
  const name = fullName(guest);
  const row = useRef<HTMLLIElement>(null);
  /** Whether the user is working with the lists of this row. */
  const [active, setActive] = useState(false);
  const activate = () => setActive(true);

  // Bring the guest into view when they are selected on the layout.
  useEffect(() => {
    if (selected) {
      row.current?.scrollIntoView({ block: "nearest" });
    }
  }, [selected]);

  return (
    <li
      ref={row}
      data-testid="seating-guest"
      data-selected={selected}
      onFocus={() => onActive(guest.id)}
      onBlur={(event) => {
        // The focus left the row, not only one of its lists.
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setActive(false);
          onActive(null);
        }
      }}
      className={`grid grid-cols-1 gap-1 border-b px-2 py-1.5 ${
        selected ? "bg-accent" : ""
      }`}
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-label={t("guestPanel.drag", { name })}
          disabled={readOnly}
          // The handle only starts a drag. Seating with the keyboard uses the lists.
          tabIndex={-1}
          onPointerDown={(event) => {
            // The main button only. On a Mac, Control with a click opens
            // the context menu, which would swallow the release.
            if (event.button !== 0 || event.ctrlKey) {
              return;
            }
            event.preventDefault();
            selectGuest(guest.id);
            startGuestDrag(guest.id, { x: event.clientX, y: event.clientY });
          }}
          className="cursor-grab touch-none rounded p-0.5 text-muted-foreground hover:bg-accent disabled:cursor-default disabled:opacity-40"
        >
          <GripVerticalIcon aria-hidden className="size-4" />
        </button>

        {group && <GroupDot color={group.color} name={group.name} />}

        <button
          type="button"
          aria-label={t("guestPanel.select", { name })}
          data-control="name"
          onClick={() => selectGuest(guest.id)}
          className="min-w-0 flex-1 truncate text-left text-sm"
          title={name}
        >
          {name}
        </button>
        <GuestMarks guest={guest} />
        {conflict && (
          <span
            role="img"
            aria-label={conflict}
            title={conflict}
            data-testid="guest-conflict"
            className="inline-flex shrink-0 text-red-700"
          >
            <TriangleAlertIcon aria-hidden className="size-4" />
          </span>
        )}
      </div>

      <div className="flex items-center gap-2 pl-7">
        <select
          aria-label={t("guestPanel.table", { name })}
          data-control="table"
          value={tableId ?? ""}
          disabled={readOnly}
          // Before the list opens, by pointer or by keyboard.
          onFocus={activate}
          onPointerDown={activate}
          onChange={(event) => {
            if (event.target.value === "") {
              unseatGuest(guest.id);
            } else {
              placeGuest(guest.id, event.target.value);
            }
          }}
          // A long table name is cut, so the list of seats keeps its place.
          className={`${SELECT_CLASS} min-w-0 flex-1`}
        >
          <option value="">{t("guestPanel.unseatedOption")}</option>
          {active ? (
            <TableOptions ownTableId={tableId} />
          ) : (
            tableId && <option value={tableId}>{tableLabel}</option>
          )}
        </select>

        <select
          aria-label={t("guestPanel.seat", { name })}
          data-control="seat"
          value={seatIndex ?? ""}
          disabled={readOnly || !tableId}
          onFocus={activate}
          onPointerDown={activate}
          onChange={(event) => {
            if (!tableId) {
              return;
            }
            if (event.target.value === "") {
              editProject((current) => clearSeat(current, guest.id));
            } else {
              placeGuest(guest.id, tableId, Number(event.target.value));
            }
          }}
          className={`${SELECT_CLASS} w-32 shrink-0`}
        >
          <option value="">{t("guestPanel.noSeatOption")}</option>
          {active && tableId ? (
            <SeatOptions tableId={tableId} ownSeatIndex={seatIndex} />
          ) : (
            seatIndex !== undefined && (
              <option value={seatIndex}>
                {t("guestPanel.seatOption", { number: seatIndex + 1 })}
              </option>
            )
          )}
        </select>
      </div>
    </li>
  );
});

/** Every table, with the number of free places. A full table cannot be chosen. */
function TableOptions({ ownTableId }: { ownTableId: string | undefined }) {
  const { t } = useTranslation("seating");
  const project = useProject();
  if (!project) {
    return null;
  }
  const taken = new Map<string, number>();
  for (const assignment of project.assignments) {
    taken.set(assignment.tableId, (taken.get(assignment.tableId) ?? 0) + 1);
  }
  return project.tables.map((table) => {
    const free = Math.max(0, table.capacity - (taken.get(table.id) ?? 0));
    return (
      <option
        key={table.id}
        value={table.id}
        disabled={free === 0 && table.id !== ownTableId}
      >
        {free === 0
          ? t("guestPanel.tableOptionFull", { label: table.label })
          : t("guestPanel.tableOption", { label: table.label, count: free })}
      </option>
    );
  });
}

/** The seats a guest can take at their table: the free ones and their own. */
function SeatOptions({
  tableId,
  ownSeatIndex,
}: {
  tableId: string;
  ownSeatIndex: number | undefined;
}) {
  const { t } = useTranslation("seating");
  const project = useProject();
  if (!project) {
    return null;
  }
  const seats = [
    ...freeSeats(project, tableId),
    ...(ownSeatIndex === undefined ? [] : [ownSeatIndex]),
  ].sort((a, b) => a - b);
  return seats.map((index) => (
    <option key={index} value={index}>
      {t("guestPanel.seatOption", { number: index + 1 })}
    </option>
  ));
}
