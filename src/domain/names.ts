/**
 * Returns `wanted` if no existing name matches it, or `wanted (2)`,
 * `wanted (3)` and so on otherwise.
 *
 * Restoring a backup and duplicating a project both create a new project
 * next to the existing ones. A numbered name keeps them apart without
 * touching the project that was already there.
 *
 * Names are compared without regard to case or surrounding spaces.
 */
export function uniqueName(wanted: string, existing: Iterable<string>): string {
  const taken = new Set<string>();
  for (const name of existing) {
    taken.add(normalize(name));
  }

  const base = wanted.trim();
  if (!taken.has(normalize(base))) {
    return base;
  }

  // "Smith wedding (2)" duplicated again becomes "Smith wedding (3)", not
  // "Smith wedding (2) (2)". The number is a counter only when the name
  // without it exists too: "Smith wedding (2026)" on its own is a name with
  // a year, and its copy is "Smith wedding (2026) (2)".
  const match = /^(.*) \((\d+)\)$/.exec(base);
  const isCounter = match?.[1] !== undefined && taken.has(normalize(match[1]));
  const stem = isCounter ? (match[1] ?? base) : base;
  let counter = isCounter && match[2] ? Number(match[2]) + 1 : 2;
  while (taken.has(normalize(`${stem} (${counter})`))) {
    counter += 1;
  }
  return `${stem} (${counter})`;
}

function normalize(name: string): string {
  return name.trim().toLocaleLowerCase();
}

/**
 * Turns a project name into a safe file name stem: lowercase letters and
 * digits separated by hyphens. Accents are removed, so "Città Alta" becomes
 * "citta-alta". Falls back to "project" when nothing usable is left.
 */
export function fileNameStem(name: string): string {
  const stem = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    // The cut may have landed right after a hyphen.
    .replace(/-+$/, "");
  return stem || "project";
}
