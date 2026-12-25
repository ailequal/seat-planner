/**
 * Step 1: the guest list, built from a CSV file, pasted names or the form.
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

test.beforeEach(async ({ context, page }) => {
  await asReturningUser(context);
  await openProjectList(page);
  await createProject(page, "Garden party");
});

const importDialog = (page: Page) => page.getByRole("dialog");
const guestRows = (page: Page) => page.getByTestId("guest-row");

/** Opens the import dialog and gives it a file, as choosing it would. */
async function chooseFile(
  page: Page,
  name: string,
  content: string | Buffer,
): Promise<void> {
  await page.getByRole("button", { name: "Import guests" }).first().click();
  await importDialog(page)
    .getByLabel("CSV file")
    .setInputFiles({
      name,
      mimeType: "text/csv",
      buffer:
        typeof content === "string" ? Buffer.from(content, "utf8") : content,
    });
}

/** Confirms the preview and waits for the dialog to close. */
async function confirmImport(page: Page): Promise<void> {
  await importDialog(page)
    .getByRole("button", { name: /^Import \d+ guests?$/ })
    .click();
  await expect(importDialog(page)).toBeHidden();
}

/** Imports guests by pasting names, one per line. */
async function pasteGuests(page: Page, names: string[]): Promise<void> {
  await page.getByRole("button", { name: "Import guests" }).first().click();
  await importDialog(page).getByRole("tab", { name: "Paste names" }).click();
  await importDialog(page)
    .getByRole("textbox", { name: "Names" })
    .fill(names.join("\n"));
  await importDialog(page).getByRole("button", { name: "Preview" }).click();
  await confirmImport(page);
}

/** The first and last names in the table, in the order they are shown. */
async function shownNames(page: Page): Promise<string[]> {
  const rows = await guestRows(page).all();
  return Promise.all(
    rows.map(async (row) => {
      const inputs = row.getByRole("textbox");
      return `${await inputs.nth(0).inputValue()} ${await inputs.nth(1).inputValue()}`.trim();
    }),
  );
}

async function storedGuests(page: Page) {
  const project = await readStoredProject(page, projectIdFromAddress(page));
  return (project?.guests ?? []) as { firstName: string; lastName: string }[];
}

test.describe("an empty guest list", () => {
  test("says what to do first", async ({ page }) => {
    await expect(page.getByText("No guests yet")).toBeVisible();
    await expect(page.getByTestId("tip-guests-csv")).toContainText(
      "Coming from a spreadsheet?",
    );
  });

  test("offers a sample file", async ({ page }) => {
    const download = page.waitForEvent("download");
    await page
      .getByTestId("tip-guests-csv")
      .getByRole("link", { name: "Download a sample file" })
      .click();

    expect((await download).suggestedFilename()).toBe("guests-sample.csv");
  });

  test("the sample file imports without any rejected row", async ({ page }) => {
    const sample = await page.request.get("./samples/guests.csv");
    expect(sample.ok()).toBe(true);

    await chooseFile(page, "guests-sample.csv", await sample.body());

    await expect(importDialog(page)).toContainText("8 guests will be added.");
    await expect(
      importDialog(page).getByTestId("import-rejected"),
    ).toBeHidden();
    await confirmImport(page);
    await expect(guestRows(page)).toHaveCount(8);
  });
});

