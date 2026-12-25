/**
 * What is noted about a guest beyond the name: the meal, a child, reduced
 * mobility and notes. They are typed in the guest list or come from the
 * columns of a file, show as marks in the Seating step, and are printed on
 * the catering sheet, the place cards and the spreadsheet.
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
import { downloadFrom, pdfPageCount, pdfText } from "./support/files.ts";

type StoredGuest = Record<string, unknown> & {
  firstName: string;
  lastName: string;
  groupId?: string;
};

const importDialog = (page: Page) => page.getByRole("dialog");
const columns = (page: Page) =>
  importDialog(page).getByTestId("import-columns");
const useOf = (page: Page, column: string) =>
  importDialog(page).getByLabel(`Use of ${column}`, { exact: true });

async function pasteGuests(page: Page, names: string[]): Promise<void> {
  await page.getByRole("button", { name: "Import guests" }).first().click();
  await importDialog(page).getByRole("tab", { name: "Paste names" }).click();
  await importDialog(page)
    .getByRole("textbox", { name: "Names" })
    .fill(names.join("\n"));
  await importDialog(page).getByRole("button", { name: "Preview" }).click();
  await importDialog(page)
    .getByRole("button", { name: /^Import \d+ guests?$/ })
    .click();
  await expect(importDialog(page)).toBeHidden();
}

/** Opens the import dialog and gives it a file, as choosing it would. */
async function chooseFile(page: Page, content: string): Promise<void> {
  await page.getByRole("button", { name: "Import guests" }).first().click();
  await importDialog(page)
    .getByLabel("CSV file")
    .setInputFiles({
      name: "guests.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(content, "utf8"),
    });
}

async function confirmImport(page: Page): Promise<void> {
  await importDialog(page)
    .getByRole("button", { name: /^Import \d+ guests?$/ })
    .click();
  await expect(importDialog(page)).toBeHidden();
}

/** The stored guests, without their ids and with the name of their group. */
async function storedGuests(page: Page): Promise<Record<string, unknown>[]> {
  await expectSaved(page);
  const project = await readStoredProject(page, projectIdFromAddress(page));
  const groups = (project?.groups ?? []) as { id: string; name: string }[];
  return ((project?.guests ?? []) as StoredGuest[]).map((guest) => {
    const rest: Record<string, unknown> = { ...guest };
    delete rest.id;
    delete rest.groupId;
    return guest.groupId === undefined
      ? rest
      : {
          ...rest,
          group: groups.find((group) => group.id === guest.groupId)?.name,
        };
  });
}

const download = (page: Page, name: string) =>
  downloadFrom(page, () => page.getByRole("button", { name }).click());

/** Projects created by the tests are metric, so the paper starts as A4. */
test.use({ locale: "en-GB" });

test.beforeEach(async ({ context, page }) => {
  await asReturningUser(context);
  await openProjectList(page);
  await createProject(page, "Garden party");
});

