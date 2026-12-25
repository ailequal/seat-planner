/**
 * Seating rules: two guests who should sit at the same table, or who should
 * not.
 *
 * A rule is about a pair of guests. It does not move anyone. The plan is
 * checked against the rules, and a rule that the seating breaks is shown in
 * the Seating step and in the checklist before an export, so the user
 * decides what to do about it.
 *
 * Each function takes the project and returns the fields that change, or
 * the reason why nothing changes. The caller applies the change as one
 * edit.
 */
import { isExpected } from "./guests.ts";
import { newId } from "./ids.ts";
import type { Guest, Project, Rule, RuleKind } from "./project.ts";

export type RuleResult =
  | { ok: true; change: Pick<Project, "rules">; rule: Rule }
  /** A rule needs two different guests. */
  | { ok: false; reason: "same-guest" }
  /** One of the guests, or the rule, does not exist. */
  | { ok: false; reason: "not-found" }
  /** The two guests have this rule already. */
  | { ok: false; reason: "no-change" };

/** Whether a rule is about these two guests, in either order. */
function isAbout(rule: Rule, first: string, second: string): boolean {
  const [a, b] = rule.guestIds;
  return (a === first && b === second) || (a === second && b === first);
}

/** The rule between two guests, if there is one. The order does not matter. */
export function findRule(
  rules: readonly Rule[],
  first: string,
  second: string,
): Rule | undefined {
  return rules.find((rule) => isAbout(rule, first, second));
}

/**
 * Sets the rule between two guests. Two guests have one rule at most: a
 * pair that has a rule already gets the new kind in place of the old one.
 */
export function setRule(
  project: Project,
  first: string,
  second: string,
  kind: RuleKind,
): RuleResult {
  if (first === second) {
    return { ok: false, reason: "same-guest" };
  }
  const known = new Set(project.guests.map((guest) => guest.id));
  if (!known.has(first) || !known.has(second)) {
    return { ok: false, reason: "not-found" };
  }
  const existing = findRule(project.rules, first, second);
  if (!existing) {
    const rule: Rule = { id: newId(), kind, guestIds: [first, second] };
    return { ok: true, change: { rules: [...project.rules, rule] }, rule };
  }
  if (existing.kind === kind) {
    return { ok: false, reason: "no-change" };
  }
  const rule: Rule = { ...existing, kind };
  return {
    ok: true,
    change: {
      rules: project.rules.map((each) => (each.id === rule.id ? rule : each)),
    },
    rule,
  };
}

/** Changes the kind of a rule. */
export function changeRuleKind(
  project: Project,
  ruleId: string,
  kind: RuleKind,
): RuleResult {
  const existing = project.rules.find((rule) => rule.id === ruleId);
  if (!existing) {
    return { ok: false, reason: "not-found" };
  }
  return setRule(project, existing.guestIds[0], existing.guestIds[1], kind);
}

/** Removes a rule. Returns `null` when it does not exist. */
export function removeRule(
  project: Project,
  ruleId: string,
): Pick<Project, "rules"> | null {
  const rules = project.rules.filter((rule) => rule.id !== ruleId);
  return rules.length === project.rules.length ? null : { rules };
}

/**
 * How a rule stands in the current seating.
 *
 * - `kept`: both guests have a table and the rule holds.
 * - `broken`: both guests have a table and the rule does not hold.
 * - `open`: one of the two has no table yet, so nothing can be said.
 * - `absent`: one of the two is not coming. The rule asks for nothing while
 *   that is so, and counts again when the guest comes after all.
 */
export type RuleState = "kept" | "broken" | "open" | "absent";

/** A rule with its two guests and how it stands. */
export interface RuleStatus {
  rule: Rule;
  guests: [Guest, Guest];
  state: RuleState;
}

/** Every rule of the project with its guests and how it stands. */
export function ruleStatuses(project: Project): RuleStatus[] {
  const guests = new Map(project.guests.map((guest) => [guest.id, guest]));
  const tableOf = new Map(
    project.assignments.map((assignment) => [
      assignment.guestId,
      assignment.tableId,
    ]),
  );
  const statuses: RuleStatus[] = [];
  for (const rule of project.rules) {
    const first = guests.get(rule.guestIds[0]);
    const second = guests.get(rule.guestIds[1]);
    if (!first || !second) {
      continue;
    }
    const firstTable = tableOf.get(first.id);
    const secondTable = tableOf.get(second.id);
    let state: RuleState = "open";
    if (!isExpected(first) || !isExpected(second)) {
      state = "absent";
    } else if (firstTable !== undefined && secondTable !== undefined) {
      const together = firstTable === secondTable;
      state = together === (rule.kind === "together") ? "kept" : "broken";
    }
    statuses.push({ rule, guests: [first, second], state });
  }
  return statuses;
}

/** The rules that the current seating breaks. */
export function brokenRules(project: Project): RuleStatus[] {
  return ruleStatuses(project).filter((status) => status.state === "broken");
}

/**
 * Returns the project with its rules made consistent, or the same project
 * when they already are.
 *
 * The application keeps these rules about rules whenever it changes a
 * project. A backup file edited by hand can break them and still have the
 * right format, so a project is brought in line once, when it is read:
 *
 * - A rule about a guest who does not exist is dropped.
 * - A rule about one guest twice is dropped.
 * - Of several rules with the same id, or about the same two guests, the
 *   first one stays.
 */
export function withConsistentRules(project: Project): Project {
  const guests = new Set(project.guests.map((guest) => guest.id));
  const ids = new Set<string>();
  const pairs = new Set<string>();
  const rules = project.rules.filter((rule) => {
    const [first, second] = rule.guestIds;
    const pair = [first, second].sort().join("\u0000");
    if (
      first === second ||
      !guests.has(first) ||
      !guests.has(second) ||
      ids.has(rule.id) ||
      pairs.has(pair)
    ) {
      return false;
    }
    ids.add(rule.id);
    pairs.add(pair);
    return true;
  });
  return rules.length === project.rules.length
    ? project
    : { ...project, rules };
}
