/**
 * Small preferences of this browser, kept in `localStorage`.
 *
 * They belong to the browser, not to a project: which project was open last
 * and at which step, whether the welcome dialog was seen, and where the canvas of each project
 * was scrolled to. Losing them costs the user nothing but a click, so every
 * read falls back to a default and every write may fail silently.
 *
 * The interface language is stored by the i18next language detector under
 * its own key, see `src/i18n/index.ts`.
 */

import { type Step, STEPS } from "@/domain/steps.ts";

const KEY_PREFIX = "seat-planner:";

function read(key: string): string | null {
  try {
    return localStorage.getItem(`${KEY_PREFIX}${key}`);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) {
      localStorage.removeItem(`${KEY_PREFIX}${key}`);
    } else {
      localStorage.setItem(`${KEY_PREFIX}${key}`, value);
    }
  } catch {
    // Storage is full or disabled. The preference is simply not remembered.
  }
}

/** Where the zoom and the position of the venue of a project are kept. */
export function viewKey(projectId: string): string {
  return `${KEY_PREFIX}view:${projectId}`;
}

/** Forgets the zoom and the position of the venue of a project. */
export function clearView(projectId: string): void {
  write(`view:${projectId}`, null);
}

/** The project that was open last, offered as "Continue" in the project list. */
export function getLastProjectId(): string | null {
  return read("last-project");
}

export function setLastProjectId(projectId: string | null): void {
  write("last-project", projectId);
}

/**
 * The step of that project that was on the screen last. "Continue" opens
 * the project there, where the user left off, and not at its first step.
 */
export function getLastStep(): Step | null {
  const stored = read("last-step");
  return STEPS.find((step) => step === stored) ?? null;
}

export function setLastStep(step: Step): void {
  write("last-step", step);
}

/** Whether the welcome dialog was already shown and closed in this browser. */
export function hasSeenWelcome(): boolean {
  return read("welcome-seen") === "yes";
}

export function markWelcomeSeen(): void {
  write("welcome-seen", "yes");
}

/**
 * The tips the user has hidden. A tip is a short explanation shown next to a
 * control on the first visits. Each one has a name, and a hidden tip stays
 * hidden until the user asks to see the tips again.
 */
export function getDismissedTips(): string[] {
  try {
    const stored: unknown = JSON.parse(read("tips-dismissed") ?? "[]");
    return Array.isArray(stored)
      ? stored.filter((name): name is string => typeof name === "string")
      : [];
  } catch {
    return [];
  }
}

export function dismissTip(name: string): void {
  const dismissed = new Set(getDismissedTips());
  dismissed.add(name);
  write("tips-dismissed", JSON.stringify([...dismissed]));
}

/** Makes every hidden tip appear again. */
export function resetDismissedTips(): void {
  write("tips-dismissed", null);
}
