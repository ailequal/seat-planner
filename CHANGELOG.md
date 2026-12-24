# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/2.0.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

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

[Unreleased]: https://github.com/ailequal/seat-planner/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/ailequal/seat-planner/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/ailequal/seat-planner/releases/tag/v0.1.0
