# Development guide

Everything runs in containers. The only tools you need on your machine are [Docker](https://docs.docker.com/get-docker/), [just](https://just.systems/man/en/), Git and curl.

## Start

```bash
just dev
```

The development server runs on <http://localhost:5173> and reloads when you save a file.

To try the production image instead:

```bash
just up      # http://localhost:8080
just down
```

## Commands

Run `just` to list every recipe with its description.

| Recipe                         | What it does                                                                                                           |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `just dev`                     | Starts the development server on `http://localhost:5173`                                                               |
| `just up`                      | Builds and starts the production image on `http://localhost:8080`                                                      |
| `just down`                    | Stops the containers of this project                                                                                   |
| `just logs`                    | Follows the container logs                                                                                             |
| `just lint`                    | Runs ESLint, the Prettier check, the check for personal details and the check that the version has a changelog section |
| `just format`                  | Formats the code and the Markdown files                                                                                |
| `just typecheck`               | Runs the TypeScript compiler without output                                                                            |
| `just test`                    | Runs the unit tests                                                                                                    |
| `just e2e`                     | Runs the end-to-end tests against the production image                                                                 |
| `just docker-lint`             | Runs `docker build --check` and hadolint                                                                               |
| `just build`                   | Builds the production image for the current platform                                                                   |
| `just smoke`                   | Starts the image of the current platform and checks its pages, its headers and that it does not run as root            |
| `just smoke-all`               | Does the same for `linux/arm64` and `linux/amd64`                                                                      |
| `just perf`                    | Prints how long interactions take with 400 guests and 50 tables                                                        |
| `just screenshots`             | Takes the pictures of the help again, in every language, and the picture of a shared link                              |
| `just check`                   | Runs `lint`, `typecheck`, `test`, `e2e`, `docker-lint` and `smoke`                                                     |
| `just site`                    | Builds the static files into `dist/`                                                                                   |
| `just release`                 | Creates the tag and the GitHub release of the current version                                                          |
| `just outdated`                | Lists newer npm packages and base images whose pinned digest changed                                                   |
| `just release-notes <version>` | Prints the changelog entry of a version                                                                                |
| `just npm *args`               | Runs an `npm` command in the development container                                                                     |
| `just clean`                   | Removes the containers, volumes, images and build output of this project                                               |

Extra arguments go to the tool. For example:

```bash
just test src/domain            # only the unit tests of one folder
just e2e e2e/backup.spec.ts     # only one end-to-end file
```

## Before every commit

```bash
just check
```

It must pass. It runs the same checks on every machine, because it runs them in containers.

## Tests

| Level      | Tool                     | Where                 | Covers                                                                                                                               |
| ---------- | ------------------------ | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Unit       | Vitest                   | `src/**/*.test.ts`    | The `domain`, `storage` and `store` layers, the SVG writer and the measures of the layout, the translations and the helpers in `lib` |
| Property   | fast-check               | Inside the unit tests | Rules that must hold for any project, such as a round trip                                                                           |
| End-to-end | Playwright with Chromium | `e2e/*.spec.ts`       | Whole flows in a real browser, against the production image. One test also draws the SVG file with Firefox and WebKit                |

### Data safety tests

Saving, recovery, backup and restore are the part of the application that must not fail. Their tests are a gate.

- `src/storage/*.test.ts` and `src/store/*.test.ts` cover the save queue, the journal, recovery, undo and the project library.
- `e2e/data-safety.spec.ts` covers a reload, a closed tab, a closed browser, two tabs, a refused write and unreadable data.
- `e2e/working-session.spec.ts` covers reloading, closing, going back and several tabs in the middle of the work.
- `e2e/backup.spec.ts` covers backup, restore and every kind of file that must be refused.

A change to `src/storage` or `src/store` needs a test that fails without it.

### Keyboard tests

`e2e/keyboard.spec.ts` uses the application without a pointer: the Tab key to reach a control, Enter or Space to use it, the arrow keys inside menus, tabs and lists, and Escape to leave. Its `tabTo` helper presses Tab until a control has the focus, so a control that the Tab key cannot reach fails the test.

A new control, dialog or menu gets a line in this file.

### Tests of long texts and of features together

`e2e/layout-fit.spec.ts` opens every step at 1280 pixels, in every language, with names and labels as long as a user may make them. It fails when a control reaches past the edge of its panel, when a screen scrolls sideways, or when a name of ordinary length is cut. A new column or a new control in a panel gets checked there.

`e2e/dialogs-fit.spec.ts` opens every dialog at the same width, in every language. It fails when a text or a button reaches past the frame of its dialog, or when a dialog is taller than the window. A new dialog gets opened there.

`e2e/replies-combined.spec.ts` uses the reply of a guest together with the seating rules, the three filters of the guest list, Undo and Redo, the import, backup, restore and duplicate. `e2e/venue-edits.spec.ts` covers the edits of the venue that reach the guests or the view, and `e2e/project-frame.spec.ts` the project settings and the records the project list cannot read.

`src/locales/helpWords.test.ts` fails when the import accepts a column name or a word that the data format document does not list. The help needs no such test: it takes its lists from the import.

### Tests of exported files

`e2e/export.spec.ts` downloads each file and reads it back. `e2e/support/files.ts` extracts the text a PDF prints by applying the glyph table of its embedded font, so a test can ask whether an accented name is in the file. The downloaded files are also copied to `test-results/`, where they can be opened and looked at. `pdfTextRuns` in the same file also gives the page, the place and the size of each text. `e2e/layout-pdf.spec.ts` uses it to compare the place of every text of the layout PDF with the SVG file. `e2e/export-edge.spec.ts` covers the files at their edges: a deep venue, a venue without text, tables without a name, a plan where nobody comes and a download that fails. `e2e/print-cards.spec.ts` uses it for the seating chart and the table cards: that nothing is printed outside the page, that the text grows with the paper, and that each table card holds its name upright and upside down.

### Measuring a large plan

`just perf` opens a plan with 400 guests and 50 tables in a real browser and prints how many milliseconds the common interactions take. It is a measuring tool, not a test, and it is not part of `just check`: a time limit would fail on a slow machine for no fault of the code.

Run it before and after a change to a list, the canvas or the stores, and compare the numbers. An interaction should stay under 100 ms.

### Pictures of the help

The "Getting started" section of the Help page shows a picture of each step, in every language of the interface. `just screenshots` takes them from the sample project in a real browser and writes them to `src/assets/help`. The sample project holds invented names only.

Run it after a change that the pictures should show, look at the new images and commit them. It is not part of `just check`.

The same recipe takes `public/social-preview.png`, the picture that a chat or a social network shows next to a link to the application.

### What a search engine reads

`index.html` holds the title, the description, the author and the tags of a shared link. They are in English and name the public copy, `https://ailequal.github.io/seat-planner/`, as the canonical address, so a copy at another address points a search engine to it. Change these addresses when you publish a copy of your own.

A `robots.txt` file is not part of the build. A search engine reads it only at the root of a host, and GitHub Pages serves this project under a path.

### End-to-end tests run on localhost

The end-to-end container shares the network of the production container, so the tests reach the application on `http://localhost:8080`. Browsers treat `localhost` as a secure origin. The Web Locks API and persistent storage exist only on secure origins.

## Adding a dependency

```bash
just npm install <package>
just npm install --save-dev <package>
```

- Versions are pinned exactly in `package.json`, and `package-lock.json` is committed.
- `.npmrc` sets `min-release-age=5`. npm refuses a release that is younger than 5 days, which gives the community time to notice a compromised package.
- Check a package on the registry before you add it: its latest version, its last release date and its weekly downloads.
- Dependencies are updated by hand. `just outdated` lists what is behind. No bot opens pull requests.

## Adding an interface component

The components in `src/components/ui` come from [shadcn/ui](https://ui.shadcn.com/docs/installation/vite) and are part of the repository.

```bash
just npm exec -- shadcn add <component>
```

## Adding a text

1. Add the key to the English file in `src/locales/en`.
2. Add the same key to the file of every other language: `it`, `fr`, `de` and `es`. Translate the meaning, with the terms and the form of address in [translations](translations.md). A language with three plural forms needs `_one`, `_many` and `_other`.
3. Use it with `useTranslation`.

The type check knows the keys. The lint fails on text typed directly into a component. A unit test fails when a language lacks a key, has another placeholder, or has other plural forms than its grammar has.

A test in the end-to-end suite reads a text by its key with `text` from `e2e/support/texts.ts`, so a test that runs in every language types no translation.

## Adding a language

1. Add a folder to `src/locales` with the eight files, translated from the English ones.
2. Add the language to `LANGUAGES` and to `resources` in `src/i18n/index.ts`, and its name, in its own words, to `language` in the `common.json` of every language and to the expected names in `src/i18n/locales.test.ts`.
3. Add its column names and its words for yes, coming and not coming to `src/domain/guestImport.ts`, and to the table in [data format](data-format.md#guest-import). The help takes its lists from the code.
4. Add the language to `LANGUAGES` in `e2e/support/texts.ts`, and a first row and its words for yes, coming and not coming to `e2e/translations.spec.ts`. The tests of every language then run for it.
5. Add its terms to [translations](translations.md), run `just screenshots`, and add the four pictures to the Help page.
6. Check that every letter it needs is in Noto Sans, the font of the PDF files. `e2e/translations.spec.ts` fails for a letter that is not.

## Adding a route

Add a file to `src/routes`. Its name is the address, with `.` for `/` and `$` for a parameter, as [TanStack Router describes](https://tanstack.com/router/latest/docs/framework/react/routing/file-based-routing). The route tree in `src/routeTree.gen.ts` is regenerated by `just typecheck`, `just lint` and the build. Commit it with your change.

## Changing the project format

Follow [schema versions and migrations](data-format.md#schema-versions-and-migrations). Old projects must keep opening.

## Base images

The Dockerfile pins each base image by version and digest. `just outdated` reports a digest that changed in the registry.

To update one, replace its version and digest in the `ARG` line at the top of the `Dockerfile`, then run `just check` and `just smoke-all`.

## Platforms

| Platform      | On a development machine with Apple silicon | On GitHub                                 |
| ------------- | ------------------------------------------- | ----------------------------------------- |
| `linux/arm64` | Built and run natively by `just smoke`      | Natively on the `ubuntu-24.04-arm` runner |
| `linux/amd64` | Under emulation by `just smoke-all`         | Natively on the `ubuntu-24.04` runner     |

The build stage runs once, on the machine that builds, because its output is static files. The image of each platform only copies them into nginx.

## Branches and pull requests

`main` holds what is published. A ruleset on GitHub accepts changes to it only through a pull request whose checks are green, and it blocks force pushes and deletion.

1. Open an issue that says what is wrong or missing.
2. Create a branch named `<type>/<issue>-<short-description>`, for example `feat/12-place-cards`. The types are those of the commits.
3. Commit, run `just check` and push the branch. The push starts the checks on GitHub.
4. Open a pull request. Its title follows Conventional Commits, and its description names the issue.
5. Merge with a squash when both checks are green, and delete the branch.

## Checks and releases on GitHub

Two workflows live in `.github/workflows`.

| Workflow      | Runs on                            | Does                                                             |
| ------------- | ---------------------------------- | ---------------------------------------------------------------- |
| `ci.yml`      | A push to any branch except `main` | `just check` on an x64 runner and on an arm64 runner             |
| `release.yml` | A push to `main`, which is a merge | The same checks, then GitHub Pages, then the tag and the release |

- The workflows install `just` and call the recipes, so GitHub runs the same commands as a development machine.
- A failed check stops the release workflow. Nothing is deployed and no tag is created.
- The site job runs `just site` and uploads the `dist` folder. The Pages job deploys it to <https://ailequal.github.io/seat-planner/>.
- The release job runs `just release`. It does nothing unless `package.json` holds a version without a release.
- When an end-to-end test fails, its traces are kept for seven days as an artifact of the run.
- A workflow runs only when someone pushes. There is no schedule and no bot.
- A pull request from a fork gets no checks, because the checks start on a push to this repository. To accept one, push its commits to a branch here.
- A run of a commit that is no longer the newest on `main` publishes nothing, whether a later merge overtook it or it was started again by hand. The run of the newest commit publishes, and it creates the tag of a version that an earlier commit set.
- The release job looks at the version in `package.json` only. When a release job fails and a later merge sets the next version, the earlier version stays without a tag: start the failed job again before that merge.

Every action is pinned to a full commit hash, with its version in a comment next to it. To update one, read its release notes, look up the hash of the new tag with `gh api repos/<owner>/<action>/commits/<tag> --jq .sha` and change the hash and the comment in both workflows.

## Commits

Commits follow [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/):

```text
<type>(<scope>): <description>
```

The types are `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `build`, `ci` and `perf`. The description is lowercase and imperative, with no period. A commit that belongs to an issue names it in a `Refs:` trailer.

## Releasing

A release is a version in `package.json` with an entry in `CHANGELOG.md`, a Git tag and a GitHub release.

1. On a branch, set the version in `package.json` and `package-lock.json`: `just npm version <version> --no-git-tag-version`.
2. Move the entries under `## [Unreleased]` in `CHANGELOG.md` to a new `## [<version>] - <date>` section, and update the links at the bottom.
3. Run `just check` and `just smoke-all`. The lint fails when the changelog has no section for the version, or when `package.json` and `package-lock.json` disagree about it.
4. Open a pull request titled `chore: release <version>` and merge it when its checks are green.

The merge starts the release workflow. After the checks and the deployment, it runs `just release`, which reads the version from `package.json`, takes the notes from its changelog entry and creates the tag `v<version>` and the GitHub release.

`just release` also works on a development machine with the [GitHub CLI](https://cli.github.com/), on a clean and pushed `main`. It does nothing when the release exists.

The changelog follows [Keep a Changelog](https://keepachangelog.com/en/2.0.0/). Write each entry for a user of the application, one change per line.
