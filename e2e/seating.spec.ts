/**
 * Step 3: seating guests at tables and on seats.
 *
 * Every way to seat a guest is tested twice over: through the lists on the
 * guest, which need no pointer, and by dragging onto the layout. The layout
 * is a canvas, so the place of a table or a seat on screen is computed from
 * the stored project and the view that the canvas publishes.
 */
import { expect, type Page, test } from "@playwright/test";

import {
  asReturningUser,
  choose,
  createProject,
  expectSaved,
  openProjectList,
  projectIdFromAddress,
  readStoredProject,
} from "./support/app.ts";

interface StoredGuest {
  id: string;
  firstName: string;
  lastName: string;
}
interface StoredTable {
  id: string;
  label: string;
  x: number;
  y: number;
  rotation: number;
  capacity: number;
  diameter: number;
}
interface StoredAssignment {
  guestId: string;
  tableId: string;
  seatIndex?: number;
}
interface Point {
  x: number;
  y: number;
}

/** How far the center of a chair is from the edge of its table. */
const SEAT_OFFSET_CM = 32;

async function stored(page: Page) {
  await expectSaved(page);
  const project = await readStoredProject(page, projectIdFromAddress(page));
  return {
    guests: (project?.guests ?? []) as StoredGuest[],
    tables: (project?.tables ?? []) as StoredTable[],
    assignments: (project?.assignments ?? []) as StoredAssignment[],
  };
}

/** The stored seating in words: "Ada Sample" sits at "Table 1", seat 3. */
async function seating(page: Page): Promise<Record<string, string>> {
  const { guests, tables, assignments } = await stored(page);
  const result: Record<string, string> = {};
  for (const assignment of assignments) {
    const guest = guests.find((g) => g.id === assignment.guestId);
    const table = tables.find((t) => t.id === assignment.tableId);
    const seat =
      assignment.seatIndex === undefined
        ? "no seat"
        : `seat ${assignment.seatIndex + 1}`;
    result[`${guest?.firstName} ${guest?.lastName}`] =
      `${table?.label}, ${seat}`;
  }
  return result;
}

async function table(page: Page, label: string): Promise<StoredTable> {
  const found = (await stored(page)).tables.find((t) => t.label === label);
  if (!found) {
    throw new Error(`There is no table called ${label}.`);
  }
  return found;
}

/** The center of a chair of a round table that is not rotated. */
function seatOf(roundTable: StoredTable, number: number): Point {
  const radius = roundTable.diameter / 2 + SEAT_OFFSET_CM;
  const angle =
    ((-90 + ((number - 1) * 360) / roundTable.capacity) * Math.PI) / 180;
  return {
    x: roundTable.x + radius * Math.cos(angle),
    y: roundTable.y + radius * Math.sin(angle),
  };
}

/** Where a venue position is on screen, from the view the canvas publishes. */
async function onScreen(page: Page, point: Point): Promise<Point> {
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

/** Presses at one point of the screen, moves to another and releases. */
async function drag(page: Page, from: Point, to: Point): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, {
    steps: 2,
  });
  await page.mouse.move(to.x, to.y, { steps: 2 });
  await page.mouse.up();
}

