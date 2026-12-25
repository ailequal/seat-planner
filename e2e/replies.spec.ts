/**
 * The reply of each guest to the invitation: none yet, coming or not
 * coming. It is set in the guest list, a guest who is not coming leaves the
 * plan without leaving the list, and the files follow.
 */
import { expect, type Page, test } from "@playwright/test";

import {
  asReturningUser,
  expectSaved,
  openProjectList,
  projectCard,
  readStoredProject,
  writeStoredRecord,
} from "./support/app.ts";
import { downloadFrom, pdfText } from "./support/files.ts";
import { hallPlan, type StoredPlan } from "./support/venues.ts";

// A region that prints on A4.
test.use({ locale: "en-GB" });

test.beforeEach(async ({ context }) => {
  await asReturningUser(context);
});

type Step = "guests" | "venue" | "seating" | "export";

/**
 * Two tables of four seats. Guests 1 and 2 sit at Table 1, guest 3 at
 * Table 2, and guest 4 has no table.
 */
function plan(): StoredPlan {
  const hall = hallPlan({ tables: 2, guestsPerTable: 2 });
  hall.tables = hall.tables.map((table) => ({ ...table, capacity: 4 }));
  hall.assignments = hall.assignments.filter(
    (assignment) => assignment.guestId !== "g3",
  );
  return hall;
}

/** Notes the reply of the guest at a position of the list. */
function reply(stored: StoredPlan, index: number, answer: "yes" | "no") {
  stored.guests = stored.guests.map((guest, position) =>
    position === index ? { ...guest, reply: answer } : guest,
  );
}

