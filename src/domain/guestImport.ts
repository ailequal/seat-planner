/**
 * Importing guests from a CSV file or from pasted text.
 *
 * `previewGuestImport` reads the text and reports what an import would do:
 * which rows become guests, which are duplicates, which are rejected and
 * why. Nothing is added to the project until the user confirms the preview,
 * and `importGuests` then adds the rows.
 *
 * The rules, in the order they are applied:
 *
 * 1. The delimiter is detected among comma, semicolon and tab. Italian
 *    spreadsheets export with semicolons.
 * 2. The first row is a header when one of its cells is a known name
 *    column, or two of its cells are known columns of any kind.
 * 3. With a header, each known column gets its use: first name, last name,
 *    full name, group, meal, child, reduced mobility, notes or reply.
 *    Without one,
 *    column 1 is the first name and column 2 is the last name.
 * 4. When there is a single column of names, each value is a full name: its
 *    first word is the first name and the rest is the last name.
 *    A quotation mark that is not closed properly turns quoting off for
 *    the whole text, so no row is swallowed by another.
 * 5. Names are tidied, empty rows are skipped, and a row needs at least one
 *    name. An apostrophe before `=`, `+`, `-` or `@` at the start of a cell
 *    is removed: it is how a spreadsheet marks a cell as text.
 * 6. A row is a duplicate when the same name, ignoring case and accents, is
 *    already in the project or earlier in the file.
 *
 * The user can overrule steps 2 and 3: the preview lists the columns, and
 * each one can be given another use or none.
 */
import Papa from "papaparse";

import { findGroupByName, nextGroupColor } from "./groups.ts";
import {
  addGuests,
  cleanName,
  comparableName,
  type GuestDetails,
  type GuestName,
  guestKey,
  hasName,
  type NewGuest,
} from "./guests.ts";
import { newId } from "./ids.ts";
import type { Group, GuestReply, Project } from "./project.ts";

/** A file with more data rows than this is refused. */
export const MAX_IMPORT_ROWS = 2000;

const DELIMITERS = [",", ";", "\t"] as const;
export type Delimiter = (typeof DELIMITERS)[number];

/** What a column of the file can be used as. */
export const COLUMN_ROLES = [
  "firstName",
  "lastName",
  "fullName",
  "group",
  "meal",
  "child",
  "reducedMobility",
  "notes",
  "reply",
] as const;
export type ColumnRole = (typeof COLUMN_ROLES)[number];

// Column names are compared in lowercase, with "_" read as a space, so
// "First_Name" and "first name" are the same. The names are those of the
// languages of the interface: English, Italian, French, German and Spanish.
// They include the columns of the seating CSV this application exports.
const HEADERS: Record<ColumnRole, ReadonlySet<string>> = {
  firstName: new Set([
    "first name",
    "firstname",
    "prénom",
    "prenom",
    "vorname",
  ]),
  lastName: new Set([
    "last name",
    "lastname",
    "surname",
    "family name",
    "cognome",
    "nom de famille",
    "nachname",
    "familienname",
    "apellido",
    "apellidos",
  ]),
  fullName: new Set([
    "full name",
    "guest",
    "nome completo",
    "nom complet",
    "invité",
    "vollständiger name",
    "gast",
    "nombre completo",
    "invitado",
  ]),
  group: new Set(["group", "gruppo", "household", "groupe", "gruppe", "grupo"]),
  meal: new Set([
    "meal",
    "menu",
    "menù",
    "diet",
    "pasto",
    "dieta",
    "repas",
    "régime",
    "essen",
    "menü",
    "gericht",
    "menú",
    "comida",
  ]),
  child: new Set([
    "child",
    "kid",
    "bambino",
    "bambina",
    "enfant",
    "kind",
    "niño",
    "niña",
  ]),
  reducedMobility: new Set([
    "reduced mobility",
    "mobility",
    "accessibility",
    "mobilità ridotta",
    "mobilita ridotta",
    "accessibilità",
    "mobilité réduite",
    "mobilite reduite",
    "accessibilité",
    "eingeschränkte mobilität",
    "barrierefrei",
    "barrierefreiheit",
    "movilidad reducida",
    "accesibilidad",
  ]),
  notes: new Set([
    "notes",
    "note",
    "comment",
    "comments",
    "commenti",
    "remarques",
    "commentaires",
    "notizen",
    "anmerkungen",
    "bemerkungen",
    "notas",
    "comentarios",
    "observaciones",
  ]),
  reply: new Set([
    "reply",
    "rsvp",
    "answer",
    "attending",
    "risposta",
    "conferma",
    "presenza",
    "réponse",
    "reponse",
    "présence",
    "antwort",
    "zusage",
    "rückmeldung",
    "respuesta",
    "confirmación",
    "asistencia",
  ]),
};
/**
 * Column names that mean one thing or another by what stands next to them.
 * "Name" is the first name next to "Surname" and the last name next to
 * "Vorname". "Nom" is the last name next to "Prénom". Alone, each of them
 * holds the whole name.
 */
