/**
 * The application without a pointer.
 *
 * Every test here uses the keyboard only: Tab to reach a control, Enter or
 * Space to use it, the arrow keys inside menus, tabs and lists, and Escape
 * to leave. A control that the Tab key cannot reach fails the test, because
 * `tabTo` presses Tab until the control has the focus and gives up after a
 * fixed number of presses.
 */
import { expect, type Locator, type Page, test } from "@playwright/test";

import {
  asReturningUser,
  createProject,
  expectSaved,
  openProjectList,
  projectCard,
  projectIdFromAddress,
  readStoredProject,
} from "./support/app.ts";
import { downloadFrom } from "./support/files.ts";

/** Presses Tab until the control has the focus, as a person without a pointer does. */
async function tabTo(page: Page, target: Locator, limit = 120): Promise<void> {
  for (let presses = 0; presses < limit; presses += 1) {
    const focused = await target
      .evaluate((element) => element === document.activeElement)
      .catch(() => false);
    if (focused) {
      return;
    }
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}

/** Tabs to a control and presses Enter on it. */
async function use(page: Page, target: Locator): Promise<void> {
  await tabTo(page, target);
  await page.keyboard.press("Enter");
}

async function stored(page: Page) {
  await expectSaved(page);
  return (await readStoredProject(page, projectIdFromAddress(page))) as {
    guests: { firstName: string; lastName: string }[];
    areas: { kind: string; x: number; y: number }[];
    tables: { label: string; x: number; y: number; rotation: number }[];
    assignments: unknown[];
  };
}

/** Projects created by the tests are metric, so sizes are round numbers. */
test.use({ locale: "en-GB" });

test.beforeEach(async ({ context }) => {
  await asReturningUser(context);
});

test("a plan is made from the first guest to the exported file without the pointer", async ({
  page,
}) => {
  await openProjectList(page);

  // A project.
  await use(page, page.getByRole("button", { name: "New project" }));
  await expect(page.getByLabel("Project name")).toBeFocused();
  await page.keyboard.type("Keyboard wedding");
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("heading", { level: 1, name: "Guests" }),
  ).toBeVisible();

  // Two guests. After each one the form is ready for the next.
  await tabTo(page, page.getByLabel("First name", { exact: true }));
  for (const [first, last] of [
    ["Ada", "Sample"],
    ["Bruno", "Example"],
  ]) {
    await page.keyboard.type(first ?? "");
    await page.keyboard.press("Tab");
    await page.keyboard.type(last ?? "");
    await page.keyboard.press("Enter");
    await expect(page.getByLabel("First name", { exact: true })).toBeFocused();
  }
  expect((await stored(page)).guests).toHaveLength(2);

  // An area and a table, from the menus of the toolbar.
  await use(page, page.getByRole("link", { name: "2. Venue" }));
  await use(page, page.getByRole("button", { name: "Add area" }));
  await expect(page.getByRole("menuitem").first()).toBeFocused();
  await page.keyboard.press("Enter");
  await use(page, page.getByRole("button", { name: "Add table" }));
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  expect((await stored(page)).tables).toMatchObject([
    { label: "Table 1", rotation: 0 },
  ]);

  // The table is selected in the list, renamed in the panel, then turned
  // and moved with the shortcuts.
  await use(
    page,
    page
      .getByTestId("items-list")
      .getByRole("button", { name: "Select Table 1" }),
  );
  const label = page.getByTestId("properties-panel").getByLabel("Label");
  await tabTo(page, label);
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("Family");
  await page.keyboard.press("Enter");
  const before = (await stored(page)).tables[0];
  expect(before?.label).toBe("Family");

  await tabTo(
    page,
    page
      .getByTestId("items-list")
      .getByRole("button", { name: "Select Family" }),
  );
  await page.keyboard.press("r");
  await page.keyboard.press("ArrowRight");
  const after = (await stored(page)).tables[0];
  expect(after).toMatchObject({
    rotation: 15,
    x: (before?.x ?? 0) + 10,
    y: before?.y,
  });

  // Both guests get the table. The list shows the unseated guests only. A
  // guest stays in it while their row is in use, so the seat can be chosen
  // too, and leaves when the focus moves on.
  await use(page, page.getByRole("link", { name: "3. Seating" }));
  const unseated = page.getByRole("button", { name: /^Unseated/ });
  await use(page, unseated);
  await expect(unseated).toHaveAttribute("aria-pressed", "true");
  const tableOfAda = page.getByLabel("Table of Ada Sample", { exact: true });
  await tabTo(page, tableOfAda);
  await page.keyboard.press("ArrowDown");
  await expect(tableOfAda).toBeFocused();
  await expect(page.getByTestId("seating-guest")).toHaveCount(2);
  await page.keyboard.press("Tab");
  await expect(
    page.getByLabel("Seat of Ada Sample", { exact: true }),
  ).toBeFocused();
  await page.keyboard.press("ArrowDown");

  await tabTo(page, page.getByLabel("Table of Bruno Example", { exact: true }));
  await expect(page.getByTestId("seating-guest")).toHaveCount(1);
  await page.keyboard.press("ArrowDown");
  await expect(page.getByTestId("seating-status")).toContainText("2 seated");

  // The file.
  await use(page, page.getByRole("link", { name: "4. Export" }));
  await tabTo(
    page,
    page.getByRole("button", { name: "Download the seating (CSV)" }),
  );
  const file = await downloadFrom(page, () => page.keyboard.press("Enter"));
  expect(file.fileName).toBe("keyboard-wedding-seating.csv");
  expect(file.bytes.toString("utf8")).toContain(
    "Ada,Sample,,,,,,,Hall,Family,",
  );
});