test.describe("details in the guest list", () => {
  test.beforeEach(async ({ page }) => {
    await pasteGuests(page, ["Ada Sample", "Bruno Example", "Carla Test"]);
  });

  test("a meal and notes are typed in the row of the guest", async ({
    page,
  }) => {
    const meal = page.getByLabel("Meal of Ada Sample");
    await meal.fill("  No   gluten ");
    await meal.press("Enter");
    const notes = page.getByLabel("Notes about Ada Sample");
    await notes.fill("Arrives late");
    await notes.press("Tab");

    await expect(meal).toHaveValue("No gluten");
    expect(await storedGuests(page)).toEqual([
      {
        firstName: "Ada",
        lastName: "Sample",
        meal: "No gluten",
        notes: "Arrives late",
      },
      { firstName: "Bruno", lastName: "Example" },
      { firstName: "Carla", lastName: "Test" },
    ]);
  });

  test("a child and reduced mobility are ticked, and unticked again", async ({
    page,
  }) => {
    const child = page.getByRole("checkbox", {
      name: "Bruno Example is a child",
    });
    const mobility = page.getByRole("checkbox", {
      name: "Carla Test has reduced mobility",
    });

    await child.click();
    await mobility.click();

    await expect(child).toBeChecked();
    expect(await storedGuests(page)).toEqual([
      { firstName: "Ada", lastName: "Sample" },
      { firstName: "Bruno", lastName: "Example", child: true },
      { firstName: "Carla", lastName: "Test", reducedMobility: true },
    ]);

    await child.click();
    await expect(child).not.toBeChecked();
    // Nothing is stored for a mark that is off.
    expect((await storedGuests(page))[1]).toEqual({
      firstName: "Bruno",
      lastName: "Example",
    });
  });

  test("emptying a meal removes it, and Escape keeps the stored one", async ({
    page,
  }) => {
    const meal = page.getByLabel("Meal of Ada Sample");
    await meal.fill("Fish");
    await meal.press("Enter");

    await meal.fill("Something else");
    await meal.press("Escape");
    await expect(meal).toHaveValue("Fish");

    await meal.fill("");
    await meal.press("Enter");
    expect((await storedGuests(page))[0]).toEqual({
      firstName: "Ada",
      lastName: "Sample",
    });
  });

  test("a meal in use is suggested for the next guest", async ({ page }) => {
    const meal = page.getByLabel("Meal of Ada Sample");
    await meal.fill("Vegetarian");
    await meal.press("Enter");

    await expect(page.locator("datalist#guest-meals option")).toHaveCount(1);
    await expect(
      page.locator("datalist#guest-meals option").first(),
    ).toHaveAttribute("value", "Vegetarian");
    await expect(page.getByLabel("Meal of Bruno Example")).toHaveAttribute(
      "list",
      "guest-meals",
    );
  });

  test("each change is one undo step", async ({ page }) => {
    const meal = page.getByLabel("Meal of Ada Sample");
    await meal.fill("Fish");
    await meal.press("Enter");
    await page.getByRole("checkbox", { name: "Ada Sample is a child" }).click();

    await page.getByRole("button", { name: /^Undo/ }).click();
    expect((await storedGuests(page))[0]).toEqual({
      firstName: "Ada",
      lastName: "Sample",
      meal: "Fish",
    });

    await page.getByRole("button", { name: /^Undo/ }).click();
    await expect(meal).toHaveValue("");
  });

  test("the details are still there after a reload", async ({ page }) => {
    const meal = page.getByLabel("Meal of Carla Test");
    await meal.fill("Vegetarian");
    await meal.press("Enter");
    await page
      .getByRole("checkbox", { name: "Carla Test has reduced mobility" })
      .click();
    await expectSaved(page);

    await page.reload();

    await expect(page.getByLabel("Meal of Carla Test")).toHaveValue(
      "Vegetarian",
    );
    await expect(
      page.getByRole("checkbox", { name: "Carla Test has reduced mobility" }),
    ).toBeChecked();
  });

  test("a second tab shows the details and cannot change them", async ({
    page,
    context,
  }) => {
    const meal = page.getByLabel("Meal of Ada Sample");
    await meal.fill("Fish");
    await meal.press("Enter");
    await expectSaved(page);

    const second = await context.newPage();
    await second.goto(page.url());

    await expect(second.getByLabel("Meal of Ada Sample")).toHaveValue("Fish");
    await expect(second.getByLabel("Meal of Ada Sample")).not.toBeEditable();
    await expect(
      second.getByRole("checkbox", { name: "Ada Sample is a child" }),
    ).toBeDisabled();
  });
});