const EITHER_NAME_HEADERS: ReadonlySet<string> = new Set([
  "name",
  "nome",
  "nom",
  "nombre",
]);
const NAME_ROLES: readonly ColumnRole[] = ["firstName", "lastName", "fullName"];

/** What a cell of a mark column holds for a guest who has the mark. */
const YES_WORDS = new Set([
  "yes",
  "y",
  "true",
  "1",
  "x",
  "si",
  "sì",
  "s",
  "vero",
  "oui",
  "vrai",
  "ja",
  "j",
  "wahr",
  "sí",
  "verdadero",
]);

/** What a cell of the reply column holds for a guest who is coming. */
const COMING_WORDS = new Set([
  ...YES_WORDS,
  "coming",
  "attending",
  "accepted",
  "confirmed",
  "viene",
  "confermato",
  "confermata",
  "presente",
  "vient",
  "confirmé",
  "confirmée",
  "présent",
  "présente",
  "kommt",
  "zugesagt",
  "bestätigt",
  "anwesend",
  "asiste",
  "confirmado",
  "confirmada",
]);

/** What a cell of the reply column holds for a guest who is not coming. */
const NOT_COMING_WORDS = new Set([
  "no",
  "n",
  "false",
  "0",
  "falso",
  "not coming",
  "declined",
  "non viene",
  "rifiutato",
  "rifiutata",
  "assente",
  "non",
  "faux",
  "ne vient pas",
  "refusé",
  "refusée",
  "absent",
  "absente",
  "nein",
  "falsch",
  "kommt nicht",
  "abgesagt",
  "abwesend",
  "no viene",
  "no asiste",
  "rechazado",
  "rechazada",
  "ausente",
]);

/**
 * Every word the import knows: the names of the columns for each use, and
 * the words of the mark and the reply columns. The help lists them from
 * here, the data format document lists them by hand, and a test checks that
 * the document lists every one.
 */
export const IMPORT_WORDS = {
  headers: HEADERS,
  eitherName: EITHER_NAME_HEADERS,
  yes: YES_WORDS,
  coming: COMING_WORDS,
  notComing: NOT_COMING_WORDS,
} as const;

/**
 * A row of the file that holds a guest. `row` counts from 1, as in a
 * spreadsheet. `group` is the name of the group, or empty.
 */
export interface ImportRow extends GuestName, GuestDetails {
  row: number;
  group: string;
}

/** A row that has content but no name. */
export interface RejectedRow {
  row: number;
  /** The content of the row, for the user to recognize it. */
  text: string;
}

/** A column of the file and what the import uses it for. */
export interface ImportColumn {
  /** Position of the column, counted from 1. */
  position: number;
  /** Its header, when the file has one. */
  header: string | null;
  /** What it is used as, or `null` when it is not used. */
  role: ColumnRole | null;
  /** The first value in it, for the user to recognize the column. */
  example: string;
}

