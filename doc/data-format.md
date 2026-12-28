# Data format

This page describes the data Seat planner stores and exchanges: the project, the backup file and what the browser holds. The schemas in `src/domain/project.ts` and `src/domain/backup.ts` are the source of truth. This page explains them.

## The project

A project is one JSON document. All lengths and positions are in centimeters, whatever units the user sees.

| Field           | Type                 | Meaning                                                                                              |
| --------------- | -------------------- | ---------------------------------------------------------------------------------------------------- |
| `id`            | text                 | Random identifier, unique across browsers                                                            |
| `schemaVersion` | number               | Version of this format. Currently `3`                                                                |
| `revision`      | number               | Counts the changes made to the project. Higher means newer                                           |
| `name`          | text                 | Name of the project. Must contain a visible character                                                |
| `units`         | `"metric"` or `"us"` | Units the project is shown in                                                                        |
| `eventDate`     | text, optional       | Date of the event as `YYYY-MM-DD`                                                                    |
| `createdAt`     | text                 | Time of creation, ISO 8601 in UTC                                                                    |
| `updatedAt`     | text                 | Time of the last change of the plan, ISO 8601 in UTC. Recording a backup or an export does not count |
| `lastBackupAt`  | text, optional       | Time of the last downloaded backup that contains the project                                         |
| `lastExportAt`  | text, optional       | Time of the last downloaded export of the project                                                    |
| `guests`        | list                 | The people to seat                                                                                   |
| `groups`        | list                 | The groups that guests belong to                                                                     |
| `areas`         | list                 | The rectangular parts of the venue                                                                   |
| `tables`        | list                 | The tables                                                                                           |
| `fixtures`      | list                 | Labeled rectangles that hold no guests, such as a dance floor                                        |
| `assignments`   | list                 | Which guest sits at which table and seat                                                             |
| `rules`         | list                 | Pairs of guests who sit together, or apart                                                           |

### Guest