/** The middle of the handle that drags a guest out of the list. */
async function handleOf(page: Page, name: string): Promise<Point> {
  const box = await page
    .getByRole("button", { name: `Drag ${name} to a table or a seat` })
    .boundingBox();
  if (!box) {
    throw new Error(`${name} is not in the guest list.`);
  }
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function dragGuestTo(page: Page, name: string, venuePoint: Point) {
  await drag(
    page,
    await handleOf(page, name),
    await onScreen(page, venuePoint),
  );
}

const guestPanel = (page: Page) => page.getByTestId("guest-panel");
const tablePanel = (page: Page) => page.getByTestId("table-panel");
const status = (page: Page) => page.getByTestId("seating-status");
const tableOf = (page: Page, name: string) =>
  page.getByLabel(`Table of ${name}`, { exact: true });
const seatOfGuest = (page: Page, name: string) =>
  page.getByLabel(`Seat of ${name}`, { exact: true });

async function pasteGuests(page: Page, names: string[]): Promise<void> {
  await page.getByRole("link", { name: "1. Guests" }).click();
  await page.getByRole("button", { name: "Import guests" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("tab", { name: "Paste names" }).click();
  await dialog.getByRole("textbox", { name: "Names" }).fill(names.join("\n"));
  await dialog.getByRole("button", { name: "Preview" }).click();
  await dialog.getByRole("button", { name: /^Import \d+ guests?$/ }).click();
  await expect(dialog).toBeHidden();
}

async function addTables(page: Page, preset: RegExp, count: number) {
  await page.getByRole("link", { name: "2. Venue" }).click();
  await expect(
    page.getByTestId("venue-canvas").locator("canvas").first(),
  ).toBeVisible();
  for (let index = 0; index < count; index += 1) {
    await page.getByRole("button", { name: "Add table" }).click();
    await page.getByRole("menuitem", { name: preset }).click();
  }
}

async function openSeating(page: Page): Promise<void> {
  await page.getByRole("link", { name: "3. Seating" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Seating" }),
  ).toBeVisible();
}

/** Opens Seating with the whole venue in view, ready for dragging. */
async function openSeatingLayout(page: Page): Promise<void> {
  await openSeating(page);
  await expect(
    page.getByTestId("venue-canvas").locator("canvas").first(),
  ).toBeVisible();
  await page.getByRole("button", { name: "Fit to view" }).click();
}

const FOUR_GUESTS = ["Ada Sample", "Bruno Example", "Carla Test", "Dario Demo"];
const ROUND_8 = /^Round, 150 cm, 8 seats$/;
const ROUND_10 = /^Round, 180 cm, 10 seats$/;

/** Projects created by the tests are metric, so sizes are round numbers. */
test.use({ locale: "en-GB" });

test.beforeEach(async ({ context, page }) => {
  await asReturningUser(context);
  await openProjectList(page);
  await createProject(page, "Garden party");
});

test.describe("before there is anything to seat", () => {
  test("without guests, it sends the user to the Guests step", async ({
    page,
  }) => {
    await openSeating(page);

    await expect(page.getByText("There are no guests yet")).toBeVisible();
    await page.getByRole("link", { name: "Go to Guests" }).click();

    await expect(
      page.getByRole("heading", { level: 1, name: "Guests" }),
    ).toBeVisible();
  });

  test("without tables, it sends the user to the Venue step", async ({
    page,
  }) => {
    await pasteGuests(page, FOUR_GUESTS);
    await openSeating(page);

    await expect(page.getByText("There are no tables yet")).toBeVisible();
    await page.getByRole("link", { name: "Go to Venue" }).click();

    await expect(
      page.getByRole("heading", { level: 1, name: "Venue" }),
    ).toBeVisible();
  });
});

test.describe("with four guests and two tables", () => {
  test.beforeEach(async ({ page }) => {
    await pasteGuests(page, FOUR_GUESTS);
    await addTables(page, ROUND_8, 2);
    await openSeatingLayout(page);
  });

  test("starts with everyone unseated and explains the two ways", async ({
    page,
  }) => {
    await expect(page.getByTestId("tip-seating-two-ways")).toContainText(
      "Two ways to seat a guest",
    );
    await expect(page.getByTestId("seating-guest")).toHaveCount(4);
    await expect(status(page)).toContainText("4 guests");
    await expect(status(page)).toContainText("0 seated");
    await expect(status(page)).toContainText("4 unseated");
    await expect(status(page)).toContainText("16 free seats");
    await expect(tableOf(page, "Ada Sample")).toHaveValue("");
    await expect(seatOfGuest(page, "Ada Sample")).toBeDisabled();
  });

  test.describe("from the lists", () => {
    test("a guest gets a table, then a seat", async ({ page }) => {
      const first = await table(page, "Table 1");

      await choose(tableOf(page, "Ada Sample"), first.id);
      expect(await seating(page)).toEqual({ "Ada Sample": "Table 1, no seat" });
      await expect(status(page)).toContainText(
        "1 guest at a table without a seat",
      );

      await choose(seatOfGuest(page, "Ada Sample"), "2");

      expect(await seating(page)).toEqual({ "Ada Sample": "Table 1, seat 3" });
      await expect(status(page)).toContainText("1 seated");
      await expect(status(page)).toContainText("3 unseated");
      await expect(status(page)).toContainText("15 free seats");
      await expect(status(page)).not.toContainText("without a seat");
    });

    test("a taken seat is not offered to another guest", async ({ page }) => {
      const first = await table(page, "Table 1");
      await choose(tableOf(page, "Ada Sample"), first.id);
      await choose(seatOfGuest(page, "Ada Sample"), "0");
      await choose(tableOf(page, "Bruno Example"), first.id);

      const offered = await seatOfGuest(page, "Bruno Example")
        .locator("option")
        .allTextContents();

      expect(offered).not.toContain("Seat 1");
      expect(offered).toContain("Seat 2");
      expect(offered).toHaveLength(8);
    });

    test("a guest moves to another table and loses the old seat", async ({
      page,
    }) => {
      const first = await table(page, "Table 1");
      const second = await table(page, "Table 2");
      await choose(tableOf(page, "Ada Sample"), first.id);
      await choose(seatOfGuest(page, "Ada Sample"), "4");

      await choose(tableOf(page, "Ada Sample"), second.id);

      expect(await seating(page)).toEqual({ "Ada Sample": "Table 2, no seat" });
    });

    test("the seat is given up while the table is kept", async ({ page }) => {
      const first = await table(page, "Table 1");
      await choose(tableOf(page, "Ada Sample"), first.id);
      await choose(seatOfGuest(page, "Ada Sample"), "4");

      await choose(seatOfGuest(page, "Ada Sample"), "");

      expect(await seating(page)).toEqual({ "Ada Sample": "Table 1, no seat" });
    });

    test("choosing Unseated takes the place away", async ({ page }) => {
      const first = await table(page, "Table 1");
      await choose(tableOf(page, "Ada Sample"), first.id);
      await expect(status(page)).toContainText("1 seated");

      await choose(tableOf(page, "Ada Sample"), "");

      expect(await seating(page)).toEqual({});
      await expect(status(page)).toContainText("0 seated");
    });

    test("a list holds only its choice until the user reaches for it", async ({
      page,
    }) => {
      const first = await table(page, "Table 1");
      await choose(tableOf(page, "Ada Sample"), first.id);
      await choose(seatOfGuest(page, "Ada Sample"), "4");

      // Another row takes the focus, and Ada's lists shrink to her choices.
      await tableOf(page, "Bruno Example").focus();
      await expect(tableOf(page, "Ada Sample").locator("option")).toHaveText([
        "Unseated",
        "Table 1",
      ]);
      await expect(
        seatOfGuest(page, "Ada Sample").locator("option"),
      ).toHaveText(["No seat", "Seat 5"]);
      await expect(tableOf(page, "Ada Sample")).toHaveValue(first.id);
      await expect(seatOfGuest(page, "Ada Sample")).toHaveValue("4");

      // A click fills them again.
      await tableOf(page, "Ada Sample").click();
      await expect(tableOf(page, "Ada Sample").locator("option")).toHaveCount(
        3,
      );
    });

    test("each table says how many places are free", async ({ page }) => {
      const first = await table(page, "Table 1");
      await choose(tableOf(page, "Ada Sample"), first.id);

      await tableOf(page, "Bruno Example").focus();
      await expect(tableOf(page, "Bruno Example").locator("option")).toHaveText(
        ["Unseated", "Table 1 (7 free)", "Table 2 (8 free)"],
      );
    });
  });

  test.describe("by dragging", () => {
    test("onto a seat", async ({ page }) => {
      const first = await table(page, "Table 1");

      await dragGuestTo(page, "Ada Sample", seatOf(first, 3));

      expect(await seating(page)).toEqual({ "Ada Sample": "Table 1, seat 3" });
      await expect(tableOf(page, "Ada Sample")).toHaveValue(first.id);
      await expect(seatOfGuest(page, "Ada Sample")).toHaveValue("2");
    });

    test("onto a table, which gives no seat yet", async ({ page }) => {
      const second = await table(page, "Table 2");

      await dragGuestTo(page, "Bruno Example", second);

      expect(await seating(page)).toEqual({
        "Bruno Example": "Table 2, no seat",
      });
    });

    test("onto a taken seat swaps the two guests", async ({ page }) => {
      const first = await table(page, "Table 1");
      const second = await table(page, "Table 2");
      await dragGuestTo(page, "Ada Sample", seatOf(first, 1));
      await dragGuestTo(page, "Bruno Example", seatOf(second, 5));

      await dragGuestTo(page, "Ada Sample", seatOf(second, 5));

      expect(await seating(page)).toEqual({
        "Ada Sample": "Table 2, seat 5",
        "Bruno Example": "Table 1, seat 1",
      });
    });

    test("an unseated guest dropped on a taken seat takes it", async ({
      page,
    }) => {
      const first = await table(page, "Table 1");
      await dragGuestTo(page, "Ada Sample", seatOf(first, 1));

      await dragGuestTo(page, "Carla Test", seatOf(first, 1));

      expect(await seating(page)).toEqual({ "Carla Test": "Table 1, seat 1" });
    });

    test("from one seat of the layout to another", async ({ page }) => {
      const first = await table(page, "Table 1");
      const second = await table(page, "Table 2");
      await dragGuestTo(page, "Ada Sample", seatOf(first, 1));

      await drag(
        page,
        await onScreen(page, seatOf(first, 1)),
        await onScreen(page, seatOf(second, 7)),
      );

      expect(await seating(page)).toEqual({ "Ada Sample": "Table 2, seat 7" });
    });

    test("back onto the guest list unseats", async ({ page }) => {
      const first = await table(page, "Table 1");
      await dragGuestTo(page, "Ada Sample", seatOf(first, 1));
      await expect(status(page)).toContainText("1 seated");
      const list = await guestPanel(page).boundingBox();

      await drag(page, await onScreen(page, seatOf(first, 1)), {
        x: (list?.x ?? 0) + 100,
        y: (list?.y ?? 0) + (list?.height ?? 0) - 40,
      });

      expect(await seating(page)).toEqual({});
      await expect(status(page)).toContainText("0 seated");
    });

    test("onto the floor changes nothing", async ({ page }) => {
      const first = await table(page, "Table 1");

      await dragGuestTo(page, "Ada Sample", { x: first.x, y: first.y - 300 });

      expect(await seating(page)).toEqual({});
    });

    test("the name follows the pointer and Escape cancels", async ({
      page,
    }) => {
      const first = await table(page, "Table 1");
      const from = await handleOf(page, "Ada Sample");
      const to = await onScreen(page, seatOf(first, 2));

      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 3 });
      await expect(page.getByTestId("drag-ghost")).toHaveText("Ada Sample");

      await page.keyboard.press("Escape");
      await expect(page.getByTestId("drag-ghost")).toBeHidden();
      await page.mouse.up();

      expect(await seating(page)).toEqual({});
    });

    test("Escape during a drag keeps the selected table", async ({ page }) => {
      const first = await table(page, "Table 1");
      await tablePanel(page).getByLabel("Table shown").selectOption(first.id);
      const from = await handleOf(page, "Ada Sample");
      const to = await onScreen(page, seatOf(first, 2));

      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 3 });
      await page.keyboard.press("Escape");
      await page.mouse.up();

      await expect(page.getByTestId("drag-ghost")).toBeHidden();
      await expect(tablePanel(page).getByLabel("Table shown")).toHaveValue(
        first.id,
      );
    });

    test("another mouse button on a seat does not start a drag", async ({
      page,
    }) => {
      const first = await table(page, "Table 1");
      const second = await table(page, "Table 2");
      await dragGuestTo(page, "Ada Sample", seatOf(first, 1));
      const seat = await onScreen(page, seatOf(first, 1));
      const elsewhere = await onScreen(page, seatOf(second, 3));

      // The right button is held and the pointer moves: this would be a
      // drag with the main button.
      await page.mouse.move(seat.x, seat.y);
      await page.mouse.down({ button: "right" });
      await page.mouse.move(elsewhere.x, elsewhere.y, { steps: 4 });
      await expect(page.getByTestId("drag-ghost")).toBeHidden();
      await page.mouse.up({ button: "right" });
      await page.keyboard.press("Escape");

      expect(await seating(page)).toEqual({ "Ada Sample": "Table 1, seat 1" });
    });

    test("a drag whose release was missed ends when the pointer moves freely", async ({
      page,
    }) => {
      const first = await table(page, "Table 1");
      const from = await handleOf(page, "Ada Sample");
      const to = await onScreen(page, seatOf(first, 2));
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 3 });
      await expect(page.getByTestId("drag-ghost")).toBeVisible();

      // The release happens where the page cannot see it.
      await page.evaluate(() => {
        window.dispatchEvent(
          new PointerEvent("pointermove", {
            buttons: 0,
            clientX: 5,
            clientY: 5,
          }),
        );
      });

      await expect(page.getByTestId("drag-ghost")).toBeHidden();
      await page.mouse.up();
      expect(await seating(page)).toEqual({});
    });

    test("a click on the handle without moving changes nothing", async ({
      page,
    }) => {
      const from = await handleOf(page, "Ada Sample");

      await page.mouse.click(from.x, from.y);

      expect(await seating(page)).toEqual({});
      await expect(page.getByTestId("seating-guest").first()).toHaveAttribute(
        "data-selected",
        "true",
      );
    });
  });

  test.describe("the table panel", () => {
    test("a click on a table of the layout shows who sits there", async ({
      page,
    }) => {
      const first = await table(page, "Table 1");
      await dragGuestTo(page, "Ada Sample", seatOf(first, 2));
      await page.keyboard.press("Escape");
      const point = await onScreen(page, first);

      await page.mouse.click(point.x, point.y);

      await expect(tablePanel(page)).toContainText("Table 1");
      await expect(tablePanel(page)).toContainText("Places taken: 1 of 8");
      await expect(
        tablePanel(page).getByTestId("table-seats").getByRole("listitem"),
      ).toHaveCount(8);
      await expect(
        tablePanel(page)
          .getByTestId("table-seats")
          .getByRole("listitem")
          .nth(1),
      ).toContainText("Ada Sample");
    });

    test("the table is also chosen from a list, without the pointer", async ({
      page,
    }) => {
      const second = await table(page, "Table 2");
      await expect(tablePanel(page)).toContainText(
        "Select a table on the layout",
      );

      await tablePanel(page).getByLabel("Table shown").selectOption(second.id);

      await expect(tablePanel(page)).toContainText("Places taken: 0 of 8");
      await expect(tablePanel(page)).toContainText("Nobody sits here yet.");
    });

    test("selecting a guest shows their table", async ({ page }) => {
      const second = await table(page, "Table 2");
      await choose(tableOf(page, "Dario Demo"), second.id);
      await tablePanel(page).getByLabel("Table shown").selectOption("");

      await page
        .getByRole("button", { name: "Show Dario Demo on the layout" })
        .click();

      await expect(tablePanel(page).getByLabel("Table shown")).toHaveValue(
        second.id,
      );
      await expect(tablePanel(page)).toContainText("Dario Demo");
    });

    test("fills the seats of the table in the order the guests joined", async ({
      page,
    }) => {
      const first = await table(page, "Table 1");
      await choose(tableOf(page, "Ada Sample"), first.id);
      await choose(seatOfGuest(page, "Ada Sample"), "0");
      await choose(tableOf(page, "Carla Test"), first.id);
      await choose(tableOf(page, "Bruno Example"), first.id);
      await expect(tablePanel(page)).toContainText(
        "At the table, without a seat",
      );

      await tablePanel(page)
        .getByRole("button", { name: "Fill seats in order" })
        .click();

      expect(await seating(page)).toEqual({
        "Ada Sample": "Table 1, seat 1",
        "Carla Test": "Table 1, seat 2",
        "Bruno Example": "Table 1, seat 3",
      });
      await expect(page.getByText("2 guests got a seat.")).toBeVisible();
      await expect(
        tablePanel(page).getByRole("button", { name: "Fill seats in order" }),
      ).toBeHidden();
    });

    test("unseats a guest with the button next to the name", async ({
      page,
    }) => {
      const first = await table(page, "Table 1");
      await choose(tableOf(page, "Ada Sample"), first.id);

      await tablePanel(page)
        .getByRole("button", { name: "Unseat Ada Sample" })
        .click();

      expect(await seating(page)).toEqual({});
    });
  });

  test.describe("finding guests", () => {
    test.beforeEach(async ({ page }) => {
      const first = await table(page, "Table 1");
      await choose(tableOf(page, "Ada Sample"), first.id);
    });

    test("the filters show the unseated or the seated guests, with counts", async ({
      page,
    }) => {
      await expect(
        page.getByRole("button", { name: "All (4)" }),
      ).toHaveAttribute("aria-pressed", "true");

      await page.getByRole("button", { name: "Unseated (3)" }).click();
      await expect(page.getByTestId("seating-guest")).toHaveCount(3);
      await expect(guestPanel(page)).not.toContainText("Ada Sample");

      await page.getByRole("button", { name: "Seated (1)" }).click();
      await expect(page.getByTestId("seating-guest")).toHaveCount(1);
      await expect(guestPanel(page)).toContainText("Ada Sample");
    });

    test("the search ignores case and accents", async ({ page }) => {
      await page.getByLabel("Search guests").fill("BRÚNO");

      await expect(page.getByTestId("seating-guest")).toHaveCount(1);
      await expect(guestPanel(page)).toContainText("Bruno Example");

      await page.getByLabel("Search guests").fill("nobody");
      await expect(guestPanel(page)).toContainText("No guest matches.");
    });
  });

  test("a full table refuses another guest and says why", async ({ page }) => {
    await page.getByRole("link", { name: "2. Venue" }).click();
    await page
      .getByTestId("items-list")
      .getByRole("button", { name: "Select Table 1" })
      .click();
    const seats = page.getByTestId("properties-panel").getByLabel("Seats");
    await seats.fill("2");
    await seats.press("Enter");
    await openSeatingLayout(page);
    const first = await table(page, "Table 1");
    await choose(tableOf(page, "Ada Sample"), first.id);
    await choose(tableOf(page, "Bruno Example"), first.id);

    // The list does not offer the table any more.
    await tableOf(page, "Carla Test").focus();
    await expect(
      tableOf(page, "Carla Test").locator("option").nth(1),
    ).toHaveText("Table 1 (full)");
    await expect(
      tableOf(page, "Carla Test").locator("option").nth(1),
    ).toBeDisabled();

    // Dragging onto it is refused, with the reason.
    await dragGuestTo(page, "Carla Test", first);

    await expect(status(page).getByRole("alert")).toHaveText(
      "Table 1 is full. Remove a guest or add a seat.",
    );
    expect(await seating(page)).toEqual({
      "Ada Sample": "Table 1, no seat",
      "Bruno Example": "Table 1, no seat",
    });

    // The message goes away once the table has room again.
    await tablePanel(page).getByLabel("Table shown").selectOption(first.id);
    await tablePanel(page)
      .getByRole("button", { name: "Unseat Ada Sample" })
      .click();
    await expect(status(page).getByRole("alert")).toBeHidden();
  });

  test("the remaining guests are seated in one step, and Undo takes them back", async ({
    page,
  }) => {
    const first = await table(page, "Table 1");
    await choose(tableOf(page, "Carla Test"), first.id);
    await choose(seatOfGuest(page, "Carla Test"), "1");
    const seatTheRest = page.getByRole("button", {
      name: "Seat the remaining guests",
    });

    await seatTheRest.click();

    // Carla keeps her seat, and the others take the free ones in order.
    expect(await seating(page)).toEqual({
      "Carla Test": "Table 1, seat 2",
      "Ada Sample": "Table 1, seat 1",
      "Bruno Example": "Table 1, seat 3",
      "Dario Demo": "Table 1, seat 4",
    });
    await expect(page.getByText("3 guests got a seat.")).toBeVisible();
    await expect(status(page)).toContainText("Everyone is seated");
    await expect(seatTheRest).toBeHidden();

    await page.getByRole("button", { name: /^Undo/ }).click();
    expect(await seating(page)).toEqual({ "Carla Test": "Table 1, seat 2" });
    await expect(seatTheRest).toBeVisible();
  });

  test("the remaining guests stop where the seats run out", async ({
    page,
  }) => {
    await page.getByRole("link", { name: "2. Venue" }).click();
    for (const [name, seats] of [
      ["Table 1", "1"],
      ["Table 2", "2"],
    ] as const) {
      await page
        .getByTestId("items-list")
        .getByRole("button", { name: `Select ${name}` })
        .click();
      const field = page.getByTestId("properties-panel").getByLabel("Seats");
      await field.fill(seats);
      await field.press("Enter");
    }
    await openSeatingLayout(page);

    await page
      .getByRole("button", { name: "Seat the remaining guests" })
      .click();

    expect(await seating(page)).toEqual({
      "Ada Sample": "Table 1, seat 1",
      "Bruno Example": "Table 2, seat 1",
      "Carla Test": "Table 2, seat 2",
    });
    await expect(status(page)).toContainText("1 unseated");
    // No seat is left, so the offer is gone.
    await expect(
      page.getByRole("button", { name: "Seat the remaining guests" }),
    ).toBeHidden();
  });

  test("a table is cleared in one step, and Undo brings its guests back", async ({
    page,
  }) => {
    const first = await table(page, "Table 1");
    const second = await table(page, "Table 2");
    await choose(tableOf(page, "Ada Sample"), first.id);
    await choose(seatOfGuest(page, "Ada Sample"), "0");
    await choose(tableOf(page, "Bruno Example"), first.id);
    await choose(tableOf(page, "Carla Test"), second.id);
    await tablePanel(page).getByLabel("Table shown").selectOption(first.id);

    await tablePanel(page)
      .getByRole("button", { name: "Clear the table" })
      .click();

    expect(await seating(page)).toEqual({ "Carla Test": "Table 2, no seat" });
    await expect(page.getByText("2 guests left Table 1.")).toBeVisible();
    await expect(
      tablePanel(page).getByRole("button", { name: "Clear the table" }),
    ).toBeHidden();

    await page.getByRole("button", { name: /^Undo/ }).click();
    expect(await seating(page)).toEqual({
      "Ada Sample": "Table 1, seat 1",
      "Bruno Example": "Table 1, no seat",
      "Carla Test": "Table 2, no seat",
    });
  });

  test("undo and redo work on seating", async ({ page }) => {
    const first = await table(page, "Table 1");
    await choose(tableOf(page, "Ada Sample"), first.id);
    await choose(seatOfGuest(page, "Ada Sample"), "3");

    await page.getByRole("button", { name: /^Undo/ }).click();
    expect(await seating(page)).toEqual({ "Ada Sample": "Table 1, no seat" });

    await page.getByRole("button", { name: /^Undo/ }).click();
    expect(await seating(page)).toEqual({});

    await page.getByRole("button", { name: /^Redo/ }).click();
    await page.getByRole("button", { name: /^Redo/ }).click();
    expect(await seating(page)).toEqual({ "Ada Sample": "Table 1, seat 4" });
  });

  test("the seating is still there after a reload", async ({ page }) => {
    const first = await table(page, "Table 1");
    await dragGuestTo(page, "Ada Sample", seatOf(first, 6));
    await choose(tableOf(page, "Dario Demo"), first.id);
    await expectSaved(page);

    await page.reload();

    await expect(tableOf(page, "Ada Sample")).toHaveValue(first.id);
    await expect(seatOfGuest(page, "Ada Sample")).toHaveValue("5");
    await expect(tableOf(page, "Dario Demo")).toHaveValue(first.id);
    await expect(status(page)).toContainText("2 seated");
  });

  test("the layout cannot be moved here", async ({ page }) => {
    const first = await table(page, "Table 1");

    await drag(
      page,
      await onScreen(page, first),
      await onScreen(page, { x: first.x + 200, y: first.y + 100 }),
    );

    const after = await table(page, "Table 1");
    expect({ x: after.x, y: after.y }).toEqual({ x: first.x, y: first.y });
  });

  test("a second tab cannot change the seating", async ({ page, context }) => {
    const secondTab = await context.newPage();
    await secondTab.goto(page.url());

    await expect(secondTab.getByTestId("read-only-notice")).toBeVisible();
    await expect(tableOf(secondTab, "Ada Sample")).toBeDisabled();
    await expect(
      secondTab.getByRole("button", {
        name: "Drag Ada Sample to a table or a seat",
      }),
    ).toBeDisabled();
  });

  test("the guest list shows where each guest sits", async ({ page }) => {
    const first = await table(page, "Table 1");
    await choose(tableOf(page, "Ada Sample"), first.id);
    await choose(seatOfGuest(page, "Ada Sample"), "2");
    await choose(tableOf(page, "Bruno Example"), first.id);
    await expectSaved(page);

    await page.getByRole("link", { name: "1. Guests" }).click();

    await expect(page.getByTestId("guest-place")).toHaveText([
      "Table 1, seat 3",
      "Table 1",
      "No table yet",
      "No table yet",
    ]);
  });

  test("removing a guest from the list frees their seat", async ({ page }) => {
    const first = await table(page, "Table 1");
    await choose(tableOf(page, "Ada Sample"), first.id);
    await choose(seatOfGuest(page, "Ada Sample"), "0");
    await expectSaved(page);

    await page.getByRole("link", { name: "1. Guests" }).click();
    await page.getByRole("button", { name: "Delete Ada Sample" }).click();
    await page
      .getByRole("alertdialog", { name: "Delete 1 guest?" })
      .getByRole("button", { name: "Delete" })
      .click();

    expect(await seating(page)).toEqual({});
  });
});

