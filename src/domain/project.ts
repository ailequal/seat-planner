/**
 * The project: everything the user plans for one wedding.
 *
 * A project is stored as one JSON document. The Zod schemas below are the
 * single definition of that document. They validate what comes out of browser
 * storage and out of backup files, and the TypeScript types are derived from
 * them, so the two can never drift apart.
 *
 * All lengths and positions are in centimeters, whatever units the user sees.
 */
import * as z from "zod";

import { newId } from "./ids.ts";

/**
 * Version of the stored project format. Raise it whenever the shape changes,
 * and add a matching step to `migrations.ts` so older projects still open.
 */
export const CURRENT_SCHEMA_VERSION = 3;

export const UnitsSchema = z.enum(["metric", "us"]);
/** The measurement system a project is shown in. */
export type Units = z.infer<typeof UnitsSchema>;

export const AreaKindSchema = z.enum(["indoor", "outdoor", "covered"]);
/** Whether a part of the venue is inside, outside, or outside under a roof. */
export type AreaKind = z.infer<typeof AreaKindSchema>;

/** The largest number of seats a stored table may have. */
export const MAX_STORED_CAPACITY = 500;

const IdSchema = z.string().min(1);
const TimestampSchema = z.iso.datetime();
const LengthSchema = z.number().finite();
const PositiveLengthSchema = z.number().finite().positive();

/**
 * The colors a group can have. The project stores the name of the color.
 * The screens decide which shade it is, so the shades can change without
 * touching stored projects.
 */
export const GROUP_COLORS = [
  "red",
  "orange",
  "lime",
  "teal",
  "purple",
  "pink",
  "brown",
  "gray",
] as const;
export const GroupColorSchema = z.enum(GROUP_COLORS);
/** The name of the color of a group. */
export type GroupColor = z.infer<typeof GroupColorSchema>;

export const GroupSchema = z.object({
  id: IdSchema,
  /** Must contain at least one visible character. */
  name: z.string().regex(/\S/),
  color: GroupColorSchema,
});
/**
 * Guests who belong together, such as a family or the colleagues of the
 * bride. A guest is in one group or in none.
 */
export type Group = z.infer<typeof GroupSchema>;

export const GuestReplySchema = z.enum(["yes", "no"]);
/** What a guest answered to the invitation: coming, or not coming. */
export type GuestReply = z.infer<typeof GuestReplySchema>;

export const GuestSchema = z.object({
  id: IdSchema,
  firstName: z.string(),
  lastName: z.string(),
  /** The group of the guest. Missing when the guest is in no group. */
  groupId: IdSchema.optional(),
  /**
   * What the guest eats, in the user's own words: a choice of menu such as
   * "Fish" or a need such as "No gluten". Missing when nothing is noted.
   */
  meal: z.string().optional(),
  /** True for a child. Missing for an adult. */
  child: z.boolean().optional(),
  /** True for a guest who needs a place that is easy to reach. */
  reducedMobility: z.boolean().optional(),
  /** Anything else worth knowing. Missing when there is nothing. */
  notes: z.string().optional(),
  /**
   * The answer to the invitation. Missing while the guest has not replied.
   * A guest who said no stays in the list and has no place.
   */
  reply: GuestReplySchema.optional(),
});
/**
 * One person to seat. The details are optional: a guest without them is
 * stored with the names only.
 */
export type Guest = z.infer<typeof GuestSchema>;

export const AreaSchema = z.object({
  id: IdSchema,
  name: z.string(),
  kind: AreaKindSchema,
  x: LengthSchema,
  y: LengthSchema,
  width: PositiveLengthSchema,
  depth: PositiveLengthSchema,
});
/** A rectangular part of the venue. */
export type Area = z.infer<typeof AreaSchema>;

const TableBaseSchema = z.object({
  id: IdSchema,
  label: z.string(),
  // The application allows 30 seats at a table. The format allows more,
  // for files from elsewhere, and has a limit: every seat is computed and
  // drawn, so a table with a million of them would freeze the page.
  capacity: z.number().int().min(1).max(MAX_STORED_CAPACITY),
  x: LengthSchema,
  y: LengthSchema,
  rotation: z.number().finite(),
});

export const RoundTableSchema = TableBaseSchema.extend({
  shape: z.literal("round"),
  diameter: PositiveLengthSchema,
});

export const RectangularTableSchema = TableBaseSchema.extend({
  shape: z.literal("rectangular"),
  width: PositiveLengthSchema,
  depth: PositiveLengthSchema,
  seatedSides: z.enum(["both", "one"]),
  endSeats: z.boolean(),
});

export const TableSchema = z.discriminatedUnion("shape", [
  RoundTableSchema,
  RectangularTableSchema,
]);
/**
 * A table with seats. Seat positions are not stored: they are computed from
 * the shape, the size and the capacity, so resizing never leaves orphan seats.
 */