/** A column that the import does not use. */
export type IgnoredColumn = Pick<ImportColumn, "position" | "header">;

/** What an import would do, shown to the user before anything is added. */
export interface ImportPreview {
  /** Rows that become guests. */
  rows: ImportRow[];
  /** Rows whose name is already in the project or earlier in the file. */
  duplicates: ImportRow[];
  /** Rows that have content but no name. */
  rejected: RejectedRow[];
  /** Every column of the file with its use. */
  columns: ImportColumn[];
  /** Columns with content that are not used. */
  ignoredColumns: IgnoredColumn[];
  /** Whether the first row was read as a header. */
  hasHeader: boolean;
  /** True when each value was read as a full name and split in two. */
  fullNames: boolean;
  /**
   * True when no column is used as a name. No row is read then: the user
   * has to say which column holds the names.
   */
  namesMissing: boolean;
}

/** Choices of the user that overrule what the import found by itself. */
export interface ImportOptions {
  /** Whether the first row holds column names. */
  hasHeader?: boolean;
  /** The use of each column, by position from 0. `null` is "not used". */
  roles?: readonly (ColumnRole | null)[];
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

/** A quote character that occurs in no text, which turns quoting off. */
const NO_QUOTE = "\u001E";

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
  // Not the lowercase of the browser's language: in Turkish the lowercase
  // of "I" is not "i", and "FIRST NAME" would not be found.
  return cleanName(cell.replace(/_/g, " ")).toLowerCase();
}

type Roles = (ColumnRole | null)[];

/** The use of each column when the file says nothing about it. */
function rolesByPosition(columnCount: number): Roles {
  const roles: Roles = Array.from({ length: columnCount }, () => null);
  if (columnCount === 1) {
    roles[0] = "fullName";
  } else {
    roles[0] = "firstName";
    roles[1] = "lastName";
  }
  return roles;
}

/**
 * Reads the first row as column names. Returns the use of each column, or
 * `null` when the row does not look like a header: it needs a known name
 * column, or two known columns of any kind. One known word alone can be a
 * guest, such as a Mr. Kid.
 */
function rolesFromHeader(
  firstRow: readonly string[],
  columnCount: number,
): Roles | null {
  const headers = firstRow.map(normalizeHeader);
  const roles: Roles = Array.from({ length: columnCount }, () => null);
  for (const role of COLUMN_ROLES) {
    const index = headers.findIndex(
      (header, position) =>
        position < columnCount &&
        roles[position] === null &&
        HEADERS[role].has(header),
    );
    if (index !== -1) {
      roles[index] = role;
    }
  }
  // A name that can be the first, the last or the whole name takes the
  // place that the other columns leave: the last name next to a first name,
  // the first name next to a last name, and the whole name alone.
  const either = headers.findIndex(
    (header, position) =>
      position < columnCount &&
      roles[position] === null &&
      EITHER_NAME_HEADERS.has(header),
  );
  if (either !== -1) {
    const hasFirst = roles.includes("firstName");
    const hasLast = roles.includes("lastName");
    if (hasFirst && !hasLast) {
      roles[either] = "lastName";
    } else if (hasLast && !hasFirst) {
      roles[either] = "firstName";
    } else if (!hasFirst && !hasLast) {
      // The whole name is in this column. Another column for it is not used.
      const other = roles.indexOf("fullName");
      if (other !== -1) {
        roles[other] = null;
      }
      roles[either] = "fullName";
    }
  }

  const known = roles.filter((role) => role !== null);
  const hasNameColumn = known.some((role) => NAME_ROLES.includes(role));
  if (!hasNameColumn && known.length < 2) {
    return null;
  }
  return roles;
}

/**
 * Makes a choice of uses fit the rules: a use belongs to one column, the
 * first that has it, and a full name column is not used next to a first or
 * a last name column.
 */
