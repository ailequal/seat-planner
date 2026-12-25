import type { RowSelectionState } from "@tanstack/react-table";
import {
  MailCheckIcon,
  ScaleIcon,
  SearchIcon,
  TagsIcon,
  Trash2Icon,
  UnlinkIcon,
  UploadIcon,
  UsersIcon,
  UsersRoundIcon,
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { groupSizes, setGroupOfGuests } from "@/domain/groups.ts";
import {
  comparableName,
  countMeals,
  countReplies,
  fullName,
  removeGuests,
  setReplyOfGuests,
} from "@/domain/guests.ts";
import { guestPlaces } from "@/domain/planExport.ts";
import type { Guest, GuestReply, RuleKind } from "@/domain/project.ts";
import { setRule } from "@/domain/rules.ts";
import { Tip } from "@/features/guidance/Tip.tsx";
import { StepScreen } from "@/features/project/StepScreen.tsx";
import {
  changeProject,
  editProject,
  useProject,
} from "@/store/projectStore.ts";
import { useSessionStore } from "@/store/sessionStore.ts";
import { toast } from "@/features/shell/toast.ts";
import { currentLanguage } from "@/i18n/index.ts";
import { SELECT_CLASS } from "@/lib/selectClass.ts";

import { AddGuestForm } from "./AddGuestForm.tsx";
import { GroupDot } from "./GroupDot.tsx";
import { GroupsDialog } from "./GroupsDialog.tsx";
import { GuestTable } from "./GuestTable.tsx";
import { ImportGuestsDialog } from "./ImportGuestsDialog.tsx";
import { RulesDialog } from "./RulesDialog.tsx";

/** The choice of the group filter that shows the guests without a group. */
const NO_GROUP = "none";

/** The choices of the reply filter. Empty shows every guest. */
type ReplyFilter = "" | "none" | GuestReply;
const REPLY_FILTERS = ["none", "yes", "no"] as const;

/**
 * Step 1: the guest list. Guests come from a CSV file, from pasted names or
 * from the form, and can be searched, sorted, renamed, put in groups and
 * deleted. The reply to the invitation, the meal, the marks and the notes
 * of a guest are edited in the table. Two selected guests can be kept together or apart, and the rules
 * of the project have their own dialog.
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
  const [managingGroups, setManagingGroups] = useState(false);
  const [managingRules, setManagingRules] = useState(false);
  const [chosenGroup, setChosenGroup] = useState("");
  const [replyFilter, setReplyFilter] = useState<ReplyFilter>("");
  /** The guest whose row has the keyboard focus, if any. */
  const [activeGuestId, setActiveGuestId] = useState<string | null>(null);
  const language = currentLanguage();

  const guests = useMemo(() => project?.guests ?? [], [project?.guests]);
  const groups = project?.groups ?? [];
  const sizes = useMemo(
    () => (project ? groupSizes(project) : new Map<string, number>()),
    [project],
  );
  // A group can disappear while it is the filter, for example through Undo.
  const groupFilter =
    chosenGroup === NO_GROUP || groups.some((group) => group.id === chosenGroup)
      ? chosenGroup
      : "";
  const replies = useMemo(() => countReplies(guests), [guests]);
  // The guests the list shows: those of the chosen group and with the
  // chosen reply whose name holds what was typed in the search field. The
  // selection and its buttons work on these, so nothing is deleted or
  // moved that is not in sight.
  //
  // The guest whose row is in use stays, whatever the two filters say.
  // Otherwise a guest would vanish the moment their group or their reply
  // is changed in their row, before the wanted one is reached with the
  // arrow keys.
  const shownGuests = useMemo(() => {
    const query = comparableName(search);
    const inGroup = (guest: Guest) =>
      groupFilter === "" ||
      (groupFilter === NO_GROUP
        ? guest.groupId === undefined
        : guest.groupId === groupFilter);
    const withReply = (guest: Guest) =>
      replyFilter === "" || (guest.reply ?? "none") === replyFilter;
    return guests.filter(
      (guest) =>
        (guest.id === activeGuestId || (inGroup(guest) && withReply(guest))) &&
        (query === "" || comparableName(fullName(guest)).includes(query)),
    );
  }, [guests, groupFilter, replyFilter, activeGuestId, search]);
  // The meals of every guest, not only of those the filter shows.
  const meals = useMemo(
    () => countMeals(guests, language).map((entry) => entry.meal),
    [guests, language],
  );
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
  // Ids of selected guests that are in the list. A guest can disappear
  // while it is selected, through Undo or because it left the group that
  // the filter shows. The buttons of the selection act on what is seen.
  const shownIds = new Set(shownGuests.map((guest) => guest.id));
  const selectedIds = Object.keys(selection).filter(
    (id) => selection[id] && shownIds.has(id),
  );

  /** Puts the selected guests in a group, or in none, as one undo step. */
  function moveSelection(groupId: string | null) {
    // The guests who are in that group already do not move.
    const count = guests.filter(
      (guest) =>
        selectedIds.includes(guest.id) && (guest.groupId ?? null) !== groupId,
    ).length;
    if (
      !editProject((current) => setGroupOfGuests(current, selectedIds, groupId))
    ) {
      return;
    }
    const group = groups.find((candidate) => candidate.id === groupId);
    toast.success(
      group
        ? t("messages.movedToGroup", { count, name: group.name })
        : t("messages.removedFromGroup", { count }),
    );
  }

  /** Sets the reply of the selected guests, as one undo step. */
  function replyForSelection(reply: GuestReply | "") {
    // The guests who gave that reply already do not change.
    const changed = guests.filter(
      (guest) =>
        selectedIds.includes(guest.id) && (guest.reply ?? "") !== reply,
    );
    // A guest who says no leaves their table.
    const unseated =
      reply === "no"
        ? changed.filter((guest) => places.get(guest.id)?.table).length
        : 0;
    if (
      !editProject((current) => setReplyOfGuests(current, selectedIds, reply))
    ) {
      return;
    }
    const label = t(`replies.${reply || "none"}`);
    toast.success(
      [
        t("messages.replySet", { count: changed.length, reply: label }),
        ...(unseated > 0
          ? [t("messages.leftTables", { count: unseated })]
          : []),
      ].join(" "),
    );
  }

  /** Sets a rule between the two selected guests, as one undo step. */
  function keep(kind: RuleKind) {
    const [first, second] = selectedIds;
    if (!project || first === undefined || second === undefined) {
      return;
    }
    const result = setRule(project, first, second, kind);
    if (!result.ok) {
      toast.error(t("rules.errors.no-change"));
      return;
    }
    if (!changeProject(result.change)) {
      return;
    }
    const name = (id: string) => {
      const guest = guests.find((candidate) => candidate.id === id);
      return guest ? fullName(guest) : "";
    };
    toast.success(
      t(`messages.rule.${kind}`, { first: name(first), second: name(second) }),
    );
  }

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
    <StepScreen step="guests" projectId={projectId} wide>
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
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={() => setManagingGroups(true)}
            // A tab that cannot edit may still look at the groups.
            disabled={readOnly && groups.length === 0}
          >
            <TagsIcon />
            {t("groups.manage")}
          </Button>
          <Button
            variant="outline"
            onClick={() => setManagingRules(true)}
            disabled={
              readOnly ? (project?.rules.length ?? 0) === 0 : guests.length < 2
            }
          >
            <ScaleIcon />
            {t("rules.manage", { count: project?.rules.length ?? 0 })}
          </Button>
          <Button onClick={() => setImporting(true)} disabled={readOnly}>
            <UploadIcon />
            {t("import")}
          </Button>
        </div>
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
              {groups.length > 0 && (
                <select
                  aria-label={t("groups.filter")}
                  value={groupFilter}
                  onChange={(event) => {
                    setChosenGroup(event.target.value);
                    setActiveGuestId(null);
                  }}
                  className={`${SELECT_CLASS} w-48`}
                >
                  <option value="">{t("groups.all")}</option>
                  {groups.map((group) => (
                    <option key={group.id} value={group.id}>
                      {t("groups.filterOption", {
                        name: group.name,
                        count: sizes.get(group.id) ?? 0,
                      })}
                    </option>
                  ))}
                  <option value={NO_GROUP}>{t("groups.none")}</option>
                </select>
              )}
              <select
                aria-label={t("replies.filter")}
                value={replyFilter}
                onChange={(event) => {
                  setReplyFilter(event.target.value as ReplyFilter);
                  setActiveGuestId(null);
                }}
                className={`${SELECT_CLASS} w-48`}
              >
                <option value="">{t("replies.all")}</option>
                {REPLY_FILTERS.map((reply) => (
                  <option key={reply} value={reply}>
                    {t("replies.filterOption", {
                      label: t(`replies.${reply}`),
                      count: replies[reply],
                    })}
                  </option>
                ))}
              </select>
              <p
                className="text-sm text-muted-foreground"
                data-testid="guest-count"
                aria-live="polite"
              >
                {[
                  t("count", { count: guests.length }),
                  ...(replies.no > 0
                    ? [t("replies.notComingCount", { count: replies.no })]
                    : []),
                ].join(", ")}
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
                {selectedIds.length === 2 && (
                  <>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => keep("together")}
                    >
                      <UsersRoundIcon />
                      {t("rules.keepTogether")}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => keep("apart")}
                    >
                      <UnlinkIcon />
                      {t("rules.keepApart")}
                    </Button>
                  </>
                )}
                {groups.length > 0 && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" size="sm">
                        <TagsIcon />
                        {t("groups.moveTo")}
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {groups.map((group) => (
                        <DropdownMenuItem
                          key={group.id}
                          onSelect={() => moveSelection(group.id)}
                        >
                          <GroupDot color={group.color} />
                          {group.name}
                        </DropdownMenuItem>
                      ))}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onSelect={() => moveSelection(null)}>
                        {t("groups.none")}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="sm">
                      <MailCheckIcon />
                      {t("replies.set")}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {(["yes", "no", ""] as const).map((reply) => (
                      <DropdownMenuItem
                        key={reply}
                        onSelect={() => replyForSelection(reply)}
                      >
                        {t(`replies.${reply || "none"}`)}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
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
            guests={shownGuests}
            groups={groups}
            meals={meals}
            // The row in use matters only while a filter could hide it.
            onActiveGuest={
              groupFilter === "" && replyFilter === ""
                ? undefined
                : setActiveGuestId
            }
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
      <GroupsDialog
        open={managingGroups}
        onOpenChange={setManagingGroups}
        readOnly={readOnly}
      />
      <RulesDialog
        open={managingRules}
        onOpenChange={setManagingRules}
        readOnly={readOnly}
      />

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
