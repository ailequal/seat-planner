/**
 * Step 2: the venue, drawn to scale on a canvas.
 *
 * A canvas has no elements a test can select. The tests therefore act
 * through the toolbar, the list of items, the properties panel and the
 * keyboard, and they read the result from browser storage. For gestures on
 * the canvas itself, the position of an item on screen is computed from the
 * stored project and the view that the canvas publishes in its attributes.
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

interface StoredTable {
  id: string;
  label: string;
  x: number;
  y: number;
  rotation: number;
  capacity: number;
  shape: string;
  diameter?: number;
  width?: number;
  depth?: number;
  seatedSides?: string;
  endSeats?: boolean;
}
interface StoredArea {
  id: string;
  name: string;
  kind: string;
  x: number;
  y: number;
  width: number;
  depth: number;
}
interface StoredFixture {
  id: string;
  label: string;
  x: number;
  y: number;
  width: number;
  depth: number;
  rotation: number;
}

async function venue(page: Page) {
  await expectSaved(page);
  const project = await readStoredProject(page, projectIdFromAddress(page));
  return {
    units: project?.units as string,
    areas: (project?.areas ?? []) as StoredArea[],
    tables: (project?.tables ?? []) as StoredTable[],
    fixtures: (project?.fixtures ?? []) as StoredFixture[],
  };
}

const panel = (page: Page) => page.getByTestId("properties-panel");
const items = (page: Page) => page.getByTestId("items-list");
const status = (page: Page) => page.getByTestId("venue-status");

async function openVenue(page: Page): Promise<void> {
  await page.getByRole("link", { name: "2. Venue" }).click();
  await expect(
    page.getByTestId("venue-canvas").locator("canvas").first(),
  ).toBeVisible();
}

async function addArea(page: Page, kind: "Indoor" | "Outdoor" | "Covered") {
  await page.getByRole("button", { name: "Add area" }).click();
  await page.getByRole("menuitem", { name: new RegExp(`^${kind}`) }).click();
  // The menu is gone before the next key or click.
  await expect(page.getByRole("menu")).toBeHidden();
}

async function addTable(page: Page, preset: RegExp) {
  await page.getByRole("button", { name: "Add table" }).click();
  await page.getByRole("menuitem", { name: preset }).click();
  // The menu is gone before the next key or click.
  await expect(page.getByRole("menu")).toBeHidden();
}

async function addFixture(page: Page, name: string) {
  await page.getByRole("button", { name: "Add fixture" }).click();
  await page.getByRole("menuitem", { name, exact: true }).click();
  // The menu is gone before the next key or click.
  await expect(page.getByRole("menu")).toBeHidden();
}

/** Types a value into a field of the properties panel and commits it. */
async function setField(page: Page, label: string | RegExp, value: string) {
  const field = panel(page).getByLabel(label, {
    exact: typeof label === "string",
  });
  await field.fill(value);
  await field.press("Enter");
}

/** Where a venue position is on screen, from the view the canvas publishes. */
async function onScreen(page: Page, point: { x: number; y: number }) {
  const canvas = page.getByTestId("venue-canvas");
  const box = await canvas.boundingBox();
  const scale = Number(await canvas.getAttribute("data-scale"));
  const offsetX = Number(await canvas.getAttribute("data-offset-x"));
  const offsetY = Number(await canvas.getAttribute("data-offset-y"));
  return {
    x: (box?.x ?? 0) + offsetX + point.x * scale,
    y: (box?.y ?? 0) + offsetY + point.y * scale,
  };
}

/** Projects created by the tests are metric, so sizes are round numbers. */
test.use({ locale: "en-GB" });

test.beforeEach(async ({ context, page }) => {
  await asReturningUser(context);
  await openProjectList(page);
  await createProject(page, "Garden party");
  await openVenue(page);
});

test.describe("an empty venue", () => {
  test("says what to do first and leads to the first area", async ({
    page,
  }) => {
    await expect(page.getByText("The venue is empty")).toBeVisible();
    await expect(page.getByTestId("tip-venue-scale")).toContainText(
      "Draw to scale",
    );

    await page.getByRole("button", { name: "Add an indoor area" }).click();

    await expect(page.getByText("The venue is empty")).toBeHidden();
    expect((await venue(page)).areas).toMatchObject([
      { name: "Hall", kind: "indoor", width: 1000, depth: 800 },
    ]);
  });
});

