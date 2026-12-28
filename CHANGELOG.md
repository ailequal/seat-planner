# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/2.0.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.11.1] - 2026-12-28

### Changed

- A project with unsaved work from a newer version of the application is shown in the project list as one that cannot be opened. Before, it looked like any other project, its actions failed with unrelated messages, and a backup of all projects left it out without saying so.
- "Download the stored data" downloads that unsaved work for such a project. Before, it downloaded the older stored copy.
- The help answers whether a PDF can hold a name in Chinese or Arabic. Before, it explained why such a name was missing.
- The zoom level has a space before the percent sign in German.

### Fixed

- The `+` key zooms in on the Venue and the Seating step, also on the number block. Before, only `=` did, which needs Shift on an Italian or a German keyboard.
- A name in a script that the font of the PDF files lacks, such as Chinese, Arabic, Hebrew or Japanese, is printed in the guest list, the tables list, the catering sheet, the seating chart, the place cards and the table cards. Before, its place was empty.
- A name with an emoji, or with an accent typed after its letter, is printed whole in those files.
- The French rules of a guest no longer put "que" before a name that starts with a vowel.
- The Spanish guest list says "Niño: Ana" for a child. Before, it said "Ana es un niño".
- Two Spanish messages no longer bend with the name of a table or of a group: the one for a full table and the one for a group that got its seats.
- The Spanish warning for tight seats reads correctly in US units.
- Three German messages name the table apart from the sentence, so a name such as "Brauttisch" no longer stands without its article.

## [0.11.0] - 2026-12-26

### Added

- A second tab that shows a project read-only follows the tab that edits it: it shows each change as soon as it is saved, without a reload.
- Notice on a project that is opened from a plain HTTP address, where the browser does not keep two tabs apart.
- The project list and the Help page name the author, with a link to the author's site.
- A link to the application that is shared in a chat or on a social network shows a title, a description and a picture.

### Changed

- "Continue" in the project list opens the step that was open last. Before, it always opened the Guests step.
- The current step at the top of the screen is written in the color of the text. Before, it was gray on a gray field.
- The Italian texts quote «Annulla modifica» wherever they name that button.
- Ten Italian sentences are corrected: a wrong preposition, a wrong agreement, a text that only fitted a boy, and two messages that put a preposition before the name of a table.
- The sample project leaves more room between its two rows of tables.
- The title and the description of the page say what the application does, for search engines. The browser tab shows "Seat planner: wedding seating chart and table plan".

### Fixed

- The layout PDF draws the white around each name as thin as the image does. Before, it was ten times wider and hid parts of the seats next to the name.
- A place card keeps the seat when the name of its table is long. Before, the line was cut at its end and the seat was lost.
- On the seating chart, the line under the name of a table no longer touches letters that reach under their line, such as g and p.
- In the sample project in US units, two names between Table 1 and Table 3 are no longer printed on top of each other.
- Projects, guests and tables can be created when the application is opened from a plain HTTP address on another computer. Before, every such action failed.
- An unsaved copy of a project whose text is damaged is set aside and offered as a download. Before, the next edit wrote over it.

## [0.10.1] - 2026-12-25

### Changed

- The Export step names every column of the spreadsheet: the child, the reduced mobility and the reply were missing from its text.
- The Italian texts quote a button or a name with «…».
- The list of keyboard shortcuts is wider, so a line no longer breaks in two.

### Fixed

- The welcome keeps its texts and its buttons inside its frame in French, German and Spanish. Before, they ran over the right edge.
- A dialog that is taller than the window scrolls. Before, the list of keyboard shortcuts lost its title and its close button above a small window in French, German and Spanish.
- On the Venue step, the Left and Right arrow keys move the selected items also right after a button of the toolbar was used. Before, only Up and Down did.
- The German help names the column for reduced mobility "Barrierefrei", as the guest list does.
- The Italian help names Undo and Redo as their buttons do, and no longer with the word of Cancel.

## [0.10.0] - 2026-12-25

### Added

