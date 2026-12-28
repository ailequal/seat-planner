/**
 * Closing the tab, reloading the page or quitting the browser must never
 * lose work. These tests are a gate: none of them may be skipped.
 */
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { networkInterfaces, tmpdir } from "node:os";
import path from "node:path";

import { chromium, expect, type Page, test } from "@playwright/test";

import {
  asReturningUser,
  createProject,
  expectSaved,
  openProjectList,
  openProjectName,
  projectCard,
  projectIdFromAddress,
  readStoredProject,
  renameOpenProject,
  writeStoredRecord,
} from "./support/app.ts";

test.beforeEach(async ({ context }) => {
  await asReturningUser(context);
});

test.describe("an edit survives", () => {
  test("a reload", async ({ page }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");
    await renameOpenProject(page, "Garden wedding");
    await expectSaved(page);

    await page.reload();

    await expect(openProjectName(page)).toHaveText("Garden wedding");
  });

  test("a reload that happens before the save delay has passed", async ({
    page,
  }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");

    await renameOpenProject(page, "Garden wedding");
    // No waiting for "Saved": the reload interrupts the pending save.
    await page.reload();

    await expect(openProjectName(page)).toHaveText("Garden wedding");
  });

  test("closing the tab within 300 ms and opening a new one", async ({
    page,
    context,
  }) => {
    await openProjectList(page);
    const projectId = await createProject(page, "Garden party");
    const address = page.url();

    await renameOpenProject(page, "Typed just before closing");
    await page.close({ runBeforeUnload: true });

    const newTab = await context.newPage();
    await newTab.goto(address);
    await expect(openProjectName(newTab)).toHaveText(
      "Typed just before closing",
    );
    await expectSaved(newTab);
    expect(await readStoredProject(newTab, projectId)).toMatchObject({
      name: "Typed just before closing",
    });
  });

  test("going back to the project list right after the edit", async ({
    page,
  }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");

    await renameOpenProject(page, "Garden wedding");
    await page.getByRole("link", { name: "Seat planner" }).click();

    await expect(projectCard(page, "Garden wedding")).toBeVisible();
  });

  test("closing the browser and starting it again with the same profile", async ({
    baseURL,
  }) => {
    const profile = await mkdtemp(path.join(tmpdir(), "seat-planner-profile-"));
    try {
      const firstRun = await chromium.launchPersistentContext(profile, {
        baseURL,
      });
      await asReturningUser(firstRun);
      const page = firstRun.pages()[0] ?? (await firstRun.newPage());
      await openProjectList(page);
      await createProject(page, "Garden party");
      const address = page.url();
      await renameOpenProject(page, "Still here after a restart");
      // Quit right away, without waiting for the save.
      await firstRun.close();

      const secondRun = await chromium.launchPersistentContext(profile, {
        baseURL,
      });
      const reopened = secondRun.pages()[0] ?? (await secondRun.newPage());
      await reopened.goto(address);

      await expect(openProjectName(reopened)).toHaveText(
        "Still here after a restart",
      );
      await secondRun.close();
    } finally {
      await rm(profile, { recursive: true, force: true });
    }
  });
});

