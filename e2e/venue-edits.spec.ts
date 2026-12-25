/**
 * Edits of the venue that reach the guests or the view: a table with
 * seated guests is deleted or made smaller, Undo and Redo after each kind
 * of edit, a selection of several kinds, the zoom at its limits and on a
 * venue larger than the smallest zoom, and a tab that cannot edit.
 */
import { expect, type Page, test } from "@playwright/test";

import {
  asReturningUser,
  expectSaved,
  openProjectList,
  readStoredProject,
  writeStoredRecord,
} from "./support/app.ts";
import { hallPlan, type StoredPlan } from "./support/venues.ts";

test.use({ locale: "en-GB" });

test.beforeEach(async ({ context }) => {
  await asReturningUser(context);
});

/** Two tables of two seats, both full, and a bar. */
function plan(): StoredPlan {
  const hall = hallPlan({ tables: 2, guestsPerTable: 2 });
  hall.fixtures = [
    {
      id: "f1",
      label: "Bar",
      x: 1500,
      y: 300,
      width: 200,
      depth: 80,
      rotation: 0,
    },
  ];
  return hall;
}

async function open(page: Page, stored: StoredPlan) {
  await openProjectList(page);
  await writeStoredRecord(page, stored.id, stored);
  await page.goto(`/#/projects/${stored.id}/venue`);
  await expect(
    page.getByTestId("venue-canvas").locator("canvas").first(),
  ).toBeVisible();
}

async function stored(page: Page) {
  await expectSaved(page);
  return (await readStoredProject(page, "hall")) as unknown as StoredPlan;
}

const panel = (page: Page) => page.getByTestId("properties-panel");
const select = (page: Page, name: string) =>
  page.getByRole("button", { name: `Select ${name}`, exact: true });
const view = (page: Page) =>
  page.getByTestId("venue-canvas").evaluate((canvas) => ({
    scale: Number(canvas.getAttribute("data-scale")),
    x: Number(canvas.getAttribute("data-offset-x")),
    y: Number(canvas.getAttribute("data-offset-y")),
    width: canvas.getBoundingClientRect().width,
    height: canvas.getBoundingClientRect().height,
  }));

test.describe("a table with seated guests", () => {
  test("is deleted only after a question, and Undo brings the guests back", async ({
    page,
  }) => {
    await open(page, plan());
    await select(page, "Table 1").click();

    await page.keyboard.press("Delete");
    const question = page.getByRole("alertdialog");
    await expect(question).toContainText("Delete and unseat 2 guests?");
    await question.getByRole("button", { name: "Cancel" }).click();
    expect((await stored(page)).tables).toHaveLength(2);

    await select(page, "Table 1").click();
    await page.keyboard.press("Delete");
    await question.getByRole("button", { name: "Delete" }).click();
    const after = await stored(page);
    expect(after.tables.map((table) => table.label)).toEqual(["Table 2"]);
    expect(after.assignments.map((each) => each.guestId)).toEqual(["g2", "g3"]);
    expect(after.guests).toHaveLength(4);

    await page.getByRole("button", { name: /^Undo/ }).click();
    const back = await stored(page);
    expect(back.tables).toHaveLength(2);
    expect(back.assignments).toHaveLength(4);
  });

  test("cannot lose a seat that a guest needs", async ({ page }) => {
    await open(page, plan());
    await select(page, "Table 1").click();

    await panel(page).getByRole("button", { name: "One seat fewer" }).click();
    await expect(
      page.getByText(
        "2 guests sit at this table. Unseat a guest first, then remove the seat.",
      ),
    ).toBeVisible();
    await panel(page).getByLabel("Seats").fill("1");
    await panel(page).getByLabel("Seats").press("Enter");

    expect((await stored(page)).tables[0]?.capacity).toBe(2);
    await expect(panel(page).getByLabel("Seats")).toHaveValue("2");
  });

  test("keeps a guest whose seat number is removed, without a seat", async ({
    page,
  }) => {
    const hall = plan();
    hall.tables = hall.tables.map((table) => ({ ...table, capacity: 6 }));
    // The second guest of Table 1 sits on seat 6.
    hall.assignments = hall.assignments.map((assignment) =>
      assignment.guestId === "g1"
        ? { ...assignment, seatIndex: 5 }
        : assignment,
    );
    await open(page, hall);
    await select(page, "Table 1").click();

    await panel(page).getByLabel("Seats").fill("3");
    await panel(page).getByLabel("Seats").press("Enter");

    const after = await stored(page);
    expect(after.tables[0]?.capacity).toBe(3);
    expect(after.assignments.find((each) => each.guestId === "g1")).toEqual({
      guestId: "g1",
      tableId: "t0",
    });
  });
});