test.describe("areas", () => {
  test("each kind gets its own name, and a second area stands next to the first", async ({
    page,
  }) => {
    await addArea(page, "Indoor");
    await addArea(page, "Outdoor");
    await addArea(page, "Covered");

    const { areas } = await venue(page);
    expect(areas.map((area) => [area.name, area.kind])).toEqual([
      ["Hall", "indoor"],
      ["Garden", "outdoor"],
      ["Porch", "covered"],
    ]);
    // They touch and do not overlap.
    expect(areas[1]?.x).toBe((areas[0]?.x ?? 0) + 1000);
    expect(areas[2]?.x).toBe((areas[1]?.x ?? 0) + 1000);
    await expect(status(page)).toContainText("3 areas");
  });

  test("the size is typed in meters and stored to scale", async ({ page }) => {
    await addArea(page, "Indoor");

    await setField(page, "Width", "12.5");
    await setField(page, "Depth", "20");
    await setField(page, "Name", "Ballroom");

    expect((await venue(page)).areas[0]).toMatchObject({
      name: "Ballroom",
      width: 1250,
      depth: 2000,
    });
    await expect(items(page)).toContainText("Ballroom");
  });

  test("accepts a comma as the decimal mark", async ({ page }) => {
    await addArea(page, "Indoor");

    await setField(page, "Width", "7,25");

    expect((await venue(page)).areas[0]?.width).toBe(725);
  });

  test("text that is not a number is not kept", async ({ page }) => {
    await addArea(page, "Indoor");

    await setField(page, "Width", "wide");

    await expect(
      page.getByText("Type a number, for example 12.5."),
    ).toBeVisible();
    await expect(panel(page).getByLabel("Width", { exact: true })).toHaveValue(
      "10",
    );
    expect((await venue(page)).areas[0]?.width).toBe(1000);
  });

  test("an area cannot be smaller than one meter", async ({ page }) => {
    await addArea(page, "Indoor");

    await setField(page, "Width", "0.2");

    expect((await venue(page)).areas[0]?.width).toBe(100);
  });

  test("the kind can be changed", async ({ page }) => {
    await addArea(page, "Indoor");

    await panel(page).getByLabel("Kind").click();
    await page.getByRole("option", { name: "Covered" }).click();

    expect((await venue(page)).areas[0]?.kind).toBe("covered");
    await expect(panel(page)).toContainText("Outside under a roof");
  });
});

test.describe("tables", () => {
  test("a round table comes from a preset with its real size and seats", async ({
    page,
  }) => {
    await addTable(page, /^Round, 180 cm, 10 seats$/);

    expect((await venue(page)).tables).toMatchObject([
      {
        label: "Table 1",
        shape: "round",
        diameter: 180,
        capacity: 10,
        rotation: 0,
      },
    ]);
    await expect(panel(page)).toContainText("Table");
    await expect(status(page)).toContainText("10 seats for 0 guests");
  });

  test("a head table seats one side only", async ({ page }) => {
    await addTable(page, /^Head table, 300 cm by 80 cm, 5 seats$/);

    expect((await venue(page)).tables[0]).toMatchObject({
      label: "Head table 1",
      shape: "rectangular",
      width: 300,
      depth: 80,
      capacity: 5,
      seatedSides: "one",
      endSeats: false,
    });
  });

  test("new tables are numbered and never land on top of each other", async ({
    page,
  }) => {
    for (let index = 0; index < 6; index += 1) {
      await addTable(page, /^Round, 150 cm, 8 seats$/);
    }

    const { tables } = await venue(page);
    expect(tables.map((table) => table.label)).toEqual([
      "Table 1",
      "Table 2",
      "Table 3",
      "Table 4",
      "Table 5",
      "Table 6",
    ]);
    await expect(status(page)).toContainText("No layout warnings");
    const positions = new Set(tables.map((table) => `${table.x},${table.y}`));
    expect(positions.size).toBe(6);
  });

  test("the seats change with the buttons and by typing", async ({ page }) => {
    await addTable(page, /^Round, 150 cm, 8 seats$/);

    await panel(page).getByRole("button", { name: "One more seat" }).click();
    await panel(page).getByRole("button", { name: "One more seat" }).click();
    expect((await venue(page)).tables[0]?.capacity).toBe(10);

    await panel(page).getByRole("button", { name: "One seat fewer" }).click();
    expect((await venue(page)).tables[0]?.capacity).toBe(9);

    await setField(page, "Seats", "6");
    expect((await venue(page)).tables[0]?.capacity).toBe(6);
  });

  test("seats stay between 1 and 30", async ({ page }) => {
    await addTable(page, /^Round, 150 cm, 8 seats$/);

    await setField(page, "Seats", "99");
    expect((await venue(page)).tables[0]?.capacity).toBe(30);
    await expect(
      panel(page).getByRole("button", { name: "One more seat" }),
    ).toBeDisabled();

    await setField(page, "Seats", "0");
    expect((await venue(page)).tables[0]?.capacity).toBe(1);
  });

  test("the size, label, rotation and seating options are edited in the panel", async ({
    page,
  }) => {
    await addTable(page, /^Rectangular, 180 cm by 80 cm, 6 seats$/);

    await setField(page, "Label", "Family");
    await setField(page, "Width", "240");
    await setField(page, "Depth", "100");
    await setField(page, "Rotation", "90");
    await panel(page).getByLabel("Seats on").click();
    await page.getByRole("option", { name: "One long side" }).click();
    await panel(page).getByLabel("A seat at each end").check();

    expect((await venue(page)).tables[0]).toMatchObject({
      label: "Family",
      width: 240,
      depth: 100,
      rotation: 90,
      seatedSides: "one",
      endSeats: true,
    });
    await expect(items(page)).toContainText("Family");
  });

  test("a table is placed precisely by typing its position", async ({
    page,
  }) => {
    await addTable(page, /^Round, 150 cm, 8 seats$/);

    await setField(page, "Position from the left", "4.5");
    await setField(page, "Position from the top", "3");

    expect((await venue(page)).tables[0]).toMatchObject({ x: 450, y: 300 });
  });
});

