/**
 * Groups of guests: made and changed in the guest list, shown and seated in
 * the Seating step, and written to the seating spreadsheet.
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
import { downloadFrom } from "./support/files.ts";

interface StoredGroup {
  id: string;
  name: string;
  color: string;
}
interface StoredGuest {
  id: string;
  firstName: string;
  lastName: string;
  groupId?: string;
}

const SIX_GUESTS = [
  "Ada Sample",
  "Bruno Sample",
  "Carla Example",
  "Dario Example",
  "Eva Test",
  "Fabio Test",
];

const guestRows = (page: Page) => page.getByTestId("guest-row");
const rowOf = (page: Page, name: string) =>
  guestRows(page).filter({
    has: page.getByRole("checkbox", { name: `Select ${name}` }),
  });
const groupOf = (page: Page, name: string) =>
  page.getByLabel(`Group of ${name}`, { exact: true });
const groupsDialog = (page: Page) =>
  page.getByRole("dialog", { name: "Groups" });

async function pasteGuests(page: Page, names: string[]): Promise<void> {
  await page.getByRole("button", { name: "Import guests" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("tab", { name: "Paste names" }).click();
  await dialog.getByRole("textbox", { name: "Names" }).fill(names.join("\n"));
  await dialog.getByRole("button", { name: "Preview" }).click();
  await dialog.getByRole("button", { name: /^Import \d+ guests?$/ }).click();
  await expect(dialog).toBeHidden();
}

/** Adds groups through the dialog and closes it. */
async function addGroups(page: Page, names: string[]): Promise<void> {
  await page.getByRole("button", { name: "Groups", exact: true }).click();
  for (const name of names) {
    await groupsDialog(page).getByLabel("New group").fill(name);
    await groupsDialog(page).getByRole("button", { name: "Add group" }).click();
    await expect(
      groupsDialog(page).getByLabel(`Name of the group ${name}`),
    ).toBeVisible();
  }
  await groupsDialog(page).getByRole("button", { name: "Done" }).click();
  await expect(groupsDialog(page)).toBeHidden();
}

/** The stored guests as "Ada Sample": "Family", with "" for no group. */
async function storedGroups(page: Page): Promise<Record<string, string>> {
  await expectSaved(page);
  const project = await readStoredProject(page, projectIdFromAddress(page));
  const groups = (project?.groups ?? []) as StoredGroup[];
  const guests = (project?.guests ?? []) as StoredGuest[];
  return Object.fromEntries(
    guests.map((guest) => [
      `${guest.firstName} ${guest.lastName}`,
      groups.find((group) => group.id === guest.groupId)?.name ?? "",
    ]),
  );
}

async function storedGroupList(page: Page): Promise<StoredGroup[]> {
  await expectSaved(page);
  const project = await readStoredProject(page, projectIdFromAddress(page));
  return (project?.groups ?? []) as StoredGroup[];
}

/** Selects guests in the table by their names. */
async function selectGuests(page: Page, names: string[]): Promise<void> {
  for (const name of names) {
    await page.getByRole("checkbox", { name: `Select ${name}` }).click();
  }
}

/** Projects created by the tests are metric, so sizes are round numbers. */
test.use({ locale: "en-GB" });

test.beforeEach(async ({ context, page }) => {
  await asReturningUser(context);
  await openProjectList(page);
  await createProject(page, "Garden party");
  await pasteGuests(page, SIX_GUESTS);
});