test.describe("importing a CSV file", () => {
  test("shows a preview and adds nothing until it is confirmed", async ({
    page,
  }) => {
    await chooseFile(
      page,
      "guests.csv",
      "first name,last name\nAnna,Example\nBruno,Sample",
    );

    await expect(importDialog(page)).toContainText("2 guests will be added.");
    await expect(importDialog(page)).toContainText(
      "The first row was read as column names.",
    );
    await expect(guestRows(page)).toHaveCount(0);

    await importDialog(page).getByRole("button", { name: "Cancel" }).click();

    await expect(page.getByText("No guests yet")).toBeVisible();
    expect(await storedGuests(page)).toEqual([]);
  });

  test("200 rows with accents and semicolons import correctly", async ({
    page,
  }) => {
    const firstNames = [
      "José",
      "Zoë",
      "Niccolò",
      "Chloé",
      "Françoise",
      "Giosuè",
    ];
    const lines = Array.from(
      { length: 200 },
      (_, index) =>
        `${firstNames[index % firstNames.length] ?? ""};D'Esempio ${index + 1}`,
    );

    await chooseFile(page, "invitati.csv", `Nome;Cognome\n${lines.join("\n")}`);
    await expect(importDialog(page)).toContainText("200 guests will be added.");
    await confirmImport(page);

    await expect(page.getByTestId("guest-count")).toHaveText("200 guests");
    await expect(guestRows(page)).toHaveCount(200);
    await expectSaved(page);
    const stored = await storedGuests(page);
    expect(stored).toHaveLength(200);
    expect(stored[0]).toMatchObject({
      firstName: "José",
      lastName: "D'Esempio 1",
    });
    expect(stored[199]).toMatchObject({
      firstName: "Zoë",
      lastName: "D'Esempio 200",
    });
  });

  test("reads a file saved by an older spreadsheet in Windows-1252", async ({
    page,
  }) => {
    // "Nome;Cognome", "José;Niccolò" with é as 0xE9 and ò as 0xF2.
    const bytes = Buffer.from([
      ...Buffer.from("Nome;Cognome\n", "latin1"),
      0x4a,
      0x6f,
      0x73,
      0xe9,
      0x3b,
      0x4e,
      0x69,
      0x63,
      0x63,
      0x6f,
      0x6c,
      0xf2,
    ]);

    await chooseFile(page, "vecchio.csv", bytes);
    await confirmImport(page);

    await expect.poll(() => shownNames(page)).toEqual(["José Niccolò"]);
  });

  test("reads a file with a byte order mark and tabs", async ({ page }) => {
    await chooseFile(
      page,
      "guests.tsv",
      "\uFEFFfirst name\tlast name\nAnna\tExample",
    );
    await confirmImport(page);

    await expect.poll(() => shownNames(page)).toEqual(["Anna Example"]);
  });

  test("reads the columns by their header, in any order, and names the unused ones", async ({
    page,
  }) => {
    await chooseFile(
      page,
      "guests.csv",
      "Cognome;Telefono;Nome\nExample;555;Anna\nSample;556;Bruno",
    );

    await expect(importDialog(page)).toContainText(
      "These columns are not used: Telefono.",
    );
    await confirmImport(page);

    await expect
      .poll(() => shownNames(page))
      .toEqual(["Anna Example", "Bruno Sample"]);
  });

  test("without a header, column 1 is the first name and column 2 is the last name", async ({
    page,
  }) => {
    await chooseFile(page, "guests.csv", "Anna,Example\nBruno,Sample");

    await expect(importDialog(page)).toContainText(
      "The first row was read as a guest, not as column names.",
    );
    await confirmImport(page);

    await expect
      .poll(() => shownNames(page))
      .toEqual(["Anna Example", "Bruno Sample"]);
  });

  test("lists rejected rows with their row number", async ({ page }) => {
    await chooseFile(
      page,
      "guests.csv",
      "first name,last name,table\nAnna,Example,1\n,,7\nBruno,Sample,2",
    );

    const rejected = importDialog(page).getByTestId("import-rejected");
    await expect(rejected).toContainText("1 row was rejected");
    await expect(rejected.getByRole("row").nth(1)).toContainText("3");
    await confirmImport(page);

    await expect(guestRows(page)).toHaveCount(2);
  });

  test("skips duplicates unless the user chooses to add them", async ({
    page,
  }) => {
    await pasteGuests(page, ["Anna Example"]);

    await chooseFile(
      page,
      "guests.csv",
      "first name,last name\nANNA,example\nBruno,Sample",
    );
    const duplicates = importDialog(page).getByTestId("import-duplicates");
    await expect(duplicates).toContainText("1 duplicate");
    await expect(importDialog(page)).toContainText("1 guest will be added.");

    await duplicates.getByLabel("Add the duplicates as well").check();
    await expect(importDialog(page)).toContainText("2 guests will be added.");
    await duplicates.getByLabel("Add the duplicates as well").uncheck();
    await confirmImport(page);

    await expect
      .poll(() => shownNames(page))
      .toEqual(["Anna Example", "Bruno Sample"]);
  });

  test("importing the same file twice adds nothing the second time", async ({
    page,
  }) => {
    const file = "first name,last name\nAnna,Example\nBruno,Sample";
    await chooseFile(page, "guests.csv", file);
    await confirmImport(page);

    await chooseFile(page, "guests.csv", file);

    await expect(importDialog(page)).toContainText(
      "There is nothing new to import.",
    );
    await expect(
      importDialog(page).getByRole("button", { name: "Import 0 guests" }),
    ).toBeDisabled();
  });

  for (const { label, content, message } of [
    {
      label: "an empty file",
      content: "",
      message: "No guest was found.",
    },
    {
      label: "a file with a header and no guest",
      content: "first name,last name\n",
      message: "No guest was found.",
    },
    {
      label: "a file with too many rows",
      content: Array.from(
        { length: 2001 },
        (_, index) => `Person,${index}`,
      ).join("\n"),
      message: "The file has 2001 rows. The limit is 2000.",
    },
  ]) {
    test(`${label} is refused with a message`, async ({ page }) => {
      await chooseFile(page, "guests.csv", content);

      await expect(importDialog(page).getByRole("alert")).toContainText(
        message,
      );
      await importDialog(page).getByRole("button", { name: "Cancel" }).click();
      await expect(page.getByText("No guests yet")).toBeVisible();
    });
  }

  test("a whole import is undone in one step", async ({ page }) => {
    await pasteGuests(page, ["Anna Example"]);
    await chooseFile(
      page,
      "guests.csv",
      "first name,last name\nBruno,Sample\nCarla,Demo\nDario,Test",
    );
    await confirmImport(page);
    await expect(guestRows(page)).toHaveCount(4);

    await page.getByRole("button", { name: "Undo" }).click();

    await expect.poll(() => shownNames(page)).toEqual(["Anna Example"]);
    await page.getByRole("button", { name: "Redo" }).click();
    await expect(guestRows(page)).toHaveCount(4);
  });
});

