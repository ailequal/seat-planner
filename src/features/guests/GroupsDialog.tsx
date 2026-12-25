import { PlusIcon, Trash2Icon } from "lucide-react";
import { type FormEvent, type KeyboardEvent, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  addGroup,
  changeGroup,
  groupSizes,
  removeGroup,
} from "@/domain/groups.ts";
import { cleanName } from "@/domain/guests.ts";
import { type Group, GROUP_COLORS, type GroupColor } from "@/domain/project.ts";
import { useCommitOnLeave } from "@/features/shell/pendingInput.ts";
import { toast } from "@/features/shell/toast.ts";
import { SELECT_CLASS } from "@/lib/selectClass.ts";
import {
  changeProject,
  editProject,
  useProject,
} from "@/store/projectStore.ts";

import { GroupDot } from "./GroupDot.tsx";

/** The id of the field that takes the name of a new group. */
const NEW_GROUP_FIELD = "new-group-name";

/**
 * The groups of the project: add one, rename it, change its color or
 * delete it.
 *
 * Each change is kept at once, as one undo step. The dialog has no "Save":
 * closing it and pressing Undo takes back the last change.
 */
export function GroupsDialog({
  open,
  onOpenChange,
  readOnly,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** In a tab that cannot edit, the groups are shown and nothing changes. */
  readOnly: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Mounted only while open, so the form is empty each time. */}
      {open && (
        <GroupsContent readOnly={readOnly} onDone={() => onOpenChange(false)} />
      )}
    </Dialog>
  );
}

function GroupsContent({
  readOnly,
  onDone,
}: {
  readOnly: boolean;
  onDone: () => void;
}) {
  const { t } = useTranslation("guests");
  const project = useProject();
  const [name, setName] = useState("");
  const [problem, setProblem] = useState<"no-name" | "duplicate" | null>(null);
  const sizes = useMemo(
    () => (project ? groupSizes(project) : new Map<string, number>()),
    [project],
  );
  const groups = project?.groups ?? [];

  function add(event: FormEvent) {
    event.preventDefault();
    if (!project) {
      return;
    }
    const result = addGroup(project, name);
    if (!result.ok) {
      setProblem(result.reason === "duplicate" ? "duplicate" : "no-name");
      return;
    }
    if (!changeProject(result.change)) {
      return;
    }
    toast.success(t("messages.groupAdded", { name: result.group.name }));
    setName("");
    setProblem(null);
  }

  return (
    <DialogContent
      className="sm:max-w-xl"
      onEscapeKeyDown={(event) => {
        // Escape in a name that is being typed brings back the stored
        // name. The dialog stays open, and the next Escape closes it.
        if (
          event.target instanceof HTMLElement &&
          event.target.dataset.draft === "true"
        ) {
          event.preventDefault();
        }
      }}
    >
      <DialogHeader>
        <DialogTitle>{t("groups.title")}</DialogTitle>
        <DialogDescription>
          {readOnly ? t("groups.readOnly") : t("groups.description")}
        </DialogDescription>
      </DialogHeader>

      {groups.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("groups.empty")}</p>
      ) : (
        <ul
          className="grid max-h-[45vh] gap-2 overflow-y-auto pr-1"
          data-testid="group-list"
        >
          {groups.map((group) => (
            <GroupRow
              key={group.id}
              group={group}
              members={sizes.get(group.id) ?? 0}
              readOnly={readOnly}
            />
          ))}
        </ul>
      )}

      {!readOnly && (
        <form onSubmit={add} className="grid gap-2" noValidate>
          <Label htmlFor={NEW_GROUP_FIELD}>{t("groups.newName")}</Label>
          <div className="flex gap-2">
            <Input
              id={NEW_GROUP_FIELD}
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setProblem(null);
              }}
              placeholder={t("groups.newPlaceholder")}
              maxLength={40}
              aria-invalid={problem !== null}
              aria-describedby={problem ? "new-group-problem" : undefined}
            />
            <Button type="submit" variant="outline">
              <PlusIcon />
              {t("groups.add")}
            </Button>
          </div>
          {problem && (
            <p
              id="new-group-problem"
              role="alert"
              className="text-sm text-destructive"
            >
              {t(`groups.errors.${problem}`)}
            </p>
          )}
        </form>
      )}

      <DialogFooter>
        <Button onClick={onDone}>{t("groups.done")}</Button>
      </DialogFooter>
    </DialogContent>
  );
}

/** One group: its dot, its name, its color, its size and a delete button. */
function GroupRow({
  group,
  members,
  readOnly,
}: {
  group: Group;
  members: number;
  readOnly: boolean;
}) {
  const { t } = useTranslation("guests");
  const [draft, setDraft] = useState<string | null>(null);

  /** Keeps the typed name, or says why it cannot be kept. */
  function commit() {
    if (draft === null) {
      return;
    }
    const typed = draft;
    setDraft(null);
    if (cleanName(typed) === group.name) {
      return;
    }
    let reason: "no-name" | "duplicate" | null = null;
    editProject((current) => {
      const result = changeGroup(current, group.id, { name: typed });
      if (result.ok) {
        return result.change;
      }
      if (result.reason === "no-name" || result.reason === "duplicate") {
        reason = result.reason;
      }
      return null;
    });
    if (reason !== null) {
      toast.error(t(`groups.errors.${reason as "no-name" | "duplicate"}`));
    }
  }

  useCommitOnLeave(commit);

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.currentTarget.blur();
    } else if (event.key === "Escape" && draft !== null) {
      // The first Escape brings back the stored name. The dialog sees the
      // mark on the field and stays open.
      setDraft(null);
    }
  }

  return (
    <li className="flex items-center gap-2" data-testid="group-row">
      <GroupDot color={group.color} />
      <Input
        aria-label={t("groups.name", { name: group.name })}
        value={draft ?? group.name}
        data-draft={draft !== null}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={onKeyDown}
        readOnly={readOnly}
        maxLength={40}
        className="h-8 min-w-0 flex-1"
      />
      <select
        aria-label={t("groups.color", { name: group.name })}
        value={group.color}
        disabled={readOnly}
        onChange={(event) => {
          const color = event.target.value as GroupColor;
          editProject((current) => {
            const result = changeGroup(current, group.id, { color });
            return result.ok ? result.change : null;
          });
        }}
        className={`${SELECT_CLASS} w-28`}
      >
        {GROUP_COLORS.map((color) => (
          <option key={color} value={color}>
            {t(`groups.colors.${color}`)}
          </option>
        ))}
      </select>
      <span
        className="w-20 shrink-0 text-right text-sm text-muted-foreground tabular-nums"
        data-testid="group-size"
      >
        {t("groups.members", { count: members })}
      </span>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t("groups.delete", { name: group.name })}
        disabled={readOnly}
        onClick={() => {
          if (editProject((current) => removeGroup(current, group.id))) {
            toast.success(t("messages.groupDeleted", { name: group.name }));
            // The row goes away with its button. The focus moves to the
            // field for a new group, so the keyboard keeps its place.
            document.getElementById(NEW_GROUP_FIELD)?.focus();
          }
        }}
      >
        <Trash2Icon />
      </Button>
    </li>
  );
}