test.describe("recovery on start", () => {
  test("work that reached only the journal is brought back", async ({
    page,
  }) => {
    await openProjectList(page);
    const projectId = await createProject(page, "Garden party");
    await expectSaved(page);
    const address = page.url();
    const stored = await readStoredProject(page, projectId);

    // Leave the project, then put a newer copy in the journal. This is the
    // state after a tab was killed between the journal write and the
    // IndexedDB write.
    await page.getByRole("link", { name: "Seat planner" }).click();
    await expect(projectCard(page, "Garden party")).toBeVisible();
    await page.evaluate(
      ([id, project]) => {
        localStorage.setItem(
          `seat-planner:journal:${id as string}`,
          JSON.stringify({
            ...(project as Record<string, unknown>),
            name: "Recovered from the journal",
            revision: 999,
          }),
        );
      },
      [projectId, stored] as const,
    );

    await page.goto(address);
    await page.reload();

    await expect(openProjectName(page)).toHaveText(
      "Recovered from the journal",
    );
    expect(await readStoredProject(page, projectId)).toMatchObject({
      name: "Recovered from the journal",
      revision: 999,
    });
    expect(
      await page.evaluate(
        (id) => localStorage.getItem(`seat-planner:journal:${id}`),
        projectId,
      ),
    ).toBeNull();
  });

  test("the project list shows recovered work too", async ({ page }) => {
    await openProjectList(page);
    const projectId = await createProject(page, "Garden party");
    await expectSaved(page);
    const stored = await readStoredProject(page, projectId);
    await page.getByRole("link", { name: "Seat planner" }).click();
    await expect(projectCard(page, "Garden party")).toBeVisible();
    await page.evaluate(
      ([id, project]) => {
        localStorage.setItem(
          `seat-planner:journal:${id as string}`,
          JSON.stringify({
            ...(project as Record<string, unknown>),
            name: "Recovered in the list",
            revision: 999,
          }),
        );
      },
      [projectId, stored] as const,
    );

    await page.reload();

    await expect(projectCard(page, "Recovered in the list")).toBeVisible();
  });
});

test.describe("the session continues", () => {
  test("reopening the address returns to the same project and step", async ({
    page,
    context,
  }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");
    await page.getByRole("link", { name: "3. Seating" }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Seating" }),
    ).toBeVisible();
    const address = page.url();
    await page.close();

    const newTab = await context.newPage();
    await newTab.goto(address);

    await expect(
      newTab.getByRole("heading", { level: 1, name: "Seating" }),
    ).toBeVisible();
    await expect(openProjectName(newTab)).toHaveText("Garden party");
  });

  test("the project list offers to continue the last project", async ({
    page,
  }) => {
    await openProjectList(page);
    const projectId = await createProject(page, "Garden party");
    await openProjectList(page);

    await page.getByRole("link", { name: 'Continue "Garden party"' }).click();

    await expect(openProjectName(page)).toHaveText("Garden party");
    expect(projectIdFromAddress(page)).toBe(projectId);
  });

  test("continuing returns to the step that was open, also after a restart of the page", async ({
    page,
  }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");
    await page.getByRole("link", { name: "3. Seating" }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Seating" }),
    ).toBeVisible();

    await openProjectList(page);
    await page.reload();
    await page.getByRole("link", { name: 'Continue "Garden party"' }).click();

    await expect(
      page.getByRole("heading", { level: 1, name: "Seating" }),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/seating$/);
  });
});

test.describe("undo and redo", () => {
  test("an undone edit is saved as the current state", async ({ page }) => {
    await openProjectList(page);
    const projectId = await createProject(page, "Garden party");
    await renameOpenProject(page, "Garden wedding");
    await expectSaved(page);

    await page.getByRole("button", { name: "Undo" }).click();
    await expect(openProjectName(page)).toHaveText("Garden party");
    await expectSaved(page);
    await page.reload();

    await expect(openProjectName(page)).toHaveText("Garden party");
    // Rename was revision 1. The undo is revision 2, never a step back.
    expect(await readStoredProject(page, projectId)).toMatchObject({
      name: "Garden party",
      revision: 2,
    });
  });

  test("redo brings the edit back", async ({ page }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");
    await renameOpenProject(page, "Garden wedding");
    await page.getByRole("button", { name: "Undo" }).click();

    await page.getByRole("button", { name: "Redo" }).click();

    await expect(openProjectName(page)).toHaveText("Garden wedding");
    await expect(page.getByRole("button", { name: "Redo" })).toBeDisabled();
  });
});

