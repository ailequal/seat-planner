# Architecture

Seat planner is a static single-page application. A web server hands the browser a set of files, and everything else happens in the browser: the screens, the data and the storage. There is no backend.

This page describes the parts of the application and how they work together. The reasons behind the main choices are in the [decision records](adr/).

## The layers

The code under `src` is split into layers. Each layer may use the ones below it and never the ones above.

| Layer   | Folder               | What it holds                                                            | May use             |
| ------- | -------------------- | ------------------------------------------------------------------------ | ------------------- |
| Screens | `routes`, `features` | React components: what the user sees and does                            | Every layer below   |
| Store   | `store`              | The open project, undo and redo, opening and saving, the project list    | `storage`, `domain` |
| Storage | `storage`            | Reading and writing in the browser: IndexedDB, `localStorage`, Web Locks | `domain`            |
| Domain  | `domain`             | What a project is and the rules about it, as plain functions             | Nothing             |

Three more folders sit beside the layers:

- `components/ui` holds the interface components from shadcn/ui, copied into the repository as source.
- `i18n` and `locales` hold the translation setup and the texts of each language: English, Italian, French, German and Spanish.
- `lib` holds small helpers with no knowledge of the application, such as date formatting.

The `domain` folder has no dependency on React or on the browser. Its functions take values and return values, which is why most of the unit tests live there.

## Folder layout

```text
src/
  domain/          project schema, migrations, backup format, units, steps
    fixtures/      one stored project per past schema version
    testing/       generators of random projects for property tests
  storage/         IndexedDB repository, journal, recovery, save queue, lock
  store/           project store, editing session, project library
  routes/          one file per address, kept thin
  features/
    shell/         top bar, step navigation, language switch, save state, messages
    projects/      project list and its dialogs
    guests/        guest table, add form, import dialog, groups, seating rules
    venue/         canvas, toolbar, item list, properties panel, shortcuts
    seating/       guest panel, table panel, status line, guest dragging
    export/        checklist, layout preview, PDF builders, SVG writer, downloads
    project/       frame around the steps, project settings, notices
    guidance/      welcome dialog and tips
    help/          Help page
  assets/help/     pictures of the help, written by `just screenshots`
  components/ui/   shadcn/ui components
  i18n/            i18next setup and the test that compares the languages
  locales/         one folder per language, one JSON file per part of the application
  lib/             small helpers: the version, the author, recovery from files of an older version, the look of a plain list
  test/            setup shared by the unit tests
e2e/               end-to-end tests, their helpers, and the measuring and screenshot tools
public/            files served as they are: the icon, the sample guest list and the picture of a shared link
docker/            nginx configuration of the production image
scripts/           shell scripts used by the just recipes
doc/               this documentation
```

A route file only connects an address to a component from `features`. A feature folder owns everything about one part of the interface.

## Addresses

The application uses hash routes. The route is the part of the address after `#`, so the server only ever serves `index.html`.

| Address                   | Screen          |
| ------------------------- | --------------- |
| `#/`                      | Project list    |
| `#/projects/<id>/guests`  | Step 1, guests  |
| `#/projects/<id>/venue`   | Step 2, venue   |
| `#/projects/<id>/seating` | Step 3, seating |
| `#/projects/<id>/export`  | Step 4, export  |
| `#/help`                  | Help and FAQ    |

The route files live in `src/routes`. The TanStack Router command line tool turns them into `src/routeTree.gen.ts`, which is committed and never edited by hand.

## How a change reaches storage

This is the path of a single edit, for example a new project name.

```mermaid
sequenceDiagram
    participant Screen
    participant Store as Project store
    participant Session as Editing session
    participant Journal as Journal (localStorage)
    participant Queue as Save queue
    participant DB as IndexedDB

    Screen->>Store: changeProject({ name })
    Store->>Store: replace the project, revision + 1
    Store-->>Session: the project changed
    Session->>Journal: write the project (synchronous)
    Session->>Queue: schedule(project)
    Note over Queue: at most 300 ms later
    Queue->>DB: write the project
    DB-->>Queue: committed
    Queue-->>Session: saved
    Session->>Journal: remove the copy
```

