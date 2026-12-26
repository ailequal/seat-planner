/**
 * The project list and the first run of the application.
 */
import { expect, test } from "@playwright/test";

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

test.describe("the first visit", () => {
  test("explains the four steps and where the data lives", async ({ page }) => {
    await page.goto("/");

    const welcome = page.getByRole("dialog", {
      name: "Welcome to Seat planner",
    });
    await expect(welcome).toBeVisible();
    await expect(welcome.getByRole("listitem")).toHaveCount(4);
    await expect(welcome).toContainText("Your data stays in this browser.");
  });

  test("leads straight to a new project", async ({ page }) => {
    await page.goto("/");

    await page.getByRole("button", { name: "Start a new project" }).click();
    await page.getByLabel("Project name").fill("Garden party");
    await page.getByRole("button", { name: "Create" }).click();

    await expect(openProjectName(page)).toHaveText("Garden party");
  });

  test("is not shown again once it was closed", async ({ page }) => {
    await page.goto("/");
    await page
      .getByRole("dialog", { name: "Welcome to Seat planner" })
      .getByRole("button", { name: "Close" })
      .first()
      .click();

    await page.reload();

    await expect(
      page.getByRole("heading", { level: 1, name: "Projects" }),
    ).toBeVisible();
    await expect(
      page.getByRole("dialog", { name: "Welcome to Seat planner" }),
    ).toBeHidden();
  });
});

test.describe("the project list", () => {
  test.beforeEach(async ({ context }) => {
    await asReturningUser(context);
  });

  test("starts empty and says what to do first", async ({ page }) => {
    await openProjectList(page);

    await expect(page.getByText("No projects yet")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Create your first project" }),
    ).toBeVisible();
  });

  test("names the author with a link, as the Help page does", async ({
    page,
  }) => {
    for (const address of ["/", "/#/help"]) {
      await page.goto(address);

      const credit = page.getByTestId("author-credit");
      await expect(credit).toHaveText("Made by Elia Pari");
      await expect(
        credit.getByRole("link", { name: "Elia Pari" }),
      ).toHaveAttribute("href", "https://www.eliapari.com");
    }
  });

  test("a new project needs a name", async ({ page }) => {
    await openProjectList(page);
    await page.getByRole("button", { name: "New project" }).click();

    await page.getByRole("button", { name: "Create" }).click();

    await expect(page.getByRole("alert")).toHaveText(
      "Type a name for the project.",
    );
    await expect(page.getByLabel("Project name")).toBeFocused();
  });

  test("a project with a name that is taken gets a number", async ({
    page,
  }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");
    await openProjectList(page);

    await page.getByRole("button", { name: "New project" }).click();
    await page.getByLabel("Project name").fill("Garden party");
    await page.getByRole("button", { name: "Create" }).click();

    await expect(openProjectName(page)).toHaveText("Garden party (2)");
  });

  test("renames a project", async ({ page }) => {
    await openProjectList(page);
    const projectId = await createProject(page, "Garden party");
    await expectSaved(page);
    await openProjectList(page);

    await chooseCardAction(page, "Garden party", "Rename");
    await page.getByLabel("Project name").fill("Garden wedding");
    await page.getByRole("button", { name: "Save" }).click();

    await expect(projectCard(page, "Garden wedding")).toBeVisible();
    expect(await readStoredProject(page, projectId)).toMatchObject({
      name: "Garden wedding",
    });
  });

  test("duplicates a project under a numbered name", async ({ page }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");
    await expectSaved(page);
    await openProjectList(page);

    await chooseCardAction(page, "Garden party", "Duplicate");

    await expect(page.getByTestId("project-card")).toHaveCount(2);
    await expect(
      page.getByText("Garden party (2)", { exact: true }),
    ).toBeVisible();
  });

  test("deletes a project only after confirmation", async ({ page }) => {
    await openProjectList(page);
    const projectId = await createProject(page, "Garden party");
    await expectSaved(page);
    await openProjectList(page);

    await chooseCardAction(page, "Garden party", "Delete");
    const confirmation = page.getByRole("alertdialog", {
      name: 'Delete "Garden party"?',
    });
    await confirmation.getByRole("button", { name: "Cancel" }).click();
    await expect(projectCard(page, "Garden party")).toBeVisible();

    await chooseCardAction(page, "Garden party", "Delete");
    await confirmation.getByRole("button", { name: "Delete project" }).click();

    await expect(page.getByText("No projects yet")).toBeVisible();
    expect(await readStoredProject(page, projectId)).toBeUndefined();
  });

  test("lists the most recently changed project first", async ({ page }) => {
    await openProjectList(page);
    await createProject(page, "First");
    await expectSaved(page);
    await openProjectList(page);
    await createProject(page, "Second");
    await expectSaved(page);
    await openProjectList(page);

    await expect(page.getByTestId("project-card").first()).toContainText(
      "Second",
    );
  });
});

