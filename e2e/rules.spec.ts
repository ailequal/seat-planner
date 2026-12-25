/**
 * Seating rules: two guests who sit at the same table, or who do not. They
 * are made in the guest list or in the Seating step. A rule that the plan
 * breaks shows in the Seating step and in the checklist before an export.
 */
import { expect, type Page, test } from "@playwright/test";

import {
  asReturningUser,
  createProject,
  expectSaved,
  openProjectList,
  projectIdFromAddress,
  readStoredProject,
} from "./support/app.ts";

const FOUR_GUESTS = ["Ada Sample", "Bruno Example", "Carla Test", "Dario Demo"];

const rulesDialog = (page: Page) =>
  page.getByRole("dialog", { name: "Seating rules" });
const ruleRows = (page: Page) => rulesDialog(page).getByTestId("rule-row");
const tablePanel = (page: Page) => page.getByTestId("table-panel");
const guestPanel = (page: Page) => page.getByTestId("guest-panel");
const seatingGuest = (page: Page, name: string) =>
  page.getByTestId("seating-guest").filter({ hasText: name });

async function pasteGuests(page: Page, names: string[]): Promise<void> {
  await page.getByRole("button", { name: "Import guests" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("tab", { name: "Paste names" }).click();
  await dialog.getByRole("textbox", { name: "Names" }).fill(names.join("\n"));
  await dialog.getByRole("button", { name: "Preview" }).click();
  await dialog.getByRole("button", { name: /^Import \d+ guests?$/ }).click();
  await expect(dialog).toBeHidden();
}

/** Adds a rule through the form of the dialog, which must be open. */
async function addRule(
  page: Page,
  first: string,
  kind: "sits with" | "does not sit with",
  second: string,
): Promise<void> {
  await rulesDialog(page)
    .getByLabel("Guest", { exact: true })
    .selectOption({ label: first });
  await rulesDialog(page)
    .getByLabel("Rule", { exact: true })
    .selectOption({ label: kind });
  await rulesDialog(page)
    .getByLabel("Other guest")
    .selectOption({ label: second });
  await rulesDialog(page).getByRole("button", { name: "Add rule" }).click();
}

const openRules = (page: Page) =>
  page.getByRole("button", { name: /^(Seating rules|Rules) \(\d+\)$/ }).click();

async function closeRules(page: Page): Promise<void> {
  await rulesDialog(page).getByRole("button", { name: "Done" }).click();
  await expect(rulesDialog(page)).toBeHidden();
}

/** The stored rules in words, such as "Ada Sample together Bruno Example". */
async function storedRules(page: Page): Promise<string[]> {
  await expectSaved(page);
  const project = await readStoredProject(page, projectIdFromAddress(page));
  const guests = (project?.guests ?? []) as {
    id: string;
    firstName: string;
    lastName: string;
  }[];
  const name = (id: string) => {
    const guest = guests.find((each) => each.id === id);
    return `${guest?.firstName} ${guest?.lastName}`;
  };
  return (
    (project?.rules ?? []) as { kind: string; guestIds: [string, string] }[]
  ).map(
    (rule) =>
      `${name(rule.guestIds[0])} ${rule.kind} ${name(rule.guestIds[1])}`,
  );
}

/** Seats a guest at a table through the list on their row. */
async function seat(page: Page, name: string, table: string): Promise<void> {
  const list = page.getByLabel(`Table of ${name}`, { exact: true });
  await list.focus();
  await list.selectOption({ label: table });
}

async function addTwoTablesAndOpenSeating(page: Page): Promise<void> {
  await page.getByRole("link", { name: "2. Venue" }).click();
  await expect(
    page.getByTestId("venue-canvas").locator("canvas").first(),
  ).toBeVisible();
  for (let index = 0; index < 2; index += 1) {
    await page.getByRole("button", { name: "Add table" }).click();
    await page
      .getByRole("menuitem", { name: /^Round, 150 cm, 8 seats$/ })
      .click();
  }
  await page.getByRole("link", { name: "3. Seating" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Seating" }),
  ).toBeVisible();
}

/** Projects created by the tests are metric, so sizes are round numbers. */
test.use({ locale: "en-GB" });

test.beforeEach(async ({ context, page }) => {
  await asReturningUser(context);
  await openProjectList(page);
  await createProject(page, "Garden party");
});

test("rules need two guests", async ({ page }) => {
  await expect(
    page.getByRole("button", { name: "Seating rules (0)" }),
  ).toBeDisabled();

  await pasteGuests(page, ["Ada Sample", "Bruno Example"]);

  await expect(
    page.getByRole("button", { name: "Seating rules (0)" }),
  ).toBeEnabled();
});

test.describe("the rules dialog", () => {
  test.beforeEach(async ({ page }) => {
    await pasteGuests(page, FOUR_GUESTS);
    await openRules(page);
  });

  test("starts empty and says what a rule does", async ({ page }) => {
    await expect(rulesDialog(page)).toContainText("There are no rules yet.");
    await expect(rulesDialog(page)).toContainText("It moves nobody");
    // The guests are listed by last name.
    await expect(
      rulesDialog(page)
        .getByLabel("Guest", { exact: true })
        .getByRole("option"),
    ).toHaveText([
      "Choose a guest",
      "Dario Demo",
      "Bruno Example",
      "Ada Sample",
      "Carla Test",
    ]);
  });

  test("adds a rule of each kind", async ({ page }) => {
    await addRule(page, "Ada Sample", "sits with", "Bruno Example");
    await addRule(page, "Carla Test", "does not sit with", "Dario Demo");

    await expect(ruleRows(page)).toHaveCount(2);
    await expect(ruleRows(page).first()).toContainText("Ada Sample");
    await expect(ruleRows(page).first()).toContainText("Not seated yet");
    expect(await storedRules(page)).toEqual([
      "Ada Sample together Bruno Example",
      "Carla Test apart Dario Demo",
    ]);
    await closeRules(page);
    await expect(
      page.getByRole("button", { name: "Seating rules (2)" }),
    ).toBeVisible();
  });

  test("says what is missing or wrong, and adds nothing", async ({ page }) => {
    const add = rulesDialog(page).getByRole("button", { name: "Add rule" });
    const problem = rulesDialog(page).getByRole("alert");

    await add.click();
    await expect(problem).toHaveText("Choose two guests.");

    await rulesDialog(page)
      .getByLabel("Guest", { exact: true })
      .selectOption({ label: "Ada Sample" });
    await expect(problem).toBeHidden();
    await rulesDialog(page)
      .getByLabel("Other guest")
      .selectOption({ label: "Ada Sample" });
    await add.click();
    await expect(problem).toHaveText("A rule needs two different guests.");

    await addRule(page, "Ada Sample", "sits with", "Bruno Example");
    // The same pair the other way round, with the same rule.
    await addRule(page, "Bruno Example", "sits with", "Ada Sample");
    await expect(problem).toHaveText(
      "These two guests have this rule already.",
    );

    expect(await storedRules(page)).toEqual([
      "Ada Sample together Bruno Example",
    ]);
  });

  test("a pair has one rule: the other kind replaces it", async ({ page }) => {
    await addRule(page, "Ada Sample", "sits with", "Bruno Example");

    await addRule(page, "Bruno Example", "does not sit with", "Ada Sample");

    await expect(ruleRows(page)).toHaveCount(1);
    expect(await storedRules(page)).toEqual(["Ada Sample apart Bruno Example"]);
  });

  test("the kind of a rule is changed in its row", async ({ page }) => {
    await addRule(page, "Ada Sample", "sits with", "Bruno Example");

    await rulesDialog(page)
      .getByLabel("Rule between Ada Sample and Bruno Example", { exact: true })
      .selectOption({ label: "does not sit with" });

    expect(await storedRules(page)).toEqual(["Ada Sample apart Bruno Example"]);
  });

  test("a rule is removed, and Undo brings it back", async ({ page }) => {
    await addRule(page, "Ada Sample", "sits with", "Bruno Example");

    await rulesDialog(page)
      .getByRole("button", {
        name: "Remove the rule between Ada Sample and Bruno Example",
      })
      .click();
    await expect(rulesDialog(page)).toContainText("There are no rules yet.");
    await closeRules(page);
    expect(await storedRules(page)).toEqual([]);

    await page.getByRole("button", { name: /^Undo/ }).click();
    expect(await storedRules(page)).toEqual([
      "Ada Sample together Bruno Example",
    ]);
  });

  test("the form is empty again when the dialog is opened a second time", async ({
    page,
  }) => {
    await rulesDialog(page)
      .getByLabel("Guest", { exact: true })
      .selectOption({ label: "Ada Sample" });
    await rulesDialog(page).getByRole("button", { name: "Add rule" }).click();
    await expect(rulesDialog(page).getByRole("alert")).toBeVisible();
    await closeRules(page);

    await openRules(page);

    await expect(
      rulesDialog(page).getByLabel("Guest", { exact: true }),
    ).toHaveValue("");
    await expect(rulesDialog(page).getByRole("alert")).toBeHidden();
  });

  test("the rules are still there after a reload", async ({ page }) => {
    await addRule(page, "Carla Test", "does not sit with", "Dario Demo");
    await closeRules(page);
    await expectSaved(page);

    await page.reload();
    await openRules(page);

    await expect(ruleRows(page)).toHaveCount(1);
    await expect(ruleRows(page).first()).toContainText("Carla Test");
    await expect(ruleRows(page).first()).toContainText("Dario Demo");
  });
});

test.describe("rules from the selection of the guest list", () => {
  test.beforeEach(async ({ page }) => {
    await pasteGuests(page, FOUR_GUESTS);
  });

  test("two selected guests are kept together or apart", async ({ page }) => {
    await page.getByRole("checkbox", { name: "Select Ada Sample" }).click();
    await page.getByRole("checkbox", { name: "Select Carla Test" }).click();

    await page.getByRole("button", { name: "Keep together" }).click();
    await expect(
      page.getByText(
        "Rule added: Ada Sample and Carla Test should sit at the same table.",
      ),
    ).toBeVisible();
    expect(await storedRules(page)).toEqual(["Ada Sample together Carla Test"]);

    await page.getByRole("button", { name: "Keep together" }).click();
    await expect(
      page.getByText("These two guests have this rule already."),
    ).toBeVisible();

    await page.getByRole("button", { name: "Keep apart" }).click();
    await expect(
      page.getByText(
        "Rule added: Ada Sample and Carla Test should not share a table.",
      ),
    ).toBeVisible();
    expect(await storedRules(page)).toEqual(["Ada Sample apart Carla Test"]);
  });

  test("the two buttons need exactly two guests", async ({ page }) => {
    const together = page.getByRole("button", { name: "Keep together" });

    await page.getByRole("checkbox", { name: "Select Ada Sample" }).click();
    await expect(together).toBeHidden();

    await page.getByRole("checkbox", { name: "Select Bruno Example" }).click();
    await expect(together).toBeVisible();

    await page.getByRole("checkbox", { name: "Select Carla Test" }).click();
    await expect(together).toBeHidden();
  });

  test("deleting a guest removes the rules about them, and Undo brings both back", async ({
    page,
  }) => {
    await openRules(page);
    await addRule(page, "Ada Sample", "sits with", "Bruno Example");
    await addRule(page, "Carla Test", "does not sit with", "Dario Demo");
    await closeRules(page);

    await page.getByRole("button", { name: "Delete Bruno Example" }).click();
    await expect(page.getByRole("alertdialog")).toContainText(
      "the seating rules about them are removed",
    );
    await page.getByRole("button", { name: "Delete", exact: true }).click();

    expect(await storedRules(page)).toEqual(["Carla Test apart Dario Demo"]);
    await expect(
      page.getByRole("button", { name: "Seating rules (1)" }),
    ).toBeVisible();

    await page.getByRole("button", { name: /^Undo/ }).click();
    expect(await storedRules(page)).toEqual([
      "Ada Sample together Bruno Example",
      "Carla Test apart Dario Demo",
    ]);
  });
});

test.describe("a plan with a rule of each kind", () => {
  test.beforeEach(async ({ page }) => {
    await pasteGuests(page, FOUR_GUESTS);
    await openRules(page);
    await addRule(page, "Ada Sample", "sits with", "Bruno Example");
    await addRule(page, "Carla Test", "does not sit with", "Dario Demo");
    await closeRules(page);
    await addTwoTablesAndOpenSeating(page);
  });

  test("nothing is marked while the guests have no table", async ({ page }) => {
    await expect(page.getByTestId("broken-rules")).toBeHidden();
    await expect(page.getByTestId("guest-conflict")).toHaveCount(0);
    await expect(
      guestPanel(page).getByRole("button", { name: /^With a broken rule/ }),
    ).toBeHidden();
    await expect(
      page.getByRole("button", { name: "Rules (2)", exact: true }),
    ).toBeVisible();
  });

  test("two guests who should sit apart are marked at one table, and cleared when one moves", async ({
    page,
  }) => {
    await seat(page, "Carla Test", "Table 1 (8 free)");
    // One of the two has a table: nothing can be said yet.
    await expect(page.getByTestId("broken-rules")).toBeHidden();

    await seat(page, "Dario Demo", "Table 1 (7 free)");

    await expect(page.getByTestId("broken-rules")).toHaveText(
      "1 seating rule is broken",
    );
    await expect(
      seatingGuest(page, "Carla Test").getByRole("img", {
        name: "Should not sit with Dario Demo.",
      }),
    ).toBeVisible();
    await expect(
      seatingGuest(page, "Dario Demo").getByRole("img", {
        name: "Should not sit with Carla Test.",
      }),
    ).toBeVisible();
    await expect(tablePanel(page).getByTestId("table-conflicts")).toContainText(
      "Carla Test and Dario Demo should not share a table.",
    );
    await expect(page.getByTestId("guest-conflict")).toHaveCount(2);

    await seat(page, "Dario Demo", "Table 2 (8 free)");

    await expect(page.getByTestId("broken-rules")).toBeHidden();
    await expect(page.getByTestId("guest-conflict")).toHaveCount(0);
    await expect(tablePanel(page).getByTestId("table-conflicts")).toBeHidden();
  });

  test("two guests who should sit together are marked at two tables", async ({
    page,
  }) => {
    await seat(page, "Ada Sample", "Table 1 (8 free)");
    await seat(page, "Bruno Example", "Table 2 (8 free)");

    await expect(page.getByTestId("broken-rules")).toHaveText(
      "1 seating rule is broken",
    );
    await expect(
      seatingGuest(page, "Ada Sample").getByRole("img", {
        name: "Should sit with Bruno Example.",
      }),
    ).toBeVisible();
    // The panel shows the table of the guest who was seated last.
    await expect(tablePanel(page)).toContainText("Table 2");
    await expect(tablePanel(page).getByTestId("table-conflicts")).toContainText(
      "Ada Sample and Bruno Example should sit at the same table.",
    );

    await seat(page, "Bruno Example", "Table 1 (7 free)");
    await expect(page.getByTestId("broken-rules")).toBeHidden();
  });

  test("the guest list is narrowed to the guests of broken rules", async ({
    page,
  }) => {
    await seat(page, "Carla Test", "Table 1 (8 free)");
    await seat(page, "Dario Demo", "Table 1 (7 free)");
    await seat(page, "Ada Sample", "Table 1 (6 free)");
    await seat(page, "Bruno Example", "Table 2 (8 free)");
    await expect(page.getByTestId("broken-rules")).toHaveText(
      "2 seating rules are broken",
    );

    await guestPanel(page)
      .getByRole("button", { name: "With a broken rule (4)" })
      .click();
    await expect(page.getByTestId("seating-guest")).toHaveCount(4);

    // Fixing one rule takes its two guests off the list. The guest whose
    // list was just used stays until the focus leaves their row.
    await seat(page, "Bruno Example", "Table 1 (5 free)");
    await expect(page.getByTestId("seating-guest")).toHaveCount(3);
    await guestPanel(page).getByLabel("Search guests").focus();
    await expect(page.getByTestId("seating-guest")).toHaveCount(2);
    await expect(
      guestPanel(page).getByRole("button", { name: "With a broken rule (2)" }),
    ).toBeVisible();

    // Fixing the last one leaves the filter in place, with nothing in it.
    await seat(page, "Dario Demo", "Table 2 (8 free)");
    await guestPanel(page).getByLabel("Search guests").focus();
    await expect(guestPanel(page)).toContainText(
      "No guest breaks a seating rule.",
    );
    await guestPanel(page).getByRole("button", { name: /^All/ }).click();
    await expect(
      guestPanel(page).getByRole("button", { name: /^With a broken rule/ }),
    ).toBeHidden();
  });

  test("the dialog says how each rule stands", async ({ page }) => {
    await seat(page, "Ada Sample", "Table 1 (8 free)");
    await seat(page, "Bruno Example", "Table 1 (7 free)");
    await seat(page, "Carla Test", "Table 1 (6 free)");
    await seat(page, "Dario Demo", "Table 1 (5 free)");

    await openRules(page);

    await expect(ruleRows(page).nth(0)).toHaveAttribute("data-state", "kept");
    await expect(ruleRows(page).nth(0)).toContainText("Kept");
    await expect(ruleRows(page).nth(1)).toHaveAttribute("data-state", "broken");
    await expect(ruleRows(page).nth(1)).toContainText("Broken");
  });

  test("a rule made in Seating is checked at once", async ({ page }) => {
    await seat(page, "Ada Sample", "Table 1 (8 free)");
    await seat(page, "Carla Test", "Table 1 (7 free)");

    await openRules(page);
    await addRule(page, "Ada Sample", "does not sit with", "Carla Test");
    await closeRules(page);

    await expect(page.getByTestId("broken-rules")).toHaveText(
      "1 seating rule is broken",
    );
    await expect(
      page.getByRole("button", { name: "Rules (3)", exact: true }),
    ).toBeVisible();
  });

  test("the export checklist names the broken rules and links to Seating", async ({
    page,
  }) => {
    await seat(page, "Carla Test", "Table 1 (8 free)");
    await seat(page, "Dario Demo", "Table 1 (7 free)");
    await page.getByRole("link", { name: "4. Export" }).click();
    const checklist = page.getByTestId("export-checklist");
    const item = checklist
      .getByTestId("checklist-item")
      .filter({ hasText: "1 seating rule is broken." });

    await expect(item).toBeVisible();
    await expect(checklist).toHaveAttribute("data-complete", "false");

    await item.getByRole("link", { name: "Go to Seating" }).click();
    await expect(page.getByTestId("broken-rules")).toBeVisible();
  });

  test("a second tab shows the broken rule and cannot change the rules", async ({
    page,
    context,
  }) => {
    await seat(page, "Carla Test", "Table 1 (8 free)");
    await seat(page, "Dario Demo", "Table 1 (7 free)");
    await expectSaved(page);

    const second = await context.newPage();
    await second.goto(page.url());

    await expect(second.getByTestId("broken-rules")).toHaveText(
      "1 seating rule is broken",
    );

    // The rules can be looked at, with how each one stands, and no more.
    await second
      .getByRole("button", { name: "Rules (2)", exact: true })
      .click();
    const dialog = second.getByRole("dialog", { name: "Seating rules" });
    await expect(dialog).toContainText("They cannot be changed in this tab.");
    await expect(dialog.getByTestId("rule-row")).toHaveCount(2);
    await expect(dialog.getByTestId("rule-row").nth(1)).toContainText("Broken");
    await expect(dialog.getByRole("button", { name: "Add rule" })).toHaveCount(
      0,
    );
    await expect(
      dialog.getByLabel("Rule between Carla Test and Dario Demo", {
        exact: true,
      }),
    ).toBeDisabled();
    await expect(
      dialog.getByRole("button", {
        name: "Remove the rule between Carla Test and Dario Demo",
      }),
    ).toBeDisabled();
  });
});