test.describe("fixtures", () => {
  test("a fixture is added with its label and can be resized", async ({
    page,
  }) => {
    await addFixture(page, "Dance floor");

    await setField(page, "Width", "600");
    await setField(page, "Rotation", "45");

    expect((await venue(page)).fixtures).toMatchObject([
      { label: "Dance floor", width: 600, depth: 400, rotation: 45 },
    ]);
  });
});

test.describe("warnings", () => {
  test("two tables in the same place are marked as overlapping", async ({
    page,
  }) => {
    await addTable(page, /^Round, 150 cm, 8 seats$/);
    await addTable(page, /^Round, 150 cm, 8 seats$/);
    const { tables } = await venue(page);

    await setField(
      page,
      "Position from the left",
      String((tables[0]?.x ?? 0) / 100),
    );
    await setField(
      page,
      "Position from the top",
      String((tables[0]?.y ?? 0) / 100),
    );

    await expect(status(page)).toContainText("2 items overlap");
    await expect(panel(page)).toContainText(
      "It overlaps another table or a fixture.",
    );
  });

  test("a table outside every area is marked, and inside it is not", async ({
    page,
  }) => {
    await addArea(page, "Indoor");
    await addTable(page, /^Round, 150 cm, 8 seats$/);
    const { areas } = await venue(page);
    const area = areas[0] ?? { x: 0, y: 0 };

    await setField(
      page,
      "Position from the left",
      String((area.x - 500) / 100),
    );

    await expect(status(page)).toContainText("1 table outside every area");
    await expect(panel(page)).toContainText("Outside every area");

    await setField(
      page,
      "Position from the left",
      String((area.x + 300) / 100),
    );
    await setField(page, "Position from the top", String((area.y + 300) / 100));

    await expect(status(page)).toContainText("No layout warnings");
    await expect(panel(page)).toContainText("In Hall");
  });

  test("too many seats for the size of a table is marked as tight", async ({
    page,
  }) => {
    await addTable(page, /^Round, 120 cm, 6 seats$/);

    await setField(page, "Seats", "12");

    await expect(status(page)).toContainText("1 table with tight seating");
    await expect(panel(page)).toContainText("Seating is tight.");
  });

  test("the status says when the seats are not enough for the guests", async ({
    page,
  }) => {
    await page.getByRole("link", { name: "1. Guests" }).click();
    for (const name of ["Anna", "Bruno", "Carla"]) {
      await page.getByLabel("First name", { exact: true }).fill(name);
      await page.getByRole("button", { name: "Add guest" }).click();
    }
    await openVenue(page);

    await expect(status(page)).toContainText("3 seats missing");
    await expect(page.getByRole("link", { name: "2. Venue" })).toHaveAttribute(
      "data-complete",
      "false",
    );

    await addTable(page, /^Round, 120 cm, 6 seats$/);

    await expect(status(page)).toContainText("6 seats for 3 guests");
    await expect(page.getByRole("link", { name: "2. Venue" })).toHaveAttribute(
      "data-complete",
      "true",
    );
  });
});