test.describe("pasting names", () => {
  test("reads one guest per line, first word as the first name", async ({
    page,
  }) => {
    await pasteGuests(page, [
      "Anna Example",
      "",
      "  Maria Grazia   De Luca ",
      "Cher",
    ]);

    await expect
      .poll(() => shownNames(page))
      .toEqual(["Anna Example", "Maria Grazia De Luca", "Cher"]);
    await expectSaved(page);
    expect(await storedGuests(page)).toMatchObject([
      { firstName: "Anna", lastName: "Example" },
      { firstName: "Maria", lastName: "Grazia De Luca" },
      { firstName: "Cher", lastName: "" },
    ]);
  });

  test("a long pasted list scrolls inside the field and can still be previewed", async ({
    page,
  }) => {
    const names = Array.from(
      { length: 150 },
      (_, index) => `Person${index + 1} Sample`,
    );

    await pasteGuests(page, names);

    await expect(guestRows(page)).toHaveCount(150);
  });

  test("asks for at least one name", async ({ page }) => {
    await page.getByRole("button", { name: "Import guests" }).first().click();
    await importDialog(page).getByRole("tab", { name: "Paste names" }).click();

    await importDialog(page).getByRole("button", { name: "Preview" }).click();

    await expect(importDialog(page).getByRole("alert")).toContainText(
      "Paste at least one name.",
    );
  });

  test("going back from the preview keeps the dialog open for another source", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "Import guests" }).first().click();
    await importDialog(page).getByRole("tab", { name: "Paste names" }).click();
    await importDialog(page)
      .getByRole("textbox", { name: "Names" })
      .fill("Anna Example");
    await importDialog(page).getByRole("button", { name: "Preview" }).click();

    await importDialog(page)
      .getByRole("button", { name: "Choose another source" })
      .click();

    // Back on the tab the user came from, with the text still there.
    await expect(
      importDialog(page).getByRole("textbox", { name: "Names" }),
    ).toHaveValue("Anna Example");
    await importDialog(page).getByRole("tab", { name: "From a file" }).click();
    await expect(importDialog(page).getByLabel("CSV file")).toBeVisible();
    await expect(guestRows(page)).toHaveCount(0);
  });
});

