import { Link } from "@tanstack/react-router";
import { ArrowRightIcon, HammerIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { type Step, STEPS } from "@/domain/steps.ts";
import { STEP_ROUTES } from "@/features/shell/stepRoutes.ts";

/**
 * The common frame of a step: its title, one sentence that says what the
 * step is for, its content, and a button to the next step.
 *
 * Steps that are not built yet pass no content and show a notice instead.
 */
export function StepScreen({
  step,
  projectId,
  children,
  wide = false,
}: {
  step: Step;
  projectId: string;
  children?: ReactNode;
  /** A screen with a wide table uses more of the window. */
  wide?: boolean;
}) {
  const { t } = useTranslation("project");
  const { t: tCommon } = useTranslation();
  const nextStep = STEPS[STEPS.indexOf(step) + 1];

  return (
    <section
      aria-labelledby="step-title"
      className={`mx-auto flex w-full flex-col gap-6 p-6 ${
        wide ? "max-w-7xl" : "max-w-5xl"
      }`}
    >
      <header className="flex flex-col gap-2">
        <h1 id="step-title" className="font-heading text-2xl font-semibold">
          {t(`${step}.title`)}
        </h1>
        <p className="max-w-2xl text-muted-foreground">
          {t(`${step}.purpose`)}
        </p>
      </header>

      {children ?? (
        <div className="flex items-center gap-3 rounded-lg border border-dashed p-6 text-muted-foreground">
          <HammerIcon aria-hidden className="size-5 shrink-0" />
          <p>{t("comingLater")}</p>
        </div>
      )}

      {nextStep && (
        <div>
          <Button asChild variant="outline">
            <Link to={STEP_ROUTES[nextStep]} params={{ projectId }}>
              {t("next", { step: tCommon(`steps.${nextStep}`) })}
              <ArrowRightIcon />
            </Link>
          </Button>
        </div>
      )}
    </section>
  );
}
