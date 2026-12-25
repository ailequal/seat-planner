import { useFormatForDisplay } from "@tanstack/react-hotkeys";
import { useTranslation } from "react-i18next";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import { LISTED_SHORTCUTS, SHORTCUTS } from "./shortcuts.ts";

/**
 * The keyboard shortcuts and the mouse gestures of the venue editor, as two
 * lists. Shown in a dialog on the Venue step and as a section of the Help
 * page. The keys are written the way the user's system names them.
 */
export function ShortcutsList() {
  const { t } = useTranslation("venue");
  const formatForDisplay = useFormatForDisplay();

  const rows: { keys: string; action: string }[] = [
    ...LISTED_SHORTCUTS.map((name) => ({
      keys: formatForDisplay(SHORTCUTS[name]),
      action: t(`shortcuts.${name}`),
    })),
    { keys: t("shortcuts.arrowKeys"), action: t("shortcuts.nudge") },
    { keys: t("shortcuts.shiftArrowKeys"), action: t("shortcuts.nudgeLarge") },
  ];

  return (
    <div className="grid gap-4">
      <dl
        className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm"
        data-testid="shortcuts-list"
      >
        {rows.map((row) => (
          <div key={row.action} className="contents">
            <dt>
              <kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono text-xs whitespace-nowrap">
                {row.keys}
              </kbd>
            </dt>
            <dd>{row.action}</dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-1 text-sm">
        <h3 className="font-medium">{t("shortcuts.mouse")}</h3>
        <ul className="grid list-disc gap-1 pl-5 text-muted-foreground">
          <li>{t("shortcuts.mouseSelect")}</li>
          <li>{t("shortcuts.mouseMove")}</li>
          <li>{t("shortcuts.mousePan")}</li>
          <li>{t("shortcuts.mouseZoom")}</li>
        </ul>
      </div>
    </div>
  );
}

/** The list of shortcuts in a dialog. */
export function ShortcutsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation("venue");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("shortcuts.title")}</DialogTitle>
          <DialogDescription>{t("shortcuts.description")}</DialogDescription>
        </DialogHeader>
        <ShortcutsList />
      </DialogContent>
    </Dialog>
  );
}