test.describe("areas", () => {
  test("the status line counts each area apart", async ({ page }) => {
    await pasteGuests(page, FOUR_GUESTS);
    await page.getByRole("link", { name: "2. Venue" }).click();
    await page.getByRole("button", { name: "Add area" }).click();
    await page.getByRole("menuitem", { name: /^Indoor/ }).click();
    await page.getByRole("button", { name: "Add table" }).click();
    await page.getByRole("menuitem", { name: ROUND_8 }).click();
    await openSeating(page);
    const first = await table(page, "Table 1");

    await choose(tableOf(page, "Ada Sample"), first.id);

    await expect(page.getByTestId("area-count")).toHaveText(["Hall: 1 of 8"]);
    await tablePanel(page).getByLabel("Table shown").selectOption(first.id);
    await expect(tablePanel(page)).toContainText("In Hall");
  });
});

test.describe("a wedding with 150 guests and 15 tables", () => {
  const guests = Array.from(
    { length: 150 },
    (_, index) => `Person${String(index + 1).padStart(3, "0")} Sample`,
  );

  test.beforeEach(async ({ page }) => {
    // 150 guests take 300 actions. A slow runner needs more than the usual time.
    test.setTimeout(240_000);
    await pasteGuests(page, guests);
    await addTables(page, ROUND_10, 15);
    await openSeatingLayout(page);
  });

  async function expectEveryoneSeated(page: Page) {
    const { assignments, tables } = await stored(page);
    expect(assignments).toHaveLength(150);
    expect(new Set(assignments.map((a) => a.guestId)).size).toBe(150);
    for (const each of tables) {
      const seats = assignments
        .filter((a) => a.tableId === each.id)
        .map((a) => a.seatIndex)
        .sort((a, b) => (a ?? 0) - (b ?? 0));
      expect(seats).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    }
    await expect(status(page)).toContainText("150 seated");
    await expect(status(page)).toContainText("0 unseated");
    await expect(status(page)).toContainText("0 free seats");
    await expect(status(page)).toContainText("Everyone is seated");
    await expect(
      page.getByRole("button", { name: "Unseated (0)" }),
    ).toBeVisible();
  }

  test("everyone is seated from the lists alone", async ({ page }) => {
    const { tables } = await stored(page);

    for (const [index, name] of guests.entries()) {
      const target = tables[Math.floor(index / 10)];
      await choose(tableOf(page, name), target?.id ?? "");
      await choose(seatOfGuest(page, name), String(index % 10));
    }

    await expectEveryoneSeated(page);
  });

  test("everyone is seated by dragging alone", async ({ page }) => {
    const { tables } = await stored(page);
    // Only the unseated guests are listed, so the next one is always on top.
    await page.getByRole("button", { name: /^Unseated/ }).click();

    for (const [index, name] of guests.entries()) {
      const target = tables[Math.floor(index / 10)];
      if (!target) {
        throw new Error("A table is missing.");
      }
      await dragGuestTo(page, name, seatOf(target, (index % 10) + 1));
      await expect(
        page.getByRole("button", { name: `Unseated (${149 - index})` }),
      ).toBeVisible();
    }

    await expectEveryoneSeated(page);
  });
});

