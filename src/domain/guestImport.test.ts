import * as fc from "fast-check";
import { describe, expect, test } from "vitest";

import {
  decodeFileText,
  type ImportPreview,
  MAX_IMPORT_ROWS,
  previewGuestImport,
  splitFullName,
} from "./guestImport.ts";
import { cleanName, type GuestName } from "./guests.ts";

function preview(text: string, existing: GuestName[] = []): ImportPreview {
  const result = previewGuestImport(text, existing);
  if (!result.ok) {
    throw new Error(`The import was refused: ${result.failure.kind}`);
  }
  return result.preview;
}

function names(rows: GuestName[]): string[] {
  return rows.map((row) => `${row.firstName}|${row.lastName}`);
}

describe("delimiters", () => {
  test.each([
    ["commas", "first name,last name\nAnna,Example\nBruno,Sample"],
    ["semicolons", "first name;last name\nAnna;Example\nBruno;Sample"],
    ["tabs", "first name\tlast name\nAnna\tExample\nBruno\tSample"],
  ])("detects %s", (_label, text) => {
    expect(names(preview(text).rows)).toEqual(["Anna|Example", "Bruno|Sample"]);
  });

  test("keeps a delimiter that is inside quotes", () => {
    const text = 'first name,last name\nAnna,"De Luca, Jr."';

    expect(names(preview(text).rows)).toEqual(["Anna|De Luca, Jr."]);
  });

  test("reads quotes inside a quoted value", () => {
    const text = 'first name;last name\n"Maria ""Mimi""";Example';

    expect(names(preview(text).rows)).toEqual(['Maria "Mimi"|Example']);
  });

  test("accepts Windows line endings", () => {
    const text = "first name,last name\r\nAnna,Example\r\nBruno,Sample\r\n";

    expect(names(preview(text).rows)).toEqual(["Anna|Example", "Bruno|Sample"]);
  });
});

describe("finding the delimiter", () => {
  function names(text: string) {
    const result = previewGuestImport(text, []);
    return result.ok
      ? result.preview.rows.map((row) => `${row.firstName}|${row.lastName}`)
      : [];
  }

  test.each([
    ["semicolons", "Nome;Cognome\nAnna;Rossi\n"],
    ["tabs", "Nome\tCognome\nAnna\tRossi\n"],
    ["commas", "Nome,Cognome\nAnna,Rossi\n"],
    ["semicolons and Windows line ends", "Nome;Cognome\r\nAnna;Rossi\r\n"],
    ["semicolons and blank lines", "Nome;Cognome\n\nAnna;Rossi\n\n\n"],
  ])("a short file with %s that ends with a line break", (_label, text) => {
    const result = previewGuestImport(text, []);

    expect(result.ok && result.preview.hasHeader).toBe(true);
    expect(names(text)).toEqual(["Anna|Rossi"]);
  });

  test("a comma inside one pasted name does not split the list", () => {
    expect(names("Anna Rossi\nJohn Smith, Jr.\nMario Bianchi")).toEqual([
      "Anna|Rossi",
      "John|Smith, Jr.",
      "Mario|Bianchi",
    ]);
  });

  test("a delimiter between quotes does not count", () => {
    expect(names('"Rossi, Anna"\n"Bianchi, Mario"\n"Verdi, Luca"')).toEqual([
      "Rossi,|Anna",
      "Bianchi,|Mario",
      "Verdi,|Luca",
    ]);
  });

  test("a row without the delimiter does not hide it from the others", () => {
    expect(names("Anna,Rossi\nCher\nMario,Bianchi\nLuca,Verdi")).toEqual([
      "Anna|Rossi",
      "Cher|",
      "Mario|Bianchi",
      "Luca|Verdi",
    ]);
  });

  test.each([
    [
      "two rows, one of them a single name",
      "Mario,Rossi\nCher",
      ["Mario|Rossi", "Cher|"],
    ],
    ["a header and a single name", "Nome,Cognome\nCher", ["Cher|"]],
    ["one row", "Anna;Rossi", ["Anna|Rossi"]],
  ])("a table is still a table with %s", (_label, text, expected) => {
    expect(names(text)).toEqual(expected);
  });

  test("two pasted names, one with a comma, stay a list", () => {
    expect(names("Anna Rossi\nJohn Smith, Jr.")).toEqual([
      "Anna|Rossi",
      "John|Smith, Jr.",
    ]);
  });

  test("a stray delimiter at the end of each line keeps full names whole", () => {
    const result = previewGuestImport("Anna Rossi;\nMario Bianchi;", []);

    expect(result.ok && result.preview.fullNames).toBe(true);
    expect(names("Anna Rossi;\nMario Bianchi;")).toEqual([
      "Anna|Rossi",
      "Mario|Bianchi",
    ]);
  });
});