test.describe("adding a guest by hand", () => {
  test("adds the guest and returns to the first field", async ({ page }) => {
    await page.getByLabel("First name", { exact: true }).fill("Anna");
    await page.getByLabel("Last name", { exact: true }).fill("Example");
    await page.getByRole("button", { name: "Add guest" }).click();

    await expect.poll(() => shownNames(page)).toEqual(["Anna Example"]);
    await expect(page.getByLabel("First name", { exact: true })).toBeFocused();
    await expect(page.getByLabel("First name", { exact: true })).toHaveValue(
      "",
    );

    await page.keyboard.type("Bruno");
    await page.keyboard.press("Tab");
    await page.keyboard.type("Sample");
    await page.keyboard.press("Enter");

    await expect
      .poll(() => shownNames(page))
      .toEqual(["Anna Example", "Bruno Sample"]);
  });

  test("needs a first name or a last name", async ({ page }) => {
    await page.getByRole("button", { name: "Add guest" }).click();

    await expect(page.getByRole("alert")).toHaveText(
      "Type a first name or a last name.",
    );
    await expect(page.getByLabel("First name", { exact: true })).toBeFocused();
    await expect(page.getByText("No guests yet")).toBeVisible();
  });

  test("asks before adding a name that is already in the list", async ({
    page,
  }) => {
    await pasteGuests(page, ["José García"]);
    await page.getByLabel("First name", { exact: true }).fill("jose");
    await page.getByLabel("Last name", { exact: true }).fill("GARCIA");

    await page.getByRole("button", { name: "Add guest" }).click();

    await expect(page.getByRole("alert")).toContainText(
      "jose GARCIA is already in the list.",
    );
    await expect(guestRows(page)).toHaveCount(1);

    await page.getByRole("button", { name: "Add anyway" }).click();

    await expect(guestRows(page)).toHaveCount(2);
  });
});

