import { ShieldCheckIcon } from "lucide-react";
import { useRef, useState } from "react";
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
import { STEPS } from "@/domain/steps.ts";
import { LanguageSwitch } from "@/features/shell/LanguageSwitch.tsx";
import { hasSeenWelcome, markWelcomeSeen } from "@/storage/settings.ts";

/**
 * Shown once, on the first visit in a browser. It explains the four steps in
 * four sentences and says where the data lives.
 *
 * `onStart` is called when the user chooses to start a new project, and
 * `onSample` when they choose to look around the sample project first.
 */
export function WelcomeDialog({
  onStart,
  onSample,
}: {
  onStart: () => void;
  onSample: () => void;
}) {
  const { t } = useTranslation("help");
  const { t: tProjects } = useTranslation("projects");
  const { t: tCommon } = useTranslation();
  const [open, setOpen] = useState(() => !hasSeenWelcome());
  const startButton = useRef<HTMLButtonElement>(null);

  function close() {
    markWelcomeSeen();
    setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent
        data-testid="welcome-dialog"
        className="sm:max-w-md"
        // The keyboard starts on the main action, not on the first link.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          startButton.current?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>{t("welcome.title")}</DialogTitle>
          <DialogDescription>{t("welcome.intro")}</DialogDescription>
        </DialogHeader>

        <ol className="grid list-decimal gap-2 pl-5 text-sm">
          {STEPS.map((step) => (
            <li key={step}>{t(`welcome.steps.${step}`)}</li>
          ))}
        </ol>

        <p className="flex items-start gap-2 rounded-md bg-muted p-3 text-sm">
          <ShieldCheckIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
          {t("welcome.privacy")}
        </p>

        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
          {tProjects("sample.hint")}
          <Button
            variant="link"
            className="h-auto p-0"
            onClick={() => {
              close();
              onSample();
            }}
          >
            {tProjects("sample.action")}
          </Button>
        </p>

        {/* The buttons go on a second line in a language where they are
            too long for one, so the dialog never grows past its frame. */}
        <DialogFooter className="sm:flex-wrap sm:justify-between">
          <LanguageSwitch />
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={close}>
              {tCommon("actions.close")}
            </Button>
            <Button
              ref={startButton}
              onClick={() => {
                close();
                onStart();
              }}
            >
              {t("welcome.start")}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
