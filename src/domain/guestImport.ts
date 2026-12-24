/**
 * Importing guests from a CSV file or from pasted text.
 *
 * `previewGuestImport` reads the text and reports what an import would do:
 * which rows become guests, which are duplicates, which are rejected and
 * why. Nothing is added to the project until the user confirms the preview.
 *
 * The rules, in the order they are applied:
 *
 * 1. The delimiter is detected among comma, semicolon and tab. Italian
 *    spreadsheets export with semicolons.
 * 2. The first row is a header when one of its cells is a known column name.
 * 3. With a header, the named columns are used. Without one, column 1 is the
 *    first name and column 2 is the last name.
 * 4. When there is a single column of names, each value is a full name: its
 *    first word is the first name and the rest is the last name.
 * 5. Names are tidied, empty rows are skipped, and a row needs at least one
 *    name.
 * 6. A row is a duplicate when the same name, ignoring case and accents, is
 *    already in the project or earlier in the file.
 */
import Papa from "papaparse";

import { cleanName, type GuestName, guestKey, hasName } from "./guests.ts";

/** A file with more data rows than this is refused. */
export const MAX_IMPORT_ROWS = 2000;

const DELIMITERS = [",", ";", "\t"] as const;
export type Delimiter = (typeof DELIMITERS)[number];

// Column names are compared in lowercase, with "_" read as a space, so
// "First_Name" and "first name" are the same.
const FIRST_NAME_HEADERS = new Set(["first name", "firstname", "name", "nome"]);
const LAST_NAME_HEADERS = new Set([
  "last name",
  "lastname",
  "surname",
  "cognome",
]);
const FULL_NAME_HEADERS = new Set(["full name", "guest", "nome completo"]);
/** Headers that mean "first name" next to a last name, and "full name" alone. */
const AMBIGUOUS_NAME_HEADERS = new Set(["name", "nome"]);

/** A row of the file that holds a guest. `row` counts from 1, as in a spreadsheet. */
export interface ImportRow extends GuestName {
  row: number;
}

/** A row that has content but no name. */
export interface RejectedRow {
  row: number;
  /** The content of the row, for the user to recognize it. */
  text: string;
}

/** A column that the import does not use. */
export interface IgnoredColumn {
  /** Position of the column, counted from 1. */
  position: number;
  /** Its header, when the file has one. */
  header: string | null;
}

/** What an import would do, shown to the user before anything is added. */
export interface ImportPreview {
  /** Rows that become guests. */
  rows: ImportRow[];
  /** Rows whose name is already in the project or earlier in the file. */
  duplicates: ImportRow[];
  /** Rows that have content but no name. */
  rejected: RejectedRow[];
  /** Columns that are not used. */
  ignoredColumns: IgnoredColumn[];
  /** Whether the first row was read as a header. */
  hasHeader: boolean;
  /** True when each value was read as a full name and split in two. */
  fullNames: boolean;
}

export type ImportFailure =
  /** The text holds no guest at all. */
  | { kind: "empty" }
  /** The text holds more rows than `MAX_IMPORT_ROWS`. */
  | { kind: "too-many-rows"; count: number };

export type ImportResult =
  { ok: true; preview: ImportPreview } | { ok: false; failure: ImportFailure };

/**
 * Turns the bytes of a file into text.
 *
 * Files are read as UTF-8, and a byte order mark is removed. A file that
 * starts with a UTF-16 mark is read as UTF-16. A file that is not valid
 * UTF-8 was most likely saved by an older spreadsheet in Windows-1252, so it
 * is read as that. Without this, "José" would arrive as "Jos�".
 */
export function decodeFileText(bytes: Uint8Array): string {
  // "Unicode Text" from a spreadsheet is UTF-16, which starts with a mark
  // that says in which order its two bytes come.
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder("utf-16le").decode(bytes).replace(/^\uFEFF/, "");
  }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder("utf-16be").decode(bytes).replace(/^\uFEFF/, "");
  }
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder("windows-1252").decode(bytes);
  }
  return text.replace(/^\uFEFF/, "");
}

/** A delimiter that occurs in no line, which makes every line one cell. */
const NO_DELIMITER = "\u001F";

/** How many lines from the top are looked at to find the delimiter. */
const LINES_TO_SAMPLE = 50;

/** Counts a character in a line, not counting what stands between quotes. */
function countOutsideQuotes(line: string, character: string): number {
  let count = 0;
  let quoted = false;
  for (const current of line) {
    if (current === '"') {
      quoted = !quoted;
    } else if (current === character && !quoted) {
      count += 1;
    }
  }
  return count;
}

/**
 * Finds the character that separates the cells: a comma, a semicolon or a
 * tab.
 *
 * A character is the delimiter when the lines that contain it outnumber the
 * lines that speak against it: lines without it that hold several words,
 * which look like full names. Among several characters, the one found in
 * the most lines wins. Blank lines are left out, so a file that ends with
 * an empty line is read like any other.
 *
 * When no character qualifies, the text is a plain list with one name per
 * line. A comma in one of the names, as in "John Smith, Jr.", is then part
 * of the name and does not split it.
 */