test.describe("the guest table", () => {
  test.beforeEach(async ({ page }) => {
    await pasteGuests(page, [
      "Zoë Müller",
      "Anna Example",
      "José García",
      "Bruno Sample",
    ]);
  });

  test("searches by any part of the name, ignoring case and accents", async ({
    page,
  }) => {
    const search = page.getByRole("searchbox", { name: "Search guests" });

    await search.fill("garcia");
    await expect.poll(() => shownNames(page)).toEqual(["José García"]);

    await search.fill("ZOE mu");
    await expect.poll(() => shownNames(page)).toEqual(["Zoë Müller"]);

    await search.fill("nobody");
    await expect(page.getByText('No guest matches "nobody".')).toBeVisible();

    await search.fill("");
    await expect(guestRows(page)).toHaveCount(4);
  });

  test("sorts by first name and by last name, accents next to their letter", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "First name" }).click();
    await expect
      .poll(() => shownNames(page))
      .toEqual(["Anna Example", "Bruno Sample", "José García", "Zoë Müller"]);

    await page.getByRole("button", { name: "First name" }).click();
    await expect
      .poll(async () => (await shownNames(page))[0])
      .toBe("Zoë Müller");

    await page.getByRole("button", { name: "Last name" }).click();
    await expect
      .poll(() => shownNames(page))
      .toEqual(["Anna Example", "José García", "Zoë Müller", "Bruno Sample"]);
  });

  test("renames a guest in place and saves it", async ({ page }) => {
    const lastName = page.getByLabel("Last name of Anna Example");

    await lastName.fill("  Di   Prova ");
    await lastName.press("Enter");

    await expect(page.getByLabel("Last name of Anna Di Prova")).toHaveValue(
      "Di Prova",
    );
    await expectSaved(page);
    expect(await storedGuests(page)).toContainEqual(
      expect.objectContaining({ firstName: "Anna", lastName: "Di Prova" }),
    );
  });

  test("Escape gives up a change", async ({ page }) => {
    const firstName = page.getByLabel("First name of Anna Example");

    await firstName.fill("Changed");
    await firstName.press("Escape");

    await expect(page.getByLabel("First name of Anna Example")).toHaveValue(
      "Anna",
    );
  });

  test("a guest cannot be left without any name", async ({ page }) => {
    await pasteGuests(page, ["Cher"]);
    const firstName = page.getByLabel("First name of Cher");

    await firstName.fill("");
    await firstName.press("Enter");

    await expect(
      page.getByText("A guest needs a first name or a last name."),
    ).toBeVisible();
    await expect(page.getByLabel("First name of Cher")).toHaveValue("Cher");
  });

  test("deletes one guest after confirmation, and Undo brings it back", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "Delete Anna Example" }).click();
    const confirmation = page.getByRole("alertdialog", {
      name: "Delete 1 guest?",
    });
    await confirmation.getByRole("button", { name: "Cancel" }).click();
    await expect(guestRows(page)).toHaveCount(4);

    await page.getByRole("button", { name: "Delete Anna Example" }).click();
    await confirmation.getByRole("button", { name: "Delete" }).click();

    await expect(guestRows(page)).toHaveCount(3);
    await expect.poll(() => shownNames(page)).not.toContain("Anna Example");

    await page.getByRole("button", { name: "Undo" }).click();
    await expect(guestRows(page)).toHaveCount(4);
  });

  test("the selection counts and deletes only the guests the search shows", async ({
    page,
  }) => {
    await page.getByLabel("Select all guests").check();
    const bar = page.getByTestId("selection-bar");
    await expect(bar).toContainText("4 guests selected");

    await page.getByLabel("Search guests").fill("anna");

    await expect(guestRows(page)).toHaveCount(1);
    await expect(bar).toContainText("1 guest selected");
    await page.getByRole("button", { name: "Delete selected" }).click();
    await page
      .getByRole("alertdialog", { name: "Delete 1 guest?" })
      .getByRole("button", { name: "Delete" })
      .click();

    await page.getByLabel("Search guests").fill("");
    await expect(guestRows(page)).toHaveCount(3);
    // The three that were hidden are still there, and still selected.
    await expect(bar).toContainText("3 guests selected");
  });

  test("deletes several selected guests at once", async ({ page }) => {
    await page.getByLabel("Select Anna Example").check();
    await page.getByLabel("Select Bruno Sample").check();
    await expect(page.getByTestId("selection-bar")).toContainText(
      "2 guests selected",
    );

    await page.getByRole("button", { name: "Delete selected" }).click();
    await page
      .getByRole("alertdialog", { name: "Delete 2 guests?" })
      .getByRole("button", { name: "Delete" })
      .click();

    await expect
      .poll(() => shownNames(page))
      .toEqual(["Zoë Müller", "José García"]);
    await expect(page.getByTestId("selection-bar")).toBeHidden();
  });

  test("deleting one guest with its own button keeps the others selected", async ({
    page,
  }) => {
    await page.getByLabel("Select Anna Example").check();
    await page.getByLabel("Select Bruno Sample").check();

    await page.getByRole("button", { name: "Delete José García" }).click();
    await page
      .getByRole("alertdialog", { name: "Delete 1 guest?" })
      .getByRole("button", { name: "Delete" })
      .click();

    await expect(guestRows(page)).toHaveCount(3);
    await expect(page.getByTestId("selection-bar")).toContainText(
      "2 guests selected",
    );
  });

  test("undo in an open dialog does not undo the guest list behind it", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "Import guests" }).first().click();
    await importDialog(page).getByRole("button", { name: "Cancel" }).focus();

    await page.keyboard.press("ControlOrMeta+z");
    await page.keyboard.press("Escape");

    await expect(importDialog(page)).toBeHidden();
    await expect(guestRows(page)).toHaveCount(4);
  });

  test("selects all guests, and only the ones the search shows", async ({
    page,
  }) => {
    await page.getByLabel("Select all guests").check();
    await expect(page.getByTestId("selection-bar")).toContainText(
      "4 guests selected",
    );
    await page.getByRole("button", { name: "Clear selection" }).click();

    await page.getByRole("searchbox", { name: "Search guests" }).fill("a");
    const shown = await guestRows(page).count();
    await page.getByLabel("Select all guests").check();

    await expect(page.getByTestId("selection-bar")).toContainText(
      `${shown} guests selected`,
    );
    expect(shown).toBeLessThan(4);
  });

  test("survives a reload", async ({ page }) => {
    await expectSaved(page);

    await page.reload();

    // The project is read from the browser again. The rows come with it.
    await expect(guestRows(page)).toHaveCount(4);
    await expect
      .poll(() => shownNames(page))
      .toEqual(["Zoë Müller", "Anna Example", "José García", "Bruno Sample"]);
  });

  test("marks the Guests step as complete and counts guests in the project list", async ({
    page,
  }) => {
    await expect(page.getByRole("link", { name: "1. Guests" })).toHaveAttribute(
      "data-complete",
      "true",
    );
    await expectSaved(page);

    await page.getByRole("link", { name: "Seat planner" }).click();

    await expect(page.getByTestId("project-card")).toContainText("4 guests");
  });
});