/** Puts a plan into storage and opens one of its steps. */
async function open(page: Page, stored: StoredPlan, step: Step = "guests") {
  await openProjectList(page);
  await writeStoredRecord(page, stored.id, stored);
  await page.goto(`/#/projects/${stored.id}/${step}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

async function goTo(
  page: Page,
  step: "Guests" | "Venue" | "Seating" | "Export",
) {
  const number = { Guests: 1, Venue: 2, Seating: 3, Export: 4 }[step];
  await page
    .getByRole("link", { name: new RegExp(`^${number}\\. ${step}`) })
    .click();
  await expect(
    page.getByRole("heading", { level: 1, name: step }),
  ).toBeVisible();
}

const replyOf = (page: Page, guest: number) =>
  page.getByLabel(`Reply of Guest ${guest} Sample`, { exact: true });
const rowOf = (page: Page, guest: number) =>
  page.getByTestId("guest-row").filter({
    has: page.getByLabel(`Reply of Guest ${guest} Sample`, { exact: true }),
  });
const rows = (page: Page) => page.getByTestId("guest-row");

async function stored(page: Page, id = "hall") {
  await expectSaved(page);
  const project = (await readStoredProject(page, id)) as unknown as StoredPlan;
  return {
    replies: project.guests.map((guest) => guest.reply ?? null),
    seated: project.assignments.map((assignment) => assignment.guestId),
    schemaVersion: project.schemaVersion,
  };
}

const download = (page: Page, name: string) =>
  downloadFrom(page, () => page.getByRole("button", { name }).click());

test.describe("in the guest list", () => {
  test("every guest starts without a reply", async ({ page }) => {
    await open(page, plan());

    for (const guest of [1, 2, 3, 4]) {
      await expect(replyOf(page, guest)).toHaveValue("");
    }
    await expect(replyOf(page, 1).locator("option")).toHaveText([
      "No reply yet",
      "Coming",
      "Not coming",
    ]);
    await expect(page.getByTestId("guest-count")).toHaveText("4 guests");
  });

  test("a guest who is coming keeps the seat", async ({ page }) => {
    await open(page, plan());

    await replyOf(page, 1).selectOption("Coming");

    await expect(rowOf(page, 1).getByTestId("guest-place")).toHaveText(
      "Table 1, seat 1",
    );
    expect(await stored(page)).toMatchObject({
      replies: ["yes", null, null, null],
      seated: ["g0", "g1", "g2"],
    });
  });

  test("a guest who is not coming stays in the list and leaves the table", async ({
    page,
  }) => {
    await open(page, plan());

    await replyOf(page, 2).selectOption("Not coming");

    await expect(
      page.getByText("Guest 2 Sample is not coming and left Table 1."),
    ).toBeVisible();
    await expect(rows(page)).toHaveCount(4);
    await expect(rowOf(page, 2)).toHaveAttribute("data-reply", "no");
    await expect(rowOf(page, 2).getByTestId("guest-place")).toHaveText(
      "Not coming",
    );
    await expect(page.getByTestId("guest-count")).toHaveText(
      "4 guests, 1 not coming",
    );
    expect(await stored(page)).toMatchObject({
      replies: [null, "no", null, null],
      seated: ["g0", "g2"],
    });
  });

  test("a guest without a table who is not coming gets no message about one", async ({
    page,
  }) => {
    await open(page, plan());

    await replyOf(page, 4).selectOption("Not coming");

    await expect(rowOf(page, 4).getByTestId("guest-place")).toHaveText(
      "Not coming",
    );
    await expect(page.getByText(/is not coming and left/)).toHaveCount(0);
  });

  test("one Undo gives back the reply and the seat", async ({ page }) => {
    await open(page, plan());
    await replyOf(page, 2).selectOption("Not coming");
    await expect(replyOf(page, 2)).toHaveValue("no");

    await page.getByRole("button", { name: /^Undo/ }).click();

    await expect(replyOf(page, 2)).toHaveValue("");
    await expect(rowOf(page, 2).getByTestId("guest-place")).toHaveText(
      "Table 1, seat 2",
    );
    expect(await stored(page)).toMatchObject({
      replies: [null, null, null, null],
      seated: ["g0", "g1", "g2"],
    });
  });

  test("a guest who comes after all has to be seated again", async ({
    page,
  }) => {
    await open(page, plan());
    await replyOf(page, 2).selectOption("Not coming");

    await replyOf(page, 2).selectOption("Coming");

    await expect(rowOf(page, 2).getByTestId("guest-place")).toHaveText(
      "No table yet",
    );
    await expect(page.getByTestId("guest-count")).toHaveText("4 guests");
  });

  test("the reply is chosen with the keyboard", async ({ page }) => {
    await open(page, plan());

    await replyOf(page, 1).focus();
    await page.keyboard.press("ArrowDown");

    await expect(replyOf(page, 1)).toHaveValue("yes");
    expect((await stored(page)).replies[0]).toBe("yes");
  });

  test("the reply survives a reload right after it is chosen", async ({
    page,
  }) => {
    await open(page, plan());

    await replyOf(page, 3).selectOption("Not coming");
    await page.reload();

    await expect(replyOf(page, 3)).toHaveValue("no");
    expect(await stored(page)).toMatchObject({
      replies: [null, null, "no", null],
      seated: ["g0", "g1"],
    });
  });
});

test.describe("the reply filter", () => {
  test("counts each reply and narrows the list to one", async ({ page }) => {
    const hall = plan();
    reply(hall, 0, "yes");
    reply(hall, 3, "no");
    await open(page, hall);
    const filter = page.getByLabel("Show reply");

    await expect(filter.locator("option")).toHaveText([
      "All replies",
      "No reply yet (2)",
      "Coming (1)",
      "Not coming (1)",
    ]);

    await filter.selectOption("Not coming (1)");
    await expect(rows(page)).toHaveCount(1);
    await expect(replyOf(page, 4)).toBeVisible();

    await filter.selectOption("No reply yet (2)");
    await expect(rows(page)).toHaveCount(2);
    await expect(replyOf(page, 2)).toBeVisible();
    await expect(replyOf(page, 3)).toBeVisible();

    await filter.selectOption("All replies");
    await expect(rows(page)).toHaveCount(4);
  });

  test("keeps the row in use until the focus leaves it", async ({ page }) => {
    await open(page, plan());
    await page.getByLabel("Show reply").selectOption("No reply yet (4)");

    await replyOf(page, 2).focus();
    await replyOf(page, 2).selectOption("Coming");

    // The guest no longer matches the filter, and is still there to see.
    await expect(replyOf(page, 2)).toBeVisible();
    await expect(page.getByLabel("Show reply").locator("option")).toContainText(
      ["No reply yet (3)", "Coming (1)"],
    );

    await page.getByLabel("Search guests").focus();
    await expect(replyOf(page, 2)).toBeHidden();
    await expect(rows(page)).toHaveCount(3);
  });

  test("limits what the selection acts on", async ({ page }) => {
    const hall = plan();
    reply(hall, 0, "yes");
    await open(page, hall);
    await page.getByLabel("Show reply").selectOption("No reply yet (3)");

    await page.getByLabel("Select all guests").check();
    await page.getByRole("button", { name: "Set reply" }).click();
    await page.getByRole("menuitem", { name: "Not coming" }).click();

    await expect(
      page.getByText(
        'The reply of 3 guests is now "Not coming". 2 guests left their table.',
      ),
    ).toBeVisible();
    expect(await stored(page)).toMatchObject({
      replies: ["yes", "no", "no", "no"],
      seated: ["g0"],
    });
  });
});

test.describe("for a selection", () => {
  test("the reply of several guests is set in one step, and undone in one", async ({
    page,
  }) => {
    await open(page, plan());
    await page.getByLabel("Select Guest 1 Sample").check();
    await page.getByLabel("Select Guest 4 Sample").check();

    await page.getByRole("button", { name: "Set reply" }).click();
    await expect(page.getByRole("menuitem")).toHaveText([
      "Coming",
      "Not coming",
      "No reply yet",
    ]);
    await page.getByRole("menuitem", { name: "Coming", exact: true }).click();

    await expect(
      page.getByText('The reply of 2 guests is now "Coming".'),
    ).toBeVisible();
    expect((await stored(page)).replies).toEqual(["yes", null, null, "yes"]);

    await page.getByRole("button", { name: /^Undo/ }).click();
    expect((await stored(page)).replies).toEqual([null, null, null, null]);
  });

  test("the menu works with the keyboard and gives the focus back", async ({
    page,
  }) => {
    await open(page, plan());
    await page.getByLabel("Select Guest 3 Sample").check();
    const button = page.getByRole("button", { name: "Set reply" });

    await button.focus();
    await page.keyboard.press("Enter");
    // The menu opens with the focus on its first choice.
    await expect(
      page.getByRole("menuitem", { name: "Coming", exact: true }),
    ).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(
      page.getByRole("menuitem", { name: "Not coming" }),
    ).toBeFocused();
    await page.keyboard.press("Enter");

    await expect(
      page.getByText(
        'The reply of 1 guest is now "Not coming". 1 guest left their table.',
      ),
    ).toBeVisible();
    await expect(button).toBeFocused();
    expect(await stored(page)).toMatchObject({
      replies: [null, null, "no", null],
      seated: ["g0", "g1"],
    });
  });

  test("says nothing and changes nothing when every guest has that reply", async ({
    page,
  }) => {
    const hall = plan();
    hall.guests = hall.guests.map((guest) => ({ ...guest, reply: "yes" }));
    await open(page, hall);
    await page.getByLabel("Select all guests").check();

    await page.getByRole("button", { name: "Set reply" }).click();
    await page.getByRole("menuitem", { name: "Coming", exact: true }).click();

    await expect(page.getByText(/The reply of/)).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Undo/ })).toBeDisabled();
  });
});

test.describe("in the other steps", () => {
  test("a guest who is not coming is not a guest to seat", async ({ page }) => {
    const hall = plan();
    reply(hall, 1, "no");
    hall.assignments = hall.assignments.filter(
      (assignment) => assignment.guestId !== "g1",
    );
    await open(page, hall, "seating");

    await expect(page.getByLabel("Table of Guest 1 Sample")).toBeVisible();
    await expect(page.getByLabel("Table of Guest 2 Sample")).toHaveCount(0);
    await expect(page.getByTestId("not-coming-note")).toHaveText(
      "1 guest is not coming and is not listed here.",
    );
    const status = page.getByTestId("seating-status");
    await expect(status).toContainText("3 guests");
    await expect(page.getByTestId("not-coming-count")).toHaveText(
      "1 not coming",
    );
    await expect(page.getByTestId("seated-count")).toHaveText("2 seated");
    await expect(page.getByTestId("unseated-count")).toHaveText("1 unseated");

    await page
      .getByRole("button", { name: "Seat the remaining guests" })
      .click();

    expect(await stored(page)).toMatchObject({
      seated: ["g0", "g2", "g3"],
    });
    await expect(page.getByTestId("unseated-count")).toHaveText("0 unseated");
  });

  test("the plan needs seats and tables for the others only", async ({
    page,
  }) => {
    // Two seats for three guests, two of them seated.
    const hall = hallPlan({ tables: 1, guestsPerTable: 3 });
    hall.tables = hall.tables.map((table) => ({ ...table, capacity: 2 }));
    hall.assignments = hall.assignments.slice(0, 2);
    await open(page, hall, "venue");
    const venue = page.getByRole("link", { name: /^2\. Venue/ });
    const seating = page.getByRole("link", { name: /^3\. Seating/ });

    await expect(page.getByTestId("venue-status")).toContainText(
      "2 seats for 3 guests",
    );
    await expect(page.getByTestId("venue-status")).toContainText(
      "1 seat missing",
    );
    await expect(venue).not.toHaveAccessibleName(/complete/);
    await expect(seating).not.toHaveAccessibleName(/complete/);

    await goTo(page, "Guests");
    await replyOf(page, 3).selectOption("Not coming");

    await expect(venue).toHaveAccessibleName(/complete/);
    await expect(seating).toHaveAccessibleName(/complete/);
    await goTo(page, "Venue");
    await expect(page.getByTestId("venue-status")).toContainText(
      "2 seats for 2 guests",
    );
    await expect(page.getByTestId("venue-status")).not.toContainText("missing");
  });

  test("the group of a table is seated without its member who is not coming", async ({
    page,
  }) => {
    const hall = plan() as StoredPlan & {
      guests: (StoredPlan["guests"][number] & { groupId?: string })[];
    };
    hall.groups = [{ id: "family", name: "Family", color: "red" }];
    hall.guests = hall.guests.map((guest, index) => ({
      ...guest,
      groupId: "family",
      ...(index === 3 ? { reply: "no" } : {}),
    }));
    hall.assignments = [];
    await open(page, hall, "seating");
    const panel = page.getByTestId("table-panel");
    await panel.getByLabel("Table shown").selectOption({ label: "Table 1" });

    await panel.getByRole("button", { name: "Seat a group here" }).click();
    // Three of the four members wait for a table.
    await page
      .getByRole("menuitem", { name: "Family (3 without a table)" })
      .click();

    expect((await stored(page)).seated).toEqual(["g0", "g1", "g2"]);
  });
});

test.describe("in the exported files", () => {
  async function declined(page: Page) {
    const hall = plan();
    reply(hall, 0, "yes");
    reply(hall, 1, "no");
    hall.assignments = hall.assignments.filter(
      (assignment) => assignment.guestId !== "g1",
    );
    await open(page, hall, "export");
  }

  test("the checklist counts the guests who have not replied", async ({
    page,
  }) => {
    await declined(page);

    const items = page.getByTestId("checklist-item");
    await expect(items).toContainText([
      "2 guests have not replied yet.",
      "1 guest has no table.",
    ]);
    await items
      .filter({ hasText: "have not replied" })
      .getByRole("link", { name: "Go to Guests" })
      .click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Guests" }),
    ).toBeVisible();
  });

  test("the checklist says nothing about replies in a plan that notes none", async ({
    page,
  }) => {
    await open(page, plan(), "export");

    await expect(page.getByTestId("checklist-item")).toHaveText([
      /1 guest has no table\./,
    ]);
  });

  test("the checklist does not call a list empty where everyone said no", async ({
    page,
  }) => {
    const hall = plan();
    hall.guests = hall.guests.map((guest) => ({ ...guest, reply: "no" }));
    hall.assignments = [];
    await open(page, hall, "export");

    await expect(page.getByTestId("checklist-item")).toHaveText([
      /Every guest said no to the invitation\./,
    ]);
    await expect(page.getByText("There are no guests yet.")).toHaveCount(0);
  });

  test("the meal option of the place cards looks at the guests who may come", async ({
    page,
  }) => {
    const hall = plan() as StoredPlan & {
      guests: (StoredPlan["guests"][number] & { meal?: string })[];
    };
    hall.guests = hall.guests.map((guest, index) =>
      index === 1 ? { ...guest, reply: "no", meal: "Fish" } : guest,
    );
    hall.assignments = hall.assignments.filter(
      (assignment) => assignment.guestId !== "g1",
    );
    await open(page, hall, "export");

    await expect(
      page.getByRole("button", { name: "Download the place cards (PDF)" }),
    ).toBeVisible();
    await expect(
      page.getByRole("checkbox", { name: "Print the meal on the cards" }),
    ).toHaveCount(0);
  });

  test("the printed files leave out the guest who is not coming", async ({
    page,
  }) => {
    await declined(page);

    const guests = pdfText(
      (await download(page, "Download the guest list (PDF)")).bytes,
    );
    const cards = pdfText(
      (await download(page, "Download the place cards (PDF)")).bytes,
    );
    const catering = pdfText(
      (await download(page, "Download the catering sheet (PDF)")).bytes,
    );
    const tables = pdfText(
      (await download(page, "Download the tables (PDF)")).bytes,
    );
    const chart = pdfText(
      (await download(page, "Download the seating chart (PDF)")).bytes,
    );
    const layout = pdfText(
      (await download(page, "Download the layout (PDF)")).bytes,
    );

    for (const text of [guests, cards, catering, tables, chart, layout]) {
      expect(text.join(" ")).toContain("Guest 1");
      expect(text.join(" ")).not.toContain("Guest 2");
    }
    // Three cards: two guests with a table and one without.
    expect(cards.filter((piece) => /^Guest \d Sample$/.test(piece))).toEqual([
      "Guest 1 Sample",
      "Guest 3 Sample",
      "Guest 4 Sample",
    ]);
    // The kitchen cooks for three.
    const total = catering.indexOf("Guests");
    expect(catering[total + 1]).toBe("3");
    expect(layout).toContain("Guests: 3   Seated: 2   Tables: 2   Seats: 8");
  });

  test("the spreadsheet holds the reply of everyone, and no place for a no", async ({
    page,
  }) => {
    await declined(page);

    const file = await download(page, "Download the seating (CSV)");

    expect(file.bytes.toString("utf8").slice(1).split("\r\n")).toEqual([
      "first_name,last_name,group,meal,child,reduced_mobility,notes,reply,area,table,seat",
      "Guest 1,Sample,,,,,,yes,Hall,Table 1,1",
      "Guest 2,Sample,,,,,,no,,,",
      "Guest 3,Sample,,,,,,,Hall,Table 2,1",
      "Guest 4,Sample,,,,,,,,,",
      "",
    ]);
  });
});

test.describe("from a file", () => {
  const dialog = (page: Page) => page.getByRole("dialog");

  test("the import reads a reply column and shows what it found", async ({
    page,
  }) => {
    const hall = hallPlan({ tables: 1, guestsPerTable: 0 });
    await open(page, hall);
    await page.getByRole("button", { name: "Import guests" }).first().click();
    await dialog(page)
      .getByLabel("CSV file")
      .setInputFiles({
        name: "guests.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(
          [
            "first name,last name,rsvp",
            "Ada,Sample,yes",
            "Bruno,Example,Declined",
            "Carla,Test,maybe",
            "Dario,Demo,",
          ].join("\n"),
          "utf8",
        ),
      });

    await expect(dialog(page).getByLabel("Use of rsvp")).toHaveValue("reply");
    await expect(dialog(page)).toContainText("Coming");
    await expect(dialog(page)).toContainText("Not coming");
    await dialog(page)
      .getByRole("button", { name: /^Import \d+ guests?$/ })
      .click();
    await expect(dialog(page)).toBeHidden();

    await expect(page.getByLabel("Reply of Ada Sample")).toHaveValue("yes");
    await expect(page.getByLabel("Reply of Bruno Example")).toHaveValue("no");
    await expect(page.getByLabel("Reply of Carla Test")).toHaveValue("");
    await expect(page.getByLabel("Reply of Dario Demo")).toHaveValue("");
    await expect(page.getByTestId("guest-count")).toHaveText(
      "4 guests, 1 not coming",
    );
    expect((await stored(page)).replies).toEqual(["yes", "no", null, null]);
  });

  test("the spreadsheet of a plan imports into another with the same replies", async ({
    page,
  }) => {
    const hall = plan();
    reply(hall, 0, "yes");
    reply(hall, 1, "no");
    hall.assignments = [];
    await open(page, hall, "export");
    const file = await download(page, "Download the seating (CSV)");
    const empty = hallPlan({ tables: 1, guestsPerTable: 0 });
    empty.id = "second";
    empty.name = "Second plan";
    await open(page, empty);

    await page.getByRole("button", { name: "Import guests" }).first().click();
    await dialog(page).getByLabel("CSV file").setInputFiles({
      name: file.fileName,
      mimeType: "text/csv",
      buffer: file.bytes,
    });
    await dialog(page)
      .getByRole("button", { name: /^Import \d+ guests?$/ })
      .click();
    await expect(dialog(page)).toBeHidden();

    expect((await stored(page, "second")).replies).toEqual([
      "yes",
      "no",
      null,
      null,
    ]);
  });
});

test.describe("a project saved before replies existed", () => {
  test("opens with its guests and seats, and is saved in the new format", async ({
    page,
  }) => {
    const old = plan();
    old.schemaVersion = 2;
    await open(page, old);

    await expect(rows(page)).toHaveCount(4);
    await expect(replyOf(page, 1)).toHaveValue("");
    await expect(rowOf(page, 1).getByTestId("guest-place")).toHaveText(
      "Table 1, seat 1",
    );
    expect(await stored(page)).toEqual({
      replies: [null, null, null, null],
      seated: ["g0", "g1", "g2"],
      schemaVersion: 3,
    });
  });

  test("a backup file of the old format restores, and takes a reply", async ({
    page,
  }) => {
    const old = plan();
    old.schemaVersion = 2;
    await openProjectList(page);

    await page.getByTestId("restore-file-input").setInputFiles({
      name: "old-backup.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(old), "utf8"),
    });
    await projectCard(page, "Hall plan")
      .getByRole("link", { name: "Open" })
      .click();
    await goTo(page, "Guests");
    await replyOf(page, 1).selectOption("Not coming");

    await expect(page.getByTestId("guest-count")).toHaveText(
      "4 guests, 1 not coming",
    );
  });
});

test.describe("a second tab on the project", () => {
  test("shows the replies and cannot change them", async ({
    page,
    context,
  }) => {
    const hall = plan();
    reply(hall, 1, "no");
    await open(page, hall);
    const second = await context.newPage();
    await second.goto(`/#/projects/${hall.id}/guests`);

    await expect(replyOf(second, 2)).toHaveValue("no");
    await expect(replyOf(second, 2)).toBeDisabled();
    await expect(second.getByLabel("Show reply")).toBeEnabled();
    await expect(second.getByLabel("Select all guests")).toBeDisabled();
  });
});

test.describe("in Italian", () => {
  test("the replies and their messages are translated", async ({ page }) => {
    await open(page, plan());
    await page.getByRole("button", { name: "Language" }).click();
    await page.getByRole("menuitemradio", { name: "Italiano" }).click();
    const answer = page.getByLabel("Risposta di Guest 2 Sample", {
      exact: true,
    });

    await expect(answer.locator("option")).toHaveText([
      "Nessuna risposta",
      "Viene",
      "Non viene",
    ]);
    await answer.selectOption("Non viene");

    await expect(
      page.getByText("Guest 2 Sample non viene e ha lasciato Table 1."),
    ).toBeVisible();
    await expect(page.getByTestId("guest-count")).toHaveText(
      "4 invitati, 1 non viene",
    );
    await expect(
      page.getByLabel("Mostra la risposta").locator("option"),
    ).toHaveText([
      "Tutte le risposte",
      "Nessuna risposta (3)",
      "Viene (0)",
      "Non viene (1)",
    ]);
  });
});
