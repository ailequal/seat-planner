/**
 * Backup files: how projects leave the browser and come back.
 *
 * A backup is a JSON file that holds one or more projects, the version of the
 * application that wrote it and the time it was written. The same format
 * serves "back up one project" and "back up all projects".
 *
 * Reading a backup never trusts the file. `parseBackup` checks the envelope,
 * then runs every project through the migrations and the schema. A file is
 * accepted only when all of its projects are valid, so a restore is all or
 * nothing.
 *
 * One more kind of file is read: a single project without the envelope.
 * That is what the application downloads for a stored record it cannot
 * open, so a record saved by a newer version can be restored once the
 * application is updated, in this browser or in another.
 */
import * as z from "zod";

import { type MigrationFailure, migrateProject } from "./migrations.ts";
import { fileNameStem } from "./names.ts";
import type { Project } from "./project.ts";

/** Marks a JSON file as a Seat planner backup. */
export const BACKUP_FORMAT = "seat-planner-backup";

/** Version of the backup envelope, separate from the project schema version. */
export const BACKUP_FORMAT_VERSION = 1;

const BackupEnvelopeSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  formatVersion: z.number().int().min(1),
  appVersion: z.string(),
  exportedAt: z.iso.datetime(),
  projects: z.array(z.unknown()),
});

/** The content of a backup file. */
export interface Backup {
  format: typeof BACKUP_FORMAT;
  formatVersion: number;
  appVersion: string;
  exportedAt: string;
  projects: Project[];
}

export type BackupFailure =
  /** The file is not JSON at all, or it was cut short. */
  | { kind: "not-json" }
  /** The file is JSON but not a Seat planner backup. */
  | { kind: "not-a-backup" }
  /** The backup holds no project. */
  | { kind: "empty" }
  /** The backup was written by a newer version of the application. */
  | { kind: "newer-version" }
  /** One project in the backup is damaged. `index` counts from 0. */
  | { kind: "invalid-project"; index: number; issues: string[] };

export type BackupResult =
  { ok: true; projects: Project[] } | { ok: false; failure: BackupFailure };

/** Builds the content of a backup file for the given projects. */
export function createBackup(
  projects: Project[],
  appVersion: string,
  now: Date = new Date(),
): Backup {
  return {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    appVersion,
    exportedAt: now.toISOString(),
    projects,
  };
}

/** Turns a backup into the text of the file. Indented, so a person can read it. */
export function serializeBackup(backup: Backup): string {
  return `${JSON.stringify(backup, null, 2)}\n`;
}

/**
 * Tells whether the content of a file is one project as it is stored,
 * without the envelope of a backup: an object with a schema version and no
 * backup mark.
 */
function isBareProject(json: unknown): boolean {
  return (
    typeof json === "object" &&
    json !== null &&
    !Array.isArray(json) &&
    !("format" in json) &&
    "schemaVersion" in json &&
    typeof json.schemaVersion === "number"
  );
}

/**
 * Reads the text of a backup file, or of a file with one stored record.
 *
 * Returns every project in the current format, or the first reason the file
 * cannot be used. Nothing is returned for a file that is only partly valid.
 */
export function parseBackup(text: string): BackupResult {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, failure: { kind: "not-json" } };
  }

  // A newer format may be laid out differently, so its version is checked
  // before anything else about it. The user is then told to update, and
  // not that the file is no backup.
  if (
    typeof json === "object" &&
    json !== null &&
    "format" in json &&
    json.format === BACKUP_FORMAT &&
    "formatVersion" in json &&
    typeof json.formatVersion === "number" &&
    json.formatVersion > BACKUP_FORMAT_VERSION
  ) {
    return { ok: false, failure: { kind: "newer-version" } };
  }

  let entries: unknown[];
  if (isBareProject(json)) {
    entries = [json];
  } else {
    const envelope = BackupEnvelopeSchema.safeParse(json);
    if (!envelope.success) {
      return { ok: false, failure: { kind: "not-a-backup" } };
    }
    entries = envelope.data.projects;
  }
  if (entries.length === 0) {
    return { ok: false, failure: { kind: "empty" } };
  }

  const projects: Project[] = [];
  for (const [index, raw] of entries.entries()) {
    const result = migrateProject(raw);
    if (!result.ok) {
      return { ok: false, failure: toBackupFailure(result.failure, index) };
    }
    projects.push(result.project);
  }
  return { ok: true, projects };
}

function toBackupFailure(
  failure: MigrationFailure,
  index: number,
): BackupFailure {
  switch (failure.kind) {
    case "newer-version":
      return { kind: "newer-version" };
    case "not-a-project":
      return {
        kind: "invalid-project",
        index,
        issues: ["The entry is not a project."],
      };
    case "invalid":
      return { kind: "invalid-project", index, issues: failure.issues };
  }
}

/** File name for the backup of one project, such as `smith-wedding.seatplan.json`. */
export function projectBackupFileName(project: Project): string {
  return `${fileNameStem(project.name)}.seatplan.json`;
}

/** File name for the backup of all projects, such as `seat-planner-backup-2026-12-24.json`. */
export function allProjectsBackupFileName(now: Date = new Date()): string {
  // The date of the user's own day. Shortly after midnight, the date of
  // universal time is still the day before in Europe.
  const two = (value: number) => String(value).padStart(2, "0");
  const date = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  return `seat-planner-backup-${date}.json`;
}

/** A project without a backup for this many days gets a reminder. */
export const BACKUP_REMINDER_DAYS = 7;

/**
 * Tells whether to remind the user to download a backup of a project.
 *
 * The project lives in one browser only, so a backup file is the only copy
 * that survives cleared browser data or a lost computer. The reminder
 * appears when all of these hold:
 *
 * - the project has something worth keeping: a guest, a table or an area;
 * - it changed after its last backup, or it was never backed up;
 * - the last backup, or the creation of the project when there is none, is
 *   more than `BACKUP_REMINDER_DAYS` days old.
 */
export function needsBackupReminder(
  project: Project,
  now: Date = new Date(),
): boolean {
  const hasContent =
    project.guests.length > 0 ||
    project.tables.length > 0 ||
    project.areas.length > 0;
  if (!hasContent) {
    return false;
  }
  const reference = project.lastBackupAt ?? project.createdAt;
  const changedSince =
    project.lastBackupAt === undefined ||
    project.updatedAt > project.lastBackupAt;
  const ageMs = now.getTime() - new Date(reference).getTime();
  return changedSince && ageMs > BACKUP_REMINDER_DAYS * 24 * 60 * 60 * 1000;
}