test.describe("the tip", () => {
  test("stays hidden once it was closed, until the tips are shown again", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "Hide this tip" }).click();
    await expect(page.getByTestId("tip-guests-csv")).toBeHidden();

    await page.reload();
    await expect(page.getByText("No guests yet")).toBeVisible();
    await expect(page.getByTestId("tip-guests-csv")).toBeHidden();

    await page.getByRole("link", { name: "Help" }).click();
    await page.getByRole("button", { name: "Show the tips again" }).click();
    await page.goBack();

    await expect(page.getByTestId("tip-guests-csv")).toBeVisible();
  });
});

test("a read-only tab shows the guests and cannot change them", async ({
  page,
  context,
}) => {
  await pasteGuests(page, ["Anna Example"]);
  await expectSaved(page);

  const secondTab = await context.newPage();
  await secondTab.goto(page.url());

  await expect(secondTab.getByTestId("read-only-notice")).toBeVisible();
  await expect(secondTab.getByTestId("guest-row")).toHaveCount(1);
  await expect(
    secondTab.getByRole("button", { name: "Import guests" }),
  ).toBeDisabled();
  await expect(
    secondTab.getByRole("button", { name: "Add guest" }),
  ).toBeDisabled();
  await expect(
    secondTab.getByRole("button", { name: "Delete Anna Example" }),
  ).toBeDisabled();
  await expect(
    secondTab.getByLabel("First name of Anna Example"),
  ).not.toBeEditable();
});

test.describe("in Italian", () => {
  test.use({ locale: "it-IT" });

  test.beforeEach(async ({ context }) => {
    await context.addInitScript(() => {
      localStorage.setItem("seat-planner:language", "it");
    });
  });

  test("the guest list and the import work in Italian", async ({ page }) => {
    await page.reload();
    await expect(
      page.getByRole("heading", { level: 1, name: "Invitati" }),
    ).toBeVisible();

    await page
      .getByRole("button", { name: "Importa invitati" })
      .first()
      .click();
    await page
      .getByRole("dialog")
      .getByLabel("File CSV")
      .setInputFiles({
        name: "invitati.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(
          "Nome;Cognome\nAnna;Esempio\nNiccolò;Prova",
          "utf8",
        ),
      });
    await expect(page.getByRole("dialog")).toContainText(
      "Verranno aggiunti 2 invitati.",
    );
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Importa 2 invitati" })
      .click();

    await expect(page.getByTestId("guest-count")).toHaveText("2 invitati");
    await expect(page.getByLabel("Cognome di Niccolò Prova")).toHaveValue(
      "Prova",
    );
  });
});
