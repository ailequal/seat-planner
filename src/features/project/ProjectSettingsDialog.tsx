import { SettingsIcon } from "lucide-react";
import { type FormEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ProjectSchema, type Project, type Units } from "@/domain/project.ts";
import { changeProject } from "@/store/projectStore.ts";
import { useSessionStore } from "@/store/sessionStore.ts";

import { UnitsField } from "./UnitsField.tsx";

/**
 * The project name in the top bar. Clicking it opens the project settings:
 * name, units and date of the event.
 */
export function ProjectSettingsButton({ project }: { project: Project }) {
  const { t } = useTranslation("project");
  const readOnly = useSessionStore((state) => state.readOnly);
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="max-w-64 shrink"
          aria-label={`${t("settings.open")}: ${project.name}`}
          disabled={readOnly}
        >
          <span className="truncate" data-testid="project-name">
            {project.name}
          </span>
          <SettingsIcon />
        </Button>
      </DialogTrigger>
      {/* Mounted only while open, so the form always starts from the current values. */}
      {open && (
        <ProjectSettingsForm project={project} onDone={() => setOpen(false)} />
      )}
    </Dialog>
  );
}

/** Whether the text is a real calendar date written as YYYY-MM-DD. */
function isCalendarDate(text: string): boolean {
  return ProjectSchema.shape.eventDate.safeParse(text).success;
}

function ProjectSettingsForm({
  project,
  onDone,
}: {
  project: Project;
  onDone: () => void;
}) {
  const { t } = useTranslation("project");
  const { t: tCommon } = useTranslation();
  const [name, setName] = useState(project.name);
  const [units, setUnits] = useState<Units>(project.units);
  const [eventDate, setEventDate] = useState(project.eventDate ?? "");
  const [nameMissing, setNameMissing] = useState(false);
  const [dateInvalid, setDateInvalid] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);
  const dateInput = useRef<HTMLInputElement>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setNameMissing(true);
      nameInput.current?.focus();
      return;
    }

    // A browser lets a year have five or six digits. The project format
    // takes a calendar date with four.
    if (eventDate !== "" && !isCalendarDate(eventDate)) {
      setDateInvalid(true);
      dateInput.current?.focus();
      return;
    }

    const unchanged =
      trimmedName === project.name &&
      units === project.units &&
      eventDate === (project.eventDate ?? "");
    if (!unchanged) {
      // One edit, so one undo step brings back all three fields.
      changeProject({
        name: trimmedName,
        units,
        eventDate: eventDate || undefined,
      });
    }
    onDone();
  }

  return (
    <DialogContent>
      <form onSubmit={submit} className="grid gap-5" noValidate>
        <DialogHeader>
          <DialogTitle>{t("settings.title")}</DialogTitle>
          <DialogDescription>{t("settings.description")}</DialogDescription>
        </DialogHeader>

        <div className="grid gap-2">
          <Label htmlFor="project-settings-name">
            {t("settings.nameLabel")}
          </Label>
          <Input
            ref={nameInput}
            id="project-settings-name"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setNameMissing(false);
            }}
            maxLength={80}
            aria-invalid={nameMissing}
            aria-describedby={
              nameMissing ? "project-settings-name-error" : undefined
            }
            autoFocus
          />
          {nameMissing && (
            <p
              id="project-settings-name-error"
              role="alert"
              className="text-sm text-destructive"
            >
              {t("settings.nameRequired")}
            </p>
          )}
        </div>

        <UnitsField
          id="project-settings-units"
          value={units}
          onChange={setUnits}
        />

        <div className="grid gap-2">
          <Label htmlFor="project-settings-date">
            {t("settings.eventDateLabel")}
          </Label>
          <Input
            ref={dateInput}
            id="project-settings-date"
            type="date"
            min="1900-01-01"
            max="9999-12-31"
            value={eventDate}
            onChange={(event) => {
              setEventDate(event.target.value);
              setDateInvalid(false);
            }}
            aria-invalid={dateInvalid}
            aria-describedby={
              dateInvalid
                ? "project-settings-date-error"
                : "project-settings-date-hint"
            }
            className="w-fit"
          />
          {dateInvalid && (
            <p
              id="project-settings-date-error"
              role="alert"
              className="text-sm text-destructive"
            >
              {t("settings.eventDateInvalid")}
            </p>
          )}
          <p
            id="project-settings-date-hint"
            className="text-sm text-muted-foreground"
          >
            {t("settings.eventDateHint")}
          </p>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onDone}>
            {tCommon("actions.cancel")}
          </Button>
          <Button type="submit">{tCommon("actions.save")}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