test.describe("the groups dialog", () => {
  test("starts empty and says what a group is for", async ({ page }) => {
    await page.getByRole("button", { name: "Groups", exact: true }).click();

    await expect(groupsDialog(page)).toContainText("There are no groups yet.");
    await expect(groupsDialog(page)).toContainText(
      "A group holds guests who belong together",
    );
    await expect(groupOf(page, "Ada Sample")).toHaveCount(0);
  });

  test("adds groups, each with its own color", async ({ page }) => {
    await addGroups(page, ["Family", "Friends", "Colleagues"]);

    const groups = await storedGroupList(page);
    expect(groups.map((group) => group.name)).toEqual([
      "Family",
      "Friends",
      "Colleagues",
    ]);
    expect(new Set(groups.map((group) => group.color)).size).toBe(3);
    await expect(groupOf(page, "Ada Sample")).toHaveValue("");
  });

  test("refuses a group without a name and a name that is taken", async ({
    page,
  }) => {
    await addGroups(page, ["Family"]);
    await page.getByRole("button", { name: "Groups", exact: true }).click();
    const add = groupsDialog(page).getByRole("button", { name: "Add group" });

    await add.click();
    await expect(groupsDialog(page).getByRole("alert")).toHaveText(
      "A group needs a name.",
    );

    await groupsDialog(page).getByLabel("New group").fill("  family ");
    await add.click();
    await expect(groupsDialog(page).getByRole("alert")).toHaveText(
      "There is already a group with this name.",
    );

    expect(await storedGroupList(page)).toHaveLength(1);
  });

  test("renames a group and changes its color", async ({ page }) => {
    await addGroups(page, ["Family"]);
    await page.getByRole("button", { name: "Groups", exact: true }).click();

    const name = groupsDialog(page).getByLabel("Name of the group Family");
    await name.fill("Relatives");
    await name.press("Enter");
    await groupsDialog(page)
      .getByLabel("Color of Relatives")
      .selectOption("pink");

    await expect(
      groupsDialog(page).getByTestId("group-dot").first(),
    ).toHaveAttribute("data-color", "pink");
    expect(await storedGroupList(page)).toMatchObject([
      { name: "Relatives", color: "pink" },
    ]);
  });

  test("a name that is taken is not kept, and Escape brings back the name", async ({
    page,
  }) => {
    await addGroups(page, ["Family", "Friends"]);
    await page.getByRole("button", { name: "Groups", exact: true }).click();
    const name = groupsDialog(page).getByLabel("Name of the group Friends");

    await name.fill("Family");
    await name.press("Enter");
    await expect(
      page.getByText("There is already a group with this name."),
    ).toBeVisible();
    await expect(name).toHaveValue("Friends");

    await name.fill("Something else");
    await name.press("Escape");
    await expect(name).toHaveValue("Friends");
    // The dialog is still open after its closing animation would have ended.
    await page.waitForTimeout(400);
    await expect(groupsDialog(page)).toBeVisible();
    await expect(name).toBeFocused();
    // With nothing left to bring back, Escape closes the dialog.
    await name.press("Escape");
    await expect(groupsDialog(page)).toBeHidden();
    await page.getByRole("button", { name: "Groups", exact: true }).click();
    expect((await storedGroupList(page)).map((group) => group.name)).toEqual([
      "Family",
      "Friends",
    ]);
  });

  test("the form is empty again when the dialog is opened a second time", async ({
    page,
  }) => {
    await addGroups(page, ["Family"]);
    await page.getByRole("button", { name: "Groups", exact: true }).click();
    await groupsDialog(page).getByLabel("New group").fill("family");
    await groupsDialog(page).getByRole("button", { name: "Add group" }).click();
    await expect(groupsDialog(page).getByRole("alert")).toBeVisible();
    await groupsDialog(page).getByRole("button", { name: "Done" }).click();

    await page.getByRole("button", { name: "Groups", exact: true }).click();

    await expect(groupsDialog(page).getByLabel("New group")).toHaveValue("");
    await expect(groupsDialog(page).getByRole("alert")).toBeHidden();
  });

  test("deleting a group keeps its guests, and Undo brings it back", async ({
    page,
  }) => {
    await addGroups(page, ["Family"]);
    await groupOf(page, "Ada Sample").selectOption({ label: "Family" });
    await page.getByRole("button", { name: "Groups", exact: true }).click();
    await expect(groupsDialog(page).getByTestId("group-size")).toHaveText(
      "1 guest",
    );

    await groupsDialog(page)
      .getByRole("button", { name: "Delete the group Family" })
      .click();
    await expect(page.getByText("Group Family deleted.")).toBeVisible();
    await groupsDialog(page).getByRole("button", { name: "Done" }).click();

    await expect(guestRows(page)).toHaveCount(6);
    expect((await storedGroups(page))["Ada Sample"]).toBe("");
    expect(await storedGroupList(page)).toEqual([]);

    await page.getByRole("button", { name: /^Undo/ }).click();
    await expect(groupOf(page, "Ada Sample")).toHaveValue(/.+/);
    expect((await storedGroups(page))["Ada Sample"]).toBe("Family");
  });
});