describe("the header row", () => {
  test.each([
    ["First Name,Last Name"],
    ["first_name,last_name"],
    ["FIRSTNAME,LASTNAME"],
    ["Name,Surname"],
    ["Nome,Cognome"],
    ["  nome  ;  cognome  "],
  ])("recognizes %s", (header) => {
    const delimiter = header.includes(";") ? ";" : ",";
    const result = preview(`${header}\nAnna${delimiter}Example`);

    expect(result.hasHeader).toBe(true);
    expect(names(result.rows)).toEqual(["Anna|Example"]);
  });

  test("reads the columns by name, in any order", () => {
    const text = "Cognome;Tavolo;Nome\nExample;4;Anna\nSample;7;Bruno";

    expect(names(preview(text).rows)).toEqual(["Anna|Example", "Bruno|Sample"]);
  });

  test.each([["Full name"], ["Guest"], ["Nome completo"], ["full_name"]])(
    "reads a %s column as full names",
    (header) => {
      const result = preview(`${header}\nAnna Example\nMaria Grazia De Luca`);

      expect(names(result.rows)).toEqual([
        "Anna|Example",
        "Maria|Grazia De Luca",
      ]);
    },
  );

  test("reads a lone Name column as full names", () => {
    const result = preview("Name,Email\nAnna Example,anna@example.test");

    expect(names(result.rows)).toEqual(["Anna|Example"]);
  });

  test("reads Name next to Surname as the first name", () => {
    const result = preview("Name,Surname\nMaria Grazia,De Luca");

    expect(names(result.rows)).toEqual(["Maria Grazia|De Luca"]);
  });

  test("reads the seating export, which names its columns in English", () => {
    const text =
      "first_name,last_name,area,table,seat\nAnna,Example,Hall,Table 1,3";

    const result = preview(text);

    expect(names(result.rows)).toEqual(["Anna|Example"]);
    expect(result.ignoredColumns.map((column) => column.header)).toEqual([
      "area",
      "table",
      "seat",
    ]);
  });

  test("a file with a first name column only gives guests without a last name", () => {
    expect(names(preview("First name\nAnna\nBruno").rows)).toEqual([
      "Anna|",
      "Bruno|",
    ]);
  });
});

describe("without a header row", () => {
  test("column 1 is the first name and column 2 is the last name", () => {
    const result = preview("Anna,Example\nBruno,Sample");

    expect(result.hasHeader).toBe(false);
    expect(names(result.rows)).toEqual(["Anna|Example", "Bruno|Sample"]);
  });

  test("a single column holds full names", () => {
    const result = preview("Anna Example\nMaria Grazia De Luca\nCher");

    expect(names(result.rows)).toEqual([
      "Anna|Example",
      "Maria|Grazia De Luca",
      "Cher|",
    ]);
  });
});

describe("pasted text", () => {
  test("is read one guest per line", () => {
    const pasted = "Anna Example\n\n  Bruno   Sample  \nCarla D'Demo\n";

    expect(names(preview(pasted).rows)).toEqual([
      "Anna|Example",
      "Bruno|Sample",
      "Carla|D'Demo",
    ]);
  });
});

describe("tidying", () => {
  test("trims values and collapses repeated spaces", () => {
    const text = "first name,last name\n  Anna   Maria , De   Luca  ";

    expect(names(preview(text).rows)).toEqual(["Anna Maria|De Luca"]);
  });

  test("skips empty rows without reporting them", () => {
    const text =
      "first name,last name\n\nAnna,Example\n,\n   \nBruno,Sample\n\n";

    const result = preview(text);

    expect(names(result.rows)).toEqual(["Anna|Example", "Bruno|Sample"]);
    expect(result.rejected).toEqual([]);
  });

  test("keeps accents, apostrophes and other scripts as they are", () => {
    const text =
      "first name;last name\nJosé;García\nZoë;O'Brien\nŁukasz;Żółć\nДмитрий;Иванов";

    expect(names(preview(text).rows)).toEqual([
      "José|García",
      "Zoë|O'Brien",
      "Łukasz|Żółć",
      "Дмитрий|Иванов",
    ]);
  });

  test("accepts a row with only one of the two names", () => {
    const text = "first name,last name\nAnna,\n,Sample";

    expect(names(preview(text).rows)).toEqual(["Anna|", "|Sample"]);
  });
});

describe("rejected rows", () => {
  test("a row with content but no name is rejected, with its row number", () => {
    const text =
      "first name,last name,table\nAnna,Example,4\n,,7\nBruno,Sample,2";

    const result = preview(text);

    expect(names(result.rows)).toEqual(["Anna|Example", "Bruno|Sample"]);
    expect(result.rejected).toEqual([{ row: 3, text: "7" }]);
  });

  test("row numbers count the header and the empty rows, as a spreadsheet does", () => {
    const text = "first name,last name\nAnna,Example\n\nBruno,Sample";

    expect(preview(text).rows.map((row) => row.row)).toEqual([2, 4]);
  });
});

