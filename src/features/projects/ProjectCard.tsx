import { Link } from "@tanstack/react-router";
import {
  CopyIcon,
  DownloadIcon,
  EllipsisVerticalIcon,
  PencilIcon,
  Trash2Icon,
  TriangleAlertIcon,
} from "lucide-react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { currentLanguage } from "@/i18n/index.ts";
import { formatDateTime } from "@/lib/format.ts";
import type { ProjectSummary } from "@/store/projectLibrary.ts";

/** One project in the list, with its counts, dates and actions. */
export function ProjectCard({
  project,
  onRename,
  onDuplicate,
  onBackUp,
  onDelete,
}: {
  project: Extract<ProjectSummary, { status: "ok" }>;
  onRename: () => void;
  onDuplicate: () => void;
  onBackUp: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation("projects");
  const { t: tCommon } = useTranslation();
  const language = currentLanguage();

  return (
    <Card className="h-full" data-testid="project-card">
      <CardHeader>
        <CardTitle className="truncate" title={project.name}>
          {project.name}
        </CardTitle>
        <CardDescription>
          {t("card.guests", { count: project.guestCount })}
          {" · "}
          {t("card.tables", { count: project.tableCount })}
        </CardDescription>
        <CardAction>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t("card.menu", { name: project.name })}
              >
                <EllipsisVerticalIcon />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={onRename}>
                <PencilIcon />
                {t("card.rename")}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onDuplicate}>
                <CopyIcon />
                {t("card.duplicate")}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onBackUp}>
                <DownloadIcon />
                {t("card.backup")}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={onDelete}>
                <Trash2Icon />
                {t("card.delete")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </CardAction>
      </CardHeader>
      <CardContent className="grid gap-1 text-sm text-muted-foreground">
        <p>
          {t("card.changed", {
            date: formatDateTime(project.updatedAt, language),
          })}
        </p>
        <p>
          {project.lastBackupAt
            ? t("card.lastBackup", {
                date: formatDateTime(project.lastBackupAt, language),
              })
            : t("card.neverBackedUp")}
        </p>
      </CardContent>
      <CardFooter className="mt-auto">
        <Button asChild variant="outline" className="w-full">
          <Link
            to="/projects/$projectId/guests"
            params={{ projectId: project.id }}
            // Each card has this link, so its name says which project.
            aria-label={t("card.open", { name: project.name })}
          >
            {tCommon("actions.open")}
          </Link>
        </Button>
      </CardFooter>
    </Card>
  );
}

/**
 * A stored record that cannot be opened. It is listed so the user knows it
 * exists, can keep a copy of it, and can delete it.
 */
export function UnreadableProjectCard({
  status,
  onDownload,
  onDelete,
}: {
  status: "unreadable" | "newer-version";
  onDownload: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation("projects");
  const { t: tCommon } = useTranslation();

  return (
    <Card
      className="h-full border-destructive/40"
      data-testid="unreadable-card"
    >
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <TriangleAlertIcon aria-hidden className="size-4 text-destructive" />
          {t("unreadable.title")}
        </CardTitle>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground">
        {status === "newer-version"
          ? t("unreadable.bodyNewer")
          : t("unreadable.bodyDamaged")}
      </CardContent>
      <CardFooter className="mt-auto flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={onDownload}>
          <DownloadIcon />
          {t("unreadable.download")}
        </Button>
        <Button variant="ghost" size="sm" onClick={onDelete}>
          <Trash2Icon />
          {tCommon("actions.delete")}
        </Button>
      </CardFooter>
    </Card>
  );
}