test.describe("selection and editing", () => {
  test.beforeEach(async ({ page }) => {
    await addArea(page, "Indoor");
    await addTable(page, /^Round, 150 cm, 8 seats$/);
    await addTable(page, /^Round, 150 cm, 8 seats$/);
  });

  test("an item is selected from the list, and Shift selects more", async ({
    page,
  }) => {
    await items(page).getByRole("button", { name: "Select Table 1" }).click();
    await expect(panel(page).getByLabel("Label")).toHaveValue("Table 1");

    await items(page)
      .getByRole("button", { name: "Select Table 2" })
      .click({ modifiers: ["Shift"] });

    await expect(panel(page)).toContainText("2 items selected");
  });

  test("clicking a table on the layout selects it", async ({ page }) => {
    const { tables } = await venue(page);
    const first = tables[0] ?? { x: 0, y: 0 };
    const point = await onScreen(page, first);

    await page.mouse.click(point.x, point.y);

    await expect(panel(page).getByLabel("Label")).toHaveValue("Table 1");
  });

  test("dragging a table moves it and snaps it to the grid", async ({
    page,
  }) => {
    const before = await venue(page);
    const table = before.tables[0] ?? { x: 0, y: 0 };
    const start = await onScreen(page, table);
    const canvas = page.getByTestId("venue-canvas");
    const scale = Number(await canvas.getAttribute("data-scale"));

    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    // 237 cm to the right and 113 cm down, which snaps to 240 and 110.
    await page.mouse.move(start.x + 120 * scale, start.y + 60 * scale, {
      steps: 5,
    });
    await page.mouse.move(start.x + 237 * scale, start.y + 113 * scale, {
      steps: 5,
    });
    await page.mouse.up();

    const after = await venue(page);
    expect(after.tables[0]).toMatchObject({
      x: table.x + 240,
      y: table.y + 110,
    });
    expect(after.tables[1]).toEqual(before.tables[1]);
  });

  test("with snapping off, a table stays where it was dropped", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "Snap to grid" }).click();
    const before = await venue(page);
    const table = before.tables[0] ?? { x: 0, y: 0 };
    const start = await onScreen(page, table);
    const scale = Number(
      await page.getByTestId("venue-canvas").getAttribute("data-scale"),
    );

    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 50 * scale, start.y + 20 * scale, {
      steps: 5,
    });
    await page.mouse.move(start.x + 237 * scale, start.y + 113 * scale, {
      steps: 5,
    });
    await page.mouse.up();

    const moved = (await venue(page)).tables[0] ?? { x: 0, y: 0 };
    expect(Math.abs(moved.x - (table.x + 237))).toBeLessThan(3);
    expect(Math.abs(moved.y - (table.y + 113))).toBeLessThan(3);
    expect(moved.x % 10).not.toBe(0);
  });

  test("a press with Shift on a selected table drags the whole selection", async ({
    page,
  }) => {
    const before = await venue(page);
    await items(page).getByRole("button", { name: "Select Table 1" }).click();
    await items(page)
      .getByRole("button", { name: "Select Table 2" })
      .click({ modifiers: ["Shift"] });
    const table = before.tables[0] ?? { x: 0, y: 0 };
    const start = await onScreen(page, table);
    const scale = Number(
      await page.getByTestId("venue-canvas").getAttribute("data-scale"),
    );

    await page.keyboard.down("Shift");
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 50 * scale, start.y, { steps: 4 });
    await page.mouse.move(start.x + 200 * scale, start.y, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.up("Shift");

    const after = await venue(page);
    expect(after.tables[0]?.x).toBe((before.tables[0]?.x ?? 0) + 200);
    expect(after.tables[1]?.x).toBe((before.tables[1]?.x ?? 0) + 200);
  });

  test("a click with Shift on a selected table takes it out of the selection", async ({
    page,
  }) => {
    const before = await venue(page);
    await items(page).getByRole("button", { name: "Select Table 1" }).click();
    await items(page)
      .getByRole("button", { name: "Select Table 2" })
      .click({ modifiers: ["Shift"] });
    const point = await onScreen(page, before.tables[0] ?? { x: 0, y: 0 });

    await page.keyboard.down("Shift");
    await page.mouse.click(point.x, point.y);
    await page.keyboard.up("Shift");

    await expect(
      items(page).getByRole("button", { name: "Select Table 1" }),
    ).toHaveAttribute("aria-pressed", "false");
    await expect(
      items(page).getByRole("button", { name: "Select Table 2" }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  test("dragging one of several selected tables moves them all", async ({
    page,
  }) => {
    const before = await venue(page);
    await items(page).getByRole("button", { name: "Select Table 1" }).click();
    await items(page)
      .getByRole("button", { name: "Select Table 2" })
      .click({ modifiers: ["Shift"] });
    const table = before.tables[0] ?? { x: 0, y: 0 };
    const start = await onScreen(page, table);
    const scale = Number(
      await page.getByTestId("venue-canvas").getAttribute("data-scale"),
    );

    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 50 * scale, start.y, { steps: 4 });
    await page.mouse.move(start.x + 200 * scale, start.y, { steps: 4 });
    await page.mouse.up();

    const after = await venue(page);
    expect(after.tables[0]?.x).toBe((before.tables[0]?.x ?? 0) + 200);
    expect(after.tables[1]?.x).toBe((before.tables[1]?.x ?? 0) + 200);
  });

  test("the arrow keys move the selection by one step, and by a large one with Shift", async ({
    page,
  }) => {
    const before = (await venue(page)).tables[1] ?? { x: 0, y: 0 };
    await items(page).getByRole("button", { name: "Select Table 2" }).click();
    // Leave the list, so the keys go to the editor.
    await page
      .getByTestId("venue-step")
      .getByRole("heading", { level: 1 })
      .click();
    await items(page).getByRole("button", { name: "Select Table 2" }).click();
    await page.locator("body").press("ArrowRight");
    await page.locator("body").press("ArrowDown");
    await page.locator("body").press("Shift+ArrowLeft");

    expect((await venue(page)).tables[1]).toMatchObject({
      x: before.x + 10 - 50,
      y: before.y + 10,
    });
  });

  test("the arrow keys move the selection while a button of the toolbar has the focus", async ({
    page,
  }) => {
    const before = (await venue(page)).tables[1] ?? { x: 0, y: 0 };
    await items(page).getByRole("button", { name: "Select Table 2" }).click();
    // A button of the toolbar keeps the focus after it was used, as after
    // a table was added from its menu.
    const snap = page.getByRole("button", { name: "Snap to grid" });
    await snap.click();
    await snap.click();
    await expect(snap).toBeFocused();

    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowDown");

    expect((await venue(page)).tables[1]).toMatchObject({
      x: before.x - 10,
      y: before.y + 10,
    });
  });

  test("R rotates the selection by 15 degrees and Shift with R rotates back", async ({
    page,
  }) => {
    await items(page).getByRole("button", { name: "Select Table 1" }).click();

    await page.locator("body").press("r");
    await page.locator("body").press("r");
    expect((await venue(page)).tables[0]?.rotation).toBe(30);

    await page.locator("body").press("Shift+R");
    expect((await venue(page)).tables[0]?.rotation).toBe(15);
  });

  test("duplicating copies the selection with the next label", async ({
    page,
  }) => {
    await items(page).getByRole("button", { name: "Select Table 1" }).click();

    await panel(page).getByRole("button", { name: "Duplicate" }).click();

    const { tables } = await venue(page);
    expect(tables.map((table) => table.label)).toEqual([
      "Table 1",
      "Table 2",
      "Table 3",
    ]);
    expect(tables[2]).toMatchObject({ diameter: 150, capacity: 8 });
    // The copy stands in a free place, not on top of a table.
    await expect(status(page)).toContainText("No layout warnings");
    await expect(panel(page).getByLabel("Label")).toHaveValue("Table 3");
  });

  test("Delete removes the selection, and Undo brings it back", async ({
    page,
  }) => {
    await items(page).getByRole("button", { name: "Select Table 1" }).click();

    await page.locator("body").press("Delete");

    expect((await venue(page)).tables.map((table) => table.label)).toEqual([
      "Table 2",
    ]);

    await page.getByRole("button", { name: "Undo" }).click();

    expect((await venue(page)).tables).toHaveLength(2);
  });

  test("the undo and redo shortcuts work on the venue", async ({ page }) => {
    await items(page).getByRole("button", { name: "Select Table 1" }).click();
    await page.locator("body").press("r");
    expect((await venue(page)).tables[0]?.rotation).toBe(15);

    await page.locator("body").press("ControlOrMeta+z");
    expect((await venue(page)).tables[0]?.rotation).toBe(0);

    await page.locator("body").press("ControlOrMeta+Shift+z");
    expect((await venue(page)).tables[0]?.rotation).toBe(15);
  });

  test("a key typed in a field does not act on the venue", async ({ page }) => {
    await items(page).getByRole("button", { name: "Select Table 1" }).click();

    const label = panel(page).getByLabel("Label");
    await label.fill("Rr");
    await label.press("Backspace");
    await label.press("Enter");

    const { tables } = await venue(page);
    expect(tables).toHaveLength(2);
    expect(tables[0]).toMatchObject({ label: "R", rotation: 0 });
  });

  test("Escape clears the selection", async ({ page }) => {
    await items(page).getByRole("button", { name: "Select Table 1" }).click();

    await page.locator("body").press("Escape");

    await expect(panel(page)).toContainText("Select an item on the layout");
  });

  test("clicking the background clears the selection", async ({ page }) => {
    await items(page).getByRole("button", { name: "Select Table 1" }).click();
    const { areas } = await venue(page);
    const area = areas[0] ?? { x: 0, y: 0 };
    const outside = await onScreen(page, { x: area.x - 150, y: area.y - 150 });

    await page.mouse.click(outside.x, outside.y);

    await expect(panel(page)).toContainText("Select an item on the layout");
  });
});

test.describe("the view", () => {
  test("the zoom buttons change the zoom, and fit shows the whole venue", async ({
    page,
  }) => {
    await addArea(page, "Indoor");
    const zoom = page.getByTestId("zoom-level");
    const before = await zoom.textContent();

    await page.getByRole("button", { name: "Zoom in" }).click();
    await expect(zoom).not.toHaveText(before ?? "");

    await page.getByRole("button", { name: "Fit to view" }).click();
    const { areas } = await venue(page);
    const area = areas[0] ?? { x: 0, y: 0, width: 0, depth: 0 };
    const canvas = await page.getByTestId("venue-canvas").boundingBox();
    const topLeft = await onScreen(page, area);
    const bottomRight = await onScreen(page, {
      x: area.x + area.width,
      y: area.y + area.depth,
    });

    expect(topLeft.x).toBeGreaterThan(canvas?.x ?? 0);
    expect(topLeft.y).toBeGreaterThan(canvas?.y ?? 0);
    expect(bottomRight.x).toBeLessThan((canvas?.x ?? 0) + (canvas?.width ?? 0));
    expect(bottomRight.y).toBeLessThan(
      (canvas?.y ?? 0) + (canvas?.height ?? 0),
    );
  });

  test("the plus, equals and minus keys change the zoom on any keyboard", async ({
    page,
  }) => {
    await addArea(page, "Indoor");
    const zoom = page.getByTestId("zoom-level");
    const percent = async () => parseInt((await zoom.textContent()) ?? "", 10);
    /** Presses a key as a keyboard layout reports it. */
    const press = (key: string, code: string, shiftKey = false) =>
      page.evaluate(
        (event) => {
          document.dispatchEvent(
            new KeyboardEvent("keydown", { ...event, bubbles: true }),
          );
          document.dispatchEvent(
            new KeyboardEvent("keyup", { ...event, bubbles: true }),
          );
        },
        { key, code, shiftKey },
      );

    for (const [key, code, shiftKey, grows] of [
      // The plus key of an Italian or a German keyboard, without Shift.
      ["+", "BracketRight", false, true],
      // The plus sign of a US keyboard, with Shift.
      ["+", "Equal", true, true],
      // The same key of a US keyboard without Shift.
      ["=", "Equal", false, true],
      // The plus key of the number block.
      ["+", "NumpadAdd", false, true],
      ["-", "Minus", false, false],
      // The minus key of an Italian keyboard, next to the right Shift.
      ["-", "Slash", false, false],
    ] as const) {
      const before = await percent();
      await press(key, code, shiftKey);
      await expect
        .poll(async () => Math.sign((await percent()) - before), {
          message: `${shiftKey ? "Shift and " : ""}${key} on ${code}`,
        })
        .toBe(grows ? 1 : -1);
      // A step back, so the zoom never reaches its limit.
      await page
        .getByRole("button", { name: grows ? "Zoom out" : "Zoom in" })
        .click();
      await expect.poll(percent).toBe(before);
    }
  });

  test("the wheel zooms at the pointer", async ({ page }) => {
    await addArea(page, "Indoor");
    const canvas = page.getByTestId("venue-canvas");
    const box = await canvas.boundingBox();
    const pointer = { x: (box?.x ?? 0) + 300, y: (box?.y ?? 0) + 200 };
    const before = Number(await canvas.getAttribute("data-scale"));

    await page.mouse.move(pointer.x, pointer.y);
    await page.mouse.wheel(0, -300);

    await expect
      .poll(async () => Number(await canvas.getAttribute("data-scale")))
      .toBeGreaterThan(before);
  });

  test("the zoom and the position are restored after a reload", async ({
    page,
  }) => {
    await addArea(page, "Indoor");
    await page.getByRole("button", { name: "Zoom in" }).click();
    await page.getByRole("button", { name: "Zoom in" }).click();
    const canvas = page.getByTestId("venue-canvas");
    const scale = await canvas.getAttribute("data-scale");
    const offsetX = await canvas.getAttribute("data-offset-x");
    await expectSaved(page);

    await page.reload();

    await expect(canvas).toHaveAttribute("data-scale", scale ?? "");
    await expect(canvas).toHaveAttribute("data-offset-x", offsetX ?? "");
  });
});

test.describe("guidance", () => {
  test("the list of shortcuts opens from the toolbar and with the question mark key", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "Keyboard shortcuts" }).click();
    const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    await expect(dialog.getByTestId("shortcuts-list")).toContainText(
      "Duplicate the selection",
    );
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    await page.locator("body").press("?");

    await expect(dialog).toBeVisible();
  });

  test("the Help page lists the shortcuts and answers the venue questions", async ({
    page,
  }) => {
    await page.getByRole("link", { name: "Help" }).click();

    await expect(
      page.getByRole("heading", { level: 2, name: "Keyboard shortcuts" }),
    ).toBeVisible();
    await expect(page.getByTestId("shortcuts-list")).toContainText(
      "Rotate the selection by 15 degrees",
    );
    await page
      .getByRole("button", { name: "How do I draw an L-shaped room?" })
      .click();
    await expect(page.getByText("Add two areas and place them")).toBeVisible();
  });
});

