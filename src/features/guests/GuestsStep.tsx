import type { RowSelectionState } from "@tanstack/react-table";
import {
  SearchIcon,
  Trash2Icon,
  UploadIcon,
  UsersIcon,
  XIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { removeGuests } from "@/domain/guests.ts";
import { guestPlaces } from "@/domain/planExport.ts";
import type { Guest } from "@/domain/project.ts";
import { Tip } from "@/features/guidance/Tip.tsx";
import { StepScreen } from "@/features/project/StepScreen.tsx";
import { editProject, useProject } from "@/store/projectStore.ts";
import { useSessionStore } from "@/store/sessionStore.ts";
import { toast } from "@/features/shell/toast.ts";

import { AddGuestForm } from "./AddGuestForm.tsx";
import { GuestTable } from "./GuestTable.tsx";
import { ImportGuestsDialog } from "./ImportGuestsDialog.tsx";

/**
 * Step 1: the guest list. Guests come from a CSV file, from pasted names or
 * from the form, and can be searched, sorted, renamed and deleted.
 */
export function GuestsStep({ projectId }: { projectId: string }) {
  const { t } = useTranslation("guests");
  const { t: tCommon } = useTranslation();
  const project = useProject();
  const readOnly = useSessionStore((state) => state.readOnly);
  const [importing, setImporting] = useState(false);
  const [search, setSearch] = useState("");
  const [selection, setSelection] = useState<RowSelectionState>({});
  const [deleting, setDeleting] = useState<string[] | null>(null);

  const guests = project?.guests ?? [];
  const places = useMemo(
    () =>
      new Map(
        (project ? guestPlaces(project) : []).map((place) => [
          place.guest.id,
          place,
        ]),
      ),
    [project],
  );
  // Ids of selected guests that still exist. A guest can disappear while it
  // is selected, for example through Undo.
  const existingIds = new Set(guests.map((guest) => guest.id));
  const selectedIds = Object.keys(selection).filter(
    (id) => selection[id] && existingIds.has(id),
  );

  function confirmDelete() {
    const ids = deleting ?? [];
    setDeleting(null);
    if (editProject((current) => removeGuests(current, ids))) {
      toast.success(t("messages.deleted", { count: ids.length }));
    }
    // Only the deleted guests leave the selection.
    setSelection((current) =>
      Object.fromEntries(
        Object.entries(current).filter(([id]) => !ids.includes(id)),
      ),
    );
  }

  return (
    <StepScreen step="guests" projectId={projectId}>
      <Tip
        name="guests-csv"
        title={t("tip.title")}
        dismissLabel={t("tip.dismiss")}
      >
        <p>{t("tip.body")}</p>
        <a
          href="./samples/guests.csv"
          download="guests-sample.csv"
          className="underline underline-offset-4"
        >
          {t("tip.sample")}
        </a>
      </Tip>

      {readOnly && <p className="text-muted-foreground">{t("readOnly")}</p>}

      <div className="flex flex-wrap items-end justify-between gap-4">
        <AddGuestForm disabled={readOnly} />
        <Button onClick={() => setImporting(true)} disabled={readOnly}>
          <UploadIcon />
          {t("import")}
        </Button>
      </div>

      {guests.length === 0 ? (
        <div className="flex flex-col items-center gap-4 rounded-lg border border-dashed px-6 py-14 text-center">
          <UsersIcon aria-hidden className="size-10 text-muted-foreground" />
          <h2 className="font-heading text-lg font-semibold">
            {t("empty.title")}
          </h2>
          <p className="max-w-md text-muted-foreground">{t("empty.body")}</p>
          <Button onClick={() => setImporting(true)} disabled={readOnly}>
            <UploadIcon />
            {t("empty.action")}
          </Button>
        </div>
      ) : (
        <div className="grid gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="relative">
                <SearchIcon
                  aria-hidden
                  className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  type="search"
                  aria-label={t("search.label")}
                  placeholder={t("search.placeholder")}
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  className="w-64 pl-8"
                />
              </div>
              <p
                className="text-sm text-muted-foreground"
                data-testid="guest-count"
                aria-live="polite"
              >
                {t("count", { count: guests.length })}
              </p>
            </div>

            {selectedIds.length > 0 && (
              <div
                className="flex items-center gap-2"
                data-testid="selection-bar"
              >
                <p className="text-sm">
                  {t("selection.selected", { count: selectedIds.length })}
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setDeleting(selectedIds)}
                >
                  <Trash2Icon />
                  {t("selection.delete")}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSelection({})}
                >
                  <XIcon />
                  {t("selection.clear")}
                </Button>
              </div>
            )}
          </div>

          <GuestTable
            guests={guests}
            places={places}
            search={search}
            selection={selection}
            onSelectionChange={setSelection}
            onDelete={(guest: Guest) => setDeleting([guest.id])}
            readOnly={readOnly}
          />
        </div>
      )}

      <ImportGuestsDialog open={importing} onOpenChange={setImporting} />

      <AlertDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("deleteDialog.title", { count: deleting?.length ?? 0 })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("deleteDialog.body")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tCommon("actions.cancel")}</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={confirmDelete}>
              {t("deleteDialog.confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </StepScreen>
  );
}
