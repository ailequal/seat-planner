import {
  type ColumnDef,
  columnFilteringFeature,
  createFilteredRowModel,
  createSortedRowModel,
  globalFilteringFeature,
  type Row,
  rowSelectionFeature,
  type RowSelectionState,
  rowSortingFeature,
  sortFns,
  type SortingState,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import {
  ArrowDownIcon,
  ArrowUpDownIcon,
  ArrowUpIcon,
  Trash2Icon,
} from "lucide-react";
import { type KeyboardEvent, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { setGroupOfGuests } from "@/domain/groups.ts";
import {
  cleanName,
  comparableName,
  fullName,
  guestDetails,
  type GuestName,
  renameGuest,
  setGuestDetails,
  setReplyOfGuests,
} from "@/domain/guests.ts";
import type { GuestPlace } from "@/domain/planExport.ts";
import type { Group, Guest, GuestReply } from "@/domain/project.ts";
import { useCommitOnLeave } from "@/features/shell/pendingInput.ts";
import { toast } from "@/features/shell/toast.ts";
import { currentLanguage } from "@/i18n/index.ts";
import { SELECT_CLASS } from "@/lib/selectClass.ts";
import { editProject } from "@/store/projectStore.ts";

import { GroupDot } from "./GroupDot.tsx";

// The table features this screen uses. TanStack Table 9 includes only what
// is registered here.
// https://tanstack.com/table/latest/docs/framework/react/quick-start
const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns,
  columnFilteringFeature,
  globalFilteringFeature,
  filteredRowModel: createFilteredRowModel(),
  rowSelectionFeature,
});

type GuestRow = Row<typeof features, Guest>;

/** Finds guests by any part of their name, ignoring case and accents. */
function matchesSearch(
  row: GuestRow,
  _columnId: string,
  query: string,
): boolean {
  return comparableName(fullName(row.original)).includes(comparableName(query));
}

/** The id of the list of meals that the meal fields suggest from. */
const MEALS_LIST = "guest-meals";

/**
 * The guest list as a table: sortable by either name and by group,
 * searchable, with selection, and with names, groups, replies and details
 * that are edited in place, like the cells of a spreadsheet.
 */