test.describe("a whole venue", () => {
  test("three areas and 20 tables are drawn to scale and restored after a reload", async ({
    page,
  }) => {
    await addArea(page, "Indoor");
    await setField(page, "Width", "20");
    await setField(page, "Depth", "12");
    await addArea(page, "Outdoor");
    await addArea(page, "Covered");
    await page.getByRole("button", { name: "Fit to view" }).click();
    for (let index = 0; index < 20; index += 1) {
      await addTable(page, /^Round, 150 cm, 8 seats$/);
    }
    await addFixture(page, "Dance floor");
    const before = await venue(page);
    expect(before.areas).toHaveLength(3);
    expect(before.tables).toHaveLength(20);
    await expect(status(page)).toContainText("160 seats for 0 guests");

    await page.reload();

    await expect(status(page)).toContainText("20 tables");
    await expect(items(page).getByRole("button")).toHaveCount(24);
    const after = await venue(page);
    expect(after.areas).toEqual(before.areas);
    expect(after.tables).toEqual(before.tables);
    expect(after.fixtures).toEqual(before.fixtures);
  });
});

test.describe("things that used to go wrong", () => {
  test.beforeEach(async ({ page }) => {
    await addArea(page, "Indoor");
    await addTable(page, /^Round, 150 cm, 8 seats$/);
  });

  test("a shortcut does nothing while a menu or a dialog is open", async ({
    page,
  }) => {
    await items(page).getByRole("button", { name: "Select Table 1" }).click();
    const before = (await venue(page)).tables[0];

    // A letter typed in an open menu looks for a menu item.
    await page.getByRole("button", { name: "Add table" }).click();
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("r");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toBeHidden();

    // The keys belong to an open dialog, not to the tables behind it.
    await page.getByRole("button", { name: "Keyboard shortcuts" }).click();
    const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    await expect(dialog).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("r");
    await page.keyboard.press("Delete");
    await page.keyboard.press("ControlOrMeta+z");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    expect((await venue(page)).tables).toEqual([before]);
  });

  test("a label typed in the panel is kept when the user clicks on the layout", async ({
    page,
  }) => {
    await items(page).getByRole("button", { name: "Select Table 1" }).click();
    await panel(page).getByLabel("Label").fill("Family");
    const canvas = await page.getByTestId("venue-canvas").boundingBox();

    // An empty corner of the layout, far from the table.
    await page.mouse.click((canvas?.x ?? 0) + 8, (canvas?.y ?? 0) + 8);

    expect((await venue(page)).tables[0]?.label).toBe("Family");
  });

  test("an item that Undo removed is no longer shown as selected", async ({
    page,
  }) => {
    await items(page).getByRole("button", { name: "Select Table 1" }).click();
    await expect(panel(page).getByLabel("Label")).toHaveValue("Table 1");

    await page.getByRole("button", { name: /^Undo/ }).click();

    expect((await venue(page)).tables).toEqual([]);
    await expect(panel(page)).toContainText(
      "Select an item on the layout or in the list to change it.",
    );
    await expect(
      panel(page).getByRole("button", { name: "Duplicate" }),
    ).toBeHidden();
  });

  test("copying a whole group puts the copies clear of the originals", async ({
    page,
  }) => {
    await addTable(page, /^Round, 150 cm, 8 seats$/);
    await addTable(page, /^Round, 150 cm, 8 seats$/);
    await page.locator("body").press("ControlOrMeta+a");
    await expect(panel(page)).toContainText("3 items selected");

    await page.locator("body").press("ControlOrMeta+d");

    expect((await venue(page)).tables).toHaveLength(6);
    await expect(status(page)).not.toContainText("overlap");
  });

  test("the status line counts one guest as one guest", async ({ page }) => {
    await page.getByRole("link", { name: "1. Guests" }).click();
    await page.getByLabel("First name", { exact: true }).fill("Ada");
    await page.getByLabel("Last name", { exact: true }).fill("Sample");
    await page.getByRole("button", { name: "Add guest" }).click();
    await openVenue(page);

    await expect(status(page)).toContainText("8 seats for 1 guest");
    await expect(status(page)).not.toContainText("1 guests");
  });
});

