import {
  CircleAlertIcon,
  CircleCheckIcon,
  EyeIcon,
  LoaderCircleIcon,
} from "lucide-react";
import { useTranslation } from "react-i18next";

import { useSessionStore } from "@/store/sessionStore.ts";

/**
 * Tells the user whether their latest change has reached browser storage:
 * "Saving", "Saved" or "Not saved". In a tab that may not edit, it says
 * "Read-only" instead.
 *
 * The text is announced to screen readers when it changes.
 */
export function SaveIndicator() {
  const { t } = useTranslation();
  const saveState = useSessionStore((state) => state.saveState);
  const readOnly = useSessionStore((state) => state.readOnly);
  const state = readOnly ? "readOnly" : saveState;

  const Icon = {
    saved: CircleCheckIcon,
    saving: LoaderCircleIcon,
    error: CircleAlertIcon,
    readOnly: EyeIcon,
  }[state];

  return (
    <span
      role="status"
      aria-live="polite"
      data-testid="save-state"
      data-state={state}
      className={`mr-2 flex items-center gap-1.5 text-sm ${
        state === "error"
          ? "font-medium text-destructive"
          : "text-muted-foreground"
      }`}
    >
      <Icon
        aria-hidden
        className={`size-4 ${state === "saving" ? "animate-spin" : ""}`}
      />
      {t(`saveState.${state}`)}
    </span>
  );
}
