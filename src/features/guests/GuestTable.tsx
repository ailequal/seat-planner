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
  type GuestName,
  renameGuest,
} from "@/domain/guests.ts";
import type { GuestPlace } from "@/domain/planExport.ts";
import type { Group, Guest } from "@/domain/project.ts";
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

/**
 * The guest list as a table: sortable by either name and by group,
 * searchable, with selection, and with names and groups that are edited in
 * place.
 */
export function GuestTable({
  guests,
  groups,
  search,
  selection,
  onSelectionChange,
  onDelete,
  readOnly,
  places,
}: {
  guests: Guest[];
  groups: Group[];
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
            return (
              <TableRow
                key={row.id}
                data-testid="guest-row"
                data-state={row.getIsSelected() ? "selected" : undefined}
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
                        className={`${SELECT_CLASS} w-36 border-transparent hover:border-input`}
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
                <TableCell
                  data-testid="guest-place"
                  className={place?.table ? "" : "text-muted-foreground"}
                >
                  {place?.table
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
 * One name of a guest, edited in place.
 *
 * The cell looks like text and becomes a field on focus. The change is kept
 * when the field loses focus or Enter is pressed, as one undo step. Escape
 * brings back the stored name. A change that would leave the guest without
 * any name is not kept, and a message says why.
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
  const stored = guest[field];
  const [draft, setDraft] = useState<string | null>(null);

  function commit() {
    if (draft === null) {
      return;
    }
    const cleaned = cleanName(draft);
    setDraft(null);
    if (cleaned === stored) {
      return;
    }
    const changed = editProject((project) =>
      renameGuest(project, guest.id, { [field]: cleaned }),
    );
    if (!changed) {
      toast.error(t("table.needsName"));
    }
  }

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
      value={draft ?? stored}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={onKeyDown}
      readOnly={readOnly}
      maxLength={80}
      className="h-8 border-transparent bg-transparent shadow-none hover:border-input focus-visible:border-ring"
    />
  );
}
