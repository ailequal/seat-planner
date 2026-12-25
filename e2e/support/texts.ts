/**
 * The texts of the interface in every language, read from the files the
 * application is built from. A test that works in five languages names a
 * button by its key, so no translation is typed a second time.
 */
import { readFileSync } from "node:fs";

/** The languages of the interface, with the browser language of each. */
export const LANGUAGES = {
  en: { name: "English", locale: "en-GB" },
  it: { name: "Italiano", locale: "it-IT" },
  fr: { name: "Français", locale: "fr-FR" },
  de: { name: "Deutsch", locale: "de-DE" },
  es: { name: "Español", locale: "es-ES" },
} as const;
export type Language = keyof typeof LANGUAGES;
export const LANGUAGE_CODES = Object.keys(LANGUAGES) as Language[];

type File =
  | "common"
  | "export"
  | "guests"
  | "help"
  | "project"
  | "projects"
  | "seating"
  | "venue";

interface Tree {
  [key: string]: string | Tree;
}

const loaded = new Map<string, Tree>();

function file(language: Language, name: File): Tree {
  const path = `src/locales/${language}/${name}.json`;
  let tree = loaded.get(path);
  if (!tree) {
    tree = JSON.parse(readFileSync(path, "utf8")) as Tree;
    loaded.set(path, tree);
  }
  return tree;
}

/**
 * A text of the interface, such as `text("fr", "projects", "sample.action")`.
 * Values for its placeholders are filled in as the application does.
 */
export function text(
  language: Language,
  name: File,
  key: string,
  values: Record<string, string | number> = {},
): string {
  let node: string | Tree | undefined = file(language, name);
  for (const part of key.split(".")) {
    node = typeof node === "object" ? node[part] : undefined;
  }
  if (typeof node !== "string") {
    throw new Error(`No text ${name}:${key} in ${language}.`);
  }
  return node.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, placeholder: string) =>
    String(values[placeholder] ?? `{{${placeholder}}}`),
  );
}

/** The name of a step as the navigation shows it, such as "2. Venue". */
export function step(
  language: Language,
  name: "guests" | "venue" | "seating" | "export",
): string {
  const number = { guests: 1, venue: 2, seating: 3, export: 4 }[name];
  return text(language, "common", "steps.numbered", {
    number,
    name: text(language, "common", `steps.${name}`),
  });
}

/** Every text of a file, with its key, for checks over all of them. */
export function allTexts(language: Language, name: File): [string, string][] {
  const flat: [string, string][] = [];
  const walk = (tree: Tree, prefix: string) => {
    for (const [key, value] of Object.entries(tree)) {
      const path = prefix ? `${prefix}.${key}` : key;
      if (typeof value === "string") {
        flat.push([path, value]);
      } else {
        walk(value, path);
      }
    }
  };
  walk(file(language, name), "");
  return flat;
}
