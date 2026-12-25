/**
 * The reply of a guest together with the older features: seating rules,
 * the three filters at once, Undo and Redo, the import of duplicates,
 * seating a group, backup, restore and duplicate.
 */
import { expect, type Page, test } from "@playwright/test";

import {
  asReturningUser,
  chooseCardAction,
  expectSaved,
  openProjectList,
  projectCard,
  readStoredProject,
  writeStoredRecord,
} from "./support/app.ts";
import { downloadFrom } from "./support/files.ts";
import { hallPlan, type StoredPlan } from "./support/venues.ts";

test.use({ locale: "en-GB" });

test.beforeEach(async ({ context }) => {
  await asReturningUser(context);
});

type Plan = StoredPlan & {
  guests: (StoredPlan["guests"][number] & { groupId?: string })[];
};

/** Two tables of four seats with two guests each. */
function plan(): Plan {
  const hall = hallPlan({ tables: 2, guestsPerTable: 2 });
  hall.tables = hall.tables.map((table) => ({ ...table, capacity: 4 }));
  return hall;
}

function reply(stored: Plan, index: number, answer: "yes" | "no") {
  stored.guests = stored.guests.map((guest, position) =>
    position === index ? { ...guest, reply: answer } : guest,
  );
  if (answer === "no") {
    stored.assignments = stored.assignments.filter(
      (assignment) => assignment.guestId !== `g${index}`,
    );
  }
}

