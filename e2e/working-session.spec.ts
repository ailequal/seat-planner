/**
 * Reloading, closing, going back and working in several tabs, in the middle
 * of the work. Whatever the user does to the page, what was typed and what
 * was changed must still be there afterwards.
 *
 * These tests are a gate, like the ones in `data-safety.spec.ts`: none of
 * them may be skipped.
 */
import { readFile } from "node:fs/promises";

import { expect, type Page, test } from "@playwright/test";

import {
  asReturningUser,
  choose,
  chooseCardAction,
  createProject,
  expectSaved,
  openProjectList,
  openProjectName,
  projectCard,
  projectIdFromAddress,
  readStoredProject,
  renameOpenProject,
} from "./support/app.ts";

// A region that measures in meters, so the table presets are metric.
test.use({ locale: "en-GB" });

test.beforeEach(async ({ context }) => {
  await asReturningUser(context);
});

interface StoredGuest {
  id: string;
  firstName: string;
  lastName: string;
  notes?: string;
}

/** Adds one guest with the form above the guest list. */
async function addGuest(page: Page, first: string, last: string) {
  await page.getByLabel("First name", { exact: true }).fill(first);
  await page.getByLabel("Last name", { exact: true }).fill(last);
  await page.getByRole("button", { name: "Add guest" }).click();
  await expect(
    page.getByLabel(`Notes about ${`${first} ${last}`.trim()}`),
  ).toBeVisible();
}

/** The stored guests, once the top bar says that everything is saved. */
async function storedGuests(page: Page): Promise<StoredGuest[]> {
  await expectSaved(page);
  const project = await readStoredProject(page, projectIdFromAddress(page));
  return (project?.guests ?? []) as StoredGuest[];
}

/** What the journal holds for a project, or `null`. */
function journalOf(page: Page, projectId: string): Promise<string | null> {
  return page.evaluate(
    (id) => localStorage.getItem(`seat-planner:journal:${id}`),
    projectId,
  );
}

async function openVenue(page: Page): Promise<void> {
  await page.getByRole("link", { name: "2. Venue" }).click();
  await expect(
    page.getByTestId("venue-canvas").locator("canvas").first(),
  ).toBeVisible();
}

async function addRoundTable(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Add table" }).click();
  await page
    .getByRole("menuitem", { name: /^Round, 150 cm, 8 seats$/ })
    .click();
  await expect(page.getByRole("menu")).toBeHidden();
}

