/**
 * Opens stored projects of any past format.
 *
 * A project carries the `schemaVersion` it was saved with. `migrateProject`
 * upgrades it one version at a time until it matches the current format, then
 * validates it. The caller's copy is never modified, so a project that cannot
 * be opened stays in storage exactly as it was.
 */
import * as z from "zod";

import {
  CURRENT_SCHEMA_VERSION,
  type Project,
  ProjectSchema,
} from "./project.ts";
import { withConsistentGroups } from "./groups.ts";
import { withConsistentRules } from "./rules.ts";
import { withConsistentSeating } from "./seating.ts";

/**
 * Returns the project without items that repeat an id, or the same project
 * when no id is repeated.
 *
 * Every part of the application finds a guest, a table, an area or a
 * fixture by its id, and some take the first match and some the last. A
 * file edited by hand can hold two with one id. The first one stays, like
 * the first of two groups or of two rules.
 */
export function withUniqueIds(project: Project): Project {
  let changed = false;
  function unique<T extends { id: string }>(items: T[]): T[] {
    const seen = new Set<string>();
    const kept = items.filter((item) => {
      if (seen.has(item.id)) {
        return false;
      }
      seen.add(item.id);
      return true;
    });
    if (kept.length === items.length) {
      return items;
    }
    changed = true;
    return kept;
  }
  const next = {
    ...project,
    guests: unique(project.guests),
    areas: unique(project.areas),
    tables: unique(project.tables),
    fixtures: unique(project.fixtures),
  };
  return changed ? next : project;
}

/** A stored project whose format is not known yet. */
type RawProject = Record<string, unknown>;

/**
 * One step per past version. `MIGRATIONS[n]` turns a project of version `n`
 * into a project of version `n + 1`.
 *
 * When the format changes, add the step here, keep a fixture of the old
 * format in `src/domain/fixtures/`, and test that it still opens.
 */
const MIGRATIONS: Record<number, (project: RawProject) => RawProject> = {
  // Version 2 added groups of guests and seating rules. A project of
  // version 1 has neither. It also added the details of a guest, which are
  // optional and need no step.
  1: (project) => ({ ...project, groups: [], rules: [] }),
  // Version 3 added the reply of a guest to the invitation, which is
  // optional: a guest of version 2 has not replied. The version went up so
  // that a copy of the application from before refuses the project and
  // does not save it without the replies.
  2: (project) => project,
};

export type MigrationFailure =
  /** The data is not an object with a usable `schemaVersion`. */
  | { kind: "not-a-project" }
  /** The project was saved by a newer version of the application. */
  | { kind: "newer-version"; foundVersion: number }
  /** The project has the right version but breaks the format. */
  | { kind: "invalid"; issues: string[] };

export type MigrationResult =
  | { ok: true; project: Project; migrated: boolean }
  | { ok: false; failure: MigrationFailure };

/**
 * Upgrades and validates a stored project.
 *
 * Returns the project in the current format, or the reason it cannot be
 * opened. `migrated` is true when an upgrade step ran, or when the seating,
 * the groups or the rules had to be made consistent, which tells the caller
 * to save the result.
 */
export function migrateProject(raw: unknown): MigrationResult {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { ok: false, failure: { kind: "not-a-project" } };
  }

  let current: RawProject = { ...(raw as RawProject) };
  const startVersion = current.schemaVersion;
  if (
    typeof startVersion !== "number" ||
    !Number.isInteger(startVersion) ||
    startVersion < 1
  ) {
    return { ok: false, failure: { kind: "not-a-project" } };
  }
  if (startVersion > CURRENT_SCHEMA_VERSION) {
    return {
      ok: false,
      failure: { kind: "newer-version", foundVersion: startVersion },
    };
  }

  let version = startVersion;
  while (version < CURRENT_SCHEMA_VERSION) {
    const step = MIGRATIONS[version];
    if (!step) {
      return {
        ok: false,
        failure: {
          kind: "invalid",
          issues: [`No migration from schema version ${version}.`],
        },
      };
    }
    current = step(current);
    version += 1;
    current.schemaVersion = version;
  }

  const parsed = ProjectSchema.safeParse(current);
  if (!parsed.success) {
    return {
      ok: false,
      failure: { kind: "invalid", issues: describeIssues(parsed.error) },
    };
  }
  // The format is right. The seating, the groups and the rules may still
  // point at things that do not exist in a file that was edited by hand,
  // and are brought in line here, once.
  // Repeated ids go first: the other repairs look items up by id.
  const project = withConsistentRules(
    withConsistentGroups(withConsistentSeating(withUniqueIds(parsed.data))),
  );
  return {
    ok: true,
    project,
    migrated:
      startVersion !== CURRENT_SCHEMA_VERSION || project !== parsed.data,
  };
}

/** Turns a Zod error into short lines such as `tables.0.capacity: Too small`. */
function describeIssues(error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const path = issue.path.join(".");
    return path ? `${path}: ${issue.message}` : issue.message;
  });
}