| Field             | Type              | Meaning                                                                                                                                         |
| ----------------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`              | text              | Random identifier                                                                                                                               |
| `firstName`       | text              | First name                                                                                                                                      |
| `lastName`        | text              | Last name                                                                                                                                       |
| `groupId`         | text, optional    | The group of the guest. Missing when the guest is in no group                                                                                   |
| `meal`            | text, optional    | What the guest eats, in the user's words: a menu or a need                                                                                      |
| `child`           | boolean, optional | `true` for a child                                                                                                                              |
| `reducedMobility` | boolean, optional | `true` for a guest who needs a place that is easy to reach                                                                                      |
| `notes`           | text, optional    | Anything else worth knowing                                                                                                                     |
| `reply`           | text, optional    | The answer to the invitation: `yes` or `no`. Missing while the guest has not replied. A guest with `no` stays in the list and has no assignment |

The application stores a detail in one way only: a text is tidied, and an empty text or a `false` is left out. A file may still hold `"meal": ""` or `"child": false`, which mean the same as a missing field.

### Group

| Field   | Type | Meaning                                                                                                 |
| ------- | ---- | ------------------------------------------------------------------------------------------------------- |
| `id`    | text | Random identifier                                                                                       |
| `name`  | text | Name of the group. Must contain a visible character                                                     |
| `color` | text | One of `red`, `orange`, `lime`, `teal`, `purple`, `pink`, `brown`, `gray`. The screens choose the shade |

A guest is in one group or in none. Two groups never have the same name, ignoring case and accents: the application refuses a second one, and a file may still hold one.

When a project is read, a guest whose group does not exist is put in no group, and of several groups with the same id the first one stays.

### Area

| Field           | Type                                   | Meaning                         |
| --------------- | -------------------------------------- | ------------------------------- |
| `id`            | text                                   | Random identifier               |
| `name`          | text                                   | Name shown on the area          |
| `kind`          | `"indoor"`, `"outdoor"` or `"covered"` | What kind of space it is        |
| `x`, `y`        | number                                 | Position of the top left corner |
| `width`,`depth` | number, above 0                        | Size                            |

### Table

Every table has these fields:

| Field      | Type                         | Meaning                           |
| ---------- | ---------------------------- | --------------------------------- |
| `id`       | text                         | Random identifier                 |
| `label`    | text                         | Name shown on the table           |
| `capacity` | whole number, 1 to 500       | Number of seats                   |
| `x`, `y`   | number                       | Position of the center            |
| `rotation` | number                       | Rotation in degrees               |
| `shape`    | `"round"` or `"rectangular"` | Decides which fields follow below |

A round table adds `diameter`. A rectangular table adds `width`, `depth`, `seatedSides` (`"both"` or `"one"` long side) and `endSeats` (`true` when each end has a seat).

Seat positions are not stored. They are computed from the shape, the size and the capacity.

The application lets the user set 1 to 30 seats. The format allows up to 500, for files from elsewhere, and a table with more seats than 30 keeps them until its seat count is changed.

### Fixture

| Field            | Type            | Meaning                |
| ---------------- | --------------- | ---------------------- |
| `id`             | text            | Random identifier      |
| `label`          | text            | Name shown on it       |
| `x`, `y`         | number          | Position of the center |
| `width`, `depth` | number, above 0 | Size                   |
| `rotation`       | number          | Rotation in degrees    |

### Assignment

| Field       | Type                   | Meaning                                                      |
| ----------- | ---------------------- | ------------------------------------------------------------ |
| `guestId`   | text                   | The guest                                                    |
| `tableId`   | text                   | The table                                                    |
| `seatIndex` | whole number, optional | The seat, counted from 0. Missing when the guest has no seat |

A guest has at most one assignment, and a guest without one is unseated. A table has at most as many assignments as it has seats, and two assignments of one table never name the same seat.

The application keeps these rules whenever it changes a project. A file edited by hand can break them and still have the right format, so a project is brought in line when it is read: of several guests, areas, tables or fixtures with the same id the first one stays, an assignment of a missing guest, of a guest who is not coming or to a missing table is dropped, a guest keeps the first of several assignments, a table keeps as many guests as it has seats, and a seat number that is too high or taken twice is removed while the guest stays at the table.

### Rule

| Field      | Type                      | Meaning                                   |
| ---------- | ------------------------- | ----------------------------------------- |
| `id`       | text                      | Random identifier                         |
| `kind`     | `"together"` or `"apart"` | The same table, or different tables       |
| `guestIds` | list of two texts         | The two guests. Their order means nothing |

A rule moves nobody. The plan is checked against it: with both guests at a table, a `together` rule is kept at one table and broken at two, and an `apart` rule the other way round. While one of the two has no table, the rule is neither. While one of the two is not coming, the rule asks for nothing and is shown as not coming.

Two guests have one rule at most. Removing a guest removes the rules about them. When a project is read, a rule about a missing guest, about one guest twice, or about a pair or with an id that an earlier rule has, is dropped.

## Coordinates

The venue uses one coordinate system, in centimeters. `x` grows to the right and `y` grows downwards, so a positive rotation turns clockwise on screen.

- An area is positioned by its top left corner and is never rotated.
- A table and a fixture are positioned by their center, which is the point they rotate around.
- A table belongs to the area that contains its center. When areas overlap, the first one in the list wins.
- An edit keeps a position within one kilometer of the origin, in either direction. The format itself has no such limit.

## Guest import

Guests are imported from CSV or from pasted text. The rules are implemented and commented in `src/domain/guestImport.ts`, and each one has a unit test.

| Rule             | Behavior                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Encoding         | UTF-8, with or without a byte order mark. A file that starts with a UTF-16 byte order mark is read as UTF-16. A file that is not valid UTF-8 is read as Windows-1252                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Delimiter        | Comma, semicolon or tab, detected from the content                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Header           | The first row is a header when it has a known name column, or two known columns of any kind                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| First name       | `first name`, `firstname`, `prénom`, `prenom`, `vorname`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Last name        | `last name`, `lastname`, `surname`, `family name`, `cognome`, `nom de famille`, `nachname`, `familienname`, `apellido`, `apellidos`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Full name        | `full name`, `guest`, `nome completo`, `nom complet`, `invité`, `vollständiger name`, `gast`, `nombre completo`, `invitado`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Either name      | `name`, `nome`, `nom`, `nombre`. The last name next to a first name column, the first name next to a last name column, and the full name alone                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Group            | `group`, `gruppo`, `household`, `groupe`, `gruppe`, `grupo`. A group that does not exist yet is created                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Meal             | `meal`, `menu`, `menù`, `diet`, `pasto`, `dieta`, `repas`, `régime`, `essen`, `menü`, `gericht`, `menú`, `comida`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Child            | `child`, `kid`, `bambino`, `bambina`, `enfant`, `kind`, `niño`, `niña`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Reduced mobility | `reduced mobility`, `mobility`, `accessibility`, `mobilità ridotta`, `mobilita ridotta`, `accessibilità`, `mobilité réduite`, `mobilite reduite`, `accessibilité`, `eingeschränkte mobilität`, `barrierefrei`, `barrierefreiheit`, `movilidad reducida`, `accesibilidad`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Notes            | `notes`, `note`, `comment`, `comments`, `commenti`, `remarques`, `commentaires`, `notizen`, `anmerkungen`, `bemerkungen`, `notas`, `comentarios`, `observaciones`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Marks            | In the child and reduced mobility columns, one of these marks the guest: `yes`, `y`, `true`, `1`, `x`, `si`, `sì`, `s`, `vero`, `oui`, `vrai`, `ja`, `j`, `wahr`, `sí`, `verdadero`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Reply            | `reply`, `rsvp`, `answer`, `attending`, `risposta`, `conferma`, `presenza`, `réponse`, `reponse`, `présence`, `antwort`, `zusage`, `rückmeldung`, `respuesta`, `confirmación`, `asistencia`. A value that marks a guest means coming, and so does one of these: `coming`, `attending`, `accepted`, `confirmed`, `viene`, `confermato`, `confermata`, `presente`, `vient`, `confirmé`, `confirmée`, `présent`, `présente`, `kommt`, `zugesagt`, `bestätigt`, `anwesend`, `asiste`, `confirmado`, `confirmada`. One of these means not coming: `no`, `n`, `false`, `0`, `falso`, `not coming`, `declined`, `non viene`, `rifiutato`, `rifiutata`, `assente`, `non`, `faux`, `ne vient pas`, `refusé`, `refusée`, `absent`, `absente`, `nein`, `falsch`, `kommt nicht`, `abgesagt`, `abwesend`, `no viene`, `no asiste`, `rechazado`, `rechazada`, `ausente`. Anything else is no reply |
| No header        | Column 1 is the first name and column 2 is the last name                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| One column       | Each value is a full name. The first word is the first name and the rest is the last name                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Line endings     | Windows, Unix and old Mac endings are read the same, also mixed in one file                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Quotes           | A cell in quotation marks may hold a delimiter or a line break. When a quotation mark is not closed properly, quoting is turned off for the whole text, so no row swallows another                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Text marks       | An apostrophe before `=`, `+`, `-` or `@` at the start of a cell is removed. It is how a spreadsheet marks a cell as text                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Tidying          | Values are trimmed and repeated spaces collapsed. Empty rows are skipped                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Rejected rows    | A row with content but no name                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Duplicates       | Same first and last name as an existing guest or an earlier row, ignoring case and accents                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Limit            | 2000 data rows per import                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

Column names are compared in lower case, with `_` read as a space. Other columns are ignored and listed in the preview.

The preview lists every column with its use, and the user can overrule both the header and the use of a column. A use belongs to one column, and a full name column is not used next to a first or a last name column. Without any name column no row is read.

## Exported files

The Export step downloads these files. They are made in the browser from the open project and are not stored.

| File              | Name                          | Content                                                                                                                                                                                                  |
| ----------------- | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Layout image      | `<project>-layout.png`        | The whole venue with a margin, at up to three pixels per centimeter                                                                                                                                      |
| Layout drawing    | `<project>-layout.svg`        | The same drawing as shapes and texts that a drawing program can open and change, sharp at any size                                                                                                       |
| Layout PDF        | `<project>-layout.pdf`        | The same drawing as shapes and texts on one page, with the name, date, legend and totals. A layout with a letter that the font of the PDF does not have holds the drawing as a picture                   |
| Guest list PDF    | `<project>-guests.pdf`        | Guests by last name with area, table and seat. Unseated guests are last. Guests who are not coming are left out                                                                                          |
| Tables PDF        | `<project>-tables.pdf`        | One block per table, grouped by area, with seat numbers and names                                                                                                                                        |
| Seating chart PDF | `<project>-seating-chart.pdf` | A poster for the entrance on the chosen paper: every table with a guest and the names of its guests, by last name. One page, unless the plan does not fit at a readable size                             |
| Place cards PDF   | `<project>-place-cards.pdf`   | One card per guest who has not said no, with name, table and seat, ten to a page, in the order of the tables. The meal is at the foot of the card, unless the user switches it off                       |
| Table cards PDF   | `<project>-table-cards.pdf`   | One card per table with its name, two to a page. A card folds in half and shows the name on both sides. A table without a name gets no card                                                              |
| Catering PDF      | `<project>-catering.pdf`      | The totals of meals, children and guests with reduced mobility, then each table with the seat, the meal and the notes of its guests. Unseated guests are last. Guests who are not coming are not counted |
| Seating CSV       | `<project>-seating.csv`       | One row per guest, in the order of the guest list, also for a guest who is not coming                                                                                                                    |

The PDF files are set in a font that holds Latin, Greek and Cyrillic letters. A text with any other character, such as a name in Chinese or Arabic, is in the file as a picture of that text, which cannot be searched or copied.

`<project>` is the name of the project in lowercase letters, digits and hyphens, without accents. It is cut at 60 characters, and it is `project` when the name holds no letter or digit.

The seating CSV has the columns `first_name`, `last_name`, `group`, `meal`, `child`, `reduced_mobility`, `notes`, `reply`, `area`, `table` and `seat`, whatever the language of the interface. `child` and `reduced_mobility` hold `yes` or nothing. `reply` holds `yes`, `no` or nothing. Seats are counted from 1. The text is UTF-8 with a byte order mark and lines end with a carriage return and a line feed, which is what spreadsheets expect. A cell that starts with `=`, `+`, `-` or `@` gets a leading apostrophe, so a spreadsheet shows it as text and does not run it as a formula.

A cell that starts with apostrophes followed by one of those signs gets one more apostrophe, so its own apostrophe is not taken for the mark.

The file imports again as a guest list. The import removes the apostrophe that marks a cell as text, reads the names, the group, the details and the reply and ignores the place, so it brings back the guests with their groups and their replies, and not their seats or the seating rules. A backup file is the way to move a whole plan.

On the catering sheet, two spellings of one meal, such as `vegetarian` and `Vegetarian`, are one meal. It is written the way the first guest of the guest list has it.

## The revision

`revision` starts at 0 and goes up by one with every change, including undo and redo. It never goes down.

Storage uses it to decide which of two copies of a project is newer. A clock cannot do that reliably, because the time on a computer can jump.

## Schema versions and migrations

`schemaVersion` says which version of the format a project was saved with. When the format changes:

1. `CURRENT_SCHEMA_VERSION` in `src/domain/project.ts` goes up by one.
2. A step in `src/domain/migrations.ts` turns a project of the old version into the new one.
3. A file `src/domain/fixtures/project-v<N>.json` keeps a project of the old version. A test checks that every fixture still opens.

A project is upgraded one version at a time when it is opened. A project from a newer version of the application is refused and left untouched.

| Version | Change                                                                                                                          |
| ------- | ------------------------------------------------------------------------------------------------------------------------------- |
| 1       | The first format                                                                                                                |
| 2       | Added `groups` and `rules`, which a project of version 1 gets as empty lists, and the optional `groupId` and details on a guest |
| 3       | Added the optional `reply` on a guest. A project of version 2 opens as it is: none of its guests has replied                    |

An optional field alone would not need a new version. The version went up both times because a copy of the application from before the change would read a newer project, drop the fields it does not know and save it without them. With a higher version it refuses the project instead.

## The backup file

A backup is a JSON file with one or more projects.

```json
{
  "format": "seat-planner-backup",
  "formatVersion": 1,
  "appVersion": "0.1.0",
  "exportedAt": "2026-12-24T10:00:00.000Z",
  "projects": []
}
```

| Field           | Meaning                                                     |
| --------------- | ----------------------------------------------------------- |
| `format`        | Always `seat-planner-backup`. Marks the file as a backup    |
| `formatVersion` | Version of this envelope, separate from the project version |
| `appVersion`    | Version of the application that wrote the file              |
| `exportedAt`    | Time the file was written                                   |
| `projects`      | The projects, each in the format described above            |

The file names are:

| Backup       | File name                               |
| ------------ | --------------------------------------- |
| One project  | `<project-name>.seatplan.json`          |
| All projects | `seat-planner-backup-<YYYY-MM-DD>.json` |

The application downloads two more JSON files, each for data it could not open:

| File                                  | File name                                     |
| ------------------------------------- | --------------------------------------------- |
| A stored record that cannot be opened | `seat-planner-record-<project id>.json`       |
| A journal copy that was set aside     | `seat-planner-unsaved-copy-<project id>.json` |

A restore also reads a file that holds one project without this envelope. That is the file the application downloads for a stored record it cannot open.

### Restore rules

- **All or nothing.** The whole file is validated before anything is written. One damaged project refuses the file.
- **Never a replacement.** Every restored project gets a new `id`. An existing project is never changed.
- **Numbered names.** A restored project whose name is taken becomes `Name (2)`, `Name (3)` and so on.
- **Newer files are refused.** A backup from a newer version of the application asks the user to update.

## What the browser stores

Everything is stored under the origin of the page. The same application at another address, for example `localhost` and GitHub Pages, has its own separate data.

### IndexedDB

| Database       | Object store | Key        | Value       |
| -------------- | ------------ | ---------- | ----------- |
| `seat-planner` | `projects`   | Project id | The project |

### localStorage

| Key                                            | Value                                                                                                    |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `seat-planner:journal:<project id>`            | Copy of a project whose latest change is not in IndexedDB yet                                            |
| `seat-planner:language`                        | Chosen interface language: `en`, `it`, `fr`, `de` or `es`                                                |
| `seat-planner:last-project`                    | Id of the project that was open last                                                                     |
| `seat-planner:last-step`                       | The step of that project that was on the screen last: `guests`, `venue`, `seating` or `export`           |
| `seat-planner:welcome-seen`                    | `yes` once the welcome dialog was closed                                                                 |
| `seat-planner:tips-dismissed`                  | JSON list of the tips the user has hidden                                                                |
| `seat-planner:view:<project id>`               | Zoom and scroll position of the venue canvas for that project, with the size of the canvas they were for |
| `seat-planner:unreadable-journal:<project id>` | A journal copy that cannot be read, set aside as it was. Kept until the user deletes it or the project   |

The journal entries are temporary. Each one is removed as soon as IndexedDB holds the same change. See [how a change reaches storage](architecture.md#how-a-change-reaches-storage).

Deleting a project removes its journal entry, a journal copy that was set aside and its view.

### sessionStorage

| Key                        | Value                                                                                      |
| -------------------------- | ------------------------------------------------------------------------------------------ |
| `seat-planner:reloaded-at` | When this tab last reloaded itself for a new version, so it does not reload twice in a row |

### BroadcastChannel

| Channel name            | Carries                                                                                       |
| ----------------------- | --------------------------------------------------------------------------------------------- |
| `seat-planner:projects` | The news that a tab changed the stored projects, or saved or closed one. No data of a project |

### Web Locks

| Lock name                           | Held while                          |
| ----------------------------------- | ----------------------------------- |
| `seat-planner:project:<project id>` | A tab edits or changes that project |
