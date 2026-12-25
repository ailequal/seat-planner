/**
 * Backup and restore: how projects leave the browser and come back.
 */
import { readFile } from "node:fs/promises";

import { expect, type Page, test } from "@playwright/test";

import {
  asReturningUser,
  chooseCardAction,
  createProject,
  expectSaved,
  openProjectList,
  openProjectName,
  projectCard,
  readStoredProject,
} from "./support/app.ts";

test.beforeEach(async ({ context }) => {
  await asReturningUser(context);
});

/** Triggers a download and returns its file name and text. */
async function download(
  page: Page,
  trigger: () => Promise<void>,
): Promise<{ fileName: string; text: string }> {
  const pending = page.waitForEvent("download");
  await trigger();
  const file = await pending;
  return {
    fileName: file.suggestedFilename(),
    text: await readFile(await file.path(), "utf8"),
  };
}

/** Gives the restore control a file, as choosing it in the dialog would. */
async function restore(
  page: Page,
  fileName: string,
  text: string,
): Promise<void> {
  await page.getByTestId("restore-file-input").setInputFiles({
    name: fileName,
    mimeType: "application/json",
    buffer: Buffer.from(text, "utf8"),
  });
}

/**
 * Removes everything this site stored in the browser, as "Clear site data"
 * does, then opens the project list again.
 *
 * The deletion runs from the health page. It has the same origin as the
 * application but no open database connection, which would block it.
 */
async function clearBrowserStorage(page: Page): Promise<void> {
  await page.goto("/healthz");
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        localStorage.clear();
        const request = indexedDB.deleteDatabase("seat-planner");
        request.onsuccess = () => resolve();
        request.onerror = () =>
          reject(new Error("The database was not deleted."));
        request.onblocked = () => reject(new Error("The database is in use."));
      }),
  );
  await page.goto("/");
}

/** A valid project with many guests and tables, as a backup file holds it. */
function largeProject(guestCount: number, tableCount: number) {
  const guests = Array.from({ length: guestCount }, (_, index) => ({
    id: `guest-${index}`,
    firstName: `Guest ${index + 1}`,
    lastName: index % 2 === 0 ? "D'Example" : "Müller-Sample",
  }));
  const tables = Array.from({ length: tableCount }, (_, index) => ({
    id: `table-${index}`,
    label: `Table ${index + 1}`,
    capacity: 8,
    x: (index % 10) * 250,
    y: Math.floor(index / 10) * 250,
    rotation: 0,
    shape: "round",
    diameter: 150,
  }));
  return {
    id: "large-project",
    schemaVersion: 1,
    revision: 3,
    name: "Large wedding",
    units: "metric",
    createdAt: "2026-12-24T09:00:00.000Z",
    updatedAt: "2026-12-24T10:00:00.000Z",
    guests,
    areas: [],
    tables,
    fixtures: [],
    assignments: guests.map((guest, index) => ({
      guestId: guest.id,
      tableId: `table-${index % tableCount}`,
      seatIndex: Math.floor(index / tableCount),
    })),
  };
}

function backupFile(projects: unknown[]): string {
  return JSON.stringify({
    format: "seat-planner-backup",
    formatVersion: 1,
    appVersion: "0.1.0",
    exportedAt: "2026-12-24T10:00:00.000Z",
    projects,
  });
}