export type Table = z.infer<typeof TableSchema>;

export const FixtureSchema = z.object({
  id: IdSchema,
  label: z.string(),
  x: LengthSchema,
  y: LengthSchema,
  width: PositiveLengthSchema,
  depth: PositiveLengthSchema,
  rotation: z.number().finite(),
});
/** A labeled rectangle that holds no guests, such as a dance floor or a bar. */
export type Fixture = z.infer<typeof FixtureSchema>;

export const AssignmentSchema = z.object({
  guestId: IdSchema,
  tableId: IdSchema,
  /** Missing when the guest is at the table but has no seat yet. */
  seatIndex: z.number().int().min(0).optional(),
});
/** Places one guest at a table, and optionally on one of its seats. */
export type Assignment = z.infer<typeof AssignmentSchema>;

export const RuleKindSchema = z.enum(["together", "apart"]);
/** What a rule asks for: the same table, or different tables. */
export type RuleKind = z.infer<typeof RuleKindSchema>;

export const RuleSchema = z.object({
  id: IdSchema,
  kind: RuleKindSchema,
  /** The two guests the rule is about. Their order means nothing. */
  guestIds: z.tuple([IdSchema, IdSchema]),
});
/** Two guests who should sit at the same table, or who should not. */
export type Rule = z.infer<typeof RuleSchema>;

export const ProjectSchema = z.object({
  id: IdSchema,
  schemaVersion: z.literal(CURRENT_SCHEMA_VERSION),
  /**
   * Counts the changes made to the project. Storage uses it to tell which of
   * two copies is newer, which a clock cannot do reliably.
   */
  revision: z.number().int().min(0),
  /** Must contain at least one visible character, not only spaces. */
  name: z.string().regex(/\S/),
  units: UnitsSchema,
  /** Calendar date of the event as YYYY-MM-DD, when the user has set one. */
  eventDate: z.iso.date().optional(),
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
  /** When the user last downloaded a backup that contains this project. */
  lastBackupAt: TimestampSchema.optional(),
  /** When the user last downloaded an exported file of this project. */
  lastExportAt: TimestampSchema.optional(),
  guests: z.array(GuestSchema),
  groups: z.array(GroupSchema),
  areas: z.array(AreaSchema),
  tables: z.array(TableSchema),
  fixtures: z.array(FixtureSchema),
  assignments: z.array(AssignmentSchema),
  rules: z.array(RuleSchema),
});
/** The whole plan for one wedding, as it is stored and backed up. */
export type Project = z.infer<typeof ProjectSchema>;

/** Creates an empty project with a fresh id. */
export function createProject(input: {
  name: string;
  units: Units;
  now?: Date;
}): Project {
  const timestamp = (input.now ?? new Date()).toISOString();
  return {
    id: newId(),
    schemaVersion: CURRENT_SCHEMA_VERSION,
    revision: 0,
    name: input.name,
    units: input.units,
    createdAt: timestamp,
    updatedAt: timestamp,
    guests: [],
    groups: [],
    areas: [],
    tables: [],
    fixtures: [],
    assignments: [],
    rules: [],
  };
}

/**
 * Returns a copy of the project with the change applied, its revision raised
 * and its modification time refreshed.
 *
 * Every edit goes through this function. Storage relies on the revision to
 * order copies, so an edit that skipped it could be lost on recovery.
 */
export function reviseProject(
  project: Project,
  change: Partial<Omit<Project, "id" | "schemaVersion" | "revision">>,
  now: Date = new Date(),
): Project {
  return {
    ...project,
    ...change,
    revision: project.revision + 1,
    updatedAt: now.toISOString(),
  };
}

/**
 * Records a fact about a project that is not an edit: that a backup or an
 * export of it was downloaded.
 *
 * The revision goes up, because storage orders copies by it and the fact
 * must reach storage. The modification time stays, because the plan itself
 * did not change: the project list sorts by it, and the backup reminder
 * compares it with the time of the last backup.
 */
export function recordProjectFact(
  project: Project,
  fact: Partial<Pick<Project, "lastBackupAt" | "lastExportAt">>,
): Project {
  return { ...project, ...fact, revision: project.revision + 1 };
}

/**
 * Copies a project under a new id and name. Used by "Duplicate" and by
 * restore, which never overwrites an existing project.
 */
export function copyProject(
  project: Project,
  name: string,
  now: Date = new Date(),
): Project {
  const copy: Project = {
    ...project,
    id: newId(),
    name,
    revision: 0,
    // The copy is a new project, made now. Keeping the old creation time
    // would make the backup reminder fire the moment the copy is opened.
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
  // The copy is a new project that no backup file contains yet, and that
  // was never exported.
  delete copy.lastBackupAt;
  delete copy.lastExportAt;
  return copy;
}
