import { type FormEvent, useRef, useState } from "react";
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Units } from "@/domain/project.ts";
import { defaultUnitsForLocale } from "@/domain/units.ts";
import { UnitsField } from "@/features/project/UnitsField.tsx";

/** Asks for the name and the units of a new project. */
export function NewProjectDialog({
  open,
  onOpenChange,
  onCreate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreate: (input: { name: string; units: Units }) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Mounted only while open, so the form always starts empty. */}
      {open && (
        <NewProjectForm
          onCancel={() => onOpenChange(false)}
          onCreate={onCreate}
        />
      )}
    </Dialog>
  );
}

function NewProjectForm({
  onCancel,
  onCreate,
}: {
  onCancel: () => void;
  onCreate: (input: { name: string; units: Units }) => void;
}) {
  const { t } = useTranslation("projects");
  const { t: tCommon } = useTranslation();
  const [name, setName] = useState("");
  // A browser set to United States English starts with US units.
  const [units, setUnits] = useState<Units>(() =>
    defaultUnitsForLocale(navigator.language),
  );
  const [nameMissing, setNameMissing] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setNameMissing(true);
      // Put the cursor where the correction is needed.
      nameInput.current?.focus();
      return;
    }
    onCreate({ name: trimmedName, units });
  }

  return (
    <DialogContent>
      <form onSubmit={submit} className="grid gap-5" noValidate>
        <DialogHeader>
          <DialogTitle>{t("newDialog.title")}</DialogTitle>
          <DialogDescription>{t("newDialog.description")}</DialogDescription>
        </DialogHeader>

        <div className="grid gap-2">
          <Label htmlFor="new-project-name">{t("newDialog.nameLabel")}</Label>
          <Input
            ref={nameInput}
            id="new-project-name"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setNameMissing(false);
            }}
            placeholder={t("newDialog.namePlaceholder")}
            maxLength={80}
            aria-invalid={nameMissing}
            aria-describedby={
              nameMissing ? "new-project-name-error" : undefined
            }
            autoFocus
          />
          {nameMissing && (
            <p
              id="new-project-name-error"
              role="alert"
              className="text-sm text-destructive"
            >
              {t("newDialog.nameRequired")}
            </p>
          )}
        </div>

        <UnitsField id="new-project-units" value={units} onChange={setUnits} />

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>
            {tCommon("actions.cancel")}
          </Button>
          <Button type="submit">{tCommon("actions.create")}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}

/** Asks for the new name of a project. `currentName` is `null` while closed. */
export function RenameProjectDialog({
  currentName,
  onCancel,
  onRename,
}: {
  currentName: string | null;
  onCancel: () => void;
  onRename: (name: string) => void;
}) {
  return (
    <Dialog
      open={currentName !== null}
      onOpenChange={(open) => !open && onCancel()}
    >
      {currentName !== null && (
        <RenameProjectForm
          currentName={currentName}
          onCancel={onCancel}
          onRename={onRename}
        />
      )}
    </Dialog>
  );
}

function RenameProjectForm({
  currentName,
  onCancel,
  onRename,
}: {
  currentName: string;
  onCancel: () => void;
  onRename: (name: string) => void;
}) {
  const { t } = useTranslation("projects");
  const { t: tCommon } = useTranslation();
  const [name, setName] = useState(currentName);
  const [nameMissing, setNameMissing] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setNameMissing(true);
      nameInput.current?.focus();
      return;
    }
    if (trimmedName === currentName) {
      onCancel();
      return;
    }
    onRename(trimmedName);
  }

  return (
    <DialogContent>
      <form onSubmit={submit} className="grid gap-5" noValidate>
        <DialogHeader>
          <DialogTitle>{t("renameDialog.title")}</DialogTitle>
          <DialogDescription>{t("renameDialog.description")}</DialogDescription>
        </DialogHeader>

        <div className="grid gap-2">
          <Label htmlFor="rename-project-name">
            {t("newDialog.nameLabel")}
          </Label>
          <Input
            ref={nameInput}
            id="rename-project-name"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setNameMissing(false);
            }}
            maxLength={80}
            aria-invalid={nameMissing}
            aria-describedby={
              nameMissing ? "rename-project-name-error" : undefined
            }
            autoFocus
          />
          {nameMissing && (
            <p
              id="rename-project-name-error"
              role="alert"
              className="text-sm text-destructive"
            >
              {t("newDialog.nameRequired")}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>
            {tCommon("actions.cancel")}
          </Button>
          <Button type="submit">{tCommon("actions.save")}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}

/**
 * Asks to confirm the deletion of a project. `target` is `null` while closed.
 * A record that cannot be read has no name to show.
 */
export function DeleteProjectDialog({
  target,
  onCancel,
  onConfirm,
}: {
  target: { name: string | null } | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation("projects");
  const { t: tCommon } = useTranslation();

  return (
    <AlertDialog
      open={target !== null}
      onOpenChange={(open) => !open && onCancel()}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {target?.name
              ? t("deleteDialog.title", { name: target.name })
              : t("deleteDialog.titleUnreadable")}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t("deleteDialog.body")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{tCommon("actions.cancel")}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onConfirm}>
            {t("deleteDialog.confirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Explains why a backup file was refused, and that nothing was changed. */
export function RestoreErrorDialog({
  message,
  onClose,
}: {
  message: string | null;
  onClose: () => void;
}) {
  const { t } = useTranslation("projects");
  const { t: tCommon } = useTranslation();

  return (
    <AlertDialog
      open={message !== null}
      onOpenChange={(open) => !open && onClose()}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("restoreErrors.title")}</AlertDialogTitle>
          <AlertDialogDescription>
            {message} {t("restoreErrors.nothingChanged")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogAction onClick={onClose}>
            {tCommon("actions.close")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