test.describe("one project", () => {
  test("backed up, deleted and restored shows the same content", async ({
    page,
  }) => {
    await openProjectList(page);
    const projectId = await createProject(page, "Città Alta & Friends");
    await page.getByRole("button", { name: /^Project settings/ }).click();
    const settings = page.getByRole("dialog", { name: "Project settings" });
    await settings.getByLabel("Date of the event").fill("2027-06-12");
    await settings.getByRole("button", { name: "Save" }).click();
    await expectSaved(page);
    const original = await readStoredProject(page, projectId);
    await openProjectList(page);

    const backup = await download(page, () =>
      chooseCardAction(page, "Città Alta & Friends", "Back up"),
    );
    expect(backup.fileName).toBe("citta-alta-friends.seatplan.json");
    await expect(projectCard(page, "Città Alta & Friends")).toContainText(
      "Last backup",
    );

    await chooseCardAction(page, "Città Alta & Friends", "Delete");
    await page.getByRole("button", { name: "Delete project" }).click();
    await expect(page.getByText("No projects yet")).toBeVisible();

    await restore(page, backup.fileName, backup.text);

    await expect(page.getByText("1 project restored")).toBeVisible();
    await projectCard(page, "Città Alta & Friends")
      .getByRole("link", { name: "Open" })
      .click();
    await expect(openProjectName(page)).toHaveText("Città Alta & Friends");
    const restoredId = /#\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
    const restored = await readStoredProject(page, restoredId);
    expect(restored).toMatchObject({
      name: original?.name,
      units: original?.units,
      eventDate: "2027-06-12",
      guests: original?.guests,
      tables: original?.tables,
      assignments: original?.assignments,
    });
    // A restored project is a new one. It never reuses the old id.
    expect(restoredId).not.toBe(projectId);
  });

  test("the backup file is readable and records its origin", async ({
    page,
  }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");
    await expectSaved(page);
    await openProjectList(page);

    const backup = await download(page, () =>
      chooseCardAction(page, "Garden party", "Back up"),
    );

    const content = JSON.parse(backup.text) as Record<string, unknown>;
    expect(content).toMatchObject({
      format: "seat-planner-backup",
      formatVersion: 1,
    });
    expect(content.appVersion).toMatch(/^\d+\.\d+\.\d+/);
    expect(content.projects).toHaveLength(1);
  });
});

test.describe("all projects", () => {
  test("survive a cleared browser storage and a restore", async ({ page }) => {
    await openProjectList(page);
    for (const name of ["Garden party", "City hall", "Beach"]) {
      await createProject(page, name);
      await expectSaved(page);
      await openProjectList(page);
    }

    const backup = await download(page, () =>
      page.getByRole("button", { name: "Back up all projects" }).click(),
    );
    expect(backup.fileName).toMatch(
      /^seat-planner-backup-\d{4}-\d{2}-\d{2}\.json$/,
    );
    await expect(
      page.getByText("Backup downloaded with 3 projects."),
    ).toBeVisible();

    await clearBrowserStorage(page);
    await expect(page.getByText("No projects yet")).toBeVisible();

    await restore(page, backup.fileName, backup.text);

    await expect(page.getByText("3 projects restored")).toBeVisible();
    for (const name of ["Garden party", "City hall", "Beach"]) {
      await expect(projectCard(page, name)).toBeVisible();
    }
  });

  test("a plan with groups, details and rules comes back as it was", async ({
    page,
  }) => {
    await openProjectList(page);
    await page.getByRole("button", { name: "Open a sample project" }).click();
    await expect(openProjectName(page)).toHaveText("Sample wedding");
    await expectSaved(page);
    const before = await readStoredProject(
      page,
      /#\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "",
    );
    expect(before?.groups).toHaveLength(3);
    expect(before?.rules).toHaveLength(2);
    await openProjectList(page);
    const backup = await download(page, () =>
      page.getByRole("button", { name: "Back up all projects" }).click(),
    );

    await clearBrowserStorage(page);
    await restore(page, backup.fileName, backup.text);
    await expect(page.getByText("1 project restored")).toBeVisible();
    await projectCard(page, "Sample wedding")
      .getByRole("link", { name: "Open" })
      .click();
    await expect(openProjectName(page)).toHaveText("Sample wedding");
    await expectSaved(page);

    const after = await readStoredProject(
      page,
      /#\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "",
    );
    // The groups, the details of the guests, the seating and the rules are
    // the same, down to their ids.
    for (const part of [
      "guests",
      "groups",
      "tables",
      "assignments",
      "rules",
    ] as const) {
      expect(after?.[part]).toEqual(before?.[part]);
    }

    // The plan still shows its broken rule and its groups.
    await page.getByRole("link", { name: "3. Seating" }).click();
    await expect(page.getByTestId("broken-rules")).toHaveText(
      "1 seating rule is broken",
    );
  });

  test("the button is disabled when there is nothing to back up", async ({
    page,
  }) => {
    await openProjectList(page);

    await expect(
      page.getByRole("button", { name: "Back up all projects" }),
    ).toBeDisabled();
  });
});