test.describe("guests in groups", () => {
  test.beforeEach(async ({ page }) => {
    await addGroups(page, ["Family", "Friends"]);
  });

  test("a guest is put in a group from the list in their row", async ({
    page,
  }) => {
    await groupOf(page, "Carla Example").selectOption({ label: "Friends" });

    await expect(
      rowOf(page, "Carla Example").getByTestId("group-dot"),
    ).toBeVisible();
    expect(await storedGroups(page)).toMatchObject({
      "Carla Example": "Friends",
      "Ada Sample": "",
    });

    await groupOf(page, "Carla Example").selectOption({ label: "No group" });
    expect((await storedGroups(page))["Carla Example"]).toBe("");
  });

  test("the selected guests move to a group in one step", async ({ page }) => {
    await selectGuests(page, ["Ada Sample", "Bruno Sample", "Eva Test"]);

    await page.getByRole("button", { name: "Move to group" }).click();
    await page.getByRole("menuitem", { name: "Family" }).click();

    await expect(page.getByText("3 guests moved to Family.")).toBeVisible();
    expect(await storedGroups(page)).toEqual({
      "Ada Sample": "Family",
      "Bruno Sample": "Family",
      "Carla Example": "",
      "Dario Example": "",
      "Eva Test": "Family",
      "Fabio Test": "",
    });

    // One Undo takes the whole move back.
    await page.getByRole("button", { name: /^Undo/ }).click();
    expect(Object.values(await storedGroups(page))).toEqual([
      "",
      "",
      "",
      "",
      "",
      "",
    ]);
  });

  test("the selected guests are taken out of their group", async ({ page }) => {
    await selectGuests(page, ["Ada Sample", "Bruno Sample"]);
    await page.getByRole("button", { name: "Move to group" }).click();
    await page.getByRole("menuitem", { name: "Family" }).click();

    await page.getByRole("button", { name: "Move to group" }).click();
    await page.getByRole("menuitem", { name: "No group" }).click();

    await expect(page.getByText("2 guests are in no group now.")).toBeVisible();
    expect((await storedGroups(page))["Ada Sample"]).toBe("");
  });

  test("the list is narrowed to one group, and to the guests without one", async ({
    page,
  }) => {
    await selectGuests(page, ["Ada Sample", "Bruno Sample"]);
    await page.getByRole("button", { name: "Move to group" }).click();
    await page.getByRole("menuitem", { name: "Family" }).click();
    await page.getByRole("button", { name: "Clear selection" }).click();
    const filter = page.getByLabel("Show group");

    await expect(filter.getByRole("option")).toHaveText([
      "All groups",
      "Family (2)",
      "Friends (0)",
      "No group",
    ]);

    await filter.selectOption({ label: "Family (2)" });
    await expect(guestRows(page)).toHaveCount(2);

    await filter.selectOption({ label: "No group" });
    await expect(guestRows(page)).toHaveCount(4);

    await filter.selectOption({ label: "Friends (0)" });
    await expect(page.getByText("No guest matches this choice.")).toBeVisible();

    await filter.selectOption({ label: "All groups" });
    await expect(guestRows(page)).toHaveCount(6);
  });

  test("a guest stays in the filtered list while their group is being chosen", async ({
    page,
  }) => {
    await groupOf(page, "Ada Sample").selectOption({ label: "Family" });
    await groupOf(page, "Bruno Sample").selectOption({ label: "Family" });
    await page.getByLabel("Show group").selectOption({ label: "Family (2)" });
    await expect(guestRows(page)).toHaveCount(2);

    // Ada leaves the group that the list shows, and stays in sight while
    // the focus is in her row.
    await groupOf(page, "Ada Sample").focus();
    await groupOf(page, "Ada Sample").selectOption({ label: "Friends" });
    await expect(guestRows(page)).toHaveCount(2);
    await expect(groupOf(page, "Ada Sample")).toBeFocused();

    await page.getByLabel("Search guests").focus();
    await expect(guestRows(page)).toHaveCount(1);
    expect((await storedGroups(page))["Ada Sample"]).toBe("Friends");
  });

  test("the buttons of the selection act only on the guests in sight", async ({
    page,
  }) => {
    await selectGuests(page, ["Ada Sample", "Bruno Sample"]);
    await page.getByRole("button", { name: "Move to group" }).click();
    await page.getByRole("menuitem", { name: "Family" }).click();
    await page.getByLabel("Show group").selectOption({ label: "Family (2)" });
    const bar = page.getByTestId("selection-bar");
    await expect(bar).toContainText("2 guests selected");

    // Moved to another group, the two guests leave the list and the
    // selection with it: nothing can be deleted that is not shown.
    await page.getByRole("button", { name: "Move to group" }).click();
    await page.getByRole("menuitem", { name: "Friends" }).click();

    await expect(page.getByText("2 guests moved to Friends.")).toBeVisible();
    await expect(page.getByText("No guest matches this choice.")).toBeVisible();
    await expect(bar).toBeHidden();
  });

  test("a move counts only the guests who change group", async ({ page }) => {
    await groupOf(page, "Ada Sample").selectOption({ label: "Family" });
    await selectGuests(page, ["Ada Sample", "Bruno Sample", "Carla Example"]);

    await page.getByRole("button", { name: "Move to group" }).click();
    await page.getByRole("menuitem", { name: "Family" }).click();

    await expect(page.getByText("2 guests moved to Family.")).toBeVisible();
  });

  test("the list sorts by group", async ({ page }) => {
    await groupOf(page, "Fabio Test").selectOption({ label: "Family" });
    await groupOf(page, "Ada Sample").selectOption({ label: "Friends" });

    await page.getByRole("button", { name: "Group", exact: true }).click();

    // Guests without a group come first, then the groups from A to Z.
    await expect(
      guestRows(page).last().getByRole("textbox").first(),
    ).toHaveValue("Ada");
    await expect(
      guestRows(page).nth(4).getByRole("textbox").first(),
    ).toHaveValue("Fabio");
  });

  test("a guest added by hand goes in the chosen group, and the choice stays", async ({
    page,
  }) => {
    await page.getByLabel("Group", { exact: true }).selectOption({
      label: "Friends",
    });
    await page.getByLabel("First name", { exact: true }).fill("Gina");
    await page.getByLabel("Last name", { exact: true }).fill("New");
    await page.getByRole("button", { name: "Add guest" }).click();
    await page.getByLabel("First name", { exact: true }).fill("Hugo");
    await page.getByRole("button", { name: "Add guest" }).click();

    expect(await storedGroups(page)).toMatchObject({
      "Gina New": "Friends",
      "Hugo ": "Friends",
    });
  });

  test("imported guests go in the group chosen in the preview", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "Import guests" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("tab", { name: "Paste names" }).click();
    await dialog
      .getByRole("textbox", { name: "Names" })
      .fill("Gina New\nHugo New");
    await dialog.getByRole("button", { name: "Preview" }).click();
    await dialog
      .getByLabel("Put these guests in a group")
      .selectOption({ label: "Family" });
    await dialog.getByRole("button", { name: "Import 2 guests" }).click();

    expect(await storedGroups(page)).toMatchObject({
      "Gina New": "Family",
      "Hugo New": "Family",
      "Ada Sample": "",
    });
  });

  test("a second tab shows the groups and cannot change them", async ({
    page,
    context,
  }) => {
    await groupOf(page, "Ada Sample").selectOption({ label: "Family" });
    await expectSaved(page);

    const second = await context.newPage();
    await second.goto(page.url());

    await expect(
      second.getByLabel("Group of Ada Sample", { exact: true }),
    ).toBeDisabled();
    await second.getByRole("button", { name: "Groups", exact: true }).click();
    const dialog = second.getByRole("dialog", { name: "Groups" });
    await expect(dialog).toContainText("They cannot be changed in this tab.");
    await expect(dialog.getByTestId("group-row")).toHaveCount(2);
    await expect(dialog.getByTestId("group-size").first()).toHaveText(
      "1 guest",
    );
    await expect(dialog.getByLabel("New group")).toHaveCount(0);
    await expect(
      dialog.getByLabel("Name of the group Family"),
    ).not.toBeEditable();
    await expect(dialog.getByLabel("Color of Family")).toBeDisabled();
    await expect(
      dialog.getByRole("button", { name: "Delete the group Family" }),
    ).toBeDisabled();
  });

  test("the groups are still there after a reload", async ({ page }) => {
    await groupOf(page, "Dario Example").selectOption({ label: "Friends" });
    await expectSaved(page);

    await page.reload();

    await expect(groupOf(page, "Dario Example")).toHaveValue(/.+/);
    await expect(
      groupOf(page, "Dario Example").locator("option:checked"),
    ).toHaveText("Friends");
  });

  test("the seating spreadsheet names the group of each guest", async ({
    page,
  }) => {
    await groupOf(page, "Ada Sample").selectOption({ label: "Family" });
    await page.getByRole("link", { name: "4. Export" }).click();

    const file = await downloadFrom(page, () =>
      page.getByRole("button", { name: "Download the seating (CSV)" }).click(),
    );

    expect(
      file.bytes.toString("utf8").slice(1).split("\r\n").slice(0, 3),
    ).toEqual([
      "first_name,last_name,group,meal,child,reduced_mobility,notes,reply,area,table,seat",
      "Ada,Sample,Family,,,,,,,,",
      "Bruno,Sample,,,,,,,,,",
    ]);
  });
});