test.describe("text typed in a field and not confirmed yet", () => {
  test("a note about a guest survives a reload", async ({ page }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");
    await addGuest(page, "Ada", "Sample");
    await expectSaved(page);

    // Typed, and the field still has the focus: no Enter, no click elsewhere.
    await page.getByLabel("Notes about Ada Sample").fill("allergic to nuts");
    await page.reload();

    await expect(page.getByLabel("Notes about Ada Sample")).toHaveValue(
      "allergic to nuts",
    );
    expect(await storedGuests(page)).toMatchObject([
      { firstName: "Ada", notes: "allergic to nuts" },
    ]);
  });

  test("the name of a guest survives closing the tab", async ({
    page,
    context,
  }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");
    await addGuest(page, "Ada", "Sample");
    await expectSaved(page);
    const address = page.url();

    await page.getByLabel("Last name of Ada Sample").fill("Example");
    await page.close({ runBeforeUnload: true });

    const newTab = await context.newPage();
    await newTab.goto(address);
    await expect(newTab.getByLabel("Last name of Ada Example")).toHaveValue(
      "Example",
    );
    expect(await storedGuests(newTab)).toMatchObject([
      { firstName: "Ada", lastName: "Example" },
    ]);
  });

  test("a note survives the back button of the browser", async ({ page }) => {
    await openProjectList(page);
    const projectId = await createProject(page, "Garden party");
    await addGuest(page, "Ada", "Sample");
    await expectSaved(page);

    await page.getByLabel("Notes about Ada Sample").fill("high chair");
    await page.goBack();

    await expect(projectCard(page, "Garden party")).toBeVisible();
    expect(await readStoredProject(page, projectId)).toMatchObject({
      guests: [{ firstName: "Ada", notes: "high chair" }],
    });
    await page.goForward();
    await expect(page.getByLabel("Notes about Ada Sample")).toHaveValue(
      "high chair",
    );
  });

  test("a meal survives a change of step made with the address", async ({
    page,
  }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");
    await addGuest(page, "Ada", "Sample");
    await expectSaved(page);

    await page.getByLabel("Meal of Ada Sample").fill("Vegetarian");
    await page.goto(page.url().replace(/\/guests$/, "/export"));

    await expect(
      page.getByRole("heading", { level: 1, name: "Export" }),
    ).toBeVisible();
    await expectSaved(page);
    expect(
      await readStoredProject(page, projectIdFromAddress(page)),
    ).toMatchObject({ guests: [{ firstName: "Ada", meal: "Vegetarian" }] });
  });

  test("the name of a group survives a reload", async ({ page }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");
    await page.getByRole("button", { name: "Groups", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Groups" });
    await dialog.getByLabel("New group").fill("Family");
    await dialog.getByRole("button", { name: "Add group" }).click();
    await expect(dialog.getByLabel("Name of the group Family")).toBeVisible();
    await expectSaved(page);

    await dialog.getByLabel("Name of the group Family").fill("Relatives");
    await page.reload();

    await expectSaved(page);
    expect(
      await readStoredProject(page, projectIdFromAddress(page)),
    ).toMatchObject({ groups: [{ name: "Relatives" }] });
  });

  test("the label of a table survives a reload", async ({ page }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");
    await openVenue(page);
    await addRoundTable(page);
    await expectSaved(page);

    await page
      .getByTestId("properties-panel")
      .getByLabel("Label")
      .fill("Family table");
    await page.reload();

    await expectSaved(page);
    expect(
      await readStoredProject(page, projectIdFromAddress(page)),
    ).toMatchObject({ tables: [{ label: "Family table" }] });
  });

  test("a note is kept when the tab is hidden, without the field being left", async ({
    page,
  }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");
    await addGuest(page, "Ada", "Sample");
    await expectSaved(page);

    await page.getByLabel("Notes about Ada Sample").fill("allergic to nuts");
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        get: () => "hidden",
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });

    expect(await storedGuests(page)).toMatchObject([
      { firstName: "Ada", notes: "allergic to nuts" },
    ]);
    await expect(page.getByLabel("Notes about Ada Sample")).toBeFocused();
  });

  test("a note is kept when the browser puts the page away", async ({
    page,
  }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");
    await addGuest(page, "Ada", "Sample");
    await expectSaved(page);

    await page.getByLabel("Notes about Ada Sample").fill("high chair");
    await page.evaluate(() => {
      window.dispatchEvent(new PageTransitionEvent("pagehide"));
    });

    expect(await storedGuests(page)).toMatchObject([
      { firstName: "Ada", notes: "high chair" },
    ]);
  });

  test("a name that cannot be kept changes nothing", async ({ page }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");
    await addGuest(page, "Ada", "");
    await expectSaved(page);

    // A guest without any name is not a guest. Leaving the field would
    // bring the name back, and so does a reload.
    await page.getByLabel("First name of Ada").fill("");
    await page.reload();

    await expect(page.getByLabel("First name of Ada")).toHaveValue("Ada");
    expect(await storedGuests(page)).toMatchObject([{ firstName: "Ada" }]);
  });

  test("text that was given up with Escape stays given up", async ({
    page,
  }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");
    await addGuest(page, "Ada", "Sample");
    await expectSaved(page);

    const notes = page.getByLabel("Notes about Ada Sample");
    await notes.fill("not meant to stay");
    await notes.press("Escape");
    await page.reload();

    await expect(page.getByLabel("Notes about Ada Sample")).toHaveValue("");
    expect((await storedGuests(page))[0]?.notes).toBeUndefined();
  });

  test("counts as unsaved work: the browser asks before a reload when it saves nowhere", async ({
    page,
  }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");
    await addGuest(page, "Ada", "Sample");
    await expectSaved(page);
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

    await page.getByLabel("Notes about Ada Sample").fill("only typed");
    const asked = new Promise<string>((resolve) => {
      page.once("dialog", (dialog) => {
        resolve(dialog.type());
        void dialog.dismiss();
      });
    });
    void page.reload().catch(() => undefined);

    expect(await asked).toBe("beforeunload");
    // The user stayed, and the note is part of the project on screen.
    await expect(page.getByLabel("Notes about Ada Sample")).toHaveValue(
      "only typed",
    );
    await expect(page.getByTestId("save-error-notice")).toBeVisible();
  });
});

