/**
 * Groups of guests: families, friends, colleagues.
 *
 * A group has a name and a color. A guest is in one group or in none. The
 * group says who belongs together: the guest list can be filtered by it,
 * the seats of a group share its color on the layout, and the members of a
 * group can be seated at a table in one step.
 *
 * Each function takes the project and returns the fields that change, or
 * the reason why nothing changes. The caller applies the change as one
 * edit.
 */
import { cleanName, comparableName } from "./guests.ts";
import { newId } from "./ids.ts";
import {
  type Group,
  GROUP_COLORS,
  type GroupColor,
  type Guest,
  type Project,
} from "./project.ts";

export type GroupResult =
  | { ok: true; change: Pick<Project, "groups">; group: Group }
  /** The name has no visible character. */
  | { ok: false; reason: "no-name" }
  /** Another group has this name already. */
  | { ok: false; reason: "duplicate" }
  /** The group does not exist. */
  | { ok: false; reason: "not-found" }
  /** The group is already exactly like that. */
  | { ok: false; reason: "no-change" };

/**
 * Finds a group by its name, ignoring case, accents and extra spaces, so
 * "famiglia" in an imported file is the group "Famiglia" of the project.
 */
export function findGroupByName(
  groups: readonly Group[],
  name: string,
): Group | undefined {
  const wanted = comparableName(name);
  return groups.find((group) => comparableName(group.name) === wanted);
}

/**
 * The color for a new group: the one that the fewest groups use, and among
 * those the first of the palette. Eight groups get eight different colors.
 */
export function nextGroupColor(groups: readonly Group[]): GroupColor {
  let best: GroupColor = GROUP_COLORS[0];
  let fewest = Number.POSITIVE_INFINITY;
  for (const color of GROUP_COLORS) {
    const used = groups.filter((group) => group.color === color).length;
    if (used < fewest) {
      best = color;
      fewest = used;
    }
  }
  return best;
}

/**
 * Adds a group at the end of the list. Without a color, the group gets the
 * least used one.
 */
export function addGroup(
  project: Project,
  name: string,
  color?: GroupColor,
): GroupResult {
  const cleaned = cleanName(name);
  if (cleaned === "") {
    return { ok: false, reason: "no-name" };
  }
  if (findGroupByName(project.groups, cleaned)) {
    return { ok: false, reason: "duplicate" };
  }
  const group: Group = {
    id: newId(),
    name: cleaned,
    color: color ?? nextGroupColor(project.groups),
  };
  return { ok: true, change: { groups: [...project.groups, group] }, group };
}

/** Changes the name or the color of a group. */
export function changeGroup(
  project: Project,
  groupId: string,
  change: { name?: string; color?: GroupColor },
): GroupResult {
  const group = project.groups.find((candidate) => candidate.id === groupId);
  if (!group) {
    return { ok: false, reason: "not-found" };
  }
  const name = change.name === undefined ? group.name : cleanName(change.name);
  const color = change.color ?? group.color;
  if (name === "") {
    return { ok: false, reason: "no-name" };
  }
  if (name === group.name && color === group.color) {
    return { ok: false, reason: "no-change" };
  }
  // A file edited by hand may hold two groups with one name. Such a group
  // can still change its color: only a new name is checked.
  const taken = project.groups.some(
    (candidate) =>
      candidate.id !== groupId &&
      comparableName(candidate.name) === comparableName(name),
  );
  if (taken && name !== group.name) {
    return { ok: false, reason: "duplicate" };
  }
  const changed: Group = { ...group, name, color };
  return {
    ok: true,
    change: {
      groups: project.groups.map((candidate) =>
        candidate.id === groupId ? changed : candidate,
      ),
    },
    group: changed,
  };
}

function withoutGroup(guest: Guest): Guest {
  const copy = { ...guest };
  delete copy.groupId;
  return copy;
}

/**
 * Removes a group. Its guests stay in the list and are in no group
 * afterwards. Returns `null` when the group does not exist.
 */
export function removeGroup(
  project: Project,
  groupId: string,
): Pick<Project, "groups" | "guests"> | null {
  if (!project.groups.some((group) => group.id === groupId)) {
    return null;
  }
  return {
    groups: project.groups.filter((group) => group.id !== groupId),
    guests: project.guests.map((guest) =>
      guest.groupId === groupId ? withoutGroup(guest) : guest,
    ),
  };
}

/**
 * Puts guests in a group, or in none when `groupId` is `null`.
 *
 * Returns `null` when nothing would change: the group does not exist, or
 * every one of the guests is there already.
 */
export function setGroupOfGuests(
  project: Project,
  guestIds: readonly string[],
  groupId: string | null,
): Pick<Project, "guests"> | null {
  if (
    groupId !== null &&
    !project.groups.some((group) => group.id === groupId)
  ) {
    return null;
  }
  const chosen = new Set(guestIds);
  let changed = false;
  const guests = project.guests.map((guest) => {
    if (!chosen.has(guest.id) || (guest.groupId ?? null) === groupId) {
      return guest;
    }
    changed = true;
    return groupId === null ? withoutGroup(guest) : { ...guest, groupId };
  });
  return changed ? { guests } : null;
}

/** How many guests each group has, by group id. Empty groups count zero. */
export function groupSizes(
  project: Pick<Project, "groups" | "guests">,
): Map<string, number> {
  const sizes = new Map(project.groups.map((group) => [group.id, 0]));
  for (const guest of project.guests) {
    if (guest.groupId !== undefined && sizes.has(guest.groupId)) {
      sizes.set(guest.groupId, (sizes.get(guest.groupId) ?? 0) + 1);
    }
  }
  return sizes;
}

/**
 * Returns the project with its groups made consistent, or the same project
 * when they already are.
 *
 * The application keeps these rules whenever it changes a project. A backup
 * file edited by hand can break them and still have the right format, so a
 * project is brought in line once, when it is read:
 *
 * - Of several groups with the same id, the first one stays.
 * - A guest whose group does not exist is in no group.
 */
export function withConsistentGroups(project: Project): Project {
  const ids = new Set<string>();
  const groups = project.groups.filter((group) => {
    if (ids.has(group.id)) {
      return false;
    }
    ids.add(group.id);
    return true;
  });
  let changed = groups.length !== project.groups.length;
  const guests = project.guests.map((guest) => {
    if (guest.groupId === undefined || ids.has(guest.groupId)) {
      return guest;
    }
    changed = true;
    return withoutGroup(guest);
  });
  return changed ? { ...project, groups, guests } : project;
}