function tidyRoles(
  wanted: readonly (ColumnRole | null)[],
  count: number,
): Roles {
  const seen = new Set<ColumnRole>();
  const roles: Roles = Array.from({ length: count }, (_, index) => {
    const role = wanted[index] ?? null;
    if (role === null || seen.has(role)) {
      return null;
    }
    seen.add(role);
    return role;
  });
  // Named columns win over a full name column.
  if (seen.has("firstName") || seen.has("lastName")) {
    const fullName = roles.indexOf("fullName");
    if (fullName !== -1) {
      roles[fullName] = null;
    }
  }
  return roles;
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
 * Removes the apostrophe that marks a cell as text.
 *
 * The seating CSV this application exports puts an apostrophe before a cell
 * that starts with `=`, `+`, `-` or `@`, so a spreadsheet does not run it
 * as a formula. Without this step, notes such as "- no nuts" would come
 * back as "'- no nuts", and a guest called "@lex" would not be recognized
 * as the one already in the list.
 */
function withoutTextMark(cell: string): string {
  // One apostrophe is the mark. Any after it belong to the text: the export
  // adds one to a text that starts with apostrophes and such a sign.
  return cell.replace(/^'(?='*[=+\-@])/, "");
}

/** True when a cell of a mark column says yes, in a language of the interface. */
function isYes(cell: string): boolean {
  return YES_WORDS.has(cell.toLowerCase());
}

/**
 * The reply a cell of the reply column stands for, in a language of the
 * interface. Anything that is neither a yes nor a no is no reply: a cell
 * such as "maybe" or "asked twice" must not seat or unseat anyone.
 */
function replyOf(cell: string): GuestReply | "" {
  const word = cell.toLowerCase();
  return COMING_WORDS.has(word)
    ? "yes"
    : NOT_COMING_WORDS.has(word)
      ? "no"
      : "";
}

/**
 * Reads CSV or pasted text and reports what importing it would do.
 *
 * `existing` is the current guest list, used to find duplicates. `options`
 * holds what the user chose in the preview. The function changes nothing.
 */