test.describe("a reload in the middle of the work", () => {
  test("keeps fifteen guests added one after the other", async ({ page }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");

    for (let index = 1; index <= 15; index += 1) {
      await page
        .getByLabel("First name", { exact: true })
        .fill(`Guest ${index}`);
      await page.getByLabel("Last name", { exact: true }).fill("Sample");
      await page.getByRole("button", { name: "Add guest" }).click();
    }
    // No waiting for "Saved": the reload interrupts whatever is pending.
    await page.reload();

    await expect(page.getByTestId("guest-row")).toHaveCount(15);
    const guests = await storedGuests(page);
    expect(guests.map((guest) => guest.firstName).sort()).toEqual(
      Array.from({ length: 15 }, (_, index) => `Guest ${index + 1}`).sort(),
    );
  });

  test("keeps the edit when a second reload cuts the first one short", async ({
    page,
  }) => {
    await openProjectList(page);
    const projectId = await createProject(page, "Garden party");

    await renameOpenProject(page, "Reloaded twice");
    // The second reload comes as soon as the first page has its document:
    // the application has just started, and has not finished bringing the
    // edit back from the journal. Any earlier, and the browser has no page
    // to reload yet and refuses.
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.reload();

    await expect(openProjectName(page)).toHaveText("Reloaded twice");
    await expectSaved(page);
    expect(await readStoredProject(page, projectId)).toMatchObject({
      name: "Reloaded twice",
    });
    expect(await journalOf(page, projectId)).toBeNull();
  });

  test("keeps a table that was added right before", async ({ page }) => {
    await openProjectList(page);
    const projectId = await createProject(page, "Garden party");
    await openVenue(page);

    await addRoundTable(page);
    await page.reload();

    await expect(
      page.getByTestId("venue-canvas").locator("canvas").first(),
    ).toBeVisible();
    await expectSaved(page);
    expect(await readStoredProject(page, projectId)).toMatchObject({
      tables: [{ capacity: 8 }],
    });
  });

  test("keeps a guest who was seated right before", async ({ page }) => {
    await openProjectList(page);
    const projectId = await createProject(page, "Garden party");
    await addGuest(page, "Ada", "Sample");
    await openVenue(page);
    await addRoundTable(page);
    await expectSaved(page);
    const stored = await readStoredProject(page, projectId);
    const [table] = (stored?.tables ?? []) as { id: string }[];
    await page.getByRole("link", { name: "3. Seating" }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Seating" }),
    ).toBeVisible();

    await choose(
      page.getByLabel("Table of Ada Sample", { exact: true }),
      table?.id ?? "",
    );
    await page.reload();

    await expect(
      page.getByRole("heading", { level: 1, name: "Seating" }),
    ).toBeVisible();
    await expectSaved(page);
    expect(await readStoredProject(page, projectId)).toMatchObject({
      assignments: [{ tableId: table?.id }],
    });
  });

  test("keeps both projects when the address switches between them right after an edit", async ({
    page,
  }) => {
    await openProjectList(page);
    const firstId = await createProject(page, "First");
    const firstAddress = page.url();
    await expectSaved(page);
    await openProjectList(page);
    const secondId = await createProject(page, "Second");
    const secondAddress = page.url();

    await renameOpenProject(page, "Second, changed");
    await page.goto(firstAddress);
    await expect(openProjectName(page)).toHaveText("First");
    await renameOpenProject(page, "First, changed");
    await page.goto(secondAddress);

    await expect(openProjectName(page)).toHaveText("Second, changed");
    await page.goto(firstAddress);
    await expect(openProjectName(page)).toHaveText("First, changed");
    await expectSaved(page);
    expect(await readStoredProject(page, firstId)).toMatchObject({
      name: "First, changed",
    });
    expect(await readStoredProject(page, secondId)).toMatchObject({
      name: "Second, changed",
    });
  });

  test("keeps the edit through the back and forward buttons of the browser", async ({
    page,
  }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");

    await renameOpenProject(page, "Garden wedding");
    await page.goBack();
    await expect(projectCard(page, "Garden wedding")).toBeVisible();
    await page.goForward();

    await expect(openProjectName(page)).toHaveText("Garden wedding");
    await expectSaved(page);
  });
});

