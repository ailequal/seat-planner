import {
  AccessibilityIcon,
  BabyIcon,
  StickyNoteIcon,
  UtensilsIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { guestDetails } from "@/domain/guests.ts";
import type { Guest } from "@/domain/project.ts";

/**
 * Small marks for what is noted about a guest: a child, reduced mobility, a
 * meal, notes. Each mark says what it stands for when the pointer rests on
 * it, and to a screen reader. Nothing is drawn for a guest without details.
 */
export function GuestMarks({ guest }: { guest: Guest }) {
  const { t } = useTranslation("guests");
  const details = guestDetails(guest);
  if (
    !details.child &&
    !details.reducedMobility &&
    details.meal === "" &&
    details.notes === ""
  ) {
    return null;
  }
  return (
    <span
      data-testid="guest-marks"
      className="flex shrink-0 items-center gap-1 text-muted-foreground [&_svg]:size-3.5"
    >
      {details.child && (
        <Mark label={t("marks.child")}>
          <BabyIcon aria-hidden />
        </Mark>
      )}
      {details.reducedMobility && (
        <Mark label={t("marks.reducedMobility")}>
          <AccessibilityIcon aria-hidden />
        </Mark>
      )}
      {details.meal !== "" && (
        <Mark label={t("marks.meal", { meal: details.meal })}>
          <UtensilsIcon aria-hidden />
        </Mark>
      )}
      {details.notes !== "" && (
        <Mark label={t("marks.notes", { notes: details.notes })}>
          <StickyNoteIcon aria-hidden />
        </Mark>
      )}
    </span>
  );
}

function Mark({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span role="img" aria-label={label} title={label} className="inline-flex">
      {children}
    </span>
  );
}