test.describe("restoring", () => {
  test("never replaces an existing project", async ({ page }) => {
    await openProjectList(page);
    const projectId = await createProject(page, "Garden party");
    await expectSaved(page);
    await openProjectList(page);
    const backup = await download(page, () =>
      chooseCardAction(page, "Garden party", "Back up"),
    );
    await chooseCardAction(page, "Garden party", "Rename");
    await page.getByLabel("Project name").fill("Changed after the backup");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(projectCard(page, "Changed after the backup")).toBeVisible();

    await restore(page, backup.fileName, backup.text);

    await expect(page.getByText("1 project restored")).toBeVisible();
    await expect(page.getByTestId("project-card")).toHaveCount(2);
    await expect(projectCard(page, "Changed after the backup")).toBeVisible();
    await expect(projectCard(page, "Garden party")).toBeVisible();
    expect(await readStoredProject(page, projectId)).toMatchObject({
      name: "Changed after the backup",
    });
  });

  test("numbers the name of a project that is restored twice", async ({
    page,
  }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");
    await expectSaved(page);
    await openProjectList(page);
    const backup = await download(page, () =>
      chooseCardAction(page, "Garden party", "Back up"),
    );

    await restore(page, backup.fileName, backup.text);
    await expect(page.getByTestId("project-card")).toHaveCount(2);
    await restore(page, backup.fileName, backup.text);

    await expect(page.getByTestId("project-card")).toHaveCount(3);
    await expect(
      page.getByText("Garden party (2)", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("Garden party (3)", { exact: true }),
    ).toBeVisible();
  });

  test("a project with 400 guests and 50 tables is restored, saved and reopened", async ({
    page,
  }) => {
    await openProjectList(page);

    await restore(
      page,
      "large.seatplan.json",
      backupFile([largeProject(400, 50)]),
    );

    const card = projectCard(page, "Large wedding");
    await expect(card).toContainText("400 guests");
    await expect(card).toContainText("50 tables");

    await card.getByRole("link", { name: "Open" }).click();
    await expect(openProjectName(page)).toHaveText("Large wedding");
    const projectId = /#\/projects\/([^/]+)/.exec(page.url())?.[1] ?? "";
    await page.getByRole("button", { name: /^Project settings/ }).click();
    const settings = page.getByRole("dialog", { name: "Project settings" });
    await settings.getByLabel("Project name").fill("Large wedding, edited");
    await settings.getByRole("button", { name: "Save" }).click();
    await expectSaved(page);
    await page.reload();

    await expect(openProjectName(page)).toHaveText("Large wedding, edited");
    const stored = await readStoredProject(page, projectId);
    expect(stored?.guests).toHaveLength(400);
    expect(stored?.tables).toHaveLength(50);
    expect(stored?.assignments).toHaveLength(400);
    // With every guest seated, the first three steps show as complete.
    for (const step of ["1. Guests", "2. Venue", "3. Seating"]) {
      await expect(page.getByRole("link", { name: step })).toHaveAttribute(
        "data-complete",
        "true",
      );
    }
  });
});

test.describe("a file with one stored record, as the application downloads it", () => {
  test("is restored as a project next to the others", async ({ page }) => {
    await openProjectList(page);
    const projectId = await createProject(page, "Garden party");
    await expectSaved(page);
    const record = await readStoredProject(page, projectId);
    await openProjectList(page);

    await restore(
      page,
      `seat-planner-record-${projectId}.json`,
      `${JSON.stringify(record, null, 2)}\n`,
    );

    await expect(page.getByText("1 project restored")).toBeVisible();
    await expect(page.getByTestId("project-card")).toHaveCount(2);
    await expect(
      page.getByText("Garden party (2)", { exact: true }),
    ).toBeVisible();
    expect(await readStoredProject(page, projectId)).toEqual(record);
  });

  test("of an older format is restored with its guests and its seating", async ({
    page,
  }) => {
    await openProjectList(page);

    await restore(
      page,
      "seat-planner-record-large-project.json",
      JSON.stringify(largeProject(12, 3)),
    );

    await expect(page.getByText("1 project restored")).toBeVisible();
    await projectCard(page, "Large wedding")
      .getByRole("link", { name: "Open" })
      .click();
    await expect(openProjectName(page)).toHaveText("Large wedding");
    await expect(page.getByTestId("guest-row")).toHaveCount(12);
  });
});

test.describe("work that storage refused and the journal kept", () => {
  test("is in the project list and in a backup, and is stored after a reload", async ({
    page,
  }) => {
    await openProjectList(page);
    const projectId = await createProject(page, "Garden party");
    await expectSaved(page);
    await page.evaluate(() => {
      IDBObjectStore.prototype.put = function refuse() {
        throw new DOMException(
          "The quota has been exceeded.",
          "QuotaExceededError",
        );
      };
    });
    await page.getByRole("button", { name: /^Project settings/ }).click();
    const dialog = page.getByRole("dialog", { name: "Project settings" });
    await dialog.getByLabel("Project name").fill("Kept by the journal");
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(page.getByTestId("save-error-notice")).toBeVisible();

    await page.getByRole("link", { name: "Seat planner" }).click();

    // The list shows the work, not the older copy that storage holds.
    await expect(projectCard(page, "Kept by the journal")).toBeVisible();
    const backup = await download(page, () =>
      chooseCardAction(page, "Kept by the journal", "Back up"),
    );
    expect(
      (JSON.parse(backup.text) as { projects: { name: string }[] }).projects,
    ).toMatchObject([{ name: "Kept by the journal" }]);
    expect(await readStoredProject(page, projectId)).toMatchObject({
      name: "Garden party",
    });

    // The reload gives the page a working IndexedDB again.
    await page.reload();

    await expect(projectCard(page, "Kept by the journal")).toBeVisible();
    await expect
      .poll(async () => (await readStoredProject(page, projectId))?.name)
      .toBe("Kept by the journal");
  });
});

test.describe("files that are refused", () => {
  const cases: { label: string; text: string; message: RegExp }[] = [
    {
      label: "a file that is not JSON",
      text: "first name;last name\nAnna;Example",
      message: /This file cannot be read as a backup/,
    },
    {
      label: "a JSON file of another kind",
      text: JSON.stringify({ name: "package", version: "1.0.0" }),
      message: /This file is not a Seat planner backup/,
    },
    {
      label: "a backup that was cut short",
      text: backupFile([largeProject(5, 2)]).slice(0, 200),
      message: /it is damaged or incomplete/,
    },
    {
      label: "a backup with no project",
      text: backupFile([]),
      message: /This backup contains no project/,
    },
    {
      label: "a backup from a newer version",
      text: backupFile([{ ...largeProject(5, 2), schemaVersion: 99 }]),
      message: /made by a newer version of Seat planner/,
    },
    {
      label: "a backup with a damaged project",
      text: backupFile([
        largeProject(5, 2),
        { ...largeProject(5, 2), guests: "everyone" },
      ]),
      message: /Project 2 in this backup is damaged/,
    },
    {
      label: "a file with one stored record that is damaged",
      text: JSON.stringify({ ...largeProject(5, 2), guests: "everyone" }),
      message: /Project 1 in this backup is damaged/,
    },
    {
      label: "a file with one stored record from a newer version",
      text: JSON.stringify({ ...largeProject(5, 2), schemaVersion: 99 }),
      message: /made by a newer version of Seat planner/,
    },
  ];

  for (const { label, text, message } of cases) {
    test(`${label} shows a message and changes nothing`, async ({ page }) => {
      await openProjectList(page);
      const projectId = await createProject(page, "Garden party");
      await expectSaved(page);
      const before = await readStoredProject(page, projectId);
      await openProjectList(page);

      await restore(page, "broken.json", text);

      const dialog = page.getByRole("alertdialog", {
        name: "The backup could not be restored",
      });
      await expect(dialog).toContainText(message);
      await expect(dialog).toContainText("Nothing was changed.");
      await dialog.getByRole("button", { name: "Close" }).click();
      await expect(page.getByTestId("project-card")).toHaveCount(1);
      expect(await readStoredProject(page, projectId)).toEqual(before);
    });
  }
});