test.describe("importing a file with details", () => {
  const FILE = [
    "first name,last name,group,meal,child,reduced mobility,notes,email",
    "Anna,Example,Family,Vegetarian,,yes,Arrives late,a@example.test",
    "Bruno,Sample,family,,yes,,,",
    "Carla,Test,Friends,,,,,",
    "Dario,Demo,,,,,,",
  ].join("\n");

  test("shows the use of every column and what each guest gets", async ({
    page,
  }) => {
    await chooseFile(page, FILE);

    await expect(columns(page).getByRole("row")).toHaveCount(9);
    await expect(useOf(page, "group")).toHaveValue("group");
    await expect(useOf(page, "reduced mobility")).toHaveValue(
      "reducedMobility",
    );
    await expect(useOf(page, "email")).toHaveValue("");
    await expect(importDialog(page)).toContainText(
      "These columns are not used: email.",
    );
    await expect(
      importDialog(page).getByTestId("import-rows").getByRole("row").nth(1),
    ).toContainText(
      "Family  ·  Vegetarian  ·  Reduced mobility  ·  Arrives late",
    );
  });

  test("adds the guests with their details and creates the groups", async ({
    page,
  }) => {
    await chooseFile(page, FILE);
    await confirmImport(page);

    await expect(
      page.getByText("4 guests imported. 2 groups were created."),
    ).toBeVisible();
    expect(await storedGuests(page)).toEqual([
      {
        firstName: "Anna",
        lastName: "Example",
        group: "Family",
        meal: "Vegetarian",
        reducedMobility: true,
        notes: "Arrives late",
      },
      { firstName: "Bruno", lastName: "Sample", group: "Family", child: true },
      { firstName: "Carla", lastName: "Test", group: "Friends" },
      { firstName: "Dario", lastName: "Demo" },
    ]);
    await expect(page.getByLabel("Meal of Anna Example")).toHaveValue(
      "Vegetarian",
    );

    // One Undo removes the guests and the groups the import created.
    await page.getByRole("button", { name: /^Undo/ }).click();
    await expect(page.getByText("No guests yet")).toBeVisible();
    await expectSaved(page);
    const project = await readStoredProject(page, projectIdFromAddress(page));
    expect(project?.groups).toEqual([]);
  });

  test("a column gets another use, and the use moves from the column that had it", async ({
    page,
  }) => {
    await chooseFile(page, FILE);

    await useOf(page, "email").selectOption("notes");

    await expect(useOf(page, "email")).toHaveValue("notes");
    await expect(useOf(page, "notes")).toHaveValue("");
    await expect(
      importDialog(page).getByTestId("import-rows").getByRole("row").nth(1),
    ).toContainText("a@example.test");
    await confirmImport(page);
    expect((await storedGuests(page))[0]).toMatchObject({
      notes: "a@example.test",
    });
  });

  test("passing through other uses on the way takes nothing from the other columns", async ({
    page,
  }) => {
    await chooseFile(page, FILE);
    const email = useOf(page, "email");

    // On some systems each arrow key changes a closed list at once, so the
    // list passes through every use above the wanted one.
    await email.focus();
    for (const use of ["firstName", "lastName", "group", "meal", "child"]) {
      await email.selectOption(use);
    }
    await email.selectOption("");
    await email.blur();

    await expect(useOf(page, "first name")).toHaveValue("firstName");
    await expect(useOf(page, "last name")).toHaveValue("lastName");
    await expect(useOf(page, "group")).toHaveValue("group");
    await expect(useOf(page, "meal")).toHaveValue("meal");
    await expect(useOf(page, "child")).toHaveValue("child");
    await expect(importDialog(page).getByRole("alert")).toBeHidden();
  });

  test("the summary follows the header choice", async ({ page }) => {
    await chooseFile(page, FILE);
    await expect(importDialog(page)).toContainText(
      "The first row was read as column names.",
    );

    await importDialog(page)
      .getByRole("checkbox", { name: "The first row holds the column names" })
      .click();

    await expect(importDialog(page)).toContainText(
      "The first row was read as a guest, not as column names.",
    );
    await expect(importDialog(page)).toContainText("5 guests will be added.");
  });

  test("a group chosen for one file is not carried to the next", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "Groups", exact: true }).click();
    const groups = page.getByRole("dialog", { name: "Groups" });
    await groups.getByLabel("New group").fill("Family");
    await groups.getByRole("button", { name: "Add group" }).click();
    await groups.getByRole("button", { name: "Done" }).click();
    await chooseFile(page, "Anna,Example");
    await importDialog(page)
      .getByLabel("Put these guests in a group")
      .selectOption({ label: "Family" });

    await importDialog(page)
      .getByRole("button", { name: "Choose another source" })
      .click();
    await importDialog(page)
      .getByLabel("CSV file")
      .setInputFiles({
        name: "other.csv",
        mimeType: "text/csv",
        buffer: Buffer.from("Bruno,Sample", "utf8"),
      });

    await expect(
      importDialog(page).getByLabel("Put these guests in a group"),
    ).toHaveValue("");
  });

  test("without a name column nothing can be imported until one is chosen", async ({
    page,
  }) => {
    await chooseFile(page, FILE);

    await useOf(page, "first name").selectOption("");
    await useOf(page, "last name").selectOption("");

    await expect(importDialog(page).getByRole("alert")).toContainText(
      "No column is used as a name.",
    );
    await expect(
      importDialog(page).getByRole("button", { name: /^Import 0 guests$/ }),
    ).toBeDisabled();

    await useOf(page, "last name").selectOption("fullName");
    await expect(importDialog(page).getByRole("alert")).toBeHidden();
    await expect(
      importDialog(page).getByRole("button", { name: "Import 4 guests" }),
    ).toBeEnabled();
  });

  test("a full name column and a first name column exclude each other", async ({
    page,
  }) => {
    await chooseFile(page, FILE);

    await useOf(page, "notes").selectOption("fullName");

    await expect(useOf(page, "first name")).toHaveValue("");
    await expect(useOf(page, "last name")).toHaveValue("");

    await useOf(page, "first name").selectOption("firstName");
    await expect(useOf(page, "notes")).toHaveValue("");
  });

  test("column names in another language are used once the first row is marked as a header", async ({
    page,
  }) => {
    await chooseFile(
      page,
      // Dutch: a language whose column names the import does not know.
      "Voornaam;Achternaam;Eten\nAnna;Example;Vis\nBruno;Sample;",
    );
    // The first row was read as a guest.
    await expect(importDialog(page)).toContainText("3 guests will be added.");
    const header = importDialog(page).getByRole("checkbox", {
      name: "The first row holds the column names",
    });
    await expect(header).not.toBeChecked();

    await header.click();

    await expect(importDialog(page)).toContainText("2 guests will be added.");
    await useOf(page, "Eten").selectOption("meal");
    await confirmImport(page);
    expect(await storedGuests(page)).toEqual([
      { firstName: "Anna", lastName: "Example", meal: "Vis" },
      { firstName: "Bruno", lastName: "Sample" },
    ]);
  });

  test("a choice that leaves no guest is not kept", async ({ page }) => {
    await chooseFile(page, "Anna,Example");

    await importDialog(page)
      .getByRole("checkbox", { name: "The first row holds the column names" })
      .click();

    await expect(
      page.getByText("That choice cannot be used with this file"),
    ).toBeVisible();
    await expect(importDialog(page)).toContainText("1 guest will be added.");
  });

  test("a pasted list of names has no columns to choose", async ({ page }) => {
    await page.getByRole("button", { name: "Import guests" }).first().click();
    await importDialog(page).getByRole("tab", { name: "Paste names" }).click();
    await importDialog(page)
      .getByRole("textbox", { name: "Names" })
      .fill("Anna Example\nBruno Sample");
    await importDialog(page).getByRole("button", { name: "Preview" }).click();

    await expect(importDialog(page)).toContainText("2 guests will be added.");
    await expect(columns(page)).toBeHidden();
  });

  test("the sample file brings groups, meals and notes", async ({ page }) => {
    const sample = await page.request.get("./samples/guests.csv");
    await chooseFile(page, (await sample.body()).toString("utf8"));
    await confirmImport(page);

    const guests = await storedGuests(page);
    expect(guests).toHaveLength(8);
    expect(guests[2]).toEqual({
      firstName: "Carla",
      lastName: "D'Demo",
      group: "Family",
      child: true,
      notes: "High chair",
    });
    expect(new Set(guests.map((guest) => guest.group))).toEqual(
      new Set(["Family", "Friends", "Colleagues"]),
    );
  });
});

