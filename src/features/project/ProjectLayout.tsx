import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import {
  DownloadIcon,
  EyeIcon,
  RotateCwIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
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
  needsBackupReminder,
  projectBackupFileName,
  serializeBackup,
} from "@/domain/backup.ts";
import { STEPS } from "@/domain/steps.ts";
import { APP_VERSION } from "@/lib/appVersion.ts";
import { downloadTextFile } from "@/storage/download.ts";
import { tabsAreKeptApart } from "@/storage/projectLock.ts";
import { setLastStep } from "@/storage/settings.ts";
import {
  closeProject,
  deleteUnreadableCopy,
  downloadUnreadableCopy,
  markOpenProjectBackedUp,
  openProject,
} from "@/store/projectSession.ts";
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
  const readOnly = useSessionStore((state) => state.readOnly);
  const project = useProject();

  useEffect(() => {
    void openProject(projectId);
    return () => {
      void closeProject();
    };
  }, [projectId]);

  // The step on the screen is remembered, so "Continue" in the project list
  // returns to it. A tab that only looks at the project does not count.
  const step = useRouterState({
    select: (state) =>
      STEPS.find((each) => state.location.pathname.endsWith(`/${each}`)),
  });
  const editing =
    sessionProjectId === projectId && status === "ready" && !readOnly;
  useEffect(() => {
    if (editing && step) {
      setLastStep(step);
    }
  }, [editing, step]);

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

  if (status === "failed") {
    return (
      <StatusScreen title={t("openFailed.title")} body={t("openFailed.body")}>
        <Button variant="outline" onClick={() => window.location.reload()}>
          <RotateCwIcon />
          {t("openFailed.reload")}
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
  const setAside = useSessionStore((state) => state.unreadableCopy);
  const project = useProject();
  // The time is read once, when the project opens, so the notice does not
  // appear in the middle of the work.
  const [openedAt] = useState(() => new Date());
  const [postponed, setPostponed] = useState(false);
  // The browser keeps two tabs apart only on a secure address. Elsewhere
  // the user is told once per opened project.
  const [understood, setUnderstood] = useState(false);
  const oneTabOnly = !readOnly && !understood && !tabsAreKeptApart();
  const remind =
    !readOnly &&
    !failed &&
    !postponed &&
    project !== null &&
    needsBackupReminder(project, openedAt);
  if (!readOnly && !failed && !remind && !setAside && !oneTabOnly) {
    return null;
  }
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 px-6 pt-4">
      <ReadOnlyNotice />
      {oneTabOnly && <OneTabNotice onDismiss={() => setUnderstood(true)} />}
      <SaveErrorNotice />
      <UnreadableCopyNotice />
      {remind && <BackupReminder onPostpone={() => setPostponed(true)} />}
    </div>
  );
}

/**
 * Offers a backup of a project that has gone a week without one. The
 * project lives in this browser only, so the backup file is its only copy.
 */
function BackupReminder({ onPostpone }: { onPostpone: () => void }) {
  const { t } = useTranslation("project");
  const project = useProject();
  if (!project) {
    return null;
  }
  return (
    <Alert data-testid="backup-reminder">
      <DownloadIcon />
      <AlertTitle>{t("backupReminder.title")}</AlertTitle>
      <AlertDescription>{t("backupReminder.body")}</AlertDescription>
      <AlertAction className="flex gap-2">
        <Button variant="ghost" size="sm" onClick={onPostpone}>
          {t("backupReminder.later")}
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            downloadTextFile(
              projectBackupFileName(project),
              serializeBackup(createBackup([project], APP_VERSION)),
              "application/json",
            );
            markOpenProjectBackedUp();
          }}
        >
          <DownloadIcon />
          {t("backupReminder.download")}
        </Button>
      </AlertAction>
    </Alert>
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

/**
 * Shown when an unsaved copy of the project could not be read. The copy was
 * set aside, not deleted: the user can download it, and removes it when it
 * is no longer needed.
 */
function UnreadableCopyNotice() {
  const { t } = useTranslation("project");
  const present = useSessionStore((state) => state.unreadableCopy);
  if (!present) {
    return null;
  }
  return (
    <Alert data-testid="unreadable-copy-notice">
      <TriangleAlertIcon />
      <AlertTitle>{t("unreadableCopy.title")}</AlertTitle>
      <AlertDescription>{t("unreadableCopy.body")}</AlertDescription>
      <AlertAction className="flex gap-2">
        <Button variant="ghost" size="sm" onClick={deleteUnreadableCopy}>
          {t("unreadableCopy.delete")}
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => downloadUnreadableCopy()}
        >
          <DownloadIcon />
          {t("unreadableCopy.download")}
        </Button>
      </AlertAction>
    </Alert>
  );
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
 * Shown where the browser cannot keep two tabs on one project apart: on an
 * address that is not secure it offers no locks, so a second tab would
 * edit too and each save of one tab would undo the work of the other.
 */
function OneTabNotice({ onDismiss }: { onDismiss: () => void }) {
  const { t } = useTranslation("project");
  return (
    <Alert data-testid="one-tab-notice">
      <TriangleAlertIcon />
      <AlertTitle>{t("oneTab.title")}</AlertTitle>
      <AlertDescription>{t("oneTab.body")}</AlertDescription>
      <AlertAction>
        <Button variant="outline" size="sm" onClick={onDismiss}>
          {t("oneTab.dismiss")}
        </Button>
      </AlertAction>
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