describe("ignored columns", () => {
  test("are reported with their header", () => {
    const text =
      "first name,last name,email,meal\nAnna,Example,a@example.test,fish";

    expect(preview(text).ignoredColumns).toEqual([
      { position: 3, header: "email" },
      { position: 4, header: "meal" },
    ]);
  });

  test("are reported by position when there is no header", () => {
    const text = "Anna,Example,vegetarian\nBruno,Sample,";

    expect(preview(text).ignoredColumns).toEqual([
      { position: 3, header: null },
    ]);
  });

  test("an unused column with no content is not mentioned", () => {
    const text = "first name,last name,notes\nAnna,Example,\nBruno,Sample,";

    expect(preview(text).ignoredColumns).toEqual([]);
  });
});

describe("duplicates", () => {
  test("a name that is already in the project is a duplicate", () => {
    const existing = [{ firstName: "Anna", lastName: "Example" }];

    const result = preview("Anna,Example\nBruno,Sample", existing);

    expect(names(result.rows)).toEqual(["Bruno|Sample"]);
    expect(names(result.duplicates)).toEqual(["Anna|Example"]);
  });

  test("a name that appears twice in the file is imported once", () => {
    const result = preview("Anna,Example\nBruno,Sample\nAnna,Example");

    expect(names(result.rows)).toEqual(["Anna|Example", "Bruno|Sample"]);
    expect(result.duplicates).toEqual([
      { row: 3, firstName: "Anna", lastName: "Example" },
    ]);
  });

  test("case, accents and extra spaces do not make a name different", () => {
    const existing = [{ firstName: "José", lastName: "García" }];

    const result = preview("JOSE,garcia\n  jose  ,GARCÍA", existing);

    expect(result.rows).toEqual([]);
    expect(result.duplicates).toHaveLength(2);
  });

  test("the same first name with another last name is not a duplicate", () => {
    const existing = [{ firstName: "Anna", lastName: "Example" }];

    expect(names(preview("Anna,Sample", existing).rows)).toEqual([
      "Anna|Sample",
    ]);
  });

  test("swapped names are not a duplicate", () => {
    const existing = [{ firstName: "Anna", lastName: "Marco" }];

    expect(names(preview("Marco,Anna", existing).rows)).toEqual(["Marco|Anna"]);
  });
});

describe("refused input", () => {
  test.each([
    ["empty text", ""],
    ["only spaces and line breaks", "  \n\n \t \n"],
    ["only delimiters", ",,\n,,\n"],
    ["a header and nothing else", "first name,last name\n"],
  ])("%s holds no guest", (_label, text) => {
    expect(previewGuestImport(text, [])).toEqual({
      ok: false,
      failure: { kind: "empty" },
    });
  });

  test(`more than ${MAX_IMPORT_ROWS} rows are refused with their count`, () => {
    const rows = Array.from(
      { length: MAX_IMPORT_ROWS + 1 },
      (_, index) => `Person,${index}`,
    );

    expect(previewGuestImport(rows.join("\n"), [])).toEqual({
      ok: false,
      failure: { kind: "too-many-rows", count: MAX_IMPORT_ROWS + 1 },
    });
  });

  test(`exactly ${MAX_IMPORT_ROWS} rows are accepted`, () => {
    const rows = Array.from(
      { length: MAX_IMPORT_ROWS },
      (_, index) => `Person,${index}`,
    );

    expect(preview(rows.join("\n")).rows).toHaveLength(MAX_IMPORT_ROWS);
  });

  test("the header does not count towards the limit", () => {
    const rows = Array.from(
      { length: MAX_IMPORT_ROWS },
      (_, index) => `Person,${index}`,
    );

    expect(
      preview(`first name,last name\n${rows.join("\n")}`).rows,
    ).toHaveLength(MAX_IMPORT_ROWS);
  });
});

describe("a realistic file", () => {
  test("200 rows with accents and semicolons import correctly", () => {
    const firstNames = [
      "José",
      "Zoë",
      "Niccolò",
      "Chloé",
      "Françoise",
      "Giosuè",
    ];
    const lines = Array.from({ length: 200 }, (_, index) => {
      const first = firstNames[index % firstNames.length] ?? "";
      return `${first};D'Esempio ${index + 1}`;
    });

    const result = preview(`Nome;Cognome\n${lines.join("\n")}`);

    expect(result.rows).toHaveLength(200);
    expect(result.duplicates).toEqual([]);
    expect(result.rejected).toEqual([]);
    expect(result.rows[0]).toEqual({
      row: 2,
      firstName: "José",
      lastName: "D'Esempio 1",
    });
    expect(result.rows[199]).toMatchObject({
      firstName: "Zoë",
      lastName: "D'Esempio 200",
    });
  });
});