test.describe("details in Seating and in the exported files", () => {
  test.beforeEach(async ({ page }) => {
    await chooseFile(
      page,
      [
        "first name,last name,meal,child,reduced mobility,notes",
        "Ada,Sample,Vegetarian,,,",
        "Bruno,Example,vegetarian,yes,,High chair",
        "Carla,Test,Fish,,yes,",
        "Dario,Demo,,,,",
      ].join("\n"),
    );
    await confirmImport(page);
    await page.getByRole("link", { name: "2. Venue" }).click();
    await expect(
      page.getByTestId("venue-canvas").locator("canvas").first(),
    ).toBeVisible();
    await page.getByRole("button", { name: "Add table" }).click();
    await page
      .getByRole("menuitem", { name: /^Round, 150 cm, 8 seats$/ })
      .click();
    await page.getByRole("link", { name: "3. Seating" }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Seating" }),
    ).toBeVisible();
    // Ada, Bruno and Carla get the first three seats. Dario stays unseated.
    for (const name of ["Ada Sample", "Bruno Example", "Carla Test"]) {
      const table = page.getByLabel(`Table of ${name}`, { exact: true });
      await table.focus();
      await table.selectOption({ index: 1 });
    }
    await page
      .getByTestId("table-panel")
      .getByLabel("Table shown")
      .selectOption({
        label: "Table 1",
      });
    await page.getByRole("button", { name: "Fill seats in order" }).click();
  });

  test("the guest list and the table panel carry marks", async ({ page }) => {
    const bruno = page
      .getByTestId("seating-guest")
      .filter({ hasText: "Bruno Example" });

    await expect(bruno.getByRole("img", { name: "Child" })).toBeVisible();
    await expect(
      bruno.getByRole("img", { name: "Meal: vegetarian" }),
    ).toBeVisible();
    await expect(
      bruno.getByRole("img", { name: "Notes: High chair" }),
    ).toBeVisible();
    await expect(
      page
        .getByTestId("seating-guest")
        .filter({ hasText: "Dario Demo" })
        .getByTestId("guest-marks"),
    ).toHaveCount(0);
    await expect(
      page
        .getByTestId("table-panel")
        .getByRole("img", { name: "Reduced mobility" }),
    ).toBeVisible();
  });

  test("the catering sheet counts the meals and lists each table", async ({
    page,
  }) => {
    await page.getByRole("link", { name: "4. Export" }).click();

    const file = await download(page, "Download the catering sheet (PDF)");

    expect(file.fileName).toBe("garden-party-catering.pdf");
    expect(pdfPageCount(file.bytes)).toBe(1);
    const text = pdfText(file.bytes);
    const after = (label: string) => text[text.indexOf(label) + 1];
    expect(text).toContain("Totals");
    expect(after("Guests")).toBe("4");
    // Two spellings of one meal are counted together.
    expect(after("Vegetarian")).toBe("2");
    expect(after("Fish")).toBe("1");
    expect(after("No meal noted")).toBe("1");
    expect(after("Children")).toBe("1");
    expect(after("Reduced mobility")).toBe("1");
    expect(text).toContain("Table 1  ·  3 guests");
    expect(text).toContain(
      "1 × Fish  ·  2 × Vegetarian  ·  1 child  ·  1 with reduced mobility",
    );
    expect(text).toContain("Child  ·  High chair");
    expect(text).toContain("No table  ·  1 guest");
    expect(text.join(" ")).toContain("Dario Demo");
  });

  test("the place cards carry the meal, unless it is switched off", async ({
    page,
  }) => {
    await page.getByRole("link", { name: "4. Export" }).click();
    const withMeal = page.getByRole("checkbox", {
      name: "Print the meal on the cards",
    });
    await expect(withMeal).toBeChecked();

    const cards = pdfText(
      (await download(page, "Download the place cards (PDF)")).bytes,
    );
    expect(cards.slice(0, 3)).toEqual([
      "Ada Sample",
      "Table 1  ·  Seat 1",
      "Vegetarian",
    ]);
    expect(cards).toContain("Fish");

    await withMeal.click();
    const plain = pdfText(
      (await download(page, "Download the place cards (PDF)")).bytes,
    );
    expect(plain).not.toContain("Vegetarian");
    expect(plain).not.toContain("Fish");
    expect(plain).toContain("Ada Sample");
  });

  test("the spreadsheet holds the details and imports again with them", async ({
    page,
  }) => {
    await page.getByRole("link", { name: "4. Export" }).click();

    const file = await download(page, "Download the seating (CSV)");

    expect(file.bytes.toString("utf8").slice(1).split("\r\n")).toEqual([
      "first_name,last_name,group,meal,child,reduced_mobility,notes,reply,area,table,seat",
      "Ada,Sample,,Vegetarian,,,,,,Table 1,1",
      "Bruno,Example,,vegetarian,yes,,High chair,,,Table 1,2",
      "Carla,Test,,Fish,,yes,,,,Table 1,3",
      "Dario,Demo,,,,,,,,,",
      "",
    ]);

    await page.getByRole("link", { name: "Seat planner" }).click();
    await createProject(page, "Second plan");
    await page.getByRole("button", { name: "Import guests" }).first().click();
    await importDialog(page).getByLabel("CSV file").setInputFiles({
      name: file.fileName,
      mimeType: "text/csv",
      buffer: file.bytes,
    });
    await confirmImport(page);
    expect(await storedGuests(page)).toEqual([
      { firstName: "Ada", lastName: "Sample", meal: "Vegetarian" },
      {
        firstName: "Bruno",
        lastName: "Example",
        meal: "vegetarian",
        child: true,
        notes: "High chair",
      },
      {
        firstName: "Carla",
        lastName: "Test",
        meal: "Fish",
        reducedMobility: true,
      },
      { firstName: "Dario", lastName: "Demo" },
    ]);
  });
});

