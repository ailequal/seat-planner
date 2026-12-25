import { Link } from "@tanstack/react-router";
import { CircleCheckIcon } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { Project } from "@/domain/project.ts";
import { completedSteps, STEPS } from "@/domain/steps.ts";

import { STEP_ROUTES } from "./stepRoutes.ts";

/**
 * The four steps of the open project, in order. The current step is
 * highlighted and a complete step shows a check mark. Every step can be
 * opened at any time.
 */
export function StepNavigation({ project }: { project: Project }) {
  const { t } = useTranslation();
  const completed = completedSteps(project);

  return (
    <nav aria-label={t("steps.navigation")} className="min-w-0">
      <ol className="flex items-center gap-1">
        {STEPS.map((step, index) => (
          <li key={step}>
            <Link
              to={STEP_ROUTES[step]}
              params={{ projectId: project.id }}
              data-complete={completed[step]}
              className="flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground"
              // The router marks the active link with aria-current="page".
              activeProps={{
                className: "bg-accent font-medium text-foreground",
              }}
            >
              {t("steps.numbered", {
                number: index + 1,
                name: t(`steps.${step}`),
              })}
              {completed[step] && (
                <>
                  <CircleCheckIcon
                    aria-hidden
                    className="size-4 text-primary"
                  />
                  <span className="sr-only">{t("steps.complete")}</span>
                </>
              )}
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}