export function GuestTable({
  guests,
  groups,
  meals,
  onActiveGuest,
  search,
  selection,
  onSelectionChange,
  onDelete,
  readOnly,
  places,
}: {
  guests: Guest[];
  groups: Group[];
  /** The meals in use, offered when a meal is typed: one spelling per meal. */
  meals: string[];
  /**
   * Told the id of the guest when the focus enters a row, and `null` when
   * it leaves the table. Left out when nobody needs to know.
   */
  onActiveGuest?: (guestId: string | null) => void;
  /** Where each guest sits, by guest id. */
  places: Map<string, GuestPlace>;
  search: string;
  selection: RowSelectionState;
  onSelectionChange: (selection: RowSelectionState) => void;
  onDelete: (guest: Guest) => void;
  readOnly: boolean;
}) {
  const { t } = useTranslation("guests");
  const language = currentLanguage();
  const [sorting, setSorting] = useState<SortingState>([]);

  const columns = useMemo<ColumnDef<typeof features, Guest>[]>(() => {
    // Sorts names the way the language does: accents next to their letter.
    const collator = new Intl.Collator(language, { sensitivity: "base" });
    const byName = (key: keyof GuestName) => (a: GuestRow, b: GuestRow) =>
      collator.compare(a.original[key], b.original[key]);
    const groupName = (row: GuestRow) =>
      groups.find((group) => group.id === row.original.groupId)?.name ?? "";
    return [
      {
        id: "firstName",
        accessorKey: "firstName",
        sortFn: byName("firstName"),
      },
      { id: "lastName", accessorKey: "lastName", sortFn: byName("lastName") },
      {
        id: "group",
        accessorFn: (guest) => guest.groupId ?? "",
        sortFn: (a, b) => collator.compare(groupName(a), groupName(b)),
      },
    ];
  }, [language, groups]);

  const table = useTable({
    features,
    columns,
    data: guests,
    getRowId: (guest) => guest.id,
    globalFilterFn: matchesSearch,
    // A text search applies to the whole row, whatever its values are.
    getColumnCanGlobalFilter: () => true,
    state: { sorting, globalFilter: search, rowSelection: selection },
    onSortingChange: setSorting,
    onRowSelectionChange: (updater) =>
      onSelectionChange(
        typeof updater === "function" ? updater(selection) : updater,
      ),
    enableRowSelection: !readOnly,
  });

  const rows = table.getRowModel().rows;
  const allSelected = table.getIsAllRowsSelected();
  const someSelected = table.getIsSomeRowsSelected();

  if (rows.length === 0) {
    return (
      <p className="rounded-lg border border-dashed p-6 text-center text-muted-foreground">
        {search.trim() === ""
          ? t("groups.noMatch")
          : t("search.noMatch", { query: search })}
      </p>
    );
  }

  return (
    <div className="rounded-lg border">
      <datalist id={MEALS_LIST}>
        {meals.map((meal) => (
          <option key={meal} value={meal} />
        ))}
      </datalist>
      <Table>
        <TableCaption className="sr-only">{t("table.caption")}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead className="w-10">
              <Checkbox
                aria-label={t("table.selectAll")}
                checked={
                  allSelected ? true : someSelected ? "indeterminate" : false
                }
                onCheckedChange={(checked) =>
                  table.toggleAllRowsSelected(checked === true)
                }
                disabled={readOnly}
              />
            </TableHead>
            {(["firstName", "lastName", "group"] as const).map((columnId) => {
              const column = table.getColumn(columnId);
              const direction = column?.getIsSorted() ?? false;
              return (
                <TableHead
                  key={columnId}
                  // A name needs room to be read, whatever else the row holds.
                  className={columnId === "group" ? undefined : "min-w-28"}
                  aria-sort={
                    direction === "asc"
                      ? "ascending"
                      : direction === "desc"
                        ? "descending"
                        : "none"
                  }
                >
                  <Button
                    variant="ghost"
                    size="sm"
                    className="-ml-2"
                    title={
                      direction === "asc"
                        ? t("table.sortAscending")
                        : direction === "desc"
                          ? t("table.sortDescending")
                          : t("table.sortNone")
                    }
                    onClick={column?.getToggleSortingHandler()}
                  >
                    {t(`table.${columnId}`)}
                    {direction === "asc" ? (
                      <ArrowUpIcon aria-hidden />
                    ) : direction === "desc" ? (
                      <ArrowDownIcon aria-hidden />
                    ) : (
                      <ArrowUpDownIcon aria-hidden className="opacity-40" />
                    )}
                  </Button>
                </TableHead>
              );
            })}
            <TableHead>{t("table.reply")}</TableHead>
            <TableHead className="min-w-36">{t("table.meal")}</TableHead>
            <TableHead className="w-16 text-center">
              {t("table.child")}
            </TableHead>
            <TableHead className="w-20 text-center leading-tight whitespace-normal">
              {t("table.reducedMobility")}
            </TableHead>
            <TableHead className="min-w-20">{t("table.notes")}</TableHead>
            <TableHead>{t("table.place")}</TableHead>
            <TableHead className="w-12" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => {
            const guest = row.original;
            const name = fullName(guest);
            const place = places.get(guest.id);
            const group = groups.find(
              (candidate) => candidate.id === guest.groupId,
            );
            const details = guestDetails(guest);
            return (
              <TableRow
                key={row.id}
                data-testid="guest-row"
                data-reply={details.reply || "none"}
                data-state={row.getIsSelected() ? "selected" : undefined}
                onFocus={() => onActiveGuest?.(guest.id)}
                onBlur={(event) => {
                  // The focus left the table. Moving to another row is
                  // reported by that row, in one step.
                  const body = event.currentTarget.parentElement;
                  if (!body?.contains(event.relatedTarget)) {
                    onActiveGuest?.(null);
                  }
                }}
              >
                <TableCell>
                  <Checkbox
                    aria-label={t("table.select", { name })}
                    checked={row.getIsSelected()}
                    onCheckedChange={(checked) =>
                      row.toggleSelected(checked === true)
                    }
                    disabled={readOnly}
                  />
                </TableCell>
                <TableCell>
                  <NameCell
                    guest={guest}
                    field="firstName"
                    label={t("table.editFirstName", { name })}
                    readOnly={readOnly}
                  />
                </TableCell>
                <TableCell>
                  <NameCell
                    guest={guest}
                    field="lastName"
                    label={t("table.editLastName", { name })}
                    readOnly={readOnly}
                  />
                </TableCell>
                <TableCell data-testid="guest-group">
                  {groups.length === 0 ? (
                    <span className="text-muted-foreground">
                      {t("groups.none")}
                    </span>
                  ) : (
                    <div className="flex items-center gap-2">
                      {group ? (
                        <GroupDot color={group.color} />
                      ) : (
                        <span aria-hidden className="size-2.5 shrink-0" />
                      )}
                      <select
                        aria-label={t("groups.of", { name })}
                        value={group?.id ?? ""}
                        disabled={readOnly}
                        onChange={(event) =>
                          editProject((project) =>
                            setGroupOfGuests(
                              project,
                              [guest.id],
                              event.target.value || null,
                            ),
                          )
                        }
                        className={`${SELECT_CLASS} w-32 border-transparent hover:border-input`}
                      >
                        <option value="">{t("groups.none")}</option>
                        {groups.map((each) => (
                          <option key={each.id} value={each.id}>
                            {each.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </TableCell>
                <TableCell data-testid="guest-reply">
                  <select
                    aria-label={t("table.replyOf", { name })}
                    value={details.reply}
                    disabled={readOnly}
                    onChange={(event) => {
                      const reply = event.target.value as GuestReply | "";
                      // A guest who says no leaves their table, which the
                      // user should hear about: the seat is free again.
                      const table = place?.table;
                      if (
                        editProject((project) =>
                          setReplyOfGuests(project, [guest.id], reply),
                        ) &&
                        reply === "no" &&
                        table
                      ) {
                        toast.success(
                          t("messages.leftTable", { name, table: table.label }),
                        );
                      }
                    }}
                    className={`${SELECT_CLASS} w-40 border-transparent hover:border-input`}
                  >
                    <option value="">{t("replies.none")}</option>
                    <option value="yes">{t("replies.yes")}</option>
                    <option value="no">{t("replies.no")}</option>
                  </select>
                </TableCell>
                <TableCell>
                  <TextCell
                    value={details.meal}
                    label={t("table.mealOf", { name })}
                    readOnly={readOnly}
                    maxLength={60}
                    list={MEALS_LIST}
                    onCommit={(meal) => {
                      editProject((project) =>
                        setGuestDetails(project, guest.id, { meal }),
                      );
                    }}
                  />
                </TableCell>
                <TableCell className="text-center">
                  <Checkbox
                    aria-label={t("table.childOf", { name })}
                    checked={details.child}
                    onCheckedChange={(checked) =>
                      editProject((project) =>
                        setGuestDetails(project, guest.id, {
                          child: checked === true,
                        }),
                      )
                    }
                    disabled={readOnly}
                  />
                </TableCell>
                <TableCell className="text-center">
                  <Checkbox
                    aria-label={t("table.reducedMobilityOf", { name })}
                    checked={details.reducedMobility}
                    onCheckedChange={(checked) =>
                      editProject((project) =>
                        setGuestDetails(project, guest.id, {
                          reducedMobility: checked === true,
                        }),
                      )
                    }
                    disabled={readOnly}
                  />
                </TableCell>
                <TableCell>
                  <TextCell
                    value={details.notes}
                    label={t("table.notesOf", { name })}
                    readOnly={readOnly}
                    maxLength={200}
                    onCommit={(notes) => {
                      editProject((project) =>
                        setGuestDetails(project, guest.id, { notes }),
                      );
                    }}
                  />
                </TableCell>
                <TableCell
                  data-testid="guest-place"
                  className={place?.table ? "" : "text-muted-foreground"}
                >
                  {details.reply === "no"
                    ? t("table.placeNotComing")
                    : place?.table
                      ? place.seatNumber === null
                        ? place.table.label
                        : t("table.placeSeat", {
                            table: place.table.label,
                            seat: place.seatNumber,
                          })
                      : t("table.placeNone")}
                </TableCell>
                <TableCell>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t("table.delete", { name })}
                    disabled={readOnly}
                    onClick={() => onDelete(guest)}
                  >
                    <Trash2Icon />
                  </Button>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

/**
 * One name of a guest, edited in place. A change that would leave the guest
 * without any name is not kept, and a message says why.
 */
function NameCell({
  guest,
  field,
  label,
  readOnly,
}: {
  guest: Guest;
  field: keyof GuestName;
  label: string;
  readOnly: boolean;
}) {
  const { t } = useTranslation("guests");
  return (
    <TextCell
      value={guest[field]}
      label={label}
      readOnly={readOnly}
      maxLength={80}
      onCommit={(text) => {
        const changed = editProject((project) =>
          renameGuest(project, guest.id, { [field]: text }),
        );
        if (!changed) {
          toast.error(t("table.needsName"));
        }
      }}
    />
  );
}

/**
 * A text of a guest, edited in place.
 *
 * The cell looks like text and becomes a field on focus. The change is kept
 * when the field loses focus or Enter is pressed, as one undo step. Escape
 * brings back the stored text. `onCommit` is called with the tidied text,
 * and only when it differs from the stored one.
 */
function TextCell({
  value,
  label,
  readOnly,
  maxLength,
  list,
  onCommit,
}: {
  value: string;
  label: string;
  readOnly: boolean;
  maxLength: number;
  /** The id of a list of suggestions. */
  list?: string;
  onCommit: (text: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  function commit() {
    if (draft === null) {
      return;
    }
    const cleaned = cleanName(draft);
    setDraft(null);
    if (cleaned !== value) {
      onCommit(cleaned);
    }
  }

  useCommitOnLeave(commit);

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.currentTarget.blur();
    } else if (event.key === "Escape") {
      setDraft(null);
      // Wait for the stored value to be shown again before leaving the field.
      const input = event.currentTarget;
      requestAnimationFrame(() => input.blur());
    }
  }

  return (
    <Input
      aria-label={label}
      value={draft ?? value}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={onKeyDown}
      readOnly={readOnly}
      maxLength={maxLength}
      list={list}
      className="h-8 border-transparent bg-transparent shadow-none hover:border-input focus-visible:border-ring"
    />
  );
}
