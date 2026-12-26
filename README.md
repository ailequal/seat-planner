# Seat planner

Seat planner is a web application for planning the tables and seats of a wedding. It runs in the browser, needs no account and keeps your data on your own device.

> [!NOTE]
> Seat planner is under construction. All four steps work: guests, venue, seating and export. The remaining work before version 1.0 is a review of the Italian texts by a native speaker and a test with a first-time user. See the [changelog](CHANGELOG.md).

## What it does

A project is the plan of one wedding. You build it in four steps:

1. **Guests.** Import the guest list from a CSV file, or type the names. Put guests in groups, note who is coming, a meal, a child or reduced mobility, and say which guests should or should not share a table.
2. **Venue.** Draw the areas of the venue to scale, indoor, outdoor or covered, and place the tables.
3. **Seating.** Give every guest a table and a seat. The layout shows each group in its color and marks a seating rule that the plan breaks.
4. **Export.** Download the layout as a PDF, an image or an SVG drawing that a design program can change, the guest list, the tables, a seating chart for the entrance, the place cards, the table cards and the catering sheet as PDF, and the seating as a spreadsheet.

The interface is available in English, Italian, French, German and Spanish. Each project works in metric or US units.

## Your data

- **Everything stays in your browser.** The application has no server. Nothing you type is sent anywhere.
- **Your work is saved as you go.** Closing the tab or the browser does not lose anything.
- **Backups are files.** Download a backup of one project or all of them, and restore it in any browser.
- **Clearing the browser's site data deletes your projects.** Keep a backup file somewhere safe.

## Use it online

Open <https://ailequal.github.io/seat-planner/>. There is nothing to install and no account.

The online copy and a copy on your computer are the same application. Each address keeps its own projects in the browser, so a project made at one address moves to the other with a backup file.

## Run it on your computer

You need [Docker](https://docs.docker.com/get-docker/), [just](https://just.systems/man/en/) and Git.

```bash
git clone https://github.com/ailequal/seat-planner.git
cd seat-planner
just up
```

Open <http://localhost:8080>. Stop it with `just down`.

The image is built for `linux/arm64` and `linux/amd64`, so it runs on macOS with Apple silicon and on Linux with either kind of processor.

## Develop

Every command runs through `just`, and the Node tooling runs in containers. `just check` also needs curl.

```bash
just          # list every command
just dev      # development server on http://localhost:5173
just check    # lint, type check, unit tests, end-to-end tests, image checks
```

Read more in the `doc` folder:

- [Development guide](doc/development.md): setup, commands, tests and how to release.
- [Architecture](doc/architecture.md): the parts of the application and how a change reaches storage.
- [Data format](doc/data-format.md): the project, the backup file and what the browser stores.
- [Decision records](doc/adr/): why the main technical choices were made.

## Supported browsers

Seat planner is built for desktop computers and tested in Google Chrome. Other recent desktop browsers may work but are not tested. Phones are not supported.

## Author

Seat planner is made by [Elia Pari](https://www.eliapari.com).

## License

[MIT](LICENSE)

The exported PDF files embed the Noto Sans font, which the application ships under the [SIL Open Font License](https://openfontlicense.org/). The build ships the license text with the application, as `licenses/noto-sans-OFL.txt`.