async function open(page: Page, stored: StoredPlan, step = "guests") {
  await openProjectList(page);
  await writeStoredRecord(page, stored.id, stored);
  await page.goto(`/#/projects/${stored.id}/${step}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

async function goTo(page: Page, step: "Guests" | "Seating" | "Export") {
  const number = { Guests: 1, Seating: 3, Export: 4 }[step];
  await page
    .getByRole("link", { name: new RegExp(`^${number}\\. ${step}`) })
    .click();
  await expect(
    page.getByRole("heading", { level: 1, name: step }),
  ).toBeVisible();
}

async function stored(page: Page, id = "hall") {
  await expectSaved(page);
  const project = (await readStoredProject(page, id)) as unknown as Plan;
  return {
    names: project.guests.map((guest) => guest.firstName),
    replies: project.guests.map((guest) => guest.reply ?? null),
    seated: project.assignments.map((assignment) => assignment.guestId),
  };
}

const replyOf = (page: Page, guest: number) =>
  page.getByLabel(`Reply of Guest ${guest} Sample`, { exact: true });
const rows = (page: Page) => page.getByTestId("guest-row");
const dialog = (page: Page) => page.getByRole("dialog");

async function importFile(page: Page, content: string) {
  await page.getByRole("button", { name: "Import guests" }).first().click();
  await dialog(page)
    .getByLabel("CSV file")
    .setInputFiles({
      name: "guests.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(content, "utf8"),
    });
}

async function confirmImport(page: Page) {
  await dialog(page)
    .getByRole("button", { name: /^Import \d+ guests?$/ })
    .click();
  await expect(dialog(page)).toBeHidden();
}

test.describe("a seating rule and a guest who is not coming", () => {
  test("the broken rule asks for nothing once one of the two says no", async ({
    page,
  }) => {
    const hall = plan();
    // Guests 1 and 2 share Table 1 and should sit apart.
    hall.rules = [{ id: "r1", kind: "apart", guestIds: ["g0", "g1"] }];
    await open(page, hall, "seating");
    await expect(page.getByTestId("seating-status")).toContainText(
      "1 seating rule is broken",
    );

    await goTo(page, "Guests");
    await replyOf(page, 2).selectOption("Not coming");
    await page.getByRole("button", { name: /^Seating rules/ }).click();

    await expect(dialog(page).getByText("Not coming")).toBeVisible();
    await expect(dialog(page).getByText("Broken")).toHaveCount(0);
    await dialog(page).getByRole("button", { name: "Done" }).click();
    await goTo(page, "Seating");
    await expect(page.getByTestId("seating-status")).not.toContainText("rule");
    await expect(page.getByTestId("guest-conflict")).toHaveCount(0);
    await goTo(page, "Export");
    await expect(page.getByTestId("export-checklist")).not.toContainText(
      "seating rule",
    );
  });

  test("the rule counts again when the guest comes after all", async ({
    page,
  }) => {
    const hall = plan();
    hall.rules = [{ id: "r1", kind: "together", guestIds: ["g0", "g2"] }];
    reply(hall, 2, "no");
    await open(page, hall);

    await replyOf(page, 3).selectOption("Coming");
    await page.getByRole("button", { name: /^Seating rules/ }).click();

    // The guest has no table again, so nothing can be said yet.
    await expect(dialog(page).getByText("Not seated yet")).toBeVisible();
  });

  test("a rule can be made with a guest who is not coming", async ({
    page,
  }) => {
    const hall = plan();
    reply(hall, 1, "no");
    await open(page, hall);
    await page.getByLabel("Select Guest 1 Sample").check();
    await page.getByLabel("Select Guest 2 Sample").check();

    await page.getByRole("button", { name: "Keep together" }).click();

    await expect(page.getByText(/^Rule added:/)).toBeVisible();
    await page.getByRole("button", { name: /^Seating rules \(1\)/ }).click();
    await expect(dialog(page).getByText("Not coming")).toBeVisible();
  });
});

test.describe("the three filters of the guest list together", () => {
  function filtered(): Plan {
    const hall = hallPlan({ tables: 2, guestsPerTable: 4 }) as Plan;
    hall.groups = [{ id: "family", name: "Family", color: "red" }];
    hall.guests = hall.guests.map((guest, index) => ({
      ...guest,
      ...(index < 4 ? { groupId: "family" } : {}),
      ...([0, 1, 4].includes(index) ? { reply: "yes" } : {}),
    }));
    return hall;
  }

  test("the selection and its delete act on the guests in sight only", async ({
    page,
  }) => {
    await open(page, filtered());
    await page.getByLabel("Search guests").fill("guest");
    await page.getByLabel("Show group").selectOption({ label: "Family (4)" });
    await page.getByLabel("Show reply").selectOption("Coming (3)");
    await expect(rows(page)).toHaveCount(2);

    await page.getByLabel("Select all guests").check();
    await page.getByRole("button", { name: "Delete selected" }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete" })
      .click();

    await expect(page.getByText("2 guests deleted.")).toBeVisible();
    expect((await stored(page)).names).toEqual([
      "Guest 3",
      "Guest 4",
      "Guest 5",
      "Guest 6",
      "Guest 7",
      "Guest 8",
    ]);
    await expect(page.getByText("No guest matches")).toBeVisible();
  });

  test("a guest who is not coming is deleted under the filter that shows them", async ({
    page,
  }) => {
    const hall = filtered();
    reply(hall, 6, "no");
    await open(page, hall);
    await page.getByLabel("Show reply").selectOption("Not coming (1)");
    await expect(page.getByTestId("guest-count")).toHaveText(
      "8 guests, 1 not coming",
    );

    await page.getByRole("button", { name: "Delete Guest 7 Sample" }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Delete" })
      .click();

    await expect(page.getByTestId("guest-count")).toHaveText("7 guests");
    await expect(page.getByText("No guest matches this choice.")).toBeVisible();
    await expect(
      page.getByLabel("Show reply").locator("option").last(),
    ).toHaveText("Not coming (0)");
  });

  test("the reply of a selection is taken back to none", async ({ page }) => {
    await open(page, filtered());
    await page.getByLabel("Show reply").selectOption("Coming (3)");
    await page.getByLabel("Select all guests").check();

    await page.getByRole("button", { name: "Set reply" }).click();
    await page.getByRole("menuitem", { name: "No reply yet" }).click();

    await expect(
      page.getByText('The reply of 3 guests is now "No reply yet".'),
    ).toBeVisible();
    expect((await stored(page)).replies).toEqual(Array(8).fill(null));
  });
});

test.describe("Undo and Redo of a reply", () => {
  test("Redo takes the seat away again with the reply", async ({ page }) => {
    await open(page, plan());
    await replyOf(page, 2).selectOption("Not coming");

    await page.getByRole("button", { name: /^Undo/ }).click();
    await expect(replyOf(page, 2)).toHaveValue("");
    await page.getByRole("button", { name: /^Redo/ }).click();

    await expect(replyOf(page, 2)).toHaveValue("no");
    expect(await stored(page)).toMatchObject({
      replies: [null, "no", null, null],
      seated: ["g0", "g2", "g3"],
    });
  });

  test("on the Seating step the guest comes back to the list and leaves it again", async ({
    page,
  }) => {
    await open(page, plan());
    await replyOf(page, 2).selectOption("Not coming");
    await goTo(page, "Seating");
    const row = page.getByLabel("Table of Guest 2 Sample");
    await expect(row).toHaveCount(0);

    await page.getByRole("button", { name: /^Undo/ }).click();
    await expect(row).toBeVisible();
    await expect(page.getByTestId("seated-count")).toHaveText("4 seated");
    await page
      .getByRole("button", { name: "Show Guest 2 Sample on the layout" })
      .click();
    await page.getByRole("button", { name: /^Redo/ }).click();

    await expect(row).toHaveCount(0);
    await expect(page.getByTestId("seated-count")).toHaveText("3 seated");
    await expect(page.getByTestId("not-coming-note")).toBeVisible();
    // The step still works after the selected guest left the list.
    await page.getByLabel("Table of Guest 1 Sample").focus();
    await expect(page.getByLabel("Table of Guest 1 Sample")).toBeEnabled();
  });
});

test.describe("the Seating step when every guest said no", () => {
  test("lists nobody, counts nobody and offers no automatic seating", async ({
    page,
  }) => {
    const hall = plan();
    hall.guests = hall.guests.map((guest) => ({ ...guest, reply: "no" }));
    hall.assignments = [];
    await open(page, hall, "seating");

    await expect(page.getByTestId("not-coming-note")).toHaveText(
      "4 guests are not coming and are not listed here.",
    );
    await expect(page.getByTestId("seating-status")).toContainText("0 guests");
    await expect(page.getByTestId("seating-status")).not.toContainText(
      "Everyone is seated",
    );
    await expect(page.locator('select[aria-label^="Table of"]')).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Seat the remaining guests" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: /^3\. Seating/ }),
    ).not.toHaveAccessibleName(/complete/);
  });
});

test.describe("seating a group at a table", () => {
  test("seats as many as fit, says how many did not, and then says the table is full", async ({
    page,
  }) => {
    const hall = hallPlan({ tables: 1, guestsPerTable: 6 }) as Plan;
    hall.tables = hall.tables.map((table) => ({ ...table, capacity: 4 }));
    hall.groups = [{ id: "family", name: "Family", color: "red" }];
    hall.guests = hall.guests.map((guest, index) => ({
      ...guest,
      groupId: "family",
      // The last guest is not coming and waits for no seat.
      ...(index === 5 ? { reply: "no" } : {}),
    }));
    hall.assignments = [];
    await open(page, hall, "seating");
    const panel = page.getByTestId("table-panel");
    await panel.getByLabel("Table shown").selectOption({ label: "Table 1" });

    await panel.getByRole("button", { name: "Seat a group here" }).click();
    await page
      .getByRole("menuitem", { name: "Family (5 without a table)" })
      .click();

    await expect(
      page.getByText("4 guests of Family got a seat at Table 1."),
    ).toBeVisible();
    await expect(page.getByText("1 more did not fit.")).toBeVisible();
    await expect(panel.getByText("Full", { exact: true })).toBeVisible();
    await panel.getByRole("button", { name: "Seat a group here" }).click();
    await expect(page.getByText("This table is full.")).toBeVisible();
  });
});

test.describe("importing a file with replies", () => {
  test("a duplicate of a seated guest is skipped and changes nothing", async ({
    page,
  }) => {
    await open(page, plan());
    await importFile(
      page,
      [
        "first name,last name,reply",
        "Guest 1,Sample,no",
        "New,Person,yes",
      ].join("\n"),
    );

    await expect(dialog(page)).toContainText("1 duplicate");
    await expect(dialog(page)).toContainText("They are skipped.");
    await confirmImport(page);

    await expect(replyOf(page, 1)).toHaveValue("");
    await expect(page.getByLabel("Reply of New Person")).toHaveValue("yes");
    expect(await stored(page)).toMatchObject({
      replies: [null, null, null, null, "yes"],
      seated: ["g0", "g1", "g2", "g3"],
    });
  });

  test("a duplicate that is added as well is a new guest with its own reply", async ({
    page,
  }) => {
    await open(page, plan());
    await importFile(
      page,
      ["first name,last name,reply", "Guest 1,Sample,no"].join("\n"),
    );
    await dialog(page)
      .getByRole("checkbox", { name: "Add the duplicates as well" })
      .check();

    await expect(dialog(page)).toContainText("They are added as well.");
    await expect(dialog(page)).not.toContainText("They are skipped.");
    await confirmImport(page);

    // The guest who was there keeps the seat and has not replied.
    expect(await stored(page)).toMatchObject({
      names: ["Guest 1", "Guest 2", "Guest 3", "Guest 4", "Guest 1"],
      replies: [null, null, null, null, "no"],
      seated: ["g0", "g1", "g2", "g3"],
    });
    await expect(page.getByTestId("guest-count")).toHaveText(
      "5 guests, 1 not coming",
    );
  });

  test("Italian column names and words are read in the Italian interface", async ({
    page,
  }) => {
    const hall = hallPlan({ tables: 1, guestsPerTable: 0 });
    await open(page, hall);
    await page.getByRole("button", { name: "Language" }).click();
    await page.getByRole("menuitemradio", { name: "Italiano" }).click();
    await page
      .getByRole("button", { name: "Importa invitati" })
      .first()
      .click();
    await dialog(page)
      .getByLabel("File CSV")
      .setInputFiles({
        name: "invitati.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(
          [
            "Nome;Cognome;Presenza",
            "Ada;Sample;Sì",
            "Bruno;Example;Non viene",
            "Carla;Test;forse",
          ].join("\n"),
          "utf8",
        ),
      });

    await expect(dialog(page)).toContainText("Viene");
    await expect(dialog(page)).toContainText("Non viene");
    await dialog(page)
      .getByRole("button", { name: /^Importa \d+ invitati$/ })
      .click();

    await expect(page.getByLabel("Risposta di Ada Sample")).toHaveValue("yes");
    await expect(page.getByLabel("Risposta di Bruno Example")).toHaveValue(
      "no",
    );
    await expect(page.getByLabel("Risposta di Carla Test")).toHaveValue("");
  });

  test("the reply column of a file without a header row is chosen by hand", async ({
    page,
  }) => {
    const hall = hallPlan({ tables: 1, guestsPerTable: 0 });
    await open(page, hall);
    await importFile(page, ["Ada,Sample,no", "Bruno,Example,yes"].join("\n"));

    await dialog(page).getByLabel("Use of Column 3").selectOption("reply");
    await expect(dialog(page)).toContainText("Not coming");
    await confirmImport(page);

    expect((await stored(page)).replies).toEqual(["no", "yes"]);
  });
});

test.describe("copies of a plan with replies", () => {
  function replied(): Plan {
    const hall = plan();
    reply(hall, 0, "yes");
    reply(hall, 1, "no");
    return hall;
  }

  test("a backup file restores twice with the replies and the freed seat", async ({
    page,
  }) => {
    await open(page, replied());
    await page.getByRole("link", { name: "Seat planner" }).click();
    const file = await downloadFrom(page, () =>
      chooseCardAction(page, "Hall plan", "Back up"),
    );
    await expect(
      page.getByText("Backup downloaded with 1 project."),
    ).toBeVisible();

    for (const copy of ["Hall plan (2)", "Hall plan (3)"]) {
      await page.getByTestId("restore-file-input").setInputFiles({
        name: file.fileName,
        mimeType: "application/json",
        buffer: file.bytes,
      });
      await expect(projectCard(page, copy)).toBeVisible();
    }
    await projectCard(page, "Hall plan (3)")
      .getByRole("link", { name: "Open" })
      .click();

    await expect(replyOf(page, 1)).toHaveValue("yes");
    await expect(replyOf(page, 2)).toHaveValue("no");
    await expect(page.getByTestId("guest-count")).toHaveText(
      "4 guests, 1 not coming",
    );
    await expect(rows(page).nth(1).getByTestId("guest-place")).toHaveText(
      "Not coming",
    );
  });

  test("a file from elsewhere that seats a guest who is not coming is put right", async ({
    page,
  }) => {
    const hall = plan();
    hall.guests = hall.guests.map((guest, index) =>
      index === 1 ? { ...guest, reply: "no" } : guest,
    );
    await openProjectList(page);

    await page.getByTestId("restore-file-input").setInputFiles({
      name: "edited.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(hall), "utf8"),
    });
    await projectCard(page, "Hall plan")
      .getByRole("link", { name: "Open" })
      .click();

    await expect(rows(page).nth(1).getByTestId("guest-place")).toHaveText(
      "Not coming",
    );
    await goTo(page, "Seating");
    await expect(page.getByTestId("seated-count")).toHaveText("3 seated");
  });

  test("a duplicate of the project keeps the replies", async ({ page }) => {
    await open(page, replied());
    await page.getByRole("link", { name: "Seat planner" }).click();

    await chooseCardAction(page, "Hall plan", "Duplicate");
    await expect(page.getByText("Project duplicated.")).toBeVisible();
    await projectCard(page, "Hall plan (2)")
      .getByRole("link", { name: "Open" })
      .click();

    await expect(replyOf(page, 1)).toHaveValue("yes");
    await expect(replyOf(page, 2)).toHaveValue("no");
  });
});