function detectDelimiter(text: string): string {
  const lines = text
    .split(/\r\n|\r|\n/)
    .filter((line) => line.trim() !== "")
    .slice(0, LINES_TO_SAMPLE);
  let best: { delimiter: string; linesWith: number; total: number } | null =
    null;
  for (const delimiter of DELIMITERS) {
    const counts = lines.map((line) => countOutsideQuotes(line, delimiter));
    const linesWith = counts.filter((count) => count > 0).length;
    const total = counts.reduce((sum, count) => sum + count, 0);
    // A line without the delimiter that holds several words looks like a
    // full name, and speaks against a table. A single word, such as
    // "Cher", fits a table whose second cell is empty.
    const linesAgainst = lines.filter(
      (line, index) => counts[index] === 0 && /\S\s+\S/.test(line),
    ).length;
    if (
      linesWith > linesAgainst &&
      (!best ||
        linesWith > best.linesWith ||
        (linesWith === best.linesWith && total > best.total))
    ) {
      best = { delimiter, linesWith, total };
    }
  }
  return best?.delimiter ?? NO_DELIMITER;
}

function normalizeHeader(cell: string): string {
  return cleanName(cell.replace(/_/g, " ")).toLocaleLowerCase();
}

/** Which columns hold the names. */
interface ColumnMapping {
  hasHeader: boolean;
  firstName: number | null;
  lastName: number | null;
  fullName: number | null;
}

function mapColumns(
  firstRow: readonly string[],
  columnCount: number,
): ColumnMapping {
  const headers = firstRow.map(normalizeHeader);
  const find = (names: Set<string>) => {
    const index = headers.findIndex((header) => names.has(header));
    return index === -1 ? null : index;
  };
  let firstName = find(FIRST_NAME_HEADERS);
  const lastName = find(LAST_NAME_HEADERS);
  let fullName = find(FULL_NAME_HEADERS);
  const hasHeader =
    firstName !== null || lastName !== null || fullName !== null;

  if (!hasHeader) {
    return columnCount === 1
      ? { hasHeader, firstName: null, lastName: null, fullName: 0 }
      : { hasHeader, firstName: 0, lastName: 1, fullName: null };
  }

  // "Name" next to "Surname" is a first name. "Name" on its own holds the
  // whole name.
  if (
    firstName !== null &&
    lastName === null &&
    AMBIGUOUS_NAME_HEADERS.has(headers[firstName] ?? "")
  ) {
    fullName = firstName;
    firstName = null;
  }
  // Named columns win over a full name column.
  if (firstName !== null || lastName !== null) {
    fullName = null;
  }
  return { hasHeader, firstName, lastName, fullName };
}

/** Splits "Maria Grazia De Luca" into "Maria" and "Grazia De Luca". */
export function splitFullName(text: string): GuestName {
  const cleaned = cleanName(text);
  const space = cleaned.indexOf(" ");
  return space === -1
    ? { firstName: cleaned, lastName: "" }
    : {
        firstName: cleaned.slice(0, space),
        lastName: cleaned.slice(space + 1),
      };
}

/**
 * Reads CSV or pasted text and reports what importing it would do.
 *
 * `existing` is the current guest list, used to find duplicates. The
 * function changes nothing.
 */
export function previewGuestImport(
  text: string,
  existing: readonly GuestName[],
): ImportResult {
  const clean = text.replace(/^\uFEFF/, "");
  const parsed = Papa.parse<string[]>(clean, {
    delimiter: detectDelimiter(clean),
    header: false,
    skipEmptyLines: false,
  });

  const table = parsed.data.map((cells, index) => ({
    row: index + 1,
    cells: cells.map((cell) => cleanName(String(cell))),
  }));
  const filled = table.filter(({ cells }) => cells.some((cell) => cell !== ""));
  const [first] = filled;
  if (!first) {
    return { ok: false, failure: { kind: "empty" } };
  }

  // A column counts only when some row has something in it. A stray
  // delimiter at the end of a line must not turn a list of full names into
  // a table with an empty second column.
  const columnCount = Math.max(
    ...filled.map(
      ({ cells }) => cells.findLastIndex((cell) => cell !== "") + 1,
    ),
  );
  const mapping = mapColumns(first.cells, columnCount);
  const dataRows = mapping.hasHeader ? filled.slice(1) : filled;
  if (dataRows.length === 0) {
    return { ok: false, failure: { kind: "empty" } };
  }
  if (dataRows.length > MAX_IMPORT_ROWS) {
    return {
      ok: false,
      failure: { kind: "too-many-rows", count: dataRows.length },
    };
  }

  const seen = new Set(existing.map(guestKey));
  const rows: ImportRow[] = [];
  const duplicates: ImportRow[] = [];
  const rejected: RejectedRow[] = [];

  for (const { row, cells } of dataRows) {
    const at = (index: number | null) =>
      index === null ? "" : (cells[index] ?? "");
    const name: GuestName =
      mapping.fullName !== null
        ? splitFullName(at(mapping.fullName))
        : { firstName: at(mapping.firstName), lastName: at(mapping.lastName) };

    if (!hasName(name)) {
      rejected.push({
        row,
        text: cells.filter((cell) => cell !== "").join(", "),
      });
      continue;
    }

    const key = guestKey(name);
    if (seen.has(key)) {
      duplicates.push({ row, ...name });
    } else {
      seen.add(key);
      rows.push({ row, ...name });
    }
  }

  const used = new Set(
    [mapping.firstName, mapping.lastName, mapping.fullName].filter(
      (index): index is number => index !== null,
    ),
  );
  const ignoredColumns: IgnoredColumn[] = [];
  for (let index = 0; index < columnCount; index += 1) {
    const hasContent = dataRows.some(
      ({ cells }) => (cells[index] ?? "") !== "",
    );
    if (!used.has(index) && hasContent) {
      ignoredColumns.push({
        position: index + 1,
        header: mapping.hasHeader ? first.cells[index] || null : null,
      });
    }
  }

  return {
    ok: true,
    preview: {
      rows,
      duplicates,
      rejected,
      ignoredColumns,
      hasHeader: mapping.hasHeader,
      fullNames: mapping.fullName !== null,
    },
  };
}