- French, German and Spanish as languages of the interface, of the help with its pictures, and of the exported files.
- Import of a guest list with French, German or Spanish column names, and with the words of those languages for yes, coming and not coming.

### Changed

- A column named "Name", "Nome", "Nom" or "Nombre" is the last name next to a column for the first name, the first name next to a column for the last name, and the full name alone. Before, it was never the last name.
- The help lists the column names and the words of the import as the import reads them, in every language.

### Fixed

- A menu is as wide as its texts. Before, it was as wide as its button, and the menu to add a table broke each table over several lines.
- The seating chart no longer breaks a name of usual length over two lines to make the text larger. Only a name much longer than the others goes on several lines.

## [0.9.1] - 2026-12-25

### Changed

- "Fit to view" shows the whole venue, however large it is.
- A seating rule with a guest who is not coming is shown as "Not coming" and asks for nothing until the guest comes after all.
- The printed lists and the place cards say that no guest is coming when every guest said no, and the table cards say that no table has a name when none has one.
- A second area of a kind is named with the number 2, such as "Hall 2".
- A guest with a last name only is written with that name next to the seat, and no longer with its first letter.
- The backup file of all projects carries the date of the user's day.
- The help and the texts of the screens name the reply to the invitation, the seating chart and the table cards where they apply.

### Fixed

- The guest list cut a name of ordinary length since it has the reply column.
- In the Seating step, a long table name pushed the seat list of a guest out of its column, and a long guest name hid the buttons that take a guest from a table.
- The import of a guest list found no column names and no reply words written in capital letters in a browser set to Turkish.
- The preview of an import said that duplicates are skipped also when they were added.

## [0.9.0] - 2026-12-25

### Added

- Seating chart for the entrance as a PDF: every table with the names of its guests on one page of the chosen paper size, with the text as large as the page allows.
- Table cards as a PDF, two to a page, which fold in half to stand on the table and show its name on both sides.
- Answer in the help about printing the table cards and the seating chart.
- Reply of each guest to the invitation: no reply yet, coming or not coming, set in the guest list for one guest or for a selection, with a filter by reply.
- A guest who is not coming stays in the guest list, leaves their table, and is left out of the counts, the printed lists, the cards and the catering sheet.
- Column `reply` in the seating spreadsheet, and import of a reply column.
- Count of the guests who have not replied in the checklist of the Export step, in a plan that notes replies.
- Answer in the help about noting who is coming.

### Changed

- **Breaking:** A project or a backup file that this version saved cannot be opened by an earlier version, which asks for an update. Projects and backup files of earlier versions open as before.
- The layout PDF holds the drawing as shapes and texts: it stays sharp at any size, its names can be searched, and the file is smaller. A layout with a letter that the font of the PDF does not have keeps the picture.

## [0.8.0] - 2026-12-25

### Added

- Download of the layout as an SVG drawing, which stays sharp at any size and which a design program can open to change texts, colors and shapes.
- Answer in the help about changing the look of the layout in a design program.

## [0.7.2] - 2026-12-25

### Added

- Restore of a file with one stored record, as the application downloads it for a project it cannot open.

### Changed

- The project list of a tab shows what another tab or window created, changed, restored or deleted, without a reload.
- The project list shows the latest work of a project also while the browser refuses to store it.
- A backup file that is damaged or incomplete is reported as such, and no longer as a file of another kind.
- A page with an open project that the browser brings back from the memory of its back button is loaded again.

### Fixed

- Text typed in a field of the guest list, of the groups or of the venue was lost when the page was reloaded or closed before the field was left.
- Text typed in a field of the guest list or of the groups was lost when the browser's back button or a new address changed the screen.

## [0.7.1] - 2026-12-25

### Added

- Groups and seating rules can be looked at in a second tab on a project, which cannot change them.
- Notice with a download when an unsaved copy of a project cannot be read. The copy is kept until it is deleted by hand.
- Question from the browser before a tab is closed whose latest changes it refused to save.
- Download of a backup file when a project is left whose latest changes the browser refused to save.
- Note in the message of "Back up all projects" when projects that cannot be read are not in the file.
- Name of the project in the name of the "Open" link of each project card, and "complete" in the name of a finished step, for screen readers.