test.describe("in US units", () => {
  test.use({ locale: "en-US" });

  test("presets and fields use inches and feet, and storage stays in centimeters", async ({
    page,
  }) => {
    await addArea(page, "Indoor");
    await expect(panel(page).getByLabel("Width, feet")).toHaveValue("30");

    await panel(page).getByLabel("Width, feet").fill("40");
    await panel(page).getByLabel("Width, feet").press("Enter");
    await panel(page).getByLabel("Width, inches").fill("6");
    await panel(page).getByLabel("Width, inches").press("Enter");
    await addTable(page, /^Round, 60 in, 8 seats$/);

    const stored = await venue(page);
    expect(stored.units).toBe("us");
    expect(stored.areas[0]?.width).toBeCloseTo((40 * 12 + 6) * 2.54, 5);
    expect(stored.tables[0]?.diameter).toBeCloseTo(152.4, 5);
    await expect(panel(page).getByLabel("Diameter")).toHaveValue("60");
  });

  test("switching the project to metric shows the same venue in centimeters", async ({
    page,
  }) => {
    await addTable(page, /^Round, 60 in, 8 seats$/);
    const before = await venue(page);

    await page.getByRole("button", { name: /^Project settings/ }).click();
    const settings = page.getByRole("dialog", { name: "Project settings" });
    await settings.getByLabel("Units").click();
    await page.getByRole("option", { name: "Metric (cm, m)" }).click();
    await settings.getByRole("button", { name: "Save" }).click();
    await items(page).getByRole("button", { name: "Select Table 1" }).click();

    await expect(panel(page).getByLabel("Diameter")).toHaveValue("152.4");
    const after = await venue(page);
    expect(after.units).toBe("metric");
    expect(after.tables).toEqual(before.tables);
  });

  test("a position left of the origin shows its sign once and takes a new value", async ({
    page,
  }) => {
    await addTable(page, /^Round, 60 in, 8 seats$/);
    const feet = panel(page).getByLabel("Position from the left, feet");
    const inches = panel(page).getByLabel("Position from the left, inches");

    await feet.fill("-3");
    await feet.press("Enter");
    await inches.fill("6");
    await inches.press("Enter");

    // Three and a half feet to the left: 42 inches.
    expect((await venue(page)).tables[0]?.x).toBeCloseTo(-42 * 2.54, 5);
    await expect(feet).toHaveValue("-3");
    await expect(inches).toHaveValue("6");
  });
});

