import * as fc from "fast-check";
import { describe, expect, test } from "vitest";

import {
  decodeFileText,
  importGuests,
  type ImportOptions,
  type ImportPreview,
  MAX_IMPORT_ROWS,
  previewGuestImport,
  splitFullName,
} from "./guestImport.ts";
import { withConsistentGroups } from "./groups.ts";
import { cleanName, type GuestName } from "./guests.ts";
import { createProject, type Project, ProjectSchema } from "./project.ts";

function preview(
  text: string,
  existing: GuestName[] = [],
  options?: ImportOptions,
): ImportPreview {
  const result = previewGuestImport(text, existing, options);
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
      "first name,last name,email,phone\nAnna,Example,a@example.test,555";

    expect(preview(text).ignoredColumns).toEqual([
      { position: 3, header: "email" },
      { position: 4, header: "phone" },
    ]);
  });

  test("are reported by position when there is no header", () => {
    const text = "Anna,Example,vegetarian\nBruno,Sample,";

    expect(preview(text).ignoredColumns).toEqual([
      { position: 3, header: null },
    ]);
  });

  test("an unused column with no content is not mentioned", () => {
    const text = "first name,last name,email\nAnna,Example,\nBruno,Sample,";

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
    expect(result.duplicates).toMatchObject([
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
      group: "",
      meal: "",
      child: false,
      reducedMobility: false,
      notes: "",
      reply: "",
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

describe("columns with details", () => {
  test("a header names the group, the meal, the marks and the notes", () => {
    const text = [
      "first name,last name,group,meal,child,reduced mobility,notes",
      "Anna,Example,Family,Vegetarian,,yes,Arrives late",
      "Bruno,Sample,Friends,,yes,,",
    ].join("\n");

    expect(preview(text).rows).toEqual([
      {
        row: 2,
        firstName: "Anna",
        lastName: "Example",
        group: "Family",
        meal: "Vegetarian",
        child: false,
        reducedMobility: true,
        notes: "Arrives late",
        reply: "",
      },
      {
        row: 3,
        firstName: "Bruno",
        lastName: "Sample",
        group: "Friends",
        meal: "",
        child: true,
        reducedMobility: false,
        notes: "",
        reply: "",
      },
    ]);
    expect(preview(text).ignoredColumns).toEqual([]);
  });

  test("Italian headers are read the same way", () => {
    const text =
      "Nome;Cognome;Gruppo;Menù;Bambino;Mobilità ridotta;Note\nAnna;Esempio;Famiglia;Pesce;sì;si;Arriva tardi";

    expect(preview(text).rows[0]).toMatchObject({
      group: "Famiglia",
      meal: "Pesce",
      child: true,
      reducedMobility: true,
      notes: "Arriva tardi",
    });
  });

  test("the columns of the exported seating are known", () => {
    const text =
      "first_name,last_name,group,meal,child,reduced_mobility,notes,area,table,seat\nAnna,Example,Family,Fish,yes,yes,Note,Hall,Table 1,2";

    const result = preview(text);

    expect(result.rows[0]).toMatchObject({
      group: "Family",
      meal: "Fish",
      child: true,
      reducedMobility: true,
      notes: "Note",
    });
    expect(result.ignoredColumns.map((column) => column.header)).toEqual([
      "area",
      "table",
      "seat",
    ]);
  });

  test.each(["yes", "Yes", "Y", "true", "1", "x", "X", "si", "Sì", "vero"])(
    "%j marks a guest",
    (word) => {
      const text = `first name,child\nAnna,${word}`;

      expect(preview(text).rows[0]?.child).toBe(true);
    },
  );

  test.each(["", "no", "0", "false", "maybe", "-"])(
    "%j does not mark a guest",
    (word) => {
      const text = `first name,child\nAnna,${word}\nBruno,yes`;

      expect(preview(text).rows[0]?.child).toBe(false);
    },
  );

  test("one known word in the first row is a guest, not a header", () => {
    const result = preview("Kid,Rock\nAnna,Example");

    expect(result.hasHeader).toBe(false);
    expect(names(result.rows)).toEqual(["Kid|Rock", "Anna|Example"]);
  });

  test("a header without a name column asks which column holds the names", () => {
    const result = preview("group,meal\nFamily,Fish\nFriends,Meat");

    expect(result).toMatchObject({
      hasHeader: true,
      namesMissing: true,
      rows: [],
      rejected: [],
    });
    expect(result.columns.map((column) => column.role)).toEqual([
      "group",
      "meal",
    ]);
  });
});

describe("a cell that a spreadsheet marked as text", () => {
  test("loses the apostrophe before a sign that starts a formula", () => {
    const text = [
      "first name,last name,group,notes",
      "'@lex,'=Smith,'+Friends,'- no nuts",
    ].join("\n");

    expect(preview(text).rows[0]).toMatchObject({
      firstName: "@lex",
      lastName: "=Smith",
      group: "+Friends",
      notes: "- no nuts",
    });
  });

  test("is then recognized as a guest who is in the list already", () => {
    const result = preview("'@lex,Smith", [
      { firstName: "@lex", lastName: "Smith" },
    ]);

    expect(result.rows).toEqual([]);
    expect(result.duplicates).toHaveLength(1);
  });

  test("loses one apostrophe only, so a text keeps its own", () => {
    const result = preview("''-x,'''=y\n'-z,Sample");

    expect(names(result.rows)).toEqual(["'-x|''=y", "-z|Sample"]);
  });

  test("keeps an apostrophe that is part of a name", () => {
    const text = "'t Hooft,Gerard\nD'Angelo,'Ndrina\nAnna,O'-Neil";

    expect(names(preview(text).rows)).toEqual([
      "'t Hooft|Gerard",
      "D'Angelo|'Ndrina",
      "Anna|O'-Neil",
    ]);
  });
});

describe("the list of columns", () => {
  test("gives each column its header, its use and its first value", () => {
    const text =
      "first name,last name,email,meal\n,Example,,\nBruno,Sample,b@example.test,Fish";

    expect(preview(text).columns).toEqual([
      {
        position: 1,
        header: "first name",
        role: "firstName",
        example: "Bruno",
      },
      {
        position: 2,
        header: "last name",
        role: "lastName",
        example: "Example",
      },
      {
        position: 3,
        header: "email",
        role: null,
        example: "b@example.test",
      },
      { position: 4, header: "meal", role: "meal", example: "Fish" },
    ]);
  });

  test("has no headers for a file without a header row", () => {
    expect(preview("Anna,Example,Fish").columns).toEqual([
      { position: 1, header: null, role: "firstName", example: "Anna" },
      { position: 2, header: null, role: "lastName", example: "Example" },
      { position: 3, header: null, role: null, example: "Fish" },
    ]);
  });

  test("a plain list of names is one column of full names", () => {
    expect(preview("Anna Example\nBruno Sample").columns).toEqual([
      { position: 1, header: null, role: "fullName", example: "Anna Example" },
    ]);
  });
});

describe("what the user chooses in the preview", () => {
  const file = "Voornaam,Achternaam,Essen\nAnna,Example,Fish\nBruno,Sample,";

  test("an unknown header row is read as a guest until the user says it is a header", () => {
    expect(names(preview(file).rows)).toEqual([
      "Voornaam|Achternaam",
      "Anna|Example",
      "Bruno|Sample",
    ]);

    const result = preview(file, [], { hasHeader: true });

    expect(names(result.rows)).toEqual(["Anna|Example", "Bruno|Sample"]);
    expect(result.columns.map((column) => column.header)).toEqual([
      "Voornaam",
      "Achternaam",
      "Essen",
    ]);
  });

  test("a known header row is read as a guest when the user says it is none", () => {
    const result = preview("Name,Surname\nAnna,Example", [], {
      hasHeader: false,
    });

    expect(names(result.rows)).toEqual(["Name|Surname", "Anna|Example"]);
  });

  test("a column gets the use the user gives it", () => {
    const result = preview(file, [], {
      hasHeader: true,
      roles: ["firstName", "lastName", "meal"],
    });

    expect(result.rows.map((row) => row.meal)).toEqual(["Fish", ""]);
    expect(result.ignoredColumns).toEqual([]);
  });

  test("the columns can be used in another order", () => {
    const result = preview("Example,Anna\nSample,Bruno", [], {
      roles: ["lastName", "firstName"],
    });

    expect(names(result.rows)).toEqual(["Anna|Example", "Bruno|Sample"]);
  });

  test("a column can be left unused", () => {
    const result = preview("Anna,Example,Fish", [], {
      roles: ["firstName", null, null],
    });

    expect(names(result.rows)).toEqual(["Anna|"]);
    expect(result.ignoredColumns.map((column) => column.position)).toEqual([
      2, 3,
    ]);
  });

  test("a use belongs to the first column that has it", () => {
    const result = preview("Anna,Example,Fish", [], {
      roles: ["firstName", "meal", "meal"],
    });

    expect(result.columns.map((column) => column.role)).toEqual([
      "firstName",
      "meal",
      null,
    ]);
  });

  test("a full name column gives way to a first or last name column", () => {
    const result = preview("Anna Maria,Example", [], {
      roles: ["fullName", "lastName"],
    });

    expect(result.columns.map((column) => column.role)).toEqual([
      null,
      "lastName",
    ]);
    expect(result.fullNames).toBe(false);
  });

  test("a column chosen as full name is split in two", () => {
    const result = preview("Fish,Anna Maria Example", [], {
      roles: ["meal", "fullName"],
    });

    expect(result.rows[0]).toMatchObject({
      firstName: "Anna",
      lastName: "Maria Example",
      meal: "Fish",
    });
  });

  test("without a name column no row is read", () => {
    const result = preview("Anna,Example", [], { roles: [null, "meal"] });

    expect(result).toMatchObject({ namesMissing: true, rows: [] });
  });
});

describe("adding the rows of a preview", () => {
  function party(): Project {
    return {
      ...createProject({ name: "Garden party", units: "metric" }),
      groups: [{ id: "family", name: "Family", color: "red" }],
      guests: [
        { id: "zoe", firstName: "Zoë", lastName: "First", groupId: "family" },
      ],
    };
  }
  const file = [
    "first name,last name,group,meal,child,reduced mobility,notes",
    "Anna,Example,family,Vegetarian,,yes,Arrives late",
    "Bruno,Sample,Friends,,yes,,",
    "Carla,Test,FRIENDS,,,,",
    "Dario,Demo,,,,,",
  ].join("\n");

  test("puts each guest in the group of that name, and creates the missing groups", () => {
    const project = party();
    const { change, newGroups } = importGuests(project, preview(file).rows);
    const after = { ...project, ...change };

    expect(after.groups.map((group) => group.name)).toEqual([
      "Family",
      "Friends",
    ]);
    expect(newGroups.map((group) => group.name)).toEqual(["Friends"]);
    // The new group gets a color that Family does not have.
    expect(after.groups[1]?.color).not.toBe("red");
    const friends = after.groups[1]?.id;
    expect(after.guests.map((guest) => guest.groupId)).toEqual([
      "family",
      "family",
      friends,
      friends,
      undefined,
    ]);
    expect(ProjectSchema.safeParse(after).success).toBe(true);
    expect(withConsistentGroups(after)).toBe(after);
  });

  test("keeps the details, and stores nothing for a guest without them", () => {
    const project = party();
    const { change } = importGuests(project, preview(file).rows);

    expect(change.guests[1]).toMatchObject({
      firstName: "Anna",
      meal: "Vegetarian",
      reducedMobility: true,
      notes: "Arrives late",
    });
    expect(change.guests[1]).not.toHaveProperty("child");
    expect(change.guests[2]).toMatchObject({ firstName: "Bruno", child: true });
    expect(Object.keys(change.guests[4] ?? {})).toEqual([
      "id",
      "firstName",
      "lastName",
    ]);
  });

  test("a guest without a group goes in the given group", () => {
    const project = party();
    const { change } = importGuests(project, preview(file).rows, "family");

    expect(change.guests.at(-1)?.groupId).toBe("family");
    // A group named in the file wins over the given one.
    expect(change.guests[2]?.groupId).not.toBe("family");
  });

  test("creates no group when the file names none", () => {
    const project = party();
    const { change, newGroups } = importGuests(
      project,
      preview("Anna Example\nBruno Sample").rows,
    );

    expect(newGroups).toEqual([]);
    expect(change.groups).toEqual(project.groups);
    expect(change.guests).toHaveLength(3);
  });

  test("does not modify the project it was given", () => {
    const project = party();
    const before = structuredClone(project);

    importGuests(project, preview(file).rows);

    expect(project).toEqual(before);
  });
});

describe("quotation marks that are not closed properly", () => {
  test("a nickname in quotation marks does not swallow the lines after it", () => {
    const text = '"Gigi" Bianchi\nAnna Example\nBruno Sample';

    expect(names(preview(text).rows)).toEqual([
      '"Gigi"|Bianchi',
      "Anna|Example",
      "Bruno|Sample",
    ]);
  });

  test("an opening quotation mark without an end keeps every row", () => {
    const text =
      'first name,last name,notes\nAnna,Example,"best man\nBruno,Sample,\nCarla,Test,';

    const result = preview(text);

    expect(names(result.rows)).toEqual([
      "Anna|Example",
      "Bruno|Sample",
      "Carla|Test",
    ]);
    expect(result.rows[0]?.notes).toBe('"best man');
  });

  test("proper quotation marks still protect a delimiter and a line break", () => {
    const text =
      'first name,last name,notes\nAnna,"De Luca, Jr.","Arrives late,\nafter the ceremony"\nBruno,Sample,';

    const result = preview(text);

    expect(names(result.rows)).toEqual(["Anna|De Luca, Jr.", "Bruno|Sample"]);
    expect(result.rows[0]?.notes).toBe("Arrives late, after the ceremony");
  });
});

describe("line endings", () => {
  test.each([
    ["Windows", "Anna,Example\r\nBruno,Sample\r\nCarla,Test"],
    ["old Mac", "Anna,Example\rBruno,Sample\rCarla,Test"],
    ["mixed", "Anna,Example\r\nBruno,Sample\nCarla,Test\r"],
  ])("%s line endings give one guest per line", (_label, text) => {
    expect(names(preview(text).rows)).toEqual([
      "Anna|Example",
      "Bruno|Sample",
      "Carla|Test",
    ]);
  });
});

describe("a very long file", () => {
  test("is refused for its number of rows, not with an error", () => {
    const text = Array.from(
      { length: 200_000 },
      (_, index) => `Guest${index},Example`,
    ).join("\n");

    expect(previewGuestImport(text, [])).toEqual({
      ok: false,
      failure: { kind: "too-many-rows", count: 200_000 },
    });
  });
});

describe("a column with the reply to the invitation", () => {
  test.each([
    "reply",
    "RSVP",
    "Answer",
    "attending",
    "Risposta",
    "conferma",
    "presenza",
  ])("is found under the name %s", (header) => {
    const text = [`name,surname,${header}`, "Anna,Example,yes"].join("\n");

    expect(preview(text).columns.map((column) => column.role)).toEqual([
      "firstName",
      "lastName",
      "reply",
    ]);
    expect(preview(text).rows[0]?.reply).toBe("yes");
  });

  test.each([
    ["yes", "yes"],
    ["Y", "yes"],
    ["Sì", "yes"],
    ["si", "yes"],
    ["x", "yes"],
    ["1", "yes"],
    ["Coming", "yes"],
    ["confirmed", "yes"],
    ["Viene", "yes"],
    ["Confermata", "yes"],
    ["no", "no"],
    ["N", "no"],
    ["0", "no"],
    ["false", "no"],
    ["Declined", "no"],
    ["not coming", "no"],
    ["Non viene", "no"],
    ["assente", "no"],
    ["", ""],
    ["maybe", ""],
    ["?", ""],
    ["asked twice", ""],
  ])("reads %j as the reply %j", (cell, reply) => {
    const text = ["first name,last name,reply", `Anna,Example,${cell}`].join(
      "\n",
    );

    expect(preview(text).rows[0]?.reply).toBe(reply);
  });

  test("is stored on the guests the import adds", () => {
    const text = [
      "first name,last name,reply",
      "Anna,Example,yes",
      "Bruno,Sample,no",
      "Carla,Test,",
    ].join("\n");
    const empty = createProject({ name: "X", units: "metric" });

    const { change } = importGuests(empty, preview(text).rows);

    expect(change.guests.map((guest) => guest.reply)).toEqual([
      "yes",
      "no",
      undefined,
    ]);
  });

  test("can be chosen for a column with another name", () => {
    const text = ["first name,last name,invite", "Anna,Example,no"].join("\n");

    expect(preview(text).rows[0]?.reply).toBe("");
    expect(
      preview(text, [], { roles: ["firstName", "lastName", "reply"] }).rows[0]
        ?.reply,
    ).toBe("no");
  });
});

describe("column names in French, German and Spanish", () => {
  test.each([
    ["Prénom;Nom;Groupe;Repas;Enfant;Mobilité réduite;Remarques;Réponse"],
    [
      "Vorname;Nachname;Gruppe;Essen;Kind;Eingeschränkte Mobilität;Notizen;Antwort",
    ],
    ["Nombre;Apellidos;Grupo;Menú;Niño;Movilidad reducida;Notas;Respuesta"],
    ["Nome;Cognome;Gruppo;Menù;Bambino;Mobilità ridotta;Note;Risposta"],
  ])("%s", (header) => {
    const text = [header, "Anna;Example;A;B;x;x;C;x"].join("\n");

    expect(preview(text).columns.map((column) => column.role)).toEqual([
      "firstName",
      "lastName",
      "group",
      "meal",
      "child",
      "reducedMobility",
      "notes",
      "reply",
    ]);
    expect(preview(text).rows[0]).toMatchObject({
      firstName: "Anna",
      lastName: "Example",
      child: true,
      reducedMobility: true,
      reply: "yes",
    });
  });

  test.each([
    // German lists often have the last name first, under "Name".
    ["Name;Vorname", "lastName", "firstName"],
    ["Vorname;Name", "firstName", "lastName"],
    ["Nom;Prénom", "lastName", "firstName"],
    ["Prénom;Nom", "firstName", "lastName"],
    ["Nombre;Apellido", "firstName", "lastName"],
    ["Apellidos;Nombre", "lastName", "firstName"],
    ["Name;Surname", "firstName", "lastName"],
    ["Cognome;Nome", "lastName", "firstName"],
    ["First name;Name", "firstName", "lastName"],
  ])("%s gives the name its place by the column next to it", (header, a, b) => {
    const text = [header, "One;Two"].join("\n");

    expect(preview(text).columns.map((column) => column.role)).toEqual([a, b]);
  });

  test.each(["Name", "Nom", "Nombre", "Nome"])(
    "%s alone holds the whole name",
    (header) => {
      const text = [`${header};Gruppe`, "Anna Maria Example;Family"].join("\n");

      expect(preview(text).columns.map((column) => column.role)).toEqual([
        "fullName",
        "group",
      ]);
      expect(preview(text).rows[0]).toMatchObject({
        firstName: "Anna",
        lastName: "Maria Example",
      });
    },
  );

  test("a name of either kind next to both a first and a last name is not used", () => {
    const text = ["Vorname;Nachname;Name", "Anna;Example;Other"].join("\n");

    expect(preview(text).columns.map((column) => column.role)).toEqual([
      "firstName",
      "lastName",
      null,
    ]);
  });

  test.each([
    ["Oui", "yes"],
    ["vient", "yes"],
    ["Confirmée", "yes"],
    ["Ja", "yes"],
    ["kommt", "yes"],
    ["Zugesagt", "yes"],
    ["Sí", "yes"],
    ["asiste", "yes"],
    ["Confirmado", "yes"],
    ["Non", "no"],
    ["Ne vient pas", "no"],
    ["Absente", "no"],
    ["Nein", "no"],
    ["Kommt nicht", "no"],
    ["Abgesagt", "no"],
    ["No viene", "no"],
    ["No asiste", "no"],
    ["Rechazada", "no"],
    ["peut-être", ""],
    ["vielleicht", ""],
    ["quizás", ""],
  ])("the reply %j is read as %j", (cell, reply) => {
    const text = ["Vorname;Nachname;Antwort", `Anna;Example;${cell}`].join(
      "\n",
    );

    expect(preview(text).rows[0]?.reply).toBe(reply);
  });

  test.each(["oui", "Vrai", "ja", "J", "wahr", "sí", "Verdadero"])(
    "%j marks a child",
    (cell) => {
      const text = ["Prénom;Nom;Enfant", `Anna;Example;${cell}`].join("\n");

      expect(preview(text).rows[0]?.child).toBe(true);
    },
  );
});
