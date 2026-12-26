import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowRightIcon,
  DownloadIcon,
  FolderOpenIcon,
  PlusIcon,
  SparklesIcon,
  UploadIcon,
} from "lucide-react";
import { type ChangeEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import type { Units } from "@/domain/project.ts";
import { WelcomeDialog } from "@/features/guidance/WelcomeDialog.tsx";
import { StatusScreen } from "@/features/project/StatusScreen.tsx";
import { APP_VERSION } from "@/lib/appVersion.ts";
import { getLastProjectId, getLastStep } from "@/storage/settings.ts";
import { AuthorCredit } from "@/features/shell/AuthorCredit.tsx";
import { STEP_ROUTES } from "@/features/shell/stepRoutes.ts";
import { toast } from "@/features/shell/toast.ts";
import {
  backupProjects,
  createNewProject,
  deleteProject,
  downloadRawProject,
  duplicateProject,
  type LibraryResult,
  type ProjectSummary,
  renameProject,
  restoreBackup,
} from "@/store/projectLibrary.ts";

import { useOpenSample } from "./useOpenSample.ts";
import { ProjectCard, UnreadableProjectCard } from "./ProjectCard.tsx";
import {
  DeleteProjectDialog,
  NewProjectDialog,
  RenameProjectDialog,
  RestoreErrorDialog,
} from "./ProjectDialogs.tsx";
import { useProjectList } from "./useProjectList.ts";

/**
 * The first screen: every project stored in this browser, and the actions to
 * create, restore and back them up.
 */
export function ProjectListPage() {
  const { t } = useTranslation("projects");
  const navigate = useNavigate();
  const openSample = useOpenSample();
  const { state, refresh } = useProjectList();

  const [creating, setCreating] = useState(false);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(
    null,
  );
  const [deleting, setDeleting] = useState<{
    id: string;
    name: string | null;
  } | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  /** True while a new project is being stored. */
  const creatingNow = useRef(false);

  /** Shows the outcome of a change to one project and reloads the list. */
  async function report(
    result: LibraryResult,
    successMessage: string,
  ): Promise<void> {
    if (result.ok) {
      toast.success(successMessage);
    } else {
      toast.error(
        result.reason === "open-elsewhere"
          ? t("messages.openElsewhere")
          : result.reason === "newer-version"
            ? t("messages.newerVersion")
            : t("messages.notFound"),
      );
    }
    await refresh();
  }

  /** Runs a storage action and turns a refused write into a message. */
  async function guarded(action: () => Promise<void>): Promise<void> {
    try {
      await action();
    } catch {
      toast.error(t("messages.storageFailed"));
    }
  }

  function create(input: { name: string; units: Units }) {
    // A second Enter while the first project is being stored makes no
    // second project.
    if (creatingNow.current) {
      return;
    }
    creatingNow.current = true;
    void guarded(async () => {
      const projectId = await createNewProject(input);
      setCreating(false);
      toast.success(t("messages.created"));
      await navigate({
        to: "/projects/$projectId/guests",
        params: { projectId },
      });
    }).finally(() => {
      creatingNow.current = false;
    });
  }

  function rename(name: string) {
    const target = renaming;
    setRenaming(null);
    if (target) {
      void guarded(async () =>
        report(await renameProject(target.id, name), t("messages.renamed")),
      );
    }
  }

  function remove() {
    const target = deleting;
    setDeleting(null);
    if (target) {
      void guarded(async () =>
        report(await deleteProject(target.id), t("messages.deleted")),
      );
    }
  }

  function duplicate(projectId: string) {
    void guarded(async () => {
      const result = await duplicateProject(projectId);
      await report(result.ok ? { ok: true } : result, t("messages.duplicated"));
    });
  }

  function backUp(projectId?: string) {
    void guarded(async () => {
      const count = await backupProjects(APP_VERSION, projectId);
      // A project that cannot be read is not in a file of all projects.
      const leftOut =
        projectId === undefined && state.status === "ready"
          ? state.projects.filter((project) => project.status !== "ok").length
          : 0;
      if (count === 0) {
        toast.info(t("messages.nothingToBackUp"));
      } else if (leftOut > 0) {
        toast.success(
          [
            t("messages.backedUp", { count }),
            t("messages.backupLeftOut", { count: leftOut }),
          ].join(" "),
        );
      } else {
        toast.success(t("messages.backedUp", { count }));
      }
      await refresh();
    });
  }

  function restore(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Allow choosing the same file again later.
    event.target.value = "";
    if (!file) {
      return;
    }
    void guarded(async () => {
      let text: string;
      try {
        text = await file.text();
      } catch {
        setRestoreError(t("restoreErrors.unreadableFile"));
        return;
      }
      const result = await restoreBackup(text);
      if (result.ok) {
        toast.success(t("messages.restored", { count: result.count }));
        await refresh();
      } else {
        const { failure } = result;
        setRestoreError(
          failure.kind === "invalid-project"
            ? t("restoreErrors.invalid-project", { number: failure.index + 1 })
            : t(`restoreErrors.${failure.kind}`),
        );
      }
    });
  }

  if (state.status === "loading") {
    return <StatusScreen title={t("loading")} busy />;
  }
  if (state.status === "failed") {
    return (
      <StatusScreen title={t("loadFailed.title")} body={t("loadFailed.body")} />
    );
  }

  const { projects } = state;
  const lastProject = findLastProject(projects);
  const hasReadableProject = projects.some(
    (project) => project.status === "ok",
  );

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 p-6">
      <header className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="font-heading text-2xl font-semibold">{t("title")}</h1>
          <p className="max-w-2xl text-muted-foreground">{t("purpose")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setCreating(true)}>
            <PlusIcon />
            {t("new")}
          </Button>
          <Button variant="outline" onClick={() => fileInput.current?.click()}>
            <UploadIcon />
            {t("restore")}
          </Button>
          <Button
            variant="outline"
            onClick={() => backUp()}
            disabled={!hasReadableProject}
          >
            <DownloadIcon />
            {t("backupAll")}
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept=".json,application/json"
            onChange={restore}
            className="hidden"
            aria-label={t("restore")}
            data-testid="restore-file-input"
          />
        </div>
      </header>

      {lastProject && (
        <section
          aria-labelledby="continue-title"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-accent/40 p-4"
        >
          <h2 id="continue-title" className="font-medium">
            {t("continue.title")}
          </h2>
          <Button asChild>
            <Link
              // Where the user left off: the step that was open last.
              to={STEP_ROUTES[getLastStep() ?? "guests"]}
              params={{ projectId: lastProject.id }}
            >
              {t("continue.action", { name: lastProject.name })}
              <ArrowRightIcon />
            </Link>
          </Button>
        </section>
      )}

      {projects.length === 0 ? (
        <div className="flex flex-col items-center gap-4 rounded-lg border border-dashed px-6 py-16 text-center">
          <FolderOpenIcon
            aria-hidden
            className="size-10 text-muted-foreground"
          />
          <h2 className="font-heading text-lg font-semibold">
            {t("empty.title")}
          </h2>
          <p className="max-w-md text-muted-foreground">{t("empty.body")}</p>
          <Button onClick={() => setCreating(true)}>
            <PlusIcon />
            {t("empty.action")}
          </Button>
          <p className="max-w-md text-sm text-muted-foreground">
            {t("sample.hint")}
          </p>
          <Button variant="outline" onClick={openSample}>
            <SparklesIcon />
            {t("sample.action")}
          </Button>
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((project) => (
            <li key={project.id}>
              {project.status === "ok" ? (
                <ProjectCard
                  project={project}
                  onRename={() =>
                    setRenaming({ id: project.id, name: project.name })
                  }
                  onDuplicate={() => duplicate(project.id)}
                  onBackUp={() => backUp(project.id)}
                  onDelete={() =>
                    setDeleting({ id: project.id, name: project.name })
                  }
                />
              ) : (
                <UnreadableProjectCard
                  status={project.status}
                  onDownload={() =>
                    void guarded(async () => {
                      await downloadRawProject(project.id);
                    })
                  }
                  onDelete={() => setDeleting({ id: project.id, name: null })}
                />
              )}
            </li>
          ))}
        </ul>
      )}

      <footer className="border-t pt-4 text-sm text-muted-foreground">
        <AuthorCredit />
      </footer>

      <NewProjectDialog
        open={creating}
        onOpenChange={setCreating}
        onCreate={create}
      />
      <RenameProjectDialog
        currentName={renaming?.name ?? null}
        onCancel={() => setRenaming(null)}
        onRename={rename}
      />
      <DeleteProjectDialog
        target={deleting}
        onCancel={() => setDeleting(null)}
        onConfirm={remove}
      />
      <RestoreErrorDialog
        message={restoreError}
        onClose={() => setRestoreError(null)}
      />
      <WelcomeDialog onStart={() => setCreating(true)} onSample={openSample} />
    </div>
  );
}

/** The project that was open last, if it still exists and can be opened. */
function findLastProject(
  projects: ProjectSummary[],
): Extract<ProjectSummary, { status: "ok" }> | undefined {
  const lastId = getLastProjectId();
  const found = projects.find((project) => project.id === lastId);
  return found?.status === "ok" ? found : undefined;
}