test.describe("several tabs", () => {
  test("a tab that only looks at a project shows what the editing tab saves", async ({
    page,
    context,
  }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");
    await addGuest(page, "Anna", "Ferri");
    await expectSaved(page);
    const looking = await context.newPage();
    await looking.goto(page.url());
    await expect(looking.getByTestId("read-only-notice")).toBeVisible();
    await expect(looking.getByLabel("Notes about Anna Ferri")).toBeVisible();

    await addGuest(page, "Marco", "Conti");
    await renameOpenProject(page, "Garden wedding");
    await expectSaved(page);

    // No reload and no click: the second tab follows the first.
    await expect(openProjectName(looking)).toHaveText("Garden wedding");
    await expect(looking.getByLabel("Notes about Marco Conti")).toBeVisible();
    // It still only looks, and still takes over when the first one closes.
    await expect(looking.getByTestId("read-only-notice")).toBeVisible();
    await page.close({ runBeforeUnload: true });
    await expect(looking.getByTestId("read-only-notice")).toBeHidden();
    await expect(openProjectName(looking)).toHaveText("Garden wedding");
  });

  test("an edit made right before the editing tab closes is in the tab that takes over", async ({
    page,
    context,
  }) => {
    await openProjectList(page);
    const projectId = await createProject(page, "Garden party");
    await expectSaved(page);
    const waiting = await context.newPage();
    await waiting.goto(page.url());
    await expect(waiting.getByTestId("read-only-notice")).toBeVisible();

    await renameOpenProject(page, "Typed just before closing");
    await page.close({ runBeforeUnload: true });

    await expect(waiting.getByTestId("read-only-notice")).toBeHidden();
    await expect(openProjectName(waiting)).toHaveText(
      "Typed just before closing",
    );
    await expectSaved(waiting);
    expect(await readStoredProject(waiting, projectId)).toMatchObject({
      name: "Typed just before closing",
    });
  });

  test("reloading the editing tab hands the project to the waiting tab, with the last edit", async ({
    page,
    context,
  }) => {
    await openProjectList(page);
    const projectId = await createProject(page, "Garden party");
    await expectSaved(page);
    const waiting = await context.newPage();
    await waiting.goto(page.url());
    await expect(waiting.getByTestId("read-only-notice")).toBeVisible();

    await renameOpenProject(page, "Changed, then reloaded");
    await page.reload();

    // The waiting tab is the editor now, and the reloaded one waits.
    await expect(waiting.getByTestId("read-only-notice")).toBeHidden();
    await expect(openProjectName(waiting)).toHaveText("Changed, then reloaded");
    await expect(page.getByTestId("read-only-notice")).toBeVisible();
    await expect(openProjectName(page)).toHaveText("Changed, then reloaded");

    await renameOpenProject(waiting, "Changed again in the other tab");
    await waiting.close({ runBeforeUnload: true });

    await expect(page.getByTestId("read-only-notice")).toBeHidden();
    await expect(openProjectName(page)).toHaveText(
      "Changed again in the other tab",
    );
    await expectSaved(page);
    expect(await readStoredProject(page, projectId)).toMatchObject({
      name: "Changed again in the other tab",
    });
  });

  test("the project list shows at once what another tab did", async ({
    page,
    context,
  }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");
    await expectSaved(page);
    await openProjectList(page);
    await expect(projectCard(page, "Garden party")).toBeVisible();

    const otherTab = await context.newPage();
    await openProjectList(otherTab);
    await chooseCardAction(otherTab, "Garden party", "Rename");
    await otherTab.getByLabel("Project name").fill("Renamed in the other tab");
    await otherTab.getByRole("button", { name: "Save" }).click();
    await expect(
      projectCard(otherTab, "Renamed in the other tab"),
    ).toBeVisible();

    // Nothing is done to the first tab: it hears of the change.
    await expect(projectCard(page, "Renamed in the other tab")).toBeVisible();

    await otherTab.getByRole("link", { name: "Open" }).click();
    await renameOpenProject(otherTab, "Edited in the other tab");
    await otherTab.getByRole("link", { name: "Seat planner" }).click();
    await expect(
      projectCard(otherTab, "Edited in the other tab"),
    ).toBeVisible();

    await expect(projectCard(page, "Edited in the other tab")).toBeVisible();
  });

  /** What tells a tab without a channel that it is looked at again. */
  const signals: { name: string; send: () => void }[] = [
    {
      name: "its tab is shown again",
      send: () => {
        document.dispatchEvent(new Event("visibilitychange"));
      },
    },
    {
      name: "its window gets the focus back",
      send: () => {
        window.dispatchEvent(new Event("focus"));
      },
    },
    {
      name: "the browser brings the page back as it kept it",
      send: () => {
        window.dispatchEvent(
          new PageTransitionEvent("pageshow", { persisted: true }),
        );
      },
    },
  ];

  for (const { name, send } of signals) {
    test(`without a channel between tabs, the project list shows what another tab did when ${name}`, async ({
      page,
      context,
    }) => {
      await context.addInitScript(() => {
        Reflect.deleteProperty(window, "BroadcastChannel");
      });
      await openProjectList(page);
      await createProject(page, "Garden party");
      await expectSaved(page);
      await openProjectList(page);
      await expect(projectCard(page, "Garden party")).toBeVisible();
      expect(await page.evaluate(() => typeof BroadcastChannel)).toBe(
        "undefined",
      );

      const otherTab = await context.newPage();
      await openProjectList(otherTab);
      await chooseCardAction(otherTab, "Garden party", "Delete");
      await otherTab.getByRole("button", { name: "Delete project" }).click();
      await expect(otherTab.getByTestId("project-card")).toHaveCount(0);
      await otherTab
        .getByRole("button", { name: "New project" })
        .first()
        .click();
      await otherTab.getByLabel("Project name").fill("Made in the other tab");
      await otherTab.getByRole("button", { name: "Create" }).click();
      await expectSaved(otherTab);
      // Nothing told the first tab, so it still shows what it read.
      await expect(projectCard(page, "Garden party")).toBeVisible();

      await page.evaluate(send);

      await expect(projectCard(page, "Made in the other tab")).toBeVisible();
      await expect(projectCard(page, "Garden party")).toBeHidden();
    });
  }

  test("a dialog over the project list keeps what was typed while the list reads itself again", async ({
    page,
    context,
  }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");
    await expectSaved(page);
    await openProjectList(page);
    await page.getByRole("button", { name: "New project" }).first().click();
    await page.getByLabel("Project name").fill("Half typed");

    const otherTab = await context.newPage();
    await openProjectList(otherTab);
    await chooseCardAction(otherTab, "Garden party", "Rename");
    await otherTab.getByLabel("Project name").fill("Renamed elsewhere");
    await otherTab.getByRole("button", { name: "Save" }).click();
    await expect(projectCard(otherTab, "Renamed elsewhere")).toBeVisible();

    await expect(projectCard(page, "Renamed elsewhere")).toBeAttached();
    await expect(page.getByLabel("Project name")).toHaveValue("Half typed");
    await expect(page.getByLabel("Project name")).toBeFocused();
  });

  test("a page with an open project that the browser brings back as it kept it is loaded again", async ({
    page,
  }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");
    await renameOpenProject(page, "Garden wedding");
    await expectSaved(page);
    await page.evaluate(() => {
      (window as { keptFromBefore?: boolean }).keptFromBefore = true;
    });

    await page.evaluate(() => {
      window.dispatchEvent(
        new PageTransitionEvent("pageshow", { persisted: true }),
      );
    });

    await expect
      .poll(() =>
        page
          .evaluate(
            () => (window as { keptFromBefore?: boolean }).keptFromBefore,
          )
          .catch(() => true),
      )
      .toBeUndefined();
    await expect(openProjectName(page)).toHaveText("Garden wedding");
    await expectSaved(page);
  });

  test("a backup and a restore in one tab leave the project that another tab is editing alone", async ({
    page,
    context,
  }) => {
    await openProjectList(page);
    const projectId = await createProject(page, "Garden party");
    await renameOpenProject(page, "Latest name");
    await expectSaved(page);

    const listTab = await context.newPage();
    await openProjectList(listTab);
    const pending = listTab.waitForEvent("download");
    await chooseCardAction(listTab, "Latest name", "Back up");
    const file = await pending;
    const text = await readFile(await file.path(), "utf8");
    expect(
      (JSON.parse(text) as { projects: { name: string }[] }).projects.map(
        (project) => project.name,
      ),
    ).toEqual(["Latest name"]);
    await listTab.getByTestId("restore-file-input").setInputFiles({
      name: file.suggestedFilename(),
      mimeType: "application/json",
      buffer: Buffer.from(text, "utf8"),
    });
    await expect(listTab.getByText("1 project restored")).toBeVisible();
    await expect(listTab.getByTestId("project-card")).toHaveCount(2);

    // The editing tab goes on as if nothing had happened.
    await expect(page.getByTestId("read-only-notice")).toBeHidden();
    await renameOpenProject(page, "Changed after the restore");
    await expectSaved(page);
    expect(await readStoredProject(page, projectId)).toMatchObject({
      name: "Changed after the restore",
    });
    await listTab.reload();
    await expect(
      projectCard(listTab, "Changed after the restore"),
    ).toBeVisible();
    await expect(projectCard(listTab, "Latest name (2)")).toBeVisible();
  });
});
