/**
 * The data format document lists the column names and the words that the
 * import of a guest list understands. This test fails when the import
 * learns a word that the document does not show. The help needs no such
 * test: it takes its lists from the import itself.
 */
import { describe, expect, test } from "vitest";

import { IMPORT_WORDS } from "@/domain/guestImport.ts";

import dataFormat from "../../doc/data-format.md?raw";

describe("the data format document", () => {
  test("lists every column name and every word of the import", () => {
    const words = [
      ...Object.values(IMPORT_WORDS.headers).flatMap((names) => [...names]),
      ...IMPORT_WORDS.eitherName,
      ...IMPORT_WORDS.yes,
      ...IMPORT_WORDS.coming,
      ...IMPORT_WORDS.notComing,
    ];
    for (const word of words) {
      expect(dataFormat, word).toContain(`\`${word}\``);
    }
  });
});