test.describe("one editing tab per project", () => {
  test("a second tab on the same project is read-only", async ({
    page,
    context,
  }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");
    await expectSaved(page);

    const secondTab = await context.newPage();
    await secondTab.goto(page.url());

    await expect(secondTab.getByTestId("read-only-notice")).toBeVisible();
    await expect(secondTab.getByTestId("save-state")).toHaveAttribute(
      "data-state",
      "readOnly",
    );
    await expect(
      secondTab.getByRole("button", { name: /^Project settings/ }),
    ).toBeDisabled();
    await expect(page.getByTestId("read-only-notice")).toBeHidden();
  });

  test("the second tab becomes editable when the first is closed", async ({
    page,
    context,
  }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");
    await renameOpenProject(page, "Renamed in the first tab");
    await expectSaved(page);
    const secondTab = await context.newPage();
    await secondTab.goto(page.url());
    await expect(secondTab.getByTestId("read-only-notice")).toBeVisible();

    await page.close();

    await expect(secondTab.getByTestId("read-only-notice")).toBeHidden();
    await expect(openProjectName(secondTab)).toHaveText(
      "Renamed in the first tab",
    );
    await renameOpenProject(secondTab, "Renamed in the second tab");
    await expectSaved(secondTab);
  });

  test("the project list refuses to change a project that is open in another tab", async ({
    page,
    context,
  }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");
    await expectSaved(page);

    const listTab = await context.newPage();
    await openProjectList(listTab);
    await listTab
      .getByRole("button", { name: 'Actions for "Garden party"' })
      .click();
    await listTab.getByRole("menuitem", { name: "Delete" }).click();
    await listTab.getByRole("button", { name: "Delete project" }).click();

    await expect(
      listTab.getByText("This project is open in another tab."),
    ).toBeVisible();
    await expect(projectCard(listTab, "Garden party")).toBeVisible();
    await expect(openProjectName(page)).toHaveText("Garden party");
  });
});

test.describe("when the browser refuses to save", () => {
  test("a banner says so, offers a backup, and saving resumes later", async ({
    page,
  }) => {
    await openProjectList(page);
    const projectId = await createProject(page, "Garden party");
    await expectSaved(page);

    // Make every IndexedDB write fail, as a full disk would.
    await page.evaluate(() => {
      const original = IDBObjectStore.prototype.put;
      Object.assign(window, { restoreIndexedDbPut: original });
      IDBObjectStore.prototype.put = function refuse() {
        throw new DOMException(
          "The quota has been exceeded.",
          "QuotaExceededError",
        );
      };
    });
    await renameOpenProject(page, "Not saved yet");

    await expect(page.getByTestId("save-state")).toHaveAttribute(
      "data-state",
      "error",
    );
    await expect(page.getByTestId("save-error-notice")).toBeVisible();
    // The change is still on screen.
    await expect(openProjectName(page)).toHaveText("Not saved yet");

    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download a backup" }).click();
    expect((await download).suggestedFilename()).toBe(
      "not-saved-yet.seatplan.json",
    );

    // The disk has room again. The retry saves without any action.
    await page.evaluate(() => {
      IDBObjectStore.prototype.put = (
        window as unknown as { restoreIndexedDbPut: IDBObjectStore["put"] }
      ).restoreIndexedDbPut;
    });
    await expect(page.getByTestId("save-state")).toHaveAttribute(
      "data-state",
      "saved",
      { timeout: 15_000 },
    );
    await expect(page.getByTestId("save-error-notice")).toBeHidden();
    expect(await readStoredProject(page, projectId)).toMatchObject({
      name: "Not saved yet",
    });
  });

  test("unsaved work survives a reload while saving is refused", async ({
    page,
  }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");
    await expectSaved(page);
    await page.evaluate(() => {
      IDBObjectStore.prototype.put = function refuse() {
        throw new DOMException(
          "The quota has been exceeded.",
          "QuotaExceededError",
        );
      };
    });
    await renameOpenProject(page, "Kept by the journal");
    await expect(page.getByTestId("save-state")).toHaveAttribute(
      "data-state",
      "error",
    );

    // The reload gives the page a working IndexedDB again.
    await page.reload();

    await expect(openProjectName(page)).toHaveText("Kept by the journal");
    await expectSaved(page);
  });
});