test.describe("groups in the Seating step", () => {
  const tablePanel = (page: Page) => page.getByTestId("table-panel");
  const seatingGuests = (page: Page) => page.getByTestId("seating-guest");

  async function seatingOf(page: Page): Promise<Record<string, string>> {
    await expectSaved(page);
    const project = await readStoredProject(page, projectIdFromAddress(page));
    const guests = (project?.guests ?? []) as StoredGuest[];
    const tables = (project?.tables ?? []) as { id: string; label: string }[];
    const assignments = (project?.assignments ?? []) as {
      guestId: string;
      tableId: string;
      seatIndex?: number;
    }[];
    return Object.fromEntries(
      assignments.map((assignment) => {
        const guest = guests.find((each) => each.id === assignment.guestId);
        const table = tables.find((each) => each.id === assignment.tableId);
        return [
          `${guest?.firstName} ${guest?.lastName}`,
          `${table?.label}, seat ${(assignment.seatIndex ?? -1) + 1}`,
        ];
      }),
    );
  }

  test.beforeEach(async ({ page }) => {
    await addGroups(page, ["Family", "Friends"]);
    await selectGuests(page, [
      "Ada Sample",
      "Bruno Sample",
      "Carla Example",
      "Eva Test",
    ]);
    await page.getByRole("button", { name: "Move to group" }).click();
    await page.getByRole("menuitem", { name: "Family" }).click();
    await page.getByRole("link", { name: "2. Venue" }).click();
    await expect(
      page.getByTestId("venue-canvas").locator("canvas").first(),
    ).toBeVisible();
    await page.getByRole("button", { name: "Add table" }).click();
    await page
      .getByRole("menuitem", { name: /^Round, 150 cm, 8 seats$/ })
      .click();
    await page.getByRole("button", { name: "Add table" }).click();
    await page
      .getByRole("menuitem", { name: /^Round, 150 cm, 8 seats$/ })
      .click();
    await page.getByRole("link", { name: "3. Seating" }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Seating" }),
    ).toBeVisible();
  });

  test("each guest of a group carries its dot", async ({ page }) => {
    const ada = seatingGuests(page).filter({ hasText: "Ada Sample" });
    const dario = seatingGuests(page).filter({ hasText: "Dario Example" });

    await expect(ada.getByRole("img", { name: "Family" })).toBeVisible();
    await expect(dario.getByTestId("group-dot")).toHaveCount(0);
  });

  test("the list is narrowed to a group, and the counts follow", async ({
    page,
  }) => {
    const panel = page.getByTestId("guest-panel");

    await panel.getByLabel("Show group").selectOption({ label: "Family" });

    await expect(seatingGuests(page)).toHaveCount(4);
    await expect(panel.getByRole("button", { name: "All (4)" })).toBeVisible();
    await expect(
      panel.getByRole("button", { name: "Unseated (4)" }),
    ).toBeVisible();

    await panel.getByLabel("Show group").selectOption({ label: "No group" });
    await expect(seatingGuests(page)).toHaveCount(2);
    await expect(seatingGuests(page).first()).toContainText("Dario Example");
  });

  test("a group is seated at a table in one step, and Undo takes it back", async ({
    page,
  }) => {
    await tablePanel(page)
      .getByLabel("Table shown")
      .selectOption({ label: "Table 1" });

    await tablePanel(page)
      .getByRole("button", { name: "Seat a group here" })
      .click();
    await expect(page.getByRole("menuitem")).toHaveText([
      "Family (4 without a table)",
    ]);
    await page.getByRole("menuitem", { name: /^Family/ }).click();

    await expect(
      page.getByText("4 guests of Family got a seat at Table 1."),
    ).toBeVisible();
    expect(await seatingOf(page)).toEqual({
      "Ada Sample": "Table 1, seat 1",
      "Bruno Sample": "Table 1, seat 2",
      "Carla Example": "Table 1, seat 3",
      "Eva Test": "Table 1, seat 4",
    });
    await expect(
      tablePanel(page).getByRole("img", { name: "Family" }),
    ).toHaveCount(4);
    // Nobody of a group is left without a table, and the menu says so.
    await tablePanel(page)
      .getByRole("button", { name: "Seat a group here" })
      .click();
    await expect(page.getByRole("menuitem")).toHaveText([
      "Every guest of a group has a table.",
    ]);
    await expect(page.getByRole("menuitem")).toBeDisabled();
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: /^Undo/ }).click();
    expect(await seatingOf(page)).toEqual({});
  });

  test("a member who has a table already stays there", async ({ page }) => {
    const tableOfAda = page.getByLabel("Table of Ada Sample", { exact: true });
    await tableOfAda.focus();
    await tableOfAda.selectOption({ label: "Table 2 (8 free)" });
    await tablePanel(page)
      .getByLabel("Table shown")
      .selectOption({ label: "Table 1" });

    await tablePanel(page)
      .getByRole("button", { name: "Seat a group here" })
      .click();
    await page
      .getByRole("menuitem", { name: "Family (3 without a table)" })
      .click();

    await expect(
      page.getByText("3 guests of Family got a seat at Table 1."),
    ).toBeVisible();
    expect(await seatingOf(page)).toEqual({
      "Ada Sample": "Table 2, seat 0",
      "Bruno Sample": "Table 1, seat 1",
      "Carla Example": "Table 1, seat 2",
      "Eva Test": "Table 1, seat 3",
    });
  });
});