test("a read-only tab shows the venue and cannot change it", async ({
  page,
  context,
}) => {
  await addTable(page, /^Round, 150 cm, 8 seats$/);
  await expectSaved(page);

  const secondTab = await context.newPage();
  await secondTab.goto(page.url());

  await expect(secondTab.getByTestId("read-only-notice")).toBeVisible();
  await expect(secondTab.getByTestId("venue-status")).toContainText("1 table");
  for (const name of ["Add area", "Add table", "Add fixture"]) {
    await expect(secondTab.getByRole("button", { name })).toBeDisabled();
  }
  await secondTab
    .getByTestId("items-list")
    .getByRole("button", { name: "Select Table 1" })
    .click();
  await expect(
    secondTab.getByTestId("properties-panel").getByLabel("Label"),
  ).toBeDisabled();
  await secondTab.locator("body").press("Delete");
  await expect(secondTab.getByTestId("venue-status")).toContainText("1 table");
});

test.describe("in Italian", () => {
  test.use({ locale: "it-IT" });

  test("the venue editor works in Italian with decimal commas", async ({
    page,
    context,
  }) => {
    await context.addInitScript(() => {
      localStorage.setItem("seat-planner:language", "it");
    });
    await page.reload();

    await page.getByRole("button", { name: "Aggiungi area" }).click();
    await page.getByRole("menuitem", { name: /^Interno/ }).click();
    const pannello = page.getByTestId("properties-panel");
    await pannello.getByLabel("Larghezza", { exact: true }).fill("12,5");
    await pannello.getByLabel("Larghezza", { exact: true }).press("Enter");
    await page.getByRole("button", { name: "Aggiungi tavolo" }).click();
    await page
      .getByRole("menuitem", { name: /^Rotondo, 150 cm, 8 posti$/ })
      .click();

    await expect(page.getByTestId("venue-status")).toContainText("1 tavolo");
    await expect(page.getByTestId("items-list")).toContainText("Tavolo 1");
    await expect(page.getByTestId("items-list")).toContainText("Sala");
    await expect(page.getByTestId("save-state")).toHaveText("Salvato");
    const project = await readStoredProject(page, projectIdFromAddress(page));
    expect((project?.areas as StoredArea[])[0]?.width).toBe(1250);
  });
});
