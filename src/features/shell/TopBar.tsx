import { Link, useParams } from "@tanstack/react-router";
import { CircleHelpIcon } from "lucide-react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { ProjectSettingsButton } from "@/features/project/ProjectSettingsDialog.tsx";
import { useProject } from "@/store/projectStore.ts";

import { LanguageSwitch } from "./LanguageSwitch.tsx";
import { SaveIndicator } from "./SaveIndicator.tsx";
import { StepNavigation } from "./StepNavigation.tsx";
import { UndoRedoButtons } from "./UndoRedoButtons.tsx";

/**
 * The bar at the top of every screen.
 *
 * It always shows the application name, the language switch and the Help
 * link. While a project is open it also shows the project name, the four
 * steps, the save state and the undo and redo buttons.
 */
export function TopBar() {
  const { t } = useTranslation();
  const { projectId } = useParams({ strict: false });
  const project = useProject();
  const openProject = projectId && project?.id === projectId ? project : null;

  return (
    <header className="sticky top-0 z-40 border-b bg-background">
      <div className="flex h-14 items-center gap-4 px-4">
        <Link
          to="/"
          className="flex shrink-0 items-center gap-2 font-heading text-base font-semibold"
        >
          <img src="./favicon.svg" alt="" className="size-6" />
          {t("appName")}
        </Link>

        {openProject && (
          <>
            <ProjectSettingsButton project={openProject} />
            <StepNavigation project={openProject} />
          </>
        )}

        <div className="ml-auto flex shrink-0 items-center gap-1">
          {openProject && (
            <>
              <SaveIndicator />
              <UndoRedoButtons />
            </>
          )}
          <LanguageSwitch />
          <Button variant="ghost" size="sm" asChild>
            <Link to="/help">
              <CircleHelpIcon />
              {t("actions.help")}
            </Link>
          </Button>
        </div>
      </div>
    </header>
  );
}