test.describe("dialogs and menus", () => {
  test("a dialog takes the focus, keeps it, and gives it back when it closes", async ({
    page,
  }) => {
    await openProjectList(page);
    const opener = page.getByRole("button", { name: "New project" });
    await use(page, opener);
    const dialog = page.getByRole("dialog", { name: "New project" });
    await expect(dialog.getByLabel("Project name")).toBeFocused();

    // Tab goes round inside the dialog and never reaches the page behind.
    for (let presses = 0; presses < 12; presses += 1) {
      await page.keyboard.press("Tab");
      expect(
        await dialog.evaluate((element) =>
          element.contains(document.activeElement),
        ),
      ).toBe(true);
    }

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();
  });

  test("the menu of a project opens, moves with the arrows and closes with Escape", async ({
    page,
  }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");
    await page.goto("/#/");
    await expect(projectCard(page, "Garden party")).toBeVisible();
    const actions = page.getByRole("button", {
      name: 'Actions for "Garden party"',
    });

    await use(page, actions);
    await expect(page.getByRole("menuitem", { name: "Rename" })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(
      page.getByRole("menuitem", { name: "Duplicate" }),
    ).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toBeHidden();
    await expect(actions).toBeFocused();

    // Rename, all the way through. The dialog was opened from the menu, so
    // closing it returns to the button of the menu.
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    const rename = page.getByRole("dialog");
    await expect(rename.getByRole("textbox")).toBeFocused();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("Garden wedding");
    await page.keyboard.press("Enter");
    await expect(projectCard(page, "Garden wedding")).toBeVisible();
    await expect(
      page.getByRole("button", { name: 'Actions for "Garden wedding"' }),
    ).toBeFocused();
  });

  test("the language is changed from its menu", async ({ page }) => {
    await openProjectList(page);

    await use(page, page.getByRole("button", { name: "Language" }));
    await page.keyboard.press("ArrowDown");
    await expect(
      page.getByRole("menuitemradio", { name: "Italiano" }),
    ).toBeFocused();
    await page.keyboard.press("Enter");

    await expect(
      page.getByRole("heading", { level: 1, name: "Progetti" }),
    ).toBeVisible();
  });

  test("the import dialog switches tabs with the arrows and imports pasted names", async ({
    page,
  }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");

    await use(
      page,
      page.getByRole("button", { name: "Import guests" }).first(),
    );
    const dialog = page.getByRole("dialog");
    await tabTo(page, dialog.getByRole("tab", { name: "From a file" }));
    await page.keyboard.press("ArrowRight");
    await expect(
      dialog.getByRole("tab", { name: "Paste names" }),
    ).toHaveAttribute("aria-selected", "true");
    await tabTo(page, dialog.getByRole("textbox", { name: "Names" }));
    await page.keyboard.type("Ada Sample");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Bruno Example");
    await use(page, dialog.getByRole("button", { name: "Preview" }));
    await use(page, dialog.getByRole("button", { name: "Import 2 guests" }));

    await expect(dialog).toBeHidden();
    expect((await stored(page)).guests).toHaveLength(2);
  });

  test("the answers of the Help page open and close with Enter", async ({
    page,
  }) => {
    await page.goto("/#/help");
    const question = page.getByRole("button", {
      name: "Where is my data stored?",
    });

    await use(page, question);
    await expect(question).toHaveAttribute("aria-expanded", "true");
    await expect(
      page.getByRole("region", { name: "Where is my data stored?" }),
    ).toContainText("In this browser, on this device.");

    await page.keyboard.press("Enter");
    await expect(question).toHaveAttribute("aria-expanded", "false");
  });
});

test.describe("a dialog that closes", () => {
  test("does not take the focus back from a field the user has moved to", async ({
    page,
  }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");
    await use(
      page,
      page.getByRole("button", { name: "Import guests" }).first(),
    );
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();

    // The dialog closes and, in the same instant, the user is in a field.
    await page.keyboard.press("Escape");
    const firstName = page.getByLabel("First name", { exact: true });
    await firstName.focus();

    await expect(dialog).toBeHidden();
    // Long enough for the closed dialog to have handed the focus back.
    await page.waitForTimeout(600);
    await expect(firstName).toBeFocused();
  });
});

test.describe("confirmations", () => {
  test("after a confirmed deletion the focus is in the screen, not at the top of the page", async ({
    page,
  }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");
    for (const name of ["Ada", "Bruno"]) {
      await page.getByLabel("First name", { exact: true }).fill(name);
      await page.getByRole("button", { name: "Add guest" }).click();
    }

    await use(page, page.getByRole("button", { name: "Delete Ada" }));
    await expect(page.getByRole("alertdialog")).toBeVisible();
    await tabTo(
      page,
      page.getByRole("alertdialog").getByRole("button", { name: "Delete" }),
    );
    await page.keyboard.press("Enter");

    await expect(page.getByRole("alertdialog")).toBeHidden();
    await expect(page.getByTestId("guest-row")).toHaveCount(1);
    // The button that opened the dialog is gone with its row.
    await expect(page.locator("main")).toBeFocused();
    // The next Tab is in the screen, not in the top bar.
    await page.keyboard.press("Tab");
    expect(
      await page.evaluate(() =>
        document.querySelector("main")?.contains(document.activeElement),
      ),
    ).toBe(true);
  });

  test("a refused deletion returns to where the user was", async ({ page }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");
    await page.getByLabel("First name", { exact: true }).fill("Ada");
    await page.getByLabel("Last name", { exact: true }).fill("Sample");
    await page.getByRole("button", { name: "Add guest" }).click();
    const remove = page.getByRole("button", { name: "Delete Ada Sample" });

    await use(page, remove);
    const confirmation = page.getByRole("alertdialog");
    await expect(confirmation).toBeVisible();
    await page.keyboard.press("Escape");

    await expect(confirmation).toBeHidden();
    await expect(remove).toBeFocused();
    expect((await stored(page)).guests).toHaveLength(1);
  });
});

test.describe("the venue", () => {
  test.beforeEach(async ({ page }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");
    await page.getByRole("link", { name: "2. Venue" }).click();
    await page.getByRole("button", { name: "Add area" }).click();
    await page.getByRole("menuitem", { name: /^Indoor/ }).click();
    await page.getByRole("button", { name: "Add table" }).click();
    await page
      .getByRole("menuitem", { name: /^Round, 150 cm, 8 seats$/ })
      .click();
  });

  test("typing in a field never runs a shortcut", async ({ page }) => {
    const panel = page.getByTestId("properties-panel");
    await use(
      page,
      page
        .getByTestId("items-list")
        .getByRole("button", { name: "Select Table 1" }),
    );
    const before = (await stored(page)).tables[0];

    // "r" turns the selection and Backspace deletes it, but not from a field.
    await tabTo(page, panel.getByLabel("Label"));
    await page.keyboard.press("End");
    await page.keyboard.type(" rr");
    await page.keyboard.press("Backspace");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Enter");

    expect((await stored(page)).tables).toEqual([
      { ...before, label: "Table 1 r" },
    ]);
  });

  test("the arrows in a list of choices change the choice, not the position", async ({
    page,
  }) => {
    const panel = page.getByTestId("properties-panel");
    await use(
      page,
      page
        .getByTestId("items-list")
        .getByRole("button", { name: "Select Hall" }),
    );
    const before = (await stored(page)).areas[0];

    await tabTo(page, panel.getByLabel("Kind"));
    await page.keyboard.press("Enter");
    // The list opens on the current choice. The arrow moves to the next one.
    await expect(page.getByRole("option", { name: /^Indoor/ })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("option", { name: /^Outdoor/ })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("listbox")).toBeHidden();

    const after = (await stored(page)).areas[0];
    expect(before?.kind).toBe("indoor");
    expect(after?.kind).toBe("outdoor");
    expect({ x: after?.x, y: after?.y }).toEqual({
      x: before?.x,
      y: before?.y,
    });
  });

  test("the shortcuts help opens with the question mark and closes with Escape", async ({
    page,
  }) => {
    // The menu that added the table has closed.
    await expect(page.getByRole("menu")).toBeHidden();
    await page.keyboard.press("?");
    const help = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    await expect(help).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(help).toBeHidden();
  });

  test("the selected items are deleted with the Delete key", async ({
    page,
  }) => {
    await use(
      page,
      page
        .getByTestId("items-list")
        .getByRole("button", { name: "Select Table 1" }),
    );

    await page.keyboard.press("Delete");

    expect((await stored(page)).tables).toEqual([]);
  });
});

test.describe("seating", () => {
  test.beforeEach(async ({ page }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");
    for (const [first, last] of [
      ["Ada", "Sample"],
      ["Bruno", "Example"],
      ["Carla", "Test"],
    ]) {
      await page.getByLabel("First name", { exact: true }).fill(first ?? "");
      await page.getByLabel("Last name", { exact: true }).fill(last ?? "");
      await page.getByRole("button", { name: "Add guest" }).click();
    }
    await page.getByRole("link", { name: "2. Venue" }).click();
    await page.getByRole("button", { name: "Add table" }).click();
    await page
      .getByRole("menuitem", { name: /^Round, 150 cm, 8 seats$/ })
      .click();
    await page.getByRole("link", { name: "3. Seating" }).click();
    await expect(page.getByTestId("seating-guest")).toHaveCount(3);
  });

  test("a guest gets a table and a seat from the two lists", async ({
    page,
  }) => {
    await tabTo(page, page.getByLabel("Table of Ada Sample", { exact: true }));
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Tab");
    await expect(
      page.getByLabel("Seat of Ada Sample", { exact: true }),
    ).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");

    await expect(
      page.getByLabel("Seat of Ada Sample", { exact: true }),
    ).toHaveValue("1");
    expect((await stored(page)).assignments).toEqual([
      expect.objectContaining({ seatIndex: 1 }),
    ]);
  });

  test("the name of a guest shows their table, and a button unseats them", async ({
    page,
  }) => {
    await tabTo(
      page,
      page.getByLabel("Table of Bruno Example", { exact: true }),
    );
    await page.keyboard.press("ArrowDown");

    await use(
      page,
      page.getByRole("button", { name: "Show Bruno Example on the layout" }),
    );
    const panel = page.getByTestId("table-panel");
    await expect(panel).toContainText("Places taken: 1 of 8");

    await use(
      page,
      panel.getByRole("button", { name: "Unseat Bruno Example" }),
    );
    await expect(page.getByTestId("seating-status")).toContainText("0 seated");
  });

  test("the table to look at is chosen from its list", async ({ page }) => {
    const shown = page.getByTestId("table-panel").getByLabel("Table shown");
    await tabTo(page, shown);
    await page.keyboard.press("ArrowDown");

    await expect(page.getByTestId("table-panel")).toContainText(
      "Nobody sits here yet.",
    );
  });

  test("a guest stays in the filtered list while their row is in use", async ({
    page,
  }) => {
    for (const name of ["Ada Sample", "Bruno Example"]) {
      await tabTo(page, page.getByLabel(`Table of ${name}`, { exact: true }));
      await page.keyboard.press("ArrowDown");
    }
    await use(page, page.getByRole("button", { name: /^Seated/ }));
    await expect(page.getByTestId("seating-guest")).toHaveCount(2);
    const tableOfAda = page.getByLabel("Table of Ada Sample", { exact: true });

    // Ada is unseated from her list. She is still there to be seated again.
    await tabTo(page, tableOfAda);
    await page.keyboard.press("ArrowUp");
    await expect(tableOfAda).toHaveValue("");
    await expect(tableOfAda).toBeFocused();
    await expect(page.getByTestId("seating-guest")).toHaveCount(2);

    // The focus moves on, and the list shows the seated guests only.
    await tabTo(
      page,
      page.getByLabel("Table of Bruno Example", { exact: true }),
    );
    await expect(page.getByTestId("seating-guest")).toHaveCount(1);
  });

  test("undo takes back one step while the focus is in a list", async ({
    page,
  }) => {
    const tableOfAda = page.getByLabel("Table of Ada Sample", { exact: true });
    const seatOfAda = page.getByLabel("Seat of Ada Sample", { exact: true });
    await tabTo(page, tableOfAda);
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Tab");
    await page.keyboard.press("ArrowDown");
    await expect(seatOfAda).toHaveValue("0");

    // One press takes back the seat and leaves the table.
    await page.keyboard.press("ControlOrMeta+z");
    await expect(seatOfAda).toHaveValue("");
    await expect(tableOfAda).not.toHaveValue("");
    await expect(page.getByTestId("seating-status")).toContainText("1 seated");

    await page.keyboard.press("ControlOrMeta+z");
    await expect(tableOfAda).toHaveValue("");

    // And one press of redo brings back the table only.
    await page.keyboard.press("ControlOrMeta+Shift+z");
    await expect(tableOfAda).not.toHaveValue("");
    await expect(seatOfAda).toHaveValue("");
  });

  test("when a guest is removed by undo, the focus moves to the next guest", async ({
    page,
  }) => {
    // Carla was added last. Undo takes back the table, then Carla.
    const carla = page.getByRole("button", {
      name: "Show Carla Test on the layout",
    });
    await page.getByRole("link", { name: "1. Guests" }).click();
    await page.getByLabel("First name", { exact: true }).fill("Dora");
    await page.getByLabel("Last name", { exact: true }).fill("Last");
    await page.getByRole("button", { name: "Add guest" }).click();
    await page.getByRole("link", { name: "3. Seating" }).click();
    const dora = page.getByRole("button", {
      name: "Show Dora Last on the layout",
    });
    await tabTo(page, dora);

    await page.keyboard.press("ControlOrMeta+z");

    await expect(dora).toBeHidden();
    await expect(carla).toBeFocused();
  });
});

test.describe("groups, details and rules without the pointer", () => {
  interface Details {
    firstName: string;
    groupId?: string;
    meal?: string;
    child?: boolean;
  }

  test.beforeEach(async ({ page }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");
    await use(
      page,
      page.getByRole("button", { name: "Import guests" }).first(),
    );
    const dialog = page.getByRole("dialog");
    await tabTo(page, dialog.getByRole("tab", { name: "From a file" }));
    await page.keyboard.press("ArrowRight");
    await tabTo(page, dialog.getByRole("textbox", { name: "Names" }));
    await page.keyboard.type("Ada Sample\nBruno Example\nCarla Test");
    await use(page, dialog.getByRole("button", { name: "Preview" }));
    await use(page, dialog.getByRole("button", { name: "Import 3 guests" }));
    await expect(dialog).toBeHidden();
  });

  test("a group is made, given to guests and deleted", async ({ page }) => {
    const opener = page.getByRole("button", { name: "Groups", exact: true });
    await use(page, opener);
    const dialog = page.getByRole("dialog", { name: "Groups" });
    const newGroup = dialog.getByLabel("New group");
    await expect(newGroup).toBeFocused();

    await page.keyboard.type("Family");
    await page.keyboard.press("Enter");
    await expect(dialog.getByLabel("Name of the group Family")).toBeVisible();
    // The field is empty and still has the focus, ready for the next group.
    await expect(newGroup).toBeFocused();
    await expect(newGroup).toHaveValue("");
    await page.keyboard.type("Friends");
    await page.keyboard.press("Enter");

    // Deleting a group moves the focus to the field, not out of the dialog.
    await use(
      page,
      dialog.getByRole("button", { name: "Delete the group Friends" }),
    );
    await expect(newGroup).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();

    // One guest from the list in their row.
    const groupOfAda = page.getByLabel("Group of Ada Sample", { exact: true });
    await tabTo(page, groupOfAda);
    await page.keyboard.press("ArrowDown");
    await expect(groupOfAda.locator("option:checked")).toHaveText("Family");

    // Two guests from the menu of the selection.
    await tabTo(
      page,
      page.getByRole("checkbox", { name: "Select Bruno Example" }),
    );
    await page.keyboard.press("Space");
    await tabTo(
      page,
      page.getByRole("checkbox", { name: "Select Carla Test" }),
    );
    await page.keyboard.press("Space");
    const move = page.getByRole("button", { name: "Move to group" });
    await use(page, move);
    await expect(page.getByRole("menuitem", { name: "Family" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(move).toBeFocused();

    const project = (await stored(page)) as unknown as {
      guests: Details[];
      groups: { id: string; name: string }[];
    };
    expect(project.groups.map((group) => group.name)).toEqual(["Family"]);
    expect(
      project.guests.every((guest) => guest.groupId === project.groups[0]?.id),
    ).toBe(true);
  });

  test("a meal and a child are noted in the table", async ({ page }) => {
    await tabTo(page, page.getByLabel("Meal of Ada Sample"));
    await page.keyboard.type("Vegetarian");
    await page.keyboard.press("Enter");
    await tabTo(
      page,
      page.getByRole("checkbox", { name: "Ada Sample is a child" }),
    );
    await page.keyboard.press("Space");

    const project = (await stored(page)) as unknown as { guests: Details[] };
    expect(project.guests[0]).toMatchObject({
      firstName: "Ada",
      meal: "Vegetarian",
      child: true,
    });
  });

  test("a rule is made in the dialog and from the selection, and removed", async ({
    page,
  }) => {
    const opener = page.getByRole("button", { name: "Seating rules (0)" });
    await use(page, opener);
    const dialog = page.getByRole("dialog", { name: "Seating rules" });

    const first = dialog.getByLabel("Guest", { exact: true });
    await tabTo(page, first);
    await first.selectOption({ label: "Ada Sample" });
    const second = dialog.getByLabel("Other guest");
    await tabTo(page, second);
    await second.selectOption({ label: "Bruno Example" });
    await use(page, dialog.getByRole("button", { name: "Add rule" }));
    await expect(dialog.getByTestId("rule-row")).toHaveCount(1);

    await use(
      page,
      dialog.getByRole("button", {
        name: "Remove the rule between Ada Sample and Bruno Example",
      }),
    );
    await expect(dialog.getByTestId("rule-row")).toHaveCount(0);
    await expect(first).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();

    await tabTo(
      page,
      page.getByRole("checkbox", { name: "Select Ada Sample" }),
    );
    await page.keyboard.press("Space");
    await tabTo(
      page,
      page.getByRole("checkbox", { name: "Select Carla Test" }),
    );
    await page.keyboard.press("Space");
    await use(page, page.getByRole("button", { name: "Keep apart" }));

    await expect(
      page.getByRole("button", { name: "Seating rules (1)" }),
    ).toBeVisible();
    const project = (await stored(page)) as unknown as {
      rules: { kind: string }[];
    };
    expect(project.rules).toMatchObject([{ kind: "apart" }]);
  });

  test("a group is seated at a table from the menu of the table panel", async ({
    page,
  }) => {
    await use(page, page.getByRole("button", { name: "Groups", exact: true }));
    await page.keyboard.type("Family");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Escape");
    for (const name of ["Ada Sample", "Bruno Example"]) {
      await tabTo(page, page.getByLabel(`Group of ${name}`, { exact: true }));
      await page.keyboard.press("ArrowDown");
    }
    await use(page, page.getByRole("link", { name: "2. Venue" }));
    await use(page, page.getByRole("button", { name: "Add table" }));
    await page.keyboard.press("Enter");
    await use(page, page.getByRole("link", { name: "3. Seating" }));

    const chooser = page.getByLabel("Table shown");
    await tabTo(page, chooser);
    await page.keyboard.press("ArrowDown");
    const seatGroup = page.getByRole("button", { name: "Seat a group here" });
    await use(page, seatGroup);
    await expect(
      page.getByRole("menuitem", { name: "Family (2 without a table)" }),
    ).toBeFocused();
    await page.keyboard.press("Enter");

    // The focus is back on the button, which is still there.
    await expect(seatGroup).toBeFocused();
    await expect(page.getByTestId("seating-status")).toContainText("2 seated");
    expect((await stored(page)).assignments).toHaveLength(2);
  });
});

test("a step opens at its top, however far the one before was scrolled", async ({
  page,
}) => {
  await openProjectList(page);
  await createProject(page, "Garden party");
  await page.getByRole("button", { name: "Import guests" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("tab", { name: "Paste names" }).click();
  await dialog
    .getByRole("textbox", { name: "Names" })
    .fill(
      Array.from({ length: 60 }, (_, index) => `Guest${index} Sample`).join(
        "\n",
      ),
    );
  await dialog.getByRole("button", { name: "Preview" }).click();
  await dialog.getByRole("button", { name: "Import 60 guests" }).click();
  await expect(page.getByTestId("guest-row")).toHaveCount(60);
  const main = page.locator("main");
  await page.getByTestId("guest-row").last().scrollIntoViewIfNeeded();
  expect(await main.evaluate((element) => element.scrollTop)).toBeGreaterThan(
    500,
  );

  await page.getByRole("link", { name: "4. Export" }).click();

  await expect(
    page.getByRole("heading", { level: 1, name: "Export" }),
  ).toBeVisible();
  await expect
    .poll(() => main.evaluate((element) => element.scrollTop))
    .toBe(0);
});