### Changed

- The Seating step shows the same part of the venue as the Venue step, although its drawing area is narrower.
- A position typed for an area, a table or a fixture stays within one kilometer.
- A table from a file with more than 30 seats keeps them when its label or position changes.
- A table in a file may have 500 seats at most.
- A restore stores every project of a file or none.
- The buttons of the selection in the guest list act only on the guests that the search and the group filter show.
- A step opens at its top, however far the step before was scrolled.
- After a confirmed deletion the keyboard focus is in the screen and not at the top of the page.
- A press with Shift on a selected item of the venue drags the whole selection.
- The grid of the venue stays complete while the view is dragged.
- The download buttons of the Export step show that a file is being made before a large layout is drawn.
- A long table label or project name is cut with a mark in the PDF files, where it ran over other text.

### Fixed

- An unsaved copy of a project that cannot be read is kept on the next start.
- A text that starts with an apostrophe and `=`, `+`, `-` or `@` keeps the apostrophe when the seating spreadsheet is imported again.
- A quotation mark at the start of a name, as in a nickname, no longer makes the import swallow the lines after it.
- A file with mixed line endings imports one guest per line.
- A file with far more rows than the limit is refused for its number of rows.
- Two items with the same id in a file edited by hand are read as one, the first.
- A second press of Enter while a project is being created makes no second project.
- The Italian Help gives the right instruction for a full table and for swapping two guests.
- "Drop here to unseat" appears only for a guest who has a table.

### Security

- The production image sends its security headers with the health check and with the redirect to the GitHub Pages path as well.

## [0.7.0] - 2026-12-25

### Added

- Groups of guests, each with a name and a color, made in the guest list.
- Group of a guest chosen in their row, in the form for a new guest, for the whole selection, or in the import preview.
- Filter and sorting by group in the guest list.
- Seats in the color of the guest's group on the Seating step, and a dot in that color next to the guest in the lists.
- Filter by group in the guest list of the Seating step.
- "Seat a group here", which seats the members of a group without a table at the selected table in one step.
- Meal, child mark, reduced mobility mark and notes on a guest, edited in the guest list.
- Suggestions of the meals already in use when a meal is typed.
- Import of the group, the meal, the child mark, the reduced mobility mark and the notes from the columns of a file.
- List of the columns of an imported file in the preview, where the use of each column and the header row can be changed.
- Marks for the details of a guest in the lists of the Seating step.
- Catering sheet as a PDF, with the totals of meals, children and guests with reduced mobility, and each table with the meal and the notes of its guests.
- Meal of a guest at the foot of their place card, with a switch to leave it out.
- Seating rules that keep two guests at the same table or at different tables, made in a dialog or for two selected guests.
- Red outline on the seats, a warning on the guests and a count in the status line of the Seating step for a seating rule that the plan breaks.
- Filter for the guests of broken rules in the Seating step.
- Line in the Export checklist for the seating rules that the plan breaks.
- Groups, details and two seating rules in the sample project.
- Five answers in the Help page, about groups, seating a group, details, seating rules and the catering sheet.

### Changed

- The guest list uses more of the window, so the new columns fit.
- The seating spreadsheet has columns for the group, the meal, the child mark, the reduced mobility mark and the notes, and imports again with them.
- The sample CSV file has columns for the group, the meal, the child mark, the reduced mobility mark and the notes.
- A project from before this version gets no groups and no rules when it is opened, and keeps everything else.
- **Breaking:** A copy of the application from before this version refuses a project saved by this one, and leaves it untouched.

### Fixed

- A name or a note that starts with `=`, `+`, `-` or `@` comes back unchanged when the seating spreadsheet is imported again.

## [0.6.0] - 2026-12-24

### Added

