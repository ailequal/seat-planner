/**
 * The guest list of a project: adding, changing and removing guests.
 *
 * Each function takes the project and returns the fields that change. The
 * caller passes them to the project store, which applies them as one edit.
 */
import { newId } from "./ids.ts";
import type { Guest, GuestReply, Project } from "./project.ts";

/** The two names of a guest. Either one may be empty, but not both. */
export interface GuestName {
  firstName: string;
  lastName: string;
}

/**
 * Tidies a name as typed or imported: surrounding spaces are removed and
 * runs of spaces, tabs and line breaks become one space.
 */
export function cleanName(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** Tidies both names of a guest. */
export function cleanGuestName(name: GuestName): GuestName {
  return {
    firstName: cleanName(name.firstName),
    lastName: cleanName(name.lastName),
  };
}

/** True when at least one of the two names has a visible character. */
export function hasName(name: GuestName): boolean {
  return cleanName(name.firstName) !== "" || cleanName(name.lastName) !== "";
}

/**
 * Reduces a name to what matters when two names are compared: case, accents
 * and extra spaces are ignored, so "José  GARCÍA" equals "jose garcia".
 */
export function comparableName(text: string): string {
  return (
    cleanName(text)
      .normalize("NFD")
      // The combining accents of Latin, Greek and Cyrillic letters. Marks of
      // other scripts, such as the vowel signs of Thai, change the word and
      // are kept.
      .replace(/[\u0300-\u036f]/g, "")
      .toLocaleLowerCase()
  );
}

/**
 * A key that is equal for two guests with the same name, ignoring case and
 * accents. Used to find duplicates.
 */
export function guestKey(name: GuestName): string {
  return `${comparableName(name.firstName)}\u0000${comparableName(name.lastName)}`;
}

/** The full name as it is shown in lists, such as "Anna Example". */
export function fullName(name: GuestName): string {
  return cleanName(`${name.firstName} ${name.lastName}`);
}

/**
 * What is known about a guest beyond the name. Every field has a value
 * here: an empty text and `false` stand for what a stored guest leaves out.
 */
export interface GuestDetails {
  meal: string;
  child: boolean;
  reducedMobility: boolean;
  notes: string;
  /** Empty while the guest has not replied to the invitation. */
  reply: GuestReply | "";
}

/** The details of a guest, with a value for those that are not stored. */
export function guestDetails(guest: Guest): GuestDetails {
  return {
    meal: guest.meal ?? "",
    child: guest.child === true,
    reducedMobility: guest.reducedMobility === true,
    notes: guest.notes ?? "",
    reply: guest.reply ?? "",
  };
}

/**
 * True for a guest the plan has to seat and to cook for: everyone who has
 * not said no. A guest who has not replied yet is expected, so the plan is
 * never short of a seat when the answer is yes.
 */
export function isExpected(guest: Guest): boolean {
  return guest.reply !== "no";
}

/** The guests the plan has to seat, in the order of the guest list. */
export function expectedGuests(project: Pick<Project, "guests">): Guest[] {
  return project.guests.filter(isExpected);
}

/** How many guests gave each reply. */
export interface ReplyCounts {
  yes: number;
  no: number;
  /** Guests who have not replied yet. */
  none: number;
}

/** Counts the replies of the guests. */
export function countReplies(guests: readonly Guest[]): ReplyCounts {
  const counts: ReplyCounts = { yes: 0, no: 0, none: 0 };
  for (const guest of guests) {
    counts[guest.reply ?? "none"] += 1;
  }
  return counts;
}

/**
 * Sets the reply of some guests to the invitation. An empty reply means
 * that the guest has not replied.
 *
 * A guest who says no leaves their table and their seat: the place is free
 * for someone else at once. The guest stays in the list, so the plan still
 * knows who was invited.
 *
 * Returns `null` when nothing would change: no guest of the list exists,
 * or all of them have that reply already.
 */
export function setReplyOfGuests(
  project: Project,
  guestIds: readonly string[],
  reply: GuestReply | "",
): Pick<Project, "guests" | "assignments"> | null {
  const ids = new Set(guestIds);
  const changed = new Set(
    project.guests
      .filter((guest) => ids.has(guest.id) && (guest.reply ?? "") !== reply)
      .map((guest) => guest.id),
  );
  if (changed.size === 0) {
    return null;
  }
  return {
    guests: project.guests.map((guest) =>
      changed.has(guest.id)
        ? withDetails(guest, { ...guestDetails(guest), reply })
        : guest,
    ),
    assignments:
      reply === "no"
        ? project.assignments.filter(
            (assignment) => !changed.has(assignment.guestId),
          )
        : project.assignments,
  };
}

/**
 * Returns the guest with the given details, stored in one way only: a text
 * is tidied, and an empty text or a `false` is left out. Two guests with
 * the same details are then equal, whichever way they got them.
 */
function withDetails(guest: Guest, details: GuestDetails): Guest {
  const next: Guest = { ...guest };
  delete next.meal;
  delete next.child;
  delete next.reducedMobility;
  delete next.notes;
  delete next.reply;
  const meal = cleanName(details.meal);
  const notes = cleanName(details.notes);
  if (meal !== "") {
    next.meal = meal;
  }
  if (details.child) {
    next.child = true;
  }
  if (details.reducedMobility) {
    next.reducedMobility = true;
  }
  if (notes !== "") {
    next.notes = notes;
  }
  if (details.reply !== "") {
    next.reply = details.reply;
  }
  return next;
}

/**
 * Changes details of one guest: the meal, the child mark, the reduced
 * mobility mark or the notes. The reply to the invitation is not changed
 * here but with `setReplyOfGuests`, because a guest who says no also
 * leaves their table.
 *
 * Returns `null` when nothing would change: the guest does not exist, or
 * the details are the same after tidying.
 */
export function setGuestDetails(
  project: Project,
  guestId: string,
  change: Partial<Omit<GuestDetails, "reply">>,
): Pick<Project, "guests"> | null {
  const guest = project.guests.find((candidate) => candidate.id === guestId);
  if (!guest) {
    return null;
  }
  const before = guestDetails(guest);
  const changed = withDetails(guest, {
    meal: change.meal ?? before.meal,
    child: change.child ?? before.child,
    reducedMobility: change.reducedMobility ?? before.reducedMobility,
    notes: change.notes ?? before.notes,
    reply: before.reply,
  });
  const after = guestDetails(changed);
  const unchanged =
    after.meal === before.meal &&
    after.child === before.child &&
    after.reducedMobility === before.reducedMobility &&
    after.notes === before.notes;
  if (unchanged) {
    return null;
  }
  return {
    guests: project.guests.map((candidate) =>
      candidate.id === guestId ? changed : candidate,
    ),
  };
}

/** A meal with the number of guests who have it. */
export interface MealCount {
  meal: string;
  count: number;
}

/**
 * Counts the guests of each meal. "vegetarian" and "Vegetarian" are one
 * meal, written the way it was first met. Guests without a meal are not
 * counted. The meals come in the alphabet of the given language.
 */
export function countMeals(
  guests: readonly Guest[],
  language?: string,
): MealCount[] {
  const counts = new Map<string, MealCount>();
  for (const guest of guests) {
    const meal = cleanName(guest.meal ?? "");
    if (meal === "") {
      continue;
    }
    const key = comparableName(meal);
    const entry = counts.get(key);
    if (entry) {
      entry.count += 1;
    } else {
      counts.set(key, { meal, count: 1 });
    }
  }
  const collator = new Intl.Collator(language, { sensitivity: "base" });
  return [...counts.values()].sort((a, b) => collator.compare(a.meal, b.meal));
}

/**
 * A guest to add: the names, the group when there is one, and any of the
 * details.
 */
export type NewGuest = GuestName &
  Pick<Guest, "groupId"> &
  Partial<GuestDetails>;

/**
 * Adds guests to the end of the list. Names and details are tidied, and
 * entries without any name are left out. A group that does not exist is
 * left out too.
 */
export function addGuests(
  project: Project,
  guests: readonly NewGuest[],
): Pick<Project, "guests"> {
  const groups = new Set(project.groups.map((group) => group.id));
  const added: Guest[] = [];
  for (const entry of guests) {
    const name = cleanGuestName(entry);
    if (!hasName(name)) {
      continue;
    }
    const guest: Guest = { id: newId(), ...name };
    if (entry.groupId !== undefined && groups.has(entry.groupId)) {
      guest.groupId = entry.groupId;
    }
    added.push(
      withDetails(guest, {
        meal: entry.meal ?? "",
        child: entry.child === true,
        reducedMobility: entry.reducedMobility === true,
        notes: entry.notes ?? "",
        reply: entry.reply ?? "",
      }),
    );
  }
  return { guests: [...project.guests, ...added] };
}

/**
 * Changes the name of one guest.
 *
 * Returns `null` when nothing would change: the guest does not exist, the
 * names are the same, or the change would leave the guest without any name.
 * The caller then makes no edit, so no empty undo step is created.
 */
export function renameGuest(
  project: Project,
  guestId: string,
  change: Partial<GuestName>,
): Pick<Project, "guests"> | null {
  const guest = project.guests.find((candidate) => candidate.id === guestId);
  if (!guest) {
    return null;
  }
  const renamed = cleanGuestName({
    firstName: change.firstName ?? guest.firstName,
    lastName: change.lastName ?? guest.lastName,
  });
  const unchanged =
    renamed.firstName === guest.firstName &&
    renamed.lastName === guest.lastName;
  if (unchanged || !hasName(renamed)) {
    return null;
  }
  return {
    guests: project.guests.map((candidate) =>
      candidate.id === guestId ? { ...candidate, ...renamed } : candidate,
    ),
  };
}

/**
 * Removes guests, and with them their places at tables and the seating
 * rules about them. A seat that a removed guest held becomes free.
 *
 * Returns `null` when none of the ids belongs to a guest.
 */
export function removeGuests(
  project: Project,
  guestIds: readonly string[],
): Pick<Project, "guests" | "assignments" | "rules"> | null {
  const removed = new Set(guestIds);
  const guests = project.guests.filter((guest) => !removed.has(guest.id));
  if (guests.length === project.guests.length) {
    return null;
  }
  return {
    guests,
    assignments: project.assignments.filter(
      (assignment) => !removed.has(assignment.guestId),
    ),
    rules: project.rules.filter(
      (rule) => !rule.guestIds.some((id) => removed.has(id)),
    ),
  };
}
