/**
 * The guest list of a project: adding, changing and removing guests.
 *
 * Each function takes the project and returns the fields that change. The
 * caller passes them to the project store, which applies them as one edit.
 */
import { newId } from "./ids.ts";
import type { Guest, Project } from "./project.ts";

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

/** A guest to add: the names, and the group when there is one. */
export type NewGuest = GuestName & Pick<Guest, "groupId">;

/**
 * Adds guests to the end of the list. Names are tidied, and entries without
 * any name are left out. A group that does not exist is left out too.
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
    added.push(guest);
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
 * Removes guests, and with them their places at tables. A seat that a
 * removed guest held becomes free.
 *
 * Returns `null` when none of the ids belongs to a guest.
 */
export function removeGuests(
  project: Project,
  guestIds: readonly string[],
): Pick<Project, "guests" | "assignments"> | null {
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
  };
}