1. A screen calls an action of the project store. The store replaces the project with a revised copy whose `revision` is one higher.
2. The editing session notices the change and writes the project to the journal at once. The journal is `localStorage`, which is synchronous, so from this moment the change survives a closed tab or a closed browser.
3. The session hands the project to the save queue. The queue writes it to IndexedDB at most 300 ms later. Only one write runs at a time, and a change made during a write is written right after it.
4. When the write is committed, the session removes the journal copy.
5. The top bar shows "Saving" from step 1 and "Saved" after step 4.

IndexedDB is the lasting home of a project. The journal holds a change only for the fraction of a second before IndexedDB has it.

### When the page goes away

When the tab is hidden or closed, the session starts the IndexedDB write without waiting for the 300 ms. Nothing depends on that write finishing, because the journal already holds the change.

### Text that is still in a field

Some fields keep what is typed to themselves and change the project when the field is left or Enter is pressed: the names, the meal and the notes of a guest, the name of a group, and the fields of the properties panel of the venue. That keeps one typed word from becoming ten undo steps.

Such a field can go away without being left, when the page is reloaded or closed, or when the back button of the browser changes the screen. Every such field therefore registers with `useCommitOnLeave` in `src/features/shell/pendingInput.ts`. Its text is handed over when the field goes away, and when the page is hidden or about to unload, before the session saves.

### When the application starts

Before a project is opened or listed, recovery compares the journal copy of each project with the stored copy. The copy with the higher `revision` wins. A journal copy that is not newer is removed.

A journal copy that cannot be read is never deleted, whether it is a project that breaks the format or a text that is not JSON at all. It is moved to a key of its own, exactly as it was, and the project opens as it was last saved with a notice that offers the copy as a download. A journal copy from a newer version of the application stays where it is and blocks editing. The project list shows such a project as one that cannot be opened, although its stored copy can be read: it does not open, it is in no backup file, and its download holds the journal copy.

### When the browser refuses to save

A refused write, usually a full disk, leaves the change in memory and in the journal. The save queue tries again every 5 seconds. A notice explains what happened and offers a backup file of the project as it is in memory.

When the journal refuses the change too, the memory of the tab is the only place that holds it. The browser then asks before the tab is closed or reloaded. When the user leaves the project inside the application, the project is downloaded as a backup file at that moment and a message says so.

## One editing tab per project

Two tabs that edit the same project would overwrite each other. The application prevents this with the Web Locks API.

- A tab takes a lock named after the project when it opens it for editing.
- A second tab cannot take the lock, so it shows the project read-only. It reads the project again after every save of the editing tab, so it shows the plan as it is now.
- The browser releases the lock when the first tab closes. The second tab then reads the project again and becomes editable.
- The project list takes the same lock before it renames or deletes a project.
- A tab that changes the stored projects from its project list, or that saves or closes a project, says so on a `BroadcastChannel`. A tab that shows the project list reads the projects again when it hears that, and whenever it is shown again or gets the focus back. Such a read takes no lock and writes nothing.
- A browser offers Web Locks only on a secure address: HTTPS or the own computer. On a plain HTTP address, such as a copy on another computer of the home network, every tab can edit. A notice on the open project says so, because a second tab would overwrite the work of the first.
- A browser can keep a page for its back button and bring it back as it was, after it released the lock. A page that comes back that way with a project open loads itself again and opens the project the ordinary way.

## Opening and closing in order

Opening a project reads storage, takes a lock and runs recovery. Closing one saves and releases the lock. Each of these waits on the browser several times.

The editing session therefore runs open and close calls strictly one after another, in the order they were made. Without that, a close could release a lock that the next open already counts on.

## Undo and redo

The project store keeps the last 100 versions of the project. Undo brings back the content of an earlier version.

Undo never brings back an earlier `revision`. The restored content is stamped with a new, higher revision, because storage orders two copies of a project by revision. The times of the last backup and of the last export are also kept through undo, since they are facts about the past and not edits.

## An edit that breaks the format

The project store checks every edit against the project format before it applies it, and refuses one that breaks it. A project that breaks the format could be saved but not opened again. No screen should produce such an edit, and the check is what stands between a mistake in a screen and the user's data.

## Stored data that cannot be opened