- Public address at <https://ailequal.github.io/seat-planner/>, updated with every change.
- Notice when the window is narrower than 1280 pixels.
- Sample project, a small finished plan to look around in, offered in the welcome dialog, in the empty project list and in the Help page.
- Pictures of the four steps in the "Getting started" help, in English and in Italian.
- Place cards as a PDF, ten to a page, with the name of each guest and their table and seat.
- "Seat the remaining guests", which gives the free seats to the guests without a table in one step.
- "Clear the table", which unseats everyone at the selected table.
- Table and seat of each guest in the guest list.
- Screen that says so when a project cannot be read from the browser, in place of an endless "opening".
- Two answers in the Help page, about seating the remaining guests and about place cards.

### Changed

- Dragging a guest stays smooth with a long guest list.
- The Seating step stays fast with hundreds of guests: assigning a table takes a few milliseconds with 400 guests and 50 tables.
- A copy of a table or of a group lands in a free place beside the original, inside the same area when there is room.
- A guest stays in the filtered guest list while their row is in use, so the table and the seat can be chosen in one go.
- The mouse wheel zooms by the size of the scroll, so a trackpad no longer jumps between the smallest and the largest zoom.
- Recording a backup or an export no longer counts as a change of the plan. The project list keeps its order after "Back up all projects".
- The application reloads itself once when a newer version was published while a tab was open.
- The Italian texts say "tavolo" where a guest has a table and "posto" where a guest has a seat.

### Fixed

- Work kept only in the journal could be overwritten when the browser storage was still full on the next start.
- Renaming, backing up or duplicating a project from the list could drop work that a closed tab had not saved yet.
- An event date with a five-digit year made a project impossible to open.
- A short CSV file with semicolons or tabs that ended with a line break was read as a list of single names.
- A comma in one pasted name split the whole list into two columns.
- A file saved as "Unicode Text" by a spreadsheet was imported as garbled names.
- A label or a size typed in the properties panel was lost when the next click was on the layout.
- Keyboard shortcuts acted on the venue behind an open dialog or menu.
- Undo did nothing while the keyboard focus was in a list of tables or seats.
- A drag started with another mouse button could stay attached to the pointer.
- A position left of or above the origin could not be edited in feet and inches.
- A project name that ended with a year in brackets, such as "(2026)", was renamed to "(2027)" when duplicated.
- The backup reminder appeared right after a restore or a duplicate, and after an export without any change.
- Deleting one guest with its own button cleared the selection of the others.
- The venue status said "1 guests".
- The Tab key no longer gets stuck at the bottom of a screen while a message is showing.
- Closing a dialog returns the keyboard focus to the control that opened it.
- When a guest leaves the guest list, the keyboard focus moves to the next guest.

### Security

- The Docker image sends headers that keep the application out of another site's frame.

## [0.5.0] - 2026-12-24

### Added

- Export in step 4, with a checklist of what is still unfinished and a link to the step that fixes each point.
- Layout as a PNG image at print resolution, with a preview on the screen.
- Layout as a PDF on A4, A3, Letter or Tabloid paper, with the name of the plan, the date, a legend and the totals.
- Guest list as a PDF, sorted by last name, with area, table and seat.
- Tables as a PDF, one block for each table with its seats, grouped by area.
- Seating as a CSV file that opens in a spreadsheet and imports again as a guest list.
- PDF text in English or Italian, in a bundled font that prints accented, Greek and Cyrillic letters.
- Reminder to download a backup of a project that went a week without one.
- Check mark on the Export step once a file was downloaded.
- Four answers about sharing and printing in the Help page.

### Changed

- The name of a guest is written on the outer side of the seat, above every table, so a table no longer covers it.

## [0.4.0] - 2026-12-24

### Added

