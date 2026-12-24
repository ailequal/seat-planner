import { GripVerticalIcon, SearchIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState, memo } from "react";
import { useTranslation } from "react-i18next";

import { Input } from "@/components/ui/input";
import { comparableName, fullName } from "@/domain/guests.ts";
import type { Guest, Project } from "@/domain/project.ts";
import { clearSeat, freeSeats, type TableOccupancy } from "@/domain/seating.ts";
import { editProject } from "@/store/projectStore.ts";

import {
  DROP_ZONE_ATTRIBUTE,
  placeGuest,
  selectGuest,
  startGuestDrag,
  unseatGuest,
  useSeatingView,
} from "./seatingView.ts";

type Filter = "all" | "unseated" | "seated";

const SELECT_CLASS =
  "h-8 min-w-0 rounded-md border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50";

/**
 * The guest list of the Seating screen.
 *
 * Every guest has two ways to be seated. The handle on the left drags the
 * guest onto the layout. The two lists on the right choose the table and
 * the seat, which works with the keyboard and is faster for many guests.
 *
 * Dropping a guest on this panel unseats them.
 */
export const GuestPanel = memo(function GuestPanel({
  project,
  occupancy,
  readOnly,
}: {
  project: Project;
  occupancy: Map<string, TableOccupancy>;
  readOnly: boolean;
}) {
  const { t } = useTranslation("seating");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const selectedGuestId = useSeatingView((state) => state.selectedGuestId);
  const isUnseatTarget = useSeatingView(
    (state) => state.drag?.active === true && state.drag.target === "unseat",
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
  const seatedCount = project.guests.filter((guest) =>
    placeByGuest.has(guest.id),
  ).length;
  const counts = {
    all: project.guests.length,
    seated: seatedCount,
    unseated: project.guests.length - seatedCount,
  };

  const query = comparableName(search);
  const shown = project.guests.filter((guest) => {
    const isSeated = placeByGuest.has(guest.id);
    if (filter === "seated" && !isSeated) return false;
    if (filter === "unseated" && isSeated) return false;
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
          />
        </div>
        <div
          role="radiogroup"
          aria-label={t("guestPanel.filter")}
          className="flex gap-1"
        >
          {(["all", "unseated", "seated"] as const).map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={filter === option}
              onClick={() => setFilter(option)}
              className={`rounded-md px-2 py-1 text-sm ${
                filter === option
                  ? "bg-accent font-medium"
                  : "text-muted-foreground hover:bg-accent"
              }`}
            >
              {t(`guestPanel.${option}`, { count: counts[option] })}
            </button>
          ))}
        </div>
      </div>

      {shown.length === 0 ? (
        <p className="p-4 text-sm text-muted-foreground">
          {filter === "unseated" && query === "" && counts.all > 0
            ? t("guestPanel.allSeated")
            : t("guestPanel.none")}
        </p>
      ) : (
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {shown.map((guest) => (
            <GuestRow
              key={guest.id}
              guest={guest}
              project={project}
              occupancy={occupancy}
              tableId={placeByGuest.get(guest.id)?.tableId}
              seatIndex={placeByGuest.get(guest.id)?.seatIndex}
              selected={guest.id === selectedGuestId}
              readOnly={readOnly}
            />
          ))}
        </ul>
      )}
    </aside>
  );
});

function GuestRow({
  guest,
  project,
  occupancy,
  tableId,
  seatIndex,
  selected,
  readOnly,
}: {
  guest: Guest;
  project: Project;
  occupancy: Map<string, TableOccupancy>;
  tableId: string | undefined;
  seatIndex: number | undefined;
  selected: boolean;
  readOnly: boolean;
}) {
  const { t } = useTranslation("seating");
  const name = fullName(guest);
  const row = useRef<HTMLLIElement>(null);

  // Bring the guest into view when they are selected on the layout.
  useEffect(() => {
    if (selected) {
      row.current?.scrollIntoView({ block: "nearest" });
    }
  }, [selected]);

  // The seats this guest can take: the free ones and their own.
  const seatOptions = tableId
    ? [
        ...freeSeats(project, tableId),
        ...(seatIndex === undefined ? [] : [seatIndex]),
      ].sort((a, b) => a - b)
    : [];

  return (
    <li
      ref={row}
      data-testid="seating-guest"
      data-selected={selected}
      className={`grid gap-1 border-b px-2 py-1.5 ${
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
            if (event.button !== 0) {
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

        <button
          type="button"
          aria-label={t("guestPanel.select", { name })}
          onClick={() => selectGuest(guest.id)}
          className="min-w-0 flex-1 truncate text-left text-sm"
          title={name}
        >
          {name}
        </button>
      </div>
      <div className="flex items-center gap-2 pl-7">
        <select
          aria-label={t("guestPanel.table", { name })}
          value={tableId ?? ""}
          disabled={readOnly}
          onChange={(event) => {
            if (event.target.value === "") {
              unseatGuest(guest.id);
            } else {
              placeGuest(guest.id, event.target.value);
            }
          }}
          className={`${SELECT_CLASS} flex-1`}
        >
          <option value="">{t("guestPanel.unseatedOption")}</option>
          {project.tables.map((table) => {
            const free = occupancy.get(table.id)?.free ?? table.capacity;
            const isOwn = table.id === tableId;
            return (
              <option
                key={table.id}
                value={table.id}
                disabled={free === 0 && !isOwn}
              >
                {free === 0
                  ? t("guestPanel.tableOptionFull", { label: table.label })
                  : t("guestPanel.tableOption", {
                      label: table.label,
                      count: free,
                    })}
              </option>
            );
          })}
        </select>

        <select
          aria-label={t("guestPanel.seat", { name })}
          value={seatIndex ?? ""}
          disabled={readOnly || !tableId}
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
          className={`${SELECT_CLASS} w-32`}
        >
          <option value="">{t("guestPanel.noSeatOption")}</option>
          {seatOptions.map((index) => (
            <option key={index} value={index}>
              {t("guestPanel.seatOption", { number: index + 1 })}
            </option>
          ))}
        </select>
      </div>
    </li>
  );
}
