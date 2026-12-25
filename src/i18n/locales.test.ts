import { describe, expect, test } from "vitest";

import { previewGuestImport } from "@/domain/guestImport.ts";

import { type Language, LANGUAGES, resources } from "./index.ts";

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
 * Plural forms differ between languages: English and German have "one" and
 * "other", Italian, French and Spanish also have "many". So `guests_one`
 * and `guests_many` count as the same key, `guests`.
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
/** Every language but English, which the others are compared with. */
const translations = LANGUAGES.filter((language) => language !== "en");

const textsOf = (language: Language, namespace: (typeof namespaces)[number]) =>
  flatten(resources[language][namespace] as Tree);

describe.each(translations)("the texts in %s", (language) => {
  describe.each(namespaces)("of %s", (namespace) => {
    const english = textsOf("en", namespace);
    const translated = textsOf(language, namespace);

    test("have every key of the English texts, and no other", () => {
      const englishKeys = new Set(
        Object.keys(english).map(withoutPluralSuffix),
      );
      const translatedKeys = new Set(
        Object.keys(translated).map(withoutPluralSuffix),
      );

      expect([...translatedKeys].sort()).toEqual([...englishKeys].sort());
    });

    test("are never empty", () => {
      const empty = Object.entries(translated)
        .filter(([, text]) => text.trim() === "")
        .map(([key]) => key);

      expect(empty).toEqual([]);
    });

    test("use the placeholders of the English texts", () => {
      const englishByKey = new Map(
        Object.entries(english).map(([key, text]) => [
          withoutPluralSuffix(key),
          text,
        ]),
      );
      for (const [key, text] of Object.entries(translated)) {
        const source = englishByKey.get(withoutPluralSuffix(key)) ?? "";

        expect(placeholders(text), key).toEqual(placeholders(source));
      }
    });

    test("contain no long dash, which the writing style avoids", () => {
      const offenders = Object.entries(translated)
        .filter(([, text]) => /[\u2013\u2014]/.test(text))
        .map(([key]) => key);

      expect(offenders).toEqual([]);
    });

    test("are plural where the English texts are, and nowhere else", () => {
      const plural = (texts: Record<string, string>) =>
        new Set(
          Object.keys(texts)
            .filter((key) => withoutPluralSuffix(key) !== key)
            .map(withoutPluralSuffix),
        );

      expect([...plural(translated)].sort()).toEqual(
        [...plural(english)].sort(),
      );
    });
  });
});

describe("the English texts", () => {
  test.each(namespaces)(
    "of %s are never empty and have no long dash",
    (namespace) => {
      for (const [key, text] of Object.entries(textsOf("en", namespace))) {
        expect(text.trim(), key).not.toBe("");
        expect(text, key).not.toMatch(/[\u2013\u2014]/);
      }
    },
  );
});

describe("plural forms", () => {
  test.each(LANGUAGES)(
    "%s provides exactly the forms its grammar has",
    (language) => {
      // The forms a whole number can take in the language, as the browser
      // knows them. i18next picks a text by the same rules.
      const rules = new Intl.PluralRules(language);
      const forms = [...rules.resolvedOptions().pluralCategories].sort();

      for (const namespace of namespaces) {
        const texts = textsOf(language, namespace);
        const bases = new Set(
          Object.keys(texts)
            .filter((key) => withoutPluralSuffix(key) !== key)
            .map(withoutPluralSuffix),
        );
        for (const base of bases) {
          const given = Object.keys(texts)
            .filter((key) => withoutPluralSuffix(key) === base)
            .map((key) => key.slice(base.length + 1))
            .sort();

          expect(given, `${namespace}:${base}`).toEqual(forms);
        }
      }
    },
  );
});

describe("the names of the languages", () => {
  test.each(LANGUAGES)("are the same in the %s texts", (language) => {
    const names = Object.fromEntries(
      LANGUAGES.map((each) => [
        each,
        textsOf(language, "common")[`language.${each}`],
      ]),
    );

    // Each language is named in its own words, whatever the interface is
    // set to, so a person finds theirs in a menu they cannot read.
    expect(names).toEqual({
      en: "English",
      it: "Italiano",
      fr: "Français",
      de: "Deutsch",
      es: "Español",
    });
  });
});

describe("the reply of a guest", () => {
  test.each(LANGUAGES)("fits its field in %s", (language) => {
    const guests = textsOf(language, "guests");

    for (const key of ["replies.none", "replies.yes", "replies.no"]) {
      expect((guests[key] ?? "").length, key).toBeLessThanOrEqual(16);
    }
    for (const key of ["kept", "broken", "open", "absent"]) {
      expect(
        (guests[`rules.states.${key}`] ?? "").length,
        key,
      ).toBeLessThanOrEqual(14);
    }
  });
});

test("there is one set of texts per language", () => {
  expect(Object.keys(resources).sort()).toEqual([...LANGUAGES].sort());
});

describe("the headings of the guest list", () => {
  test.each(LANGUAGES)(
    "in %s are column names that the import reads",
    (language) => {
      // A person who types their list with the words they see on screen
      // gets every column read.
      const table = textsOf(language, "guests");
      const roles = [
        "firstName",
        "lastName",
        "group",
        "reply",
        "meal",
        "child",
        "reducedMobility",
        "notes",
      ] as const;
      const header = roles.map((role) => table[`table.${role}`] ?? "");

      const result = previewGuestImport(
        [header.join(";"), roles.map(() => "x").join(";")].join("\n"),
        [],
      );

      expect(
        result.ok && result.preview.columns.map((column) => column.role),
        header.join(";"),
      ).toEqual([...roles]);
    },
  );
});