test.describe("Undo and Redo", () => {
  test("take back and repeat a move with the keys, a copy and a typed value", async ({
    page,
  }) => {
    await open(page, plan());
    const undo = page.getByRole("button", { name: /^Undo/ });
    const redo = page.getByRole("button", { name: /^Redo/ });
    const table = async () => (await stored(page)).tables[0];
    const before = await table();
    await select(page, "Table 1").click();

    await page.keyboard.press("ArrowRight");
    const moved = await table();
    expect(moved?.x).toBeGreaterThan(before?.x ?? 0);
    await undo.click();
    expect((await table())?.x).toBe(before?.x);
    await redo.click();
    expect((await table())?.x).toBe(moved?.x);

    await panel(page).getByRole("button", { name: "Duplicate" }).click();
    expect((await stored(page)).tables).toHaveLength(3);
    await undo.click();
    expect((await stored(page)).tables).toHaveLength(2);
    await redo.click();
    expect((await stored(page)).tables).toHaveLength(3);
    // The copy has no guests: the guests stay where they sit.
    expect((await stored(page)).assignments).toHaveLength(4);

    await select(page, "Table 2").click();
    await panel(page).getByLabel("Label").fill("Friends");
    await panel(page).getByLabel("Label").press("Enter");
    expect((await stored(page)).tables[1]?.label).toBe("Friends");
    await undo.click();
    expect((await stored(page)).tables[1]?.label).toBe("Table 2");
  });

  test("Escape in a field keeps the old value and the selection", async ({
    page,
  }) => {
    await open(page, plan());
    await select(page, "Table 1").click();

    await panel(page).getByLabel("Label").fill("Not kept");
    await panel(page).getByLabel("Label").press("Escape");

    expect((await stored(page)).tables[0]?.label).toBe("Table 1");
    await expect(panel(page).getByLabel("Label")).toHaveValue("Table 1");
  });
});

test.describe("a selection of several kinds", () => {
  test("is made from the list with Shift and Enter, and turns what can turn", async ({
    page,
  }) => {
    await open(page, plan());

    await select(page, "Table 1").focus();
    await page.keyboard.press("Enter");
    await select(page, "Bar").focus();
    await page.keyboard.press("Shift+Enter");
    await select(page, "Hall").focus();
    await page.keyboard.press("Shift+Enter");
    await expect(panel(page)).toContainText("3 items selected");

    await panel(page).getByRole("button", { name: "Rotate 15°" }).click();

    const after = await stored(page);
    expect(after.tables.map((table) => table.rotation)).toEqual([15, 0]);
    expect(after.fixtures[0]?.rotation).toBe(15);
    // An area does not turn, and stays where it is.
    expect(after.areas[0]).toMatchObject({ x: 0, y: 0, width: 3400 });
  });
});

test.describe("a new area", () => {
  test("of a kind the venue has already is the second of its name", async ({
    page,
  }) => {
    await open(page, plan());

    for (let count = 0; count < 2; count += 1) {
      await page.getByRole("button", { name: "Add area" }).click();
      await page.getByRole("menuitem", { name: /^Indoor/ }).click();
    }

    expect((await stored(page)).areas.map((area) => area.name)).toEqual([
      "Hall",
      "Hall 2",
      "Hall 3",
    ]);
  });
});

test.describe("the zoom", () => {
  test("stops at 10% and at 400% with the buttons", async ({ page }) => {
    await open(page, plan());
    const level = page.getByTestId("zoom-level");

    for (let press = 0; press < 30; press += 1) {
      await page.getByRole("button", { name: "Zoom out" }).click();
    }
    await expect(level).toHaveText("10%");
    for (let press = 0; press < 45; press += 1) {
      await page.getByRole("button", { name: "Zoom in" }).click();
    }
    await expect(level).toHaveText("400%");
  });

  test("fits a venue that is larger than the smallest zoom shows", async ({
    page,
  }) => {
    const hall = plan();
    // 200 m deep: at 10% this is 2000 pixels, more than any window.
    hall.areas = hall.areas.map((area) => ({ ...area, depth: 20000 }));
    await open(page, hall);

    await page.getByRole("button", { name: "Fit to view" }).click();

    const fitted = await view(page);
    expect(fitted.scale).toBeLessThan(0.1);
    // The top and the bottom edge of the area are on the canvas.
    expect(fitted.y).toBeGreaterThanOrEqual(0);
    expect(fitted.y + 20000 * fitted.scale).toBeLessThanOrEqual(fitted.height);
    expect(fitted.x).toBeGreaterThanOrEqual(0);
    expect(fitted.x + 3400 * fitted.scale).toBeLessThanOrEqual(fitted.width);

    // Zooming out stays, and zooming in works from there.
    await page.getByRole("button", { name: "Zoom out" }).click();
    expect((await view(page)).scale).toBeCloseTo(fitted.scale, 6);
    await page.getByRole("button", { name: "Zoom in" }).click();
    expect((await view(page)).scale).toBeGreaterThan(fitted.scale);
    await page.keyboard.press("0");
    expect((await view(page)).scale).toBeCloseTo(fitted.scale, 6);
  });
});

test.describe("a second tab on the project", () => {
  test("can look at the venue and change nothing, with buttons or keys", async ({
    page,
    context,
  }) => {
    await open(page, plan());
    const before = await stored(page);
    const second = await context.newPage();
    await second.goto("/#/projects/hall/venue");
    await expect(
      second.getByTestId("venue-canvas").locator("canvas").first(),
    ).toBeVisible();
    await second
      .getByRole("button", { name: "Select Table 1", exact: true })
      .click();
    const tools = second.getByTestId("properties-panel");

    for (const name of [
      "Duplicate",
      "Delete",
      "Rotate 15°",
      "One more seat",
      "One seat fewer",
    ]) {
      await expect(tools.getByRole("button", { name })).toBeDisabled();
    }
    await expect(tools.getByLabel("Label")).not.toBeEditable();
    await expect(second.getByRole("button", { name: /^Undo/ })).toBeDisabled();
    for (const key of [
      "ArrowRight",
      "r",
      "Delete",
      "Backspace",
      "ControlOrMeta+d",
    ]) {
      await second.keyboard.press(key);
    }
    await expect(second.getByRole("alertdialog")).toHaveCount(0);

    const after = (await readStoredProject(
      page,
      "hall",
    )) as unknown as StoredPlan;
    expect(after.tables).toEqual(before.tables);
    expect(after.revision).toBe(before.revision);
  });
});