describe("splitFullName", () => {
  test.each([
    ["Anna Example", "Anna", "Example"],
    ["Maria Grazia De Luca", "Maria", "Grazia De Luca"],
    ["Cher", "Cher", ""],
    ["  Anna   Example  ", "Anna", "Example"],
    ["", "", ""],
  ])("%j becomes %j and %j", (text, firstName, lastName) => {
    expect(splitFullName(text)).toEqual({ firstName, lastName });
  });
});

describe("decodeFileText", () => {
  const encoder = new TextEncoder();

  test("reads UTF-8", () => {
    expect(decodeFileText(encoder.encode("José;García"))).toBe("José;García");
  });

  test("removes the byte order mark that spreadsheets add", () => {
    const withMark = new Uint8Array([
      0xef,
      0xbb,
      0xbf,
      ...encoder.encode("Anna"),
    ]);

    expect(decodeFileText(withMark)).toBe("Anna");
  });

  test("reads a Windows-1252 file, as older spreadsheets save it", () => {
    // "José;Niccolò" in Windows-1252: é is 0xE9 and ò is 0xF2.
    const bytes = new Uint8Array([
      0x4a, 0x6f, 0x73, 0xe9, 0x3b, 0x4e, 0x69, 0x63, 0x63, 0x6f, 0x6c, 0xf2,
    ]);

    expect(decodeFileText(bytes)).toBe("José;Niccolò");
  });

  test("reads an empty file as empty text", () => {
    expect(decodeFileText(new Uint8Array())).toBe("");
  });
});

describe("files in UTF-16, as a spreadsheet saves Unicode text", () => {
  function utf16(text: string, littleEndian: boolean): Uint8Array {
    const bytes = new Uint8Array(2 + text.length * 2);
    const view = new DataView(bytes.buffer);
    view.setUint16(0, 0xfeff, littleEndian);
    [...text].forEach((character, index) => {
      view.setUint16(2 + index * 2, character.charCodeAt(0), littleEndian);
    });
    return bytes;
  }

  test.each([
    ["little endian", true],
    ["big endian", false],
  ])("%s is read with its accents", (_label, littleEndian) => {
    expect(decodeFileText(utf16("José\tGarcía\n", littleEndian))).toBe(
      "José\tGarcía\n",
    );
  });
});

describe("for any list of names", () => {
  /** Names as a spreadsheet could hold them, without line breaks. */
  const cell = fc
    .string({ maxLength: 15 })
    .map((value) => value.replace(/[\r\n]/g, " "));

  test("no row is lost: every row is imported, a duplicate, rejected or empty", async () => {
    await fc.assert(
      fc.property(
        fc.array(fc.tuple(cell, cell), { maxLength: 40 }),
        (pairs) => {
          const text = Papa_unparse(pairs);
          const result = previewGuestImport(text, []);
          if (!result.ok) {
            return;
          }
          const { rows, duplicates, rejected } = result.preview;

          // Every row with a visible character ends in exactly one list.
          // The first row may be read as a header, which is the only row
          // that can be missing.
          const filled = pairs.filter(
            ([first, last]) =>
              cleanName(first) !== "" || cleanName(last) !== "",
          ).length;
          const accounted = rows.length + duplicates.length + rejected.length;
          expect(accounted).toBe(
            result.preview.hasHeader ? filled - 1 : filled,
          );
          for (const row of [...rows, ...duplicates]) {
            expect(row.firstName !== "" || row.lastName !== "").toBe(true);
            expect(row.firstName).toBe(row.firstName.trim());
            expect(row.lastName).toBe(row.lastName.trim());
          }
        },
      ),
    );
  });

  test("importing the same text twice adds nothing the second time", async () => {
    await fc.assert(
      fc.property(
        fc.array(fc.tuple(cell, cell), { maxLength: 40 }),
        (pairs) => {
          const text = Papa_unparse(pairs);
          const first = previewGuestImport(text, []);
          if (!first.ok) {
            return;
          }

          const second = previewGuestImport(text, first.preview.rows);

          expect(second.ok && second.preview.rows).toEqual([]);
        },
      ),
    );
  });
});

/** Writes rows as CSV with every value quoted, so any text survives. */
function Papa_unparse(rows: [string, string][]): string {
  const quote = (value: string) => `"${value.replace(/"/g, '""')}"`;
  return rows
    .map(([first, last]) => `${quote(first)},${quote(last)}`)
    .join("\n");
}
