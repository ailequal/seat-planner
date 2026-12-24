# Data format

This page describes the data Seat planner stores and exchanges: the project, the backup file and what the browser holds. The schemas in `src/domain/project.ts` and `src/domain/backup.ts` are the source of truth. This page explains them.

## The project

A project is one JSON document. All lengths and positions are in centimeters, whatever units the user sees.

| Field           | Type                 | Meaning                                                                                              |
| --------------- | -------------------- | ---------------------------------------------------------------------------------------------------- |
| `id`            | text                 | Random identifier, unique across browsers                                                            |
| `schemaVersion` | number               | Version of this format. Currently `1`                                                                |
| `revision`      | number               | Counts the changes made to the project. Higher means newer                                           |
| `name`          | text                 | Name of the project. Must contain a visible character                                                |
| `units`         | `"metric"` or `"us"` | Units the project is shown in                                                                        |
| `eventDate`     | text, optional       | Date of the event as `YYYY-MM-DD`                                                                    |
| `createdAt`     | text                 | Time of creation, ISO 8601 in UTC                                                                    |
| `updatedAt`     | text                 | Time of the last change of the plan, ISO 8601 in UTC. Recording a backup or an export does not count |
| `lastBackupAt`  | text, optional       | Time of the last downloaded backup that contains the project                                         |
| `lastExportAt`  | text, optional       | Time of the last downloaded export of the project                                                    |
| `guests`        | list                 | The people to seat                                                                                   |
| `areas`         | list                 | The rectangular parts of the venue                                                                   |
| `tables`        | list                 | The tables                                                                                           |
| `fixtures`      | list                 | Labeled rectangles that hold no guests, such as a dance floor                                        |
| `assignments`   | list                 | Which guest sits at which table and seat                                                             |

### Guest

| Field       | Type | Meaning           |
| ----------- | ---- | ----------------- |
| `id`        | text | Random identifier |
| `firstName` | text | First name        |
| `lastName`  | text | Last name         |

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
| `capacity` | whole number, 1 or more      | Number of seats                   |
| `x`, `y`   | number                       | Position of the center            |
| `rotation` | number                       | Rotation in degrees               |
| `shape`    | `"round"` or `"rectangular"` | Decides which fields follow below |

A round table adds `diameter`. A rectangular table adds `width`, `depth`, `seatedSides` (`"both"` or `"one"` long side) and `endSeats` (`true` when each end has a seat).

Seat positions are not stored. They are computed from the shape, the size and the capacity.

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

The application keeps these rules whenever it changes a project. A file edited by hand can break them and still have the right format, so a project is brought in line when it is read: an assignment of a missing guest or to a missing table is dropped, a guest keeps the first of several assignments, a table keeps as many guests as it has seats, and a seat number that is too high or taken twice is removed while the guest stays at the table.

## Coordinates

The venue uses one coordinate system, in centimeters. `x` grows to the right and `y` grows downwards, so a positive rotation turns clockwise on screen.

- An area is positioned by its top left corner and is never rotated.
- A table and a fixture are positioned by their center, which is the point they rotate around.
- A table belongs to the area that contains its center. When areas overlap, the first one in the list wins.

## Guest import

Guests are imported from CSV or from pasted text. The rules are implemented and commented in `src/domain/guestImport.ts`, and each one has a unit test.

| Rule          | Behavior                                                                                         |
| ------------- | ------------------------------------------------------------------------------------------------ |
| Encoding      | UTF-8, with or without a byte order mark. A file that is not valid UTF-8 is read as Windows-1252 |
| Delimiter     | Comma, semicolon or tab, detected from the content                                               |
| Header        | The first row is a header when one of its cells is a known column name                           |
| First name    | `first name`, `firstname`, `name`, `nome`                                                        |
| Last name     | `last name`, `lastname`, `surname`, `cognome`                                                    |
| Full name     | `full name`, `guest`, `nome completo`, and `name` or `nome` when there is no last name column    |
| No header     | Column 1 is the first name and column 2 is the last name                                         |
| One column    | Each value is a full name. The first word is the first name and the rest is the last name        |
| Tidying       | Values are trimmed and repeated spaces collapsed. Empty rows are skipped                         |
| Rejected rows | A row with content but no name                                                                   |
| Duplicates    | Same first and last name as an existing guest or an earlier row, ignoring case and accents       |
| Limit         | 2000 data rows per import                                                                        |

Column names are compared in lower case, with `_` read as a space. Other columns are ignored and listed in the preview.

## Exported files

The Export step downloads these files. They are made in the browser from the open project and are not stored.

| File            | Name                        | Content                                                                                 |
| --------------- | --------------------------- | --------------------------------------------------------------------------------------- |
| Layout image    | `<project>-layout.png`      | The whole venue with a margin, at up to three pixels per centimeter                     |
| Layout PDF      | `<project>-layout.pdf`      | The same drawing on one page, with the name, date, legend and totals                    |
| Guest list PDF  | `<project>-guests.pdf`      | Guests by last name with area, table and seat. Unseated guests are last                 |
| Tables PDF      | `<project>-tables.pdf`      | One block per table, grouped by area, with seat numbers and names                       |
| Place cards PDF | `<project>-place-cards.pdf` | One card per guest with name, table and seat, ten to a page, in the order of the tables |
| Seating CSV     | `<project>-seating.csv`     | One row per guest, in the order of the guest list                                       |

`<project>` is the name of the project in lowercase letters, digits and hyphens, without accents.

The seating CSV has the columns `first_name`, `last_name`, `area`, `table` and `seat`, whatever the language of the interface. Seats are counted from 1. The text is UTF-8 with a byte order mark and lines end with a carriage return and a line feed, which is what spreadsheets expect. A cell that starts with `=`, `+`, `-` or `@` gets a leading apostrophe, so a spreadsheet shows it as text and does not run it as a formula.

The file imports again as a guest list. The import reads the two name columns and ignores the others, so it brings back the guests and not their seats. A backup file is the way to move a whole plan.

## The revision

`revision` starts at 0 and goes up by one with every change, including undo and redo. It never goes down.

Storage uses it to decide which of two copies of a project is newer. A clock cannot do that reliably, because the time on a computer can jump.

## Schema versions and migrations

`schemaVersion` says which version of the format a project was saved with. When the format changes:

1. `CURRENT_SCHEMA_VERSION` in `src/domain/project.ts` goes up by one.
2. A step in `src/domain/migrations.ts` turns a project of the old version into the new one.
3. A file `src/domain/fixtures/project-v<N>.json` keeps a project of the old version. A test checks that every fixture still opens.

A project is upgraded one version at a time when it is opened. A project from a newer version of the application is refused and left untouched.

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

| Key                                 | Value                                                         |
| ----------------------------------- | ------------------------------------------------------------- |
| `seat-planner:journal:<project id>` | Copy of a project whose latest change is not in IndexedDB yet |
| `seat-planner:language`             | Chosen interface language, `en` or `it`                       |
| `seat-planner:last-project`         | Id of the project that was open last                          |
| `seat-planner:welcome-seen`         | `yes` once the welcome dialog was closed                      |
| `seat-planner:tips-dismissed`       | JSON list of the tips the user has hidden                     |
| `seat-planner:view:<project id>`    | Zoom and scroll position of the venue canvas for that project |

The journal entries are temporary. Each one is removed as soon as IndexedDB holds the same change. See [how a change reaches storage](architecture.md#how-a-change-reaches-storage).

### Web Locks

| Lock name                           | Held while                          |
| ----------------------------------- | ----------------------------------- |
| `seat-planner:project:<project id>` | A tab edits or changes that project |