A stored project is validated every time it is read. A record that breaks the format, or that a newer version of the application wrote, is never changed or removed by the application.

The project list shows such a record with two actions: download it exactly as it is stored, or delete it. The downloaded file can be restored like a backup once the application can read it, for example after an update.

## The venue editor

The venue is drawn on a canvas with Konva. One unit of the drawing is one centimeter, and the view scales and moves the stage. The reasons are in [ADR 8](adr/0008-konva-canvas-with-a-dom-path-for-every-action.md).

| Part             | File in `src/features/venue` | Role                                                                 |
| ---------------- | ---------------------------- | -------------------------------------------------------------------- |
| Canvas           | `VenueCanvas.tsx`            | Draws the grid, areas, fixtures, tables and seats, and handles drags |
| View store       | `venueView.ts`               | Zoom, scroll position, selection and snap. Not part of the project   |
| Actions          | `venueActions.ts`            | Add, duplicate, rotate, move and delete, shared by every entry point |
| Toolbar          | `VenueToolbar.tsx`           | Buttons for the actions, the zoom and the snap setting               |
| Item list        | `ItemsList.tsx`              | Names every item and selects it without the pointer                  |
| Properties panel | `PropertiesPanel.tsx`        | Changes the selected item through form fields                        |
| Shortcuts        | `shortcuts.ts`               | One list that registers the shortcuts and fills the help             |

The geometry lives in `src/domain/venueGeometry.ts`. Seat positions are computed from the shape, the size, the capacity and the rotation of a table, and are never stored. The same module finds overlaps, the area of a table and the layout warnings.

A canvas cannot be reached with the keyboard or inspected by a test. Every action therefore also exists as an ordinary control, and the canvas publishes its zoom and scroll position as `data-` attributes so that a test can compute where an item is on screen.

## Seating

The Seating step shows the same canvas as the venue editor with a seating layer on top. With that layer the layout is locked: nothing can be moved, occupied seats show the initials of their guest, and the pointer selects tables and drags guests.

The rules are in `src/domain/seating.ts`. A table never holds more guests than it has seats, a seat holds one guest, and placing a guest on a taken seat swaps the two. A guest can sit at a table without a seat.

A guest is dragged from the list, which is made of page elements, onto the canvas, or from a seat on the canvas to another place. `seatingView.ts` tracks that drag with pointer events on the window and asks the domain layer which seat or table lies under the pointer. The reasons are in [ADR 9](adr/0009-pointer-events-and-geometry-for-dragging-guests.md).

Every guest also has a list of tables and a list of seats. They do everything a drag does, and they are how seating works with the keyboard.

## Groups, details and rules

Three things say more about a guest than the name. Each has its own module in `src/domain`, and none of them moves a guest by itself.

- **Groups** are in `groups.ts`. A group has a name and one of eight colors, stored by name. `src/features/guests/groupColors.ts` holds the shades, so a shade can change without touching a stored project. The seat of a guest takes the fill of their group on the Seating step. `seatGroupAtTable` in `seating.ts` seats the members who have no table yet at one table.
- **Details** are the meal, the child mark, the reduced mobility mark and the notes. They are optional fields of a guest, written by `setGuestDetails` in `guests.ts`, which stores a detail in one way only. The guest table edits them in place.
- **Replies** to the invitation are an optional field of a guest: `yes`, `no`, or nothing while the guest has not replied. `setReplyOfGuests` in `guests.ts` writes it and takes the place from a guest who says no. `expectedGuests` gives the guests the plan has to seat, which is everyone who has not said no. The steps, the status lines, the checklist and the printed files count those, and the spreadsheet lists every guest.
- **Rules** are in `rules.ts`. A rule is a pair of guests and a kind. `ruleStatuses` says how each rule stands in the current seating, and the Seating step and the Export checklist show the broken ones.

A group, a rule and an assignment point at other parts of the project by id. `migrateProject` brings those references in line when a project is read: `withUniqueIds`, `withConsistentSeating`, `withConsistentGroups` and `withConsistentRules` each return the same project when there is nothing to repair.

## Export

