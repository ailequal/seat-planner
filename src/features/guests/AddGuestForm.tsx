import { PlusIcon } from "lucide-react";
import { type FormEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  addGuests,
  cleanGuestName,
  fullName,
  type GuestName,
  guestKey,
  hasName,
} from "@/domain/guests.ts";
import { toast } from "@/features/shell/toast.ts";
import { SELECT_CLASS } from "@/lib/selectClass.ts";
import { editProject, useProject } from "@/store/projectStore.ts";

/**
 * Adds one guest by hand. After adding, the form is emptied and the cursor
 * returns to the first field, so a list of names can be typed in a row.
 *
 * A name that is already in the list asks for confirmation instead of being
 * added silently or refused.
 *
 * When the project has groups, the form has a list of them. Its choice
 * stays after adding, so the members of one group can be typed in a row.
 */
export function AddGuestForm({ disabled }: { disabled: boolean }) {
  const { t } = useTranslation("guests");
  const project = useProject();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [chosenGroup, setChosenGroup] = useState("");
  const groups = project?.groups ?? [];
  const groupId = groups.some((group) => group.id === chosenGroup)
    ? chosenGroup
    : undefined;
  const [problem, setProblem] = useState<"missing" | "duplicate" | null>(null);
  const firstInput = useRef<HTMLInputElement>(null);

  function add(name: GuestName) {
    editProject((current) => addGuests(current, [{ ...name, groupId }]));
    toast.success(t("messages.added", { name: fullName(name) }));
    setFirstName("");
    setLastName("");
    setProblem(null);
    firstInput.current?.focus();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const name = cleanGuestName({ firstName, lastName });
    if (!hasName(name)) {
      setProblem("missing");
      firstInput.current?.focus();
      return;
    }
    const key = guestKey(name);
    const exists = project?.guests.some((guest) => guestKey(guest) === key);
    if (exists && problem !== "duplicate") {
      setProblem("duplicate");
      return;
    }
    add(name);
  }

  function edit(setter: (value: string) => void, value: string) {
    setter(value);
    setProblem(null);
  }

  const pendingName = fullName({ firstName, lastName });

  return (
    <form
      onSubmit={submit}
      aria-label={t("add.title")}
      className="grid gap-2"
      noValidate
    >
      <div className="flex flex-wrap items-end gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="add-guest-first-name">{t("add.firstName")}</Label>
          <Input
            ref={firstInput}
            id="add-guest-first-name"
            value={firstName}
            onChange={(event) => edit(setFirstName, event.target.value)}
            maxLength={80}
            disabled={disabled}
            aria-invalid={problem === "missing"}
            aria-describedby={problem ? "add-guest-problem" : undefined}
            className="w-48"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="add-guest-last-name">{t("add.lastName")}</Label>
          <Input
            id="add-guest-last-name"
            value={lastName}
            onChange={(event) => edit(setLastName, event.target.value)}
            maxLength={80}
            disabled={disabled}
            aria-invalid={problem === "missing"}
            aria-describedby={problem ? "add-guest-problem" : undefined}
            className="w-48"
          />
        </div>
        {groups.length > 0 && (
          <div className="grid gap-1.5">
            <Label htmlFor="add-guest-group">{t("add.group")}</Label>
            <select
              id="add-guest-group"
              value={groupId ?? ""}
              onChange={(event) => setChosenGroup(event.target.value)}
              disabled={disabled}
              className={`${SELECT_CLASS} h-9 w-40`}
            >
              <option value="">{t("groups.none")}</option>
              {groups.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <Button type="submit" variant="outline" disabled={disabled}>
          <PlusIcon />
          {problem === "duplicate" ? t("add.addAnyway") : t("add.submit")}
        </Button>
      </div>
      {problem && (
        <p
          id="add-guest-problem"
          role="alert"
          className={`text-sm ${problem === "missing" ? "text-destructive" : ""}`}
        >
          {problem === "missing"
            ? t("add.nameRequired")
            : t("add.duplicate", { name: pendingName })}
        </p>
      )}
    </form>
  );
}