test("a long meal takes two lines on a place card and is marked where it is cut", async ({
  page,
}) => {
  const meal =
    "No gluten, no lactose, no nuts, no shellfish, no eggs, no soy, no celery, no mustard, no sesame, no sulphites, no lupin and no molluscs at all";
  await chooseFile(page, `first name,last name,meal\nAda,Sample,"${meal}"`);
  await confirmImport(page);
  await page.getByRole("link", { name: "4. Export" }).click();

  const text = pdfText(
    (await download(page, "Download the place cards (PDF)")).bytes,
  );

  expect(text[0]).toBe("Ada Sample");
  // The name, then two lines of the meal.
  expect(text).toHaveLength(3);
  expect(text[1]).toMatch(/^No gluten, no lactose/);
  expect(text[2]).toMatch(/…$/);
  expect(meal.startsWith(`${text[1]} ${text[2]?.slice(0, -1)}`)).toBe(true);
});

test("the place cards have no meal option when no guest has a meal", async ({
  page,
}) => {
  await pasteGuests(page, ["Ada Sample"]);
  await page.getByRole("link", { name: "4. Export" }).click();

  await expect(
    page.getByRole("button", { name: "Download the place cards (PDF)" }),
  ).toBeVisible();
  await expect(
    page.getByRole("checkbox", { name: "Print the meal on the cards" }),
  ).toHaveCount(0);
});