The Export step builds every file in the browser. `src/domain/planExport.ts` decides what the files contain: the rows of the guest list, the blocks of the tables, the tables of the seating chart, the order of the place cards and the table cards, the catering sheet, the text of the CSV and the checklist of what is unfinished. `src/features/export` adds the words of the current language and produces the files.

The layout on the Export screen is drawn with the same shapes as the venue editor, on white and without the grid. The image is that drawing rendered at a higher resolution, so the preview is what the file shows.

The layout is also offered as an SVG file, for a drawing program. The canvas cannot write SVG, so `src/features/export/layoutSvg.ts` writes the drawing a second time, as shapes and texts. Three things keep the two drawings alike:

- **One set of measures.** The sizes, the line widths and the place of a name next to its seat are in `src/features/venue/layoutStyle.ts`, and both drawings read them there.
- **One way to break a text.** The SVG writer asks Konva, the library that draws the canvas, where each text breaks into lines and where it is cut.
- **One test that lays them over each other.** `e2e/layout-svg.spec.ts` draws the SVG and the image at the same size and fails when they differ by more than the soft edge of a letter. It also checks that Firefox and the engine of Safari draw the file as Chrome does.

The reasons are in [ADR 11](adr/0011-svg-layout-written-from-the-venue-data.md).

The PDF files are built with jsPDF and set in Noto Sans, which ships inside the application. The library and the font are fetched on the first export. The reasons are in [ADR 10](adr/0010-pdf-files-built-in-the-browser-with-a-bundled-font.md).

Noto Sans holds Latin, Greek and Cyrillic letters. A text with any other character, such as a Chinese name, goes into the page as a picture that the browser draws with a font of the computer. `pdfPictures.ts` teaches this to each new document, in the three jsPDF functions that write, measure and break a text, so the code that lays out a page and the tables of jsPDF-AutoTable follow without knowing. `e2e/export-edge.spec.ts` counts the pictures of every PDF file. The reasons are in [ADR 14](adr/0014-text-the-pdf-font-cannot-print-as-pictures.md).

The layout PDF holds the drawing as shapes and texts. `layoutSvg.ts` writes the SVG file once more, set in Noto Sans and with its lines broken for that font, and svg2pdf.js converts it into the page. The browser measures those lines, so `pdf.ts` first makes the font known to the page. A layout with a character that Noto Sans does not have gets the image of the canvas, as every layout did before, and so does any layout when the converter cannot be fetched. `e2e/layout-pdf.spec.ts` checks that each text of the PDF stands where the SVG file has it, and that such a layout gets the image. The reasons are in [ADR 12](adr/0012-layout-pdf-converted-from-the-svg-drawing.md).

## Keyboard shortcuts and messages

Every screen registers its shortcuts through `useShortcuts` in `src/features/shell`. It skips a shortcut while a dialog, a menu or an open list covers the screen, so a key never acts on the venue behind a confirmation.

Short messages come from `toast` in the same folder. They are plain text in a live region: a screen reader announces them, and the Tab key does not stop on them.

## A newer version while a tab is open

Each step, and the PDF code, is a file that is fetched when it is first needed. After a new version is published, a tab that was open before asks for a file that is gone. `src/lib/staleFiles.ts` then reloads the page once, which fetches the new version. Nothing is lost by it, because every change is in the journal before it is on screen. When the reload cannot help, the screen says that a part did not load and offers to reload.

## Translations

Every text on a screen comes from a translation file in `src/locales`. Two checks keep the languages complete:

- The lint fails when a component contains text that is not translated.
- A unit test fails when a language has other keys than English, an empty text, other placeholders or other plural forms than its grammar has.

## Build and hosting

The build produces static files with relative asset paths. Together with hash routes, this makes one build work at any address.

- The production image is nginx serving those files as a non-root user on port 8080.
- The same image also serves the files under `/seat-planner/`, the path the application has on GitHub Pages. The tests use it to catch path problems.
- A content security policy in a `meta` tag allows only the application's own origin. It is in the page, not in a server header, so it applies on every host.
- The production image also sends headers that keep the application out of another site's frame, stop the browser from guessing file types and keep the address of a project from other sites. `just smoke` checks them on every kind of answer. GitHub Pages sends none of them, and a `meta` tag cannot forbid framing, so the copy on GitHub Pages can be shown in a frame.