test.describe("stored data that cannot be opened", () => {
  test("is listed, can be downloaded, and is never modified", async ({
    page,
  }) => {
    await openProjectList(page);
    const projectId = await createProject(page, "Garden party");
    await expectSaved(page);
    const stored = await readStoredProject(page, projectId);
    await page.getByRole("link", { name: "Seat planner" }).click();
    await expect(projectCard(page, "Garden party")).toBeVisible();
    const damaged = { ...stored, tables: "this is not a list of tables" };
    await writeStoredRecord(page, projectId, damaged);

    await page.reload();

    const card = page.getByTestId("unreadable-card");
    await expect(card).toBeVisible();
    const download = page.waitForEvent("download");
    await card
      .getByRole("button", { name: "Download the stored data" })
      .click();
    expect((await download).suggestedFilename()).toBe(
      `seat-planner-record-${projectId}.json`,
    );
    expect(await readStoredProject(page, projectId)).toEqual(damaged);
  });

  test("is deleted only when the user asks for it and confirms", async ({
    page,
  }) => {
    await openProjectList(page);
    const projectId = await createProject(page, "Garden party");
    await expectSaved(page);
    const stored = await readStoredProject(page, projectId);
    await page.getByRole("link", { name: "Seat planner" }).click();
    await expect(projectCard(page, "Garden party")).toBeVisible();
    const damaged = { ...stored, guests: "not a list" };
    await writeStoredRecord(page, projectId, damaged);
    await page.reload();
    const card = page.getByTestId("unreadable-card");
    await expect(card).toBeVisible();

    // Asking and then cancelling leaves the record as it is.
    await card.getByRole("button", { name: "Delete" }).click();
    const confirmation = page.getByRole("alertdialog");
    await confirmation.getByRole("button", { name: "Cancel" }).click();
    await expect(card).toBeVisible();
    expect(await readStoredProject(page, projectId)).toEqual(damaged);

    await card.getByRole("button", { name: "Delete" }).click();
    await confirmation.getByRole("button", { name: /^Delete/ }).click();

    await expect(card).toBeHidden();
    expect(await readStoredProject(page, projectId)).toBeUndefined();
  });

  test("opening it shows a recovery screen instead of an empty project", async ({
    page,
  }) => {
    await openProjectList(page);
    const projectId = await createProject(page, "Garden party");
    await expectSaved(page);
    const address = page.url();
    const stored = await readStoredProject(page, projectId);
    await page.getByRole("link", { name: "Seat planner" }).click();
    await expect(projectCard(page, "Garden party")).toBeVisible();
    const damaged = { ...stored, guests: 42 };
    await writeStoredRecord(page, projectId, damaged);

    await page.goto(address);
    await page.reload();

    await expect(
      page.getByRole("heading", { name: "This project cannot be opened" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Download the stored data" }),
    ).toBeVisible();
    expect(await readStoredProject(page, projectId)).toEqual(damaged);
  });

  test("a project from a newer version asks to update", async ({ page }) => {
    await openProjectList(page);
    const projectId = await createProject(page, "Garden party");
    await expectSaved(page);
    const address = page.url();
    const stored = await readStoredProject(page, projectId);
    await page.getByRole("link", { name: "Seat planner" }).click();
    await expect(projectCard(page, "Garden party")).toBeVisible();
    const newer = { ...stored, schemaVersion: 99 };
    await writeStoredRecord(page, projectId, newer);

    await page.goto(address);
    await page.reload();

    await expect(
      page.getByText("saved by a newer version of Seat planner"),
    ).toBeVisible();
    expect(await readStoredProject(page, projectId)).toEqual(newer);
  });

  test("a project with unsaved work from a newer version says so in the list", async ({
    page,
  }) => {
    await openProjectList(page);
    const projectId = await createProject(page, "Garden party");
    await expectSaved(page);
    const stored = await readStoredProject(page, projectId);
    await page.getByRole("link", { name: "Seat planner" }).click();
    await createProject(page, "Second plan");
    await expectSaved(page);
    await page.getByRole("link", { name: "Seat planner" }).click();
    await expect(projectCard(page, "Garden party")).toBeVisible();
    // A tab with a newer version wrote to the journal and was closed
    // before it saved.
    const unsaved = JSON.stringify({
      ...stored,
      schemaVersion: 99,
      revision: Number(stored?.revision) + 1,
      name: "Garden wedding",
    });
    await page.evaluate(([key, value]) => localStorage.setItem(key, value), [
      `seat-planner:journal:${projectId}`,
      unsaved,
    ] as const);

    await page.reload();

    // The stored copy can be read, but the project is not shown as one
    // that opens.
    const card = page.getByTestId("unreadable-card");
    await expect(card).toContainText("newer version of Seat planner");
    await expect(projectCard(page, "Garden party")).toHaveCount(0);
    await expect(projectCard(page, "Second plan")).toBeVisible();

    // A backup of all projects says that one is not in the file.
    await page.getByRole("button", { name: "Back up all projects" }).click();
    await expect(
      page.getByText("1 project that cannot be read is not in the file."),
    ).toBeVisible();

    // Nothing was touched: the stored copy and the unsaved work are as
    // they were.
    expect(await readStoredProject(page, projectId)).toEqual(stored);
    expect(
      await page.evaluate(
        (key) => localStorage.getItem(key),
        `seat-planner:journal:${projectId}`,
      ),
    ).toBe(unsaved);
  });

  test("an address of a project that does not exist says so", async ({
    page,
  }) => {
    await page.goto("/#/projects/does-not-exist/guests");

    await expect(
      page.getByRole("heading", { name: "This project does not exist" }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Back to projects" }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Projects" }),
    ).toBeVisible();
  });
});

test.describe("a project saved before groups, details and rules", () => {
  /** A project as version 0.6.0 stored it: format version 1. */
  const OLD_PROJECT = {
    id: "old-project",
    schemaVersion: 1,
    revision: 7,
    name: "Old wedding",
    units: "metric",
    createdAt: "2026-11-01T09:00:00.000Z",
    updatedAt: "2026-11-02T10:00:00.000Z",
    guests: [
      { id: "g1", firstName: "Ada", lastName: "Sample" },
      { id: "g2", firstName: "Bruno", lastName: "Example" },
    ],
    areas: [],
    tables: [
      {
        id: "t1",
        label: "Table 1",
        capacity: 8,
        x: 0,
        y: 0,
        rotation: 0,
        shape: "round",
        diameter: 150,
      },
    ],
    fixtures: [],
    assignments: [{ guestId: "g1", tableId: "t1", seatIndex: 2 }],
  };

  test.beforeEach(async ({ page }) => {
    // A first project makes the browser storage exist.
    await openProjectList(page);
    await createProject(page, "Garden party");
    await expectSaved(page);
    await page.getByRole("link", { name: "Seat planner" }).click();
    await writeStoredRecord(page, OLD_PROJECT.id, OLD_PROJECT);
    await page.reload();
  });

  test("is listed and opens with its guests and its seating", async ({
    page,
  }) => {
    await expect(projectCard(page, "Old wedding")).toContainText("2 guests");

    await page.goto(`/#/projects/${OLD_PROJECT.id}/guests`);

    await expect(page.getByTestId("guest-row")).toHaveCount(2);
    await expect(page.getByTestId("guest-place").first()).toHaveText(
      "Table 1, seat 3",
    );
    await expect(
      page.getByRole("button", { name: "Seating rules (0)" }),
    ).toBeEnabled();
  });

  test("is saved in the new format with everything it had", async ({
    page,
  }) => {
    await page.goto(`/#/projects/${OLD_PROJECT.id}/guests`);
    await expect(page.getByTestId("guest-row")).toHaveCount(2);
    await expectSaved(page);

    const stored = await readStoredProject(page, OLD_PROJECT.id);

    expect(stored).toMatchObject({
      schemaVersion: 3,
      name: "Old wedding",
      guests: OLD_PROJECT.guests,
      tables: OLD_PROJECT.tables,
      assignments: OLD_PROJECT.assignments,
      groups: [],
      rules: [],
      createdAt: OLD_PROJECT.createdAt,
    });
    expect(Number(stored?.revision)).toBeGreaterThanOrEqual(
      OLD_PROJECT.revision,
    );
  });

  test("takes a group, a meal and a rule like a new project", async ({
    page,
  }) => {
    await page.goto(`/#/projects/${OLD_PROJECT.id}/guests`);
    await page.getByRole("button", { name: "Groups", exact: true }).click();
    const groups = page.getByRole("dialog", { name: "Groups" });
    await groups.getByLabel("New group").fill("Family");
    await groups.getByRole("button", { name: "Add group" }).click();
    await groups.getByRole("button", { name: "Done" }).click();
    await page
      .getByLabel("Group of Ada Sample", { exact: true })
      .selectOption({ label: "Family" });
    const meal = page.getByLabel("Meal of Ada Sample");
    await meal.fill("Vegetarian");
    await meal.press("Enter");
    await page.getByRole("checkbox", { name: "Select Ada Sample" }).click();
    await page.getByRole("checkbox", { name: "Select Bruno Example" }).click();
    await page.getByRole("button", { name: "Keep together" }).click();
    await expectSaved(page);

    await page.reload();

    await expect(page.getByLabel("Meal of Ada Sample")).toHaveValue(
      "Vegetarian",
    );
    const stored = await readStoredProject(page, OLD_PROJECT.id);
    expect(stored?.groups).toMatchObject([{ name: "Family" }]);
    expect(stored?.rules).toMatchObject([
      { kind: "together", guestIds: ["g1", "g2"] },
    ]);
    expect(stored?.assignments).toEqual(OLD_PROJECT.assignments);
  });
});

test.describe("an unsaved copy that cannot be read", () => {
  /** Leaves a journal copy of the project that breaks the format. */
  async function leaveDamagedCopy(page: Page, projectId: string) {
    const stored = await readStoredProject(page, projectId);
    const text = JSON.stringify({
      ...stored,
      revision: Number(stored?.revision) + 5,
      name: "Edited later",
      guests: "everyone",
    });
    await page.evaluate(
      ([key, value]) => localStorage.setItem(key ?? "", value ?? ""),
      [`seat-planner:journal:${projectId}`, text],
    );
    return { stored, text };
  }

  test("is set aside, not deleted: the project opens as it was last saved and offers the copy", async ({
    page,
  }) => {
    await openProjectList(page);
    const projectId = await createProject(page, "Garden party");
    await expectSaved(page);
    const address = page.url();
    await page.getByRole("link", { name: "Seat planner" }).click();
    await expect(projectCard(page, "Garden party")).toBeVisible();
    const { stored, text } = await leaveDamagedCopy(page, projectId);

    await page.goto(address);
    await page.reload();

    const notice = page.getByTestId("unreadable-copy-notice");
    await expect(notice).toContainText(
      "An unsaved copy of this project could not be read",
    );
    await expect(openProjectName(page)).toHaveText("Garden party");
    expect(await readStoredProject(page, projectId)).toEqual(stored);

    const download = page.waitForEvent("download");
    await notice.getByRole("button", { name: "Download the copy" }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe(
      `seat-planner-unsaved-copy-${projectId}.json`,
    );
    expect(await readFile(await file.path(), "utf8")).toBe(text);

    // An edit and a reload do not touch the copy.
    await renameOpenProject(page, "Garden wedding");
    await expectSaved(page);
    await page.reload();
    await expect(notice).toBeVisible();
    await expect(openProjectName(page)).toHaveText("Garden wedding");

    await notice.getByRole("button", { name: "Delete the copy" }).click();
    await expect(notice).toBeHidden();
    await page.reload();
    await expect(openProjectName(page)).toHaveText("Garden wedding");
    await expect(notice).toBeHidden();
  });

  test("with a text that is cut short is set aside too, and an edit does not write over it", async ({
    page,
  }) => {
    await openProjectList(page);
    const projectId = await createProject(page, "Garden party");
    await expectSaved(page);
    const address = page.url();
    await page.getByRole("link", { name: "Seat planner" }).click();
    await expect(projectCard(page, "Garden party")).toBeVisible();
    // What is left of a copy that the browser stored only in part.
    const text = `{"id":"${projectId}","name":"Edited la`;
    await page.evaluate(
      ([key, value]) => localStorage.setItem(key ?? "", value ?? ""),
      [`seat-planner:journal:${projectId}`, text],
    );

    await page.goto(address);
    await page.reload();

    const notice = page.getByTestId("unreadable-copy-notice");
    await expect(notice).toBeVisible();
    await expect(openProjectName(page)).toHaveText("Garden party");

    await renameOpenProject(page, "Garden wedding");
    await expectSaved(page);

    const download = page.waitForEvent("download");
    await notice.getByRole("button", { name: "Download the copy" }).click();
    expect(await readFile(await (await download).path(), "utf8")).toBe(text);
  });
});

test.describe("at an address that is not secure", () => {
  /**
   * The application at the address of its container on the network. A
   * browser treats only HTTPS and the own computer as secure, and offers
   * neither Web Locks nor `crypto.randomUUID` anywhere else.
   */
  function plainAddress(): string {
    const address = Object.values(networkInterfaces())
      .flat()
      .find((each) => each?.family === "IPv4" && !each.internal)?.address;
    if (!address) {
      throw new Error("This computer has no address besides localhost.");
    }
    return `http://${address}:8080`;
  }

  test("a project is created, saved and reopened", async ({ page }) => {
    await page.goto(`${plainAddress()}/`);
    expect(await page.evaluate(() => window.isSecureContext)).toBe(false);

    await createProject(page, "Garden party");
    await renameOpenProject(page, "Garden wedding");
    await expectSaved(page);
    await page.reload();

    await expect(openProjectName(page)).toHaveText("Garden wedding");
  });

  test("a notice says that the browser does not keep two tabs apart", async ({
    page,
  }) => {
    await page.goto(`${plainAddress()}/`);
    await createProject(page, "Garden party");

    const notice = page.getByTestId("one-tab-notice");
    await expect(notice).toContainText("Edit this project in one tab only");
    await notice.getByRole("button", { name: "Understood" }).click();
    await expect(notice).toBeHidden();

    // It is said again the next time the project is opened.
    await page.reload();
    await expect(notice).toBeVisible();
  });

  test("the notice is not shown where the browser keeps tabs apart", async ({
    page,
  }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");
    await expectSaved(page);

    await expect(page.getByTestId("one-tab-notice")).toBeHidden();
  });
});

test.describe("when the browser takes the work nowhere", () => {
  /** Makes IndexedDB and the journal refuse every write, as a full disk does. */
  async function refuseEveryWrite(page: Page): Promise<void> {
    await page.evaluate(() => {
      const refuse = () => {
        throw new DOMException(
          "The quota has been exceeded.",
          "QuotaExceededError",
        );
      };
      IDBObjectStore.prototype.put = refuse;
      Storage.prototype.setItem = refuse;
    });
  }

  test("leaving the project downloads it as a backup file that restores the work", async ({
    page,
  }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");
    await expectSaved(page);
    await refuseEveryWrite(page);
    await renameOpenProject(page, "Only in memory");
    await expect(page.getByTestId("save-error-notice")).toBeVisible();

    const download = page.waitForEvent("download");
    await page.getByRole("link", { name: "Seat planner" }).click();
    const file = await download;

    expect(file.suggestedFilename()).toBe("only-in-memory.seatplan.json");
    await expect(
      page.getByText("The browser did not save the latest changes"),
    ).toBeVisible();
    const backup = JSON.parse(await readFile(await file.path(), "utf8")) as {
      projects: { name: string }[];
    };
    expect(backup.projects.map((project) => project.name)).toEqual([
      "Only in memory",
    ]);
    // Storage still has the last saved state, and nothing newer.
    await expect(projectCard(page, "Garden party")).toBeVisible();
  });

  test("the browser asks before the tab is closed or reloaded", async ({
    page,
  }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");
    await expectSaved(page);
    await refuseEveryWrite(page);
    await renameOpenProject(page, "Only in memory");
    await expect(page.getByTestId("save-error-notice")).toBeVisible();

    const asked = new Promise<string>((resolve) => {
      page.once("dialog", (dialog) => {
        resolve(dialog.type());
        void dialog.dismiss();
      });
    });
    void page.reload().catch(() => undefined);

    expect(await asked).toBe("beforeunload");
    // The user stayed, and the work is still on screen.
    await expect(openProjectName(page)).toHaveText("Only in memory");
  });

  test("the browser does not ask when the work is saved", async ({ page }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");
    await renameOpenProject(page, "Garden wedding");
    await expectSaved(page);
    let asked = false;
    page.on("dialog", (dialog) => {
      asked = true;
      void dialog.accept();
    });

    await page.reload();

    await expect(openProjectName(page)).toHaveText("Garden wedding");
    expect(asked).toBe(false);
  });
});
