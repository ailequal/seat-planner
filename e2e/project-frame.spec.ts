/**
 * The frame around a project: its settings, and what the project list does
 * with records it cannot read.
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
import { downloadFrom } from "./support/files.ts";
import { hallPlan, type StoredPlan } from "./support/venues.ts";

test.use({ locale: "en-GB" });

test.beforeEach(async ({ context }) => {
  await asReturningUser(context);
});

async function open(page: Page, plan: StoredPlan) {
  await openProjectList(page);
  await writeStoredRecord(page, plan.id, plan);
  await page.goto(`/#/projects/${plan.id}/guests`);
  await expect(
    page.getByRole("heading", { level: 1, name: "Guests" }),
  ).toBeVisible();
}

test.describe("the project settings", () => {
  test("refuse an empty name, and Cancel keeps what was there", async ({
    page,
  }) => {
    await open(page, hallPlan({ tables: 1, guestsPerTable: 1 }));
    await page.getByRole("button", { name: /^Project settings/ }).click();
    const settings = page.getByRole("dialog", { name: "Project settings" });

    await settings.getByLabel("Project name").fill("   ");
    await settings.getByRole("button", { name: "Save" }).click();
    await expect(
      settings.getByText("Type a name for the project."),
    ).toBeVisible();

    await settings.getByLabel("Project name").fill("Another name");
    await settings.getByRole("button", { name: "Cancel" }).click();
    await expect(settings).toBeHidden();
    await expect(page.getByTestId("project-name")).toHaveText("Hall plan");
  });

  test("change the name, the units and the date in one step that Undo takes back", async ({
    page,
  }) => {
    await open(page, hallPlan({ tables: 1, guestsPerTable: 1 }));
    await page.getByRole("button", { name: /^Project settings/ }).click();
    const settings = page.getByRole("dialog", { name: "Project settings" });

    await settings.getByLabel("Project name").fill("Garden wedding");
    await settings.getByLabel("Units").click();
    await page.getByRole("option", { name: /in, ft/ }).click();
    await settings.getByLabel("Date of the event").fill("2027-06-12");
    await settings.getByRole("button", { name: "Save" }).click();
    await expect(settings).toBeHidden();
    await expectSaved(page);
    expect(await readStoredProject(page, "hall")).toMatchObject({
      name: "Garden wedding",
      units: "us",
      eventDate: "2027-06-12",
    });

    await page.getByRole("button", { name: /^Undo/ }).click();
    await expectSaved(page);
    const back = await readStoredProject(page, "hall");
    expect(back).toMatchObject({ name: "Hall plan", units: "metric" });
    expect(back).not.toHaveProperty("eventDate");
    await expect(page.getByTestId("project-name")).toHaveText("Hall plan");
  });
});

test.describe("a record the application cannot read", () => {
  test("is left out of the backup of all projects, and the message says so", async ({
    page,
  }) => {
    await openProjectList(page);
    await writeStoredRecord(
      page,
      "hall",
      hallPlan({ tables: 1, guestsPerTable: 1 }),
    );
    await writeStoredRecord(page, "broken", {
      id: "broken",
      schemaVersion: 3,
      name: 7,
    });
    await page.reload();
    await expect(projectCard(page, "Hall plan")).toBeVisible();
    await expect(page.getByTestId("unreadable-card")).toHaveCount(1);

    const file = await downloadFrom(page, () =>
      page.getByRole("button", { name: "Back up all projects" }).click(),
    );

    await expect(
      page.getByText("1 project that cannot be read is not in the file."),
    ).toBeVisible();
    const backup = JSON.parse(file.bytes.toString("utf8")) as {
      projects: { name: string }[];
    };
    expect(backup.projects.map((project) => project.name)).toEqual([
      "Hall plan",
    ]);
    expect(file.fileName).toMatch(
      /^seat-planner-backup-\d{4}-\d{2}-\d{2}\.json$/,
    );
  });

  test("from a later version says to update, and can be downloaded as it is", async ({
    page,
  }) => {
    const later = {
      ...hallPlan({ tables: 1, guestsPerTable: 1 }),
      schemaVersion: 99,
    };
    await openProjectList(page);
    await writeStoredRecord(page, "hall", later);
    await page.reload();
    const card = page.getByTestId("unreadable-card");

    await expect(card).toContainText("newer version of Seat planner");
    const file = await downloadFrom(page, () =>
      card.getByRole("button", { name: "Download the stored data" }).click(),
    );

    expect(JSON.parse(file.bytes.toString("utf8"))).toMatchObject({
      schemaVersion: 99,
      name: "Hall plan",
    });
    // The record is still there, exactly as it was.
    expect(await readStoredProject(page, "hall")).toMatchObject({
      schemaVersion: 99,
    });
  });
});