test.describe("the view of the venue", () => {
  /** The left, top, right and bottom of the areas on screen, inside the canvas. */
  async function venueOnCanvas(page: Page) {
    const project = await readStoredProject(page, projectIdFromAddress(page));
    const areas = (project?.areas ?? []) as {
      x: number;
      y: number;
      width: number;
      depth: number;
    }[];
    const canvas = page.getByTestId("venue-canvas");
    await expect(canvas.locator("canvas").first()).toBeVisible();
    const box = await canvas.boundingBox();
    const scale = Number(await canvas.getAttribute("data-scale"));
    const offsetX = Number(await canvas.getAttribute("data-offset-x"));
    const offsetY = Number(await canvas.getAttribute("data-offset-y"));
    return {
      left: offsetX + Math.min(...areas.map((area) => area.x)) * scale,
      top: offsetY + Math.min(...areas.map((area) => area.y)) * scale,
      right:
        offsetX + Math.max(...areas.map((area) => area.x + area.width)) * scale,
      bottom:
        offsetY + Math.max(...areas.map((area) => area.y + area.depth)) * scale,
      width: box?.width ?? 0,
      height: box?.height ?? 0,
    };
  }

  test("a venue that fits in the Venue step is in sight in the Seating step too", async ({
    page,
  }) => {
    // The sample opens on the Venue step, which shows all of the venue.
    await page.getByRole("link", { name: "Help" }).click();
    await page.getByRole("button", { name: "Open a sample project" }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Venue" }),
    ).toBeVisible();
    await expectSaved(page);
    const inVenue = await venueOnCanvas(page);
    expect(inVenue.left).toBeGreaterThanOrEqual(0);
    expect(inVenue.right).toBeLessThanOrEqual(inVenue.width);

    // The canvas of the Seating step is narrower: its panels are wider.
    await page.getByRole("link", { name: "3. Seating" }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Seating" }),
    ).toBeVisible();

    await expect
      .poll(async () => {
        const inSeating = await venueOnCanvas(page);
        return (
          inSeating.width < inVenue.width &&
          inSeating.left >= 0 &&
          inSeating.top >= 0 &&
          inSeating.right <= inSeating.width &&
          inSeating.bottom <= inSeating.height
        );
      })
      .toBe(true);

    // And back: the view of the Venue step is the one it had.
    await page.getByRole("link", { name: "2. Venue" }).click();
    await expect
      .poll(async () => {
        const back = await venueOnCanvas(page);
        return (
          Math.abs(back.left - inVenue.left) < 2 &&
          Math.abs(back.right - inVenue.right) < 2
        );
      })
      .toBe(true);
  });

  test("the zoom a user chose stays after a reload", async ({ page }) => {
    await pasteGuests(page, FOUR_GUESTS);
    await addTables(page, ROUND_8, 2);
    await openSeatingLayout(page);
    await page.getByRole("button", { name: "Zoom in" }).click();
    await page.getByRole("button", { name: "Zoom in" }).click();
    const canvas = page.getByTestId("venue-canvas");
    const before = Number(await canvas.getAttribute("data-scale"));

    await page.reload();

    await expect(canvas.locator("canvas").first()).toBeVisible();
    await expect
      .poll(async () => Number(await canvas.getAttribute("data-scale")))
      .toBeCloseTo(before, 3);
  });
});
