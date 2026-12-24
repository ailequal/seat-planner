import { Link, Outlet } from "@tanstack/react-router";
import { DownloadIcon, EyeIcon, TriangleAlertIcon } from "lucide-react";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";

import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  createBackup,
  projectBackupFileName,
  serializeBackup,
} from "@/domain/backup.ts";
import { APP_VERSION } from "@/lib/appVersion.ts";
import { downloadTextFile } from "@/storage/download.ts";
import { closeProject, openProject } from "@/store/projectSession.ts";
import { useProject } from "@/store/projectStore.ts";
import { useSessionStore } from "@/store/sessionStore.ts";

import { StatusScreen } from "./StatusScreen.tsx";

/**
 * The frame around the four steps of one project.
 *
 * It opens the project when the screen appears and closes it, saving first,
 * when the screen goes away. While the project is loading, missing or
 * unreadable, it shows a screen that says so instead of the steps.
 */
export function ProjectLayout({ projectId }: { projectId: string }) {
  const { t } = useTranslation("project");
  const { t: tCommon } = useTranslation();
  const status = useSessionStore((state) => state.status);
  const sessionProjectId = useSessionStore((state) => state.projectId);
  const project = useProject();

  useEffect(() => {
    void openProject(projectId);
    return () => {
      void closeProject();
    };
  }, [projectId]);

  const backToProjects = (
    <Button asChild>
      <Link to="/">{tCommon("actions.backToProjects")}</Link>
    </Button>
  );

  // The session may still describe the project that was open before.
  if (
    sessionProjectId !== projectId ||
    status === "idle" ||
    status === "loading"
  ) {
    return <StatusScreen title={t("loading")} busy />;
  }

  if (status === "not-found") {
    return (
      <StatusScreen title={t("notFound.title")} body={t("notFound.body")}>
        {backToProjects}
      </StatusScreen>
    );
  }

  if (status === "unreadable" || status === "newer-version") {
    return (
      <StatusScreen
        title={t("unreadable.title")}
        body={
          status === "newer-version"
            ? t("unreadable.bodyNewer")
            : t("unreadable.bodyDamaged")
        }
      >
        <Button variant="outline" onClick={downloadUnreadableRecord}>
          <DownloadIcon />
          {t("unreadable.download")}
        </Button>
        {backToProjects}
      </StatusScreen>
    );
  }

  if (!project) {
    return <StatusScreen title={t("loading")} busy />;
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ProjectNotices />
      <Outlet />
    </div>
  );
}

/** The notices that concern the whole project, above every step. */
function ProjectNotices() {
  const readOnly = useSessionStore((state) => state.readOnly);
  const failed = useSessionStore((state) => state.saveState === "error");
  if (!readOnly && !failed) {
    return null;
  }
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 px-6 pt-4">
      <ReadOnlyNotice />
      <SaveErrorNotice />
    </div>
  );
}

/** Downloads the stored record exactly as it is, so the user keeps a copy. */
function downloadUnreadableRecord() {
  const { unreadableRecord, projectId } = useSessionStore.getState();
  if (unreadableRecord !== undefined && projectId) {
    downloadTextFile(
      `seat-planner-record-${projectId}.json`,
      `${JSON.stringify(unreadableRecord, null, 2)}\n`,
      "application/json",
    );
  }
}

/** Shown in a tab that may not edit, because another tab has the project. */
function ReadOnlyNotice() {
  const { t } = useTranslation("project");
  const readOnly = useSessionStore((state) => state.readOnly);
  if (!readOnly) {
    return null;
  }
  return (
    <Alert data-testid="read-only-notice">
      <EyeIcon />
      <AlertTitle>{t("readOnly.title")}</AlertTitle>
      <AlertDescription>{t("readOnly.body")}</AlertDescription>
    </Alert>
  );
}

/**
 * Shown while the browser refuses to save. It explains what happened and
 * offers a backup of the project as it is in memory, which is the only place
 * that holds the latest changes at that moment.
 */
function SaveErrorNotice() {
  const { t } = useTranslation("project");
  const failed = useSessionStore((state) => state.saveState === "error");
  const project = useProject();
  if (!failed || !project) {
    return null;
  }

  return (
    <Alert variant="destructive" data-testid="save-error-notice">
      <TriangleAlertIcon />
      <AlertTitle>{t("saveError.title")}</AlertTitle>
      <AlertDescription>{t("saveError.body")}</AlertDescription>
      <AlertAction>
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            downloadTextFile(
              projectBackupFileName(project),
              serializeBackup(createBackup([project], APP_VERSION)),
              "application/json",
            )
          }
        >
          <DownloadIcon />
          {t("saveError.download")}
        </Button>
      </AlertAction>
    </Alert>
  );
}
