/**
 * The help and the data format document list the column names and the
 * words that the import of a guest list understands. These tests fail when
 * the import learns a word that the lists do not show.
 */
import { describe, expect, test } from "vitest";

import { IMPORT_WORDS } from "@/domain/guestImport.ts";

import dataFormat from "../../doc/data-format.md?raw";
import english from "./en/help.json" with { type: "json" };
import italian from "./it/help.json" with { type: "json" };

/** The lines of the CSV format section that list the names of one use. */
const HEADER_LINES = {
  firstName: "firstNames",
  lastName: "lastNames",
  fullName: "fullNames",
  group: "groupNames",
  meal: "mealNames",
  child: "childNames",
  reducedMobility: "mobilityNames",
  notes: "notesNames",
  reply: "replyNames",
} as const;

/** The words of a line such as "Meal: meal, menu, menù". */
function listed(line: string): string[] {
  return line
    .slice(line.indexOf(":") + 1)
    .split(",")
    .map((word) => word.trim());
}

describe.each([
  ["English", english],
  ["Italian", italian],
])("the %s help", (_language, help) => {
  test.each(Object.entries(HEADER_LINES))(
    "lists every column name of %s, and no other",
    (role, key) => {
      const words = IMPORT_WORDS.headers[role as keyof typeof HEADER_LINES];

      expect(listed(help.csvFormat[key]).sort()).toEqual([...words].sort());
    },
  );

  test("lists every word that marks a guest", () => {
    for (const word of IMPORT_WORDS.yes) {
      expect(help.csvFormat.marks).toMatch(
        new RegExp(`(^|[ ,])${word}([ ,.]|$)`),
      );
    }
  });

  test("lists every word of the reply column", () => {
    const own = [...IMPORT_WORDS.coming].filter(
      (word) => !IMPORT_WORDS.yes.has(word),
    );
    for (const word of [...own, ...IMPORT_WORDS.notComing]) {
      expect(help.csvFormat.replies, word).toMatch(
        new RegExp(`(^|[ ,])${word}([ ,.]|$)`),
      );
    }
  });
});

describe("the data format document", () => {
  test("lists every column name and every word of the import", () => {
    const words = [
      ...Object.values(IMPORT_WORDS.headers).flatMap((names) => [...names]),
      ...IMPORT_WORDS.yes,
      ...IMPORT_WORDS.coming,
      ...IMPORT_WORDS.notComing,
    ];
    for (const word of words) {
      expect(dataFormat, word).toContain(`\`${word}\``);
    }
  });
});