export function previewGuestImport(
  text: string,
  existing: readonly GuestName[],
  options: ImportOptions = {},
): ImportResult {
  // One kind of line ending. A file that mixes them, as one that was
  // edited on two systems does, would otherwise lose a line break here and
  // there, and two guests would become one.
  const clean = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const delimiter = detectDelimiter(clean);
  const parse = (quoteChar: string) =>
    Papa.parse<string[]>(clean, {
      delimiter,
      newline: "\n",
      quoteChar,
      header: false,
      skipEmptyLines: false,
    });
  let parsed = parse('"');
  if (parsed.errors.some((error) => error.type === "Quotes")) {
    // A quotation mark that opens a cell and is never closed properly, as
    // in the nickname of `"Gigi" Bianchi`, makes the rows after it part of
    // that cell. The text is then read with quotation marks as ordinary
    // characters, so every line stays a row.
    parsed = parse(NO_QUOTE);
  }

  const table = parsed.data.map((cells, index) => ({
    row: index + 1,
    cells: cells.map((cell) => cleanName(withoutTextMark(String(cell)))),
  }));
  const filled = table.filter(({ cells }) => cells.some((cell) => cell !== ""));
  const [first] = filled;
  if (!first) {
    return { ok: false, failure: { kind: "empty" } };
  }

  // A column counts only when some row has something in it. A stray
  // delimiter at the end of a line must not turn a list of full names into
  // a table with an empty second column.
  // Counted in a loop: a file can have more rows than a function call can
  // take arguments, and such a file must reach the row limit below.
  const columnCount = filled.reduce(
    (count, { cells }) =>
      Math.max(count, cells.findLastIndex((cell) => cell !== "") + 1),
    0,
  );
  const found = rolesFromHeader(first.cells, columnCount);
  const hasHeader = options.hasHeader ?? found !== null;
  const roles = tidyRoles(
    options.roles ??
      (hasHeader && found ? found : rolesByPosition(columnCount)),
    columnCount,
  );
  const dataRows = hasHeader ? filled.slice(1) : filled;
  if (dataRows.length === 0) {
    return { ok: false, failure: { kind: "empty" } };
  }
  if (dataRows.length > MAX_IMPORT_ROWS) {
    return {
      ok: false,
      failure: { kind: "too-many-rows", count: dataRows.length },
    };
  }

  const columnOf = (role: ColumnRole) => roles.indexOf(role);
  const namesMissing = NAME_ROLES.every((role) => columnOf(role) === -1);
  const seen = new Set(existing.map(guestKey));
  const rows: ImportRow[] = [];
  const duplicates: ImportRow[] = [];
  const rejected: RejectedRow[] = [];

  for (const { row, cells } of namesMissing ? [] : dataRows) {
    const at = (role: ColumnRole) => cells[columnOf(role)] ?? "";
    const name: GuestName =
      columnOf("fullName") !== -1
        ? splitFullName(at("fullName"))
        : { firstName: at("firstName"), lastName: at("lastName") };

    if (!hasName(name)) {
      rejected.push({
        row,
        text: cells.filter((cell) => cell !== "").join(", "),
      });
      continue;
    }

    const guest: ImportRow = {
      row,
      ...name,
      group: at("group"),
      meal: at("meal"),
      child: isYes(at("child")),
      reducedMobility: isYes(at("reducedMobility")),
      notes: at("notes"),
      reply: replyOf(at("reply")),
    };
    const key = guestKey(name);
    if (seen.has(key)) {
      duplicates.push(guest);
    } else {
      seen.add(key);
      rows.push(guest);
    }
  }

  const columns: ImportColumn[] = roles.map((role, index) => ({
    position: index + 1,
    header: hasHeader ? first.cells[index] || null : null,
    role,
    example:
      dataRows.find(({ cells }) => (cells[index] ?? "") !== "")?.cells[index] ??
      "",
  }));

  return {
    ok: true,
    preview: {
      rows,
      duplicates,
      rejected,
      columns,
      ignoredColumns: columns
        .filter((column) => column.role === null && column.example !== "")
        .map(({ position, header }) => ({ position, header })),
      hasHeader,
      fullNames: columnOf("fullName") !== -1,
      namesMissing,
    },
  };
}

/**
 * Adds the rows of a preview to the project, as one change.
 *
 * A row that names a group goes in the group of that name. The name is
 * compared without regard to case and accents, and a group that does not
 * exist yet is created with the next free color. A row without a group goes
 * in `defaultGroupId`, when one is given.
 *
 * Returns the fields that change and the groups that were created.
 */
export function importGuests(
  project: Project,
  rows: readonly ImportRow[],
  defaultGroupId?: string,
): { change: Pick<Project, "guests" | "groups">; newGroups: Group[] } {
  const groups = [...project.groups];
  const newGroups: Group[] = [];
  const byName = new Map<string, Group>();

  const groupNamed = (name: string): Group => {
    const key = comparableName(name);
    const known = byName.get(key) ?? findGroupByName(groups, name);
    if (known) {
      return known;
    }
    const group: Group = {
      id: newId(),
      name: cleanName(name),
      color: nextGroupColor(groups),
    };
    groups.push(group);
    newGroups.push(group);
    byName.set(key, group);
    return group;
  };

  const guests: NewGuest[] = rows.map((row) => ({
    firstName: row.firstName,
    lastName: row.lastName,
    groupId:
      cleanName(row.group) === "" ? defaultGroupId : groupNamed(row.group).id,
    meal: row.meal,
    child: row.child,
    reducedMobility: row.reducedMobility,
    notes: row.notes,
    reply: row.reply,
  }));

  return {
    change: { groups, ...addGuests({ ...project, groups }, guests) },
    newGroups,
  };
}
