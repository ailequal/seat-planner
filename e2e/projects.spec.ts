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