- Seating in step 3, with the guest list next to the venue layout.
- Seating a guest by dragging them from the list onto a table or onto a seat.
- Seating a guest from a list of tables and a list of seats, which works with the keyboard.
- Moving a guest by dragging from one seat to another, and swapping two guests by dropping one on the seat of the other.
- Unseating a guest by dragging them back onto the guest list, from the list of tables or with a button.
- Guests at a table without a seat, and "Fill seats in order" to give each of them the next free seat.
- Search and filters for all, unseated and seated guests, with their counts.
- Panel with the guests of the selected table, seat by seat.
- Initials of the guests on their seats, and their names when zoomed in.
- Full tables marked on the layout and refused with a message.
- Status line with seated and unseated guests and free seats, overall and for each area.
- Four answers about seating in the Help page.

### Fixed

- A long list of pasted names no longer pushes the Preview button of the import dialog off the screen.

## [0.3.0] - 2026-12-24

### Added

- Venue editor in step 2, drawn to scale on a canvas with a grid in the units of the project.
- Areas marked as indoor, outdoor or covered, each drawn in its own style.
- Round and rectangular tables from presets with real sizes, with numbered seats.
- Fixtures such as the dance floor, the stage, the bar and the buffet.
- Properties panel to change the name, size, seats, seating sides, rotation and position of an item.
- Selection, dragging with snapping, duplication, rotation and deletion of one or several items.
- Warnings for overlapping tables, tables outside every area and tight seating.
- Status line with the number of areas, tables and seats against the number of guests.
- List of all items, which selects them without the pointer.
- Zoom, pan and fit to view, with the view remembered per project.
- Keyboard shortcuts for the venue editor, and for undo and redo in every step.
- Help section with the shortcuts and four answers about the venue.

## [0.2.0] - 2026-12-24

### Added

- Guest list in step 1, with search that ignores case and accents and sorting by first or last name.
- Import of guests from a CSV file with commas, semicolons or tabs, with or without a header row.
- Import of guests from pasted names, one per line.
- Preview before every import that lists the guests to add, the duplicates and the rejected rows.
- Form to add a guest by hand, with a warning when the name is already in the list.
- Editing of guest names in place, and deletion of one guest or of all selected guests.
- Sample CSV file to download.
- Help section about the CSV format and answers about import in the FAQ.
- Tip on the Guests step that can be hidden and shown again from the Help page.

## [0.1.0] - 2026-12-24

### Added

- Projects that are saved in the browser as you work, with no account and no server.
- Project list to create, open, rename, duplicate and delete projects.
- Backup of one project or all projects to a file, and restore that never replaces an existing project.
- Recovery of unsaved work after a closed tab or a closed browser.
- Read-only mode for a project that is already open in another tab.
- Notice with a backup offer when the browser refuses to save.
- Project settings for the name, the units and the date of the event.
- Metric and US units per project.
- Undo and redo for the last 100 changes.
- English and Italian interface, with a language switch.
- Welcome dialog that explains the four steps of a plan.
- Help page with a guide, a section about your data and answers to common questions.
- Docker setup to run the application on your own computer.

[Unreleased]: https://github.com/ailequal/seat-planner/compare/v0.11.1...HEAD
[0.11.1]: https://github.com/ailequal/seat-planner/compare/v0.11.0...v0.11.1
[0.11.0]: https://github.com/ailequal/seat-planner/compare/v0.10.1...v0.11.0
[0.10.1]: https://github.com/ailequal/seat-planner/compare/v0.10.0...v0.10.1
[0.10.0]: https://github.com/ailequal/seat-planner/compare/v0.9.1...v0.10.0
[0.9.1]: https://github.com/ailequal/seat-planner/compare/v0.9.0...v0.9.1
[0.9.0]: https://github.com/ailequal/seat-planner/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/ailequal/seat-planner/compare/v0.7.2...v0.8.0
[0.7.2]: https://github.com/ailequal/seat-planner/compare/v0.7.1...v0.7.2
[0.7.1]: https://github.com/ailequal/seat-planner/compare/v0.7.0...v0.7.1
[0.7.0]: https://github.com/ailequal/seat-planner/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/ailequal/seat-planner/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/ailequal/seat-planner/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/ailequal/seat-planner/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/ailequal/seat-planner/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/ailequal/seat-planner/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/ailequal/seat-planner/releases/tag/v0.1.0