test.describe("a project", () => {
  test.beforeEach(async ({ context }) => {
    await asReturningUser(context);
  });

  test("shows its four steps and moves between them", async ({ page }) => {
    await openProjectList(page);
    await createProject(page, "Garden party");

    const steps = page.getByRole("navigation", { name: "Steps" });
    await expect(steps.getByRole("link")).toHaveText([
      "1. Guests",
      "2. Venue",
      "3. Seating",
      "4. Export",
    ]);
    await expect(
      steps.getByRole("link", { name: "1. Guests" }),
    ).toHaveAttribute("aria-current", "page");

    await page.getByRole("link", { name: "Next: Venue" }).click();

    await expect(
      page.getByRole("heading", { level: 1, name: "Venue" }),
    ).toBeVisible();
    await expect(steps.getByRole("link", { name: "2. Venue" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    // The current step is written in the color of the text, and the other
    // steps in gray. Gray on the gray of the current step is hard to read.
    const colorOf = (name: string) =>
      steps
        .getByRole("link", { name })
        .evaluate((link) => getComputedStyle(link).color);
    expect(await colorOf("2. Venue")).toBe(
      await page.evaluate(() => getComputedStyle(document.body).color),
    );
    expect(await colorOf("3. Seating")).not.toBe(await colorOf("2. Venue"));
  });

  test("changes its units without changing anything else", async ({ page }) => {
    await openProjectList(page);
    const projectId = await createProject(page, "Garden party");
    await expectSaved(page);
    const before = await readStoredProject(page, projectId);

    await page.getByRole("button", { name: /^Project settings/ }).click();
    const settings = page.getByRole("dialog", { name: "Project settings" });
    await settings.getByLabel("Units").click();
    await page
      .getByRole("option", {
        name: before?.units === "us" ? "Metric (cm, m)" : "US (in, ft)",
      })
      .click();
    await settings.getByRole("button", { name: "Save" }).click();
    await expectSaved(page);

    const after = await readStoredProject(page, projectId);
    expect(after?.units).not.toBe(before?.units);
    expect(after).toMatchObject({
      name: before?.name,
      guests: before?.guests,
      tables: before?.tables,
      areas: before?.areas,
    });
  });

  test("an address without a step opens the first step", async ({ page }) => {
    await openProjectList(page);
    const projectId = await createProject(page, "Garden party");

    await page.goto(`/#/projects/${projectId}`);

    await expect(
      page.getByRole("heading", { level: 1, name: "Guests" }),
    ).toBeVisible();
  });
});

test("an address that does not exist says so", async ({ page, context }) => {
  await asReturningUser(context);

  await page.goto("/#/nowhere");

  await expect(
    page.getByRole("heading", { name: "This page does not exist" }),
  ).toBeVisible();
});

test.describe("the date of the event", () => {
  test.use({ locale: "en-GB" });

  test("a year with five digits is refused, and the project stays readable", async ({
    page,
    context,
  }) => {
    await asReturningUser(context);
    await openProjectList(page);
    const projectId = await createProject(page, "Garden party");
    await page.getByRole("button", { name: /^Project settings/ }).click();
    const settings = page.getByRole("dialog", { name: "Project settings" });
    const date = settings.getByLabel("Date of the event");

    // A browser accepts such a date. The field cannot be typed that far,
    // so the value is set the way an autofill or a paste would set it.
    await date.evaluate((input: HTMLInputElement) => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )?.set;
      setter?.call(input, "20267-06-12");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await settings.getByRole("button", { name: "Save" }).click();

    await expect(settings.getByRole("alert")).toContainText(
      "Type a date with a four-digit year",
    );
    await settings.getByRole("button", { name: "Cancel" }).click();
    await expectSaved(page);
    expect(
      (await readStoredProject(page, projectId))?.eventDate,
    ).toBeUndefined();

    // The project still opens after a reload.
    await page.reload();
    await expect(openProjectName(page)).toHaveText("Garden party");
  });
});

test.describe("the sample project", () => {
  test.use({ locale: "en-GB" });

  test("opens from the empty project list, with guests, a venue and seats", async ({
    page,
    context,
  }) => {
    await asReturningUser(context);
    await openProjectList(page);

    await page.getByRole("button", { name: "Open a sample project" }).click();

    await expect(
      page.getByRole("heading", { level: 1, name: "Venue" }),
    ).toBeVisible();
    await expect(openProjectName(page)).toHaveText("Sample wedding");
    await expect(page.getByTestId("venue-status")).toContainText("3 areas");
    await expect(page.getByTestId("venue-status")).toContainText("6 tables");
    await expect(page.getByTestId("venue-status")).toContainText(
      "No layout warnings",
    );
    for (const step of ["1. Guests", "2. Venue"]) {
      await expect(page.getByRole("link", { name: step })).toHaveAttribute(
        "data-complete",
        "true",
      );
    }

    await page.getByRole("link", { name: "3. Seating" }).click();
    await expect(page.getByTestId("seating-status")).toContainText("44 guests");
    await expect(page.getByTestId("seating-status")).toContainText("42 seated");
    await expect(page.getByTestId("area-count")).toHaveText([
      "Hall: 37 of 37",
      "Garden: 5 of 8",
    ]);
    // The sample shows one rule that the plan breaks, and groups.
    await expect(page.getByTestId("broken-rules")).toHaveText(
      "1 seating rule is broken",
    );
    await expect(page.getByTestId("guest-conflict")).toHaveCount(2);
    await expect(
      page
        .getByTestId("guest-panel")
        .getByLabel("Show group")
        .getByRole("option"),
    ).toHaveText(["All groups", "Family", "Friends", "Colleagues", "No group"]);

    await page.getByRole("link", { name: "4. Export" }).click();
    await expect(page.getByTestId("checklist-item")).toHaveText([
      /^2 guests have no table\./,
      /^2 guests are at a table without a seat\./,
      /^1 seating rule is broken\./,
    ]);
  });

  test("opens from the welcome dialog, and a second one gets its own name", async ({
    page,
    context,
  }) => {
    await context.addInitScript(() => {
      localStorage.setItem("seat-planner:language", "en");
    });
    await page.goto("/");
    const welcome = page.getByTestId("welcome-dialog");
    // The keyboard starts on the main action.
    await expect(
      welcome.getByRole("button", { name: "Start a new project" }),
    ).toBeFocused();

    await welcome
      .getByRole("button", { name: "Open a sample project" })
      .click();

    await expect(openProjectName(page)).toHaveText("Sample wedding");
    await page.getByRole("link", { name: "Seat planner" }).click();
    await page.getByRole("button", { name: "New project" }).waitFor();
    await expect(page.getByTestId("welcome-dialog")).toBeHidden();
    await expect(projectCard(page, "Sample wedding")).toContainText(
      "44 guests",
    );
  });

  test("is written in Italian when the interface is", async ({
    page,
    context,
  }) => {
    await context.addInitScript(() => {
      localStorage.setItem("seat-planner:language", "it");
      localStorage.setItem("seat-planner:welcome-seen", "yes");
    });
    await page.goto("/");

    await page
      .getByRole("button", { name: "Apri un progetto di esempio" })
      .click();

    await expect(openProjectName(page)).toHaveText("Matrimonio di esempio");
    const items = page.getByTestId("items-list");
    await expect(items).toContainText("Sala");
    await expect(items).toContainText("Terrazza");
    await expect(items).toContainText("Giardino");
    await expect(items).toContainText("Tavolo degli sposi");
    await expect(items).toContainText("Pista da ballo");
  });
});
