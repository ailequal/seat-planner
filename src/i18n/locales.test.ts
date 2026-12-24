import { describe, expect, test } from "vitest";

import { LANGUAGES, resources } from "./index.ts";

interface Tree {
  [key: string]: string | Tree;
}

/** Flattens `{ a: { b: "x" } }` into `{ "a.b": "x" }`. */
function flatten(tree: Tree, prefix = ""): Record<string, string> {
  const flat: Record<string, string> = {};
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") {
      flat[path] = value;
    } else {
      Object.assign(flat, flatten(value, path));
    }
  }
  return flat;
}

/**
 * Plural forms differ between languages: English has "one" and "other",
 * Italian also has "many". So `guests_one` and `guests_many` count as the
 * same key, `guests`.
 */
function withoutPluralSuffix(key: string): string {
  return key.replace(/_(zero|one|two|few|many|other)$/, "");
}

function placeholders(text: string): string[] {
  return [...text.matchAll(/\{\{\s*(\w+)\s*\}\}/g)]
    .map((match) => match[1] ?? "")
    .sort();
}

const namespaces = Object.keys(resources.en) as (keyof typeof resources.en)[];

describe.each(namespaces)("the %s texts", (namespace) => {
  const english = flatten(resources.en[namespace] as Tree);
  const italian = flatten(resources.it[namespace] as Tree);

  test("exist in both languages", () => {
    const englishKeys = new Set(Object.keys(english).map(withoutPluralSuffix));
    const italianKeys = new Set(Object.keys(italian).map(withoutPluralSuffix));

    expect([...italianKeys].sort()).toEqual([...englishKeys].sort());
  });

  test("are never empty", () => {
    for (const texts of [english, italian]) {
      const empty = Object.entries(texts)
        .filter(([, text]) => text.trim() === "")
        .map(([key]) => key);

      expect(empty).toEqual([]);
    }
  });

  test("use the same placeholders in both languages", () => {
    const italianByKey = new Map(
      Object.entries(italian).map(([key, text]) => [
        withoutPluralSuffix(key),
        text,
      ]),
    );
    for (const [key, text] of Object.entries(english)) {
      const translated = italianByKey.get(withoutPluralSuffix(key)) ?? "";

      expect(placeholders(translated), key).toEqual(placeholders(text));
    }
  });

  test("contain no long dash, which the writing style avoids", () => {
    for (const texts of [english, italian]) {
      const offenders = Object.entries(texts)
        .filter(([, text]) => /[\u2013\u2014]/.test(text))
        .map(([key]) => key);

      expect(offenders).toEqual([]);
    }
  });
});

describe("plural forms", () => {
  test("Italian provides the forms its grammar needs", () => {
    for (const namespace of namespaces) {
      const italian = flatten(resources.it[namespace] as Tree);
      const pluralBases = new Set(
        Object.keys(italian)
          .filter((key) => /_(one|many|other)$/.test(key))
          .map(withoutPluralSuffix),
      );
      for (const base of pluralBases) {
        for (const form of ["one", "many", "other"]) {
          expect(italian, `${namespace}:${base}_${form}`).toHaveProperty([
            `${base}_${form}`,
          ]);
        }
      }
    }
  });
});

test("there is one set of texts per language", () => {
  expect(Object.keys(resources).sort()).toEqual([...LANGUAGES].sort());
});
