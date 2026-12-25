/**
 * Measures how long the application takes to answer with a large plan: 400
 * guests and 50 tables, half of the guests seated.
 *
 * This is a measuring tool, not a test. It is not part of `just check`,
 * because a time limit would fail on a slow machine for no fault of the
 * code. Run it with `just perf` before and after a change that could slow
 * the application down, and compare the numbers.
 *
 * Two kinds of numbers are printed, in milliseconds:
 *
 * - The time from an action to the next painted frame, for one-off actions
 *   such as choosing a table or typing in a search field.
 * - The longest gap between two frames, for continuous actions such as
 *   dragging and zooming. A smooth screen shows a frame every 17 ms.
 *
 * An interaction should stay under 100 ms. Opening a step takes longer,
 * because the whole screen is built.
 */
import { expect, type Page, test } from "@playwright/test";

import {
  asReturningUser,
  openProjectList,
  projectCard,
} from "./support/app.ts";

function largeProject(guestCount: number, tableCount: number) {
  const guests = Array.from({ length: guestCount }, (_, index) => ({
    id: `guest-${index}`,
    firstName: `Guest${index + 1}`,
    lastName: index % 2 === 0 ? "D'Example" : "Müller-Sample",
  }));
  const tables = Array.from({ length: tableCount }, (_, index) => ({
    id: `table-${index}`,
    label: `Table ${index + 1}`,
    capacity: 8,
    x: 200 + (index % 10) * 300,
    y: 200 + Math.floor(index / 10) * 300,
    rotation: 0,
    shape: "round",
    diameter: 150,
  }));
  return {
    id: "large-project",
    schemaVersion: 1,
    revision: 3,
    name: "Large wedding",
    units: "metric",
    createdAt: "2026-12-24T09:00:00.000Z",
    updatedAt: "2026-12-24T10:00:00.000Z",
    guests,
    areas: [
      {
        id: "hall",
        name: "Hall",
        kind: "indoor",
        x: 0,
        y: 0,
        width: 3200,
        depth: 1800,
      },
    ],
    tables,
    fixtures: [],
    // Half of the guests are seated.
    assignments: guests
      .filter((_, index) => index % 2 === 0)
      .map((guest, index) => ({
        guestId: guest.id,
        tableId: `table-${index % tableCount}`,
        seatIndex: Math.floor(index / tableCount),
      })),
  };
}

/** Runs something in the page and returns the time until the next painted frame. */
async function timed(page: Page, action: string): Promise<number> {
  return page.evaluate(async (source) => {
    const run = new Function(source) as () => void;
    const start = performance.now();
    run();
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => setTimeout(resolve, 0)),
    );
    return Math.round(performance.now() - start);
  }, action);
}

const setSelect = (label: string, value: string) => `
  const select = document.querySelector('select[aria-label="${label}"]');
  select.focus();
  select.value = ${JSON.stringify(value)};
  select.dispatchEvent(new Event("change", { bubbles: true }));
`;
const typeInto = (selector: string, value: string) => `
  const input = document.querySelector('${selector}');
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
  setter.call(input, ${JSON.stringify(value)});
  input.dispatchEvent(new Event("input", { bubbles: true }));
`;

/** The longest gap between two frames while an action runs. */
async function longestFrame(page: Page, action: () => Promise<void>) {
  await page.evaluate(() => {
    const w = window as unknown as { __max: number; __run: boolean };
    w.__max = 0;
    w.__run = true;
    let last = performance.now();
    const tick = () => {
      const now = performance.now();
      w.__max = Math.max(w.__max, now - last);
      last = now;
      if (w.__run) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await action();
  return page.evaluate(() => {
    const w = window as unknown as { __max: number; __run: boolean };
    w.__run = false;
    return Math.round(w.__max);
  });
}

test("a plan with 400 guests and 50 tables", async ({ page, context }) => {
  test.setTimeout(180_000);
  await asReturningUser(context);
  await openProjectList(page);
  await page.getByTestId("restore-file-input").setInputFiles({
    name: "large.seatplan.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        format: "seat-planner-backup",
        formatVersion: 1,
        appVersion: "0.5.0",
        exportedAt: "2026-12-24T10:00:00.000Z",
        projects: [largeProject(400, 50)],
      }),
      "utf8",
    ),
  });
  await projectCard(page, "Large wedding")
    .getByRole("link", { name: "Open" })
    .click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Guests" }),
  ).toBeVisible();
  const out: Record<string, number> = {};

  // Guests
  out.guestsSearch = await timed(
    page,
    typeInto('input[type="search"]', "Guest12"),
  );
  out.guestsSearchClear = await timed(
    page,
    typeInto('input[type="search"]', ""),
  );

  // Venue
  let start = Date.now();
  await page.getByRole("link", { name: "2. Venue" }).click();
  await expect(
    page.getByTestId("venue-canvas").locator("canvas").first(),
  ).toBeVisible();
  out.venueOpen = Date.now() - start;
  await page.getByRole("button", { name: "Fit to view" }).click();
  await page
    .getByTestId("items-list")
    .getByRole("button", { name: "Select Table 25", exact: true })
    .click();
  const canvas = page.getByTestId("venue-canvas");
  const box = (await canvas.boundingBox()) ?? {
    x: 0,
    y: 0,
    width: 0,
    height: 0,
  };
  out.venueNudgeFrame = await longestFrame(page, async () => {
    for (let i = 0; i < 10; i += 1) await page.keyboard.press("ArrowRight");
  });
  const scale = Number(await canvas.getAttribute("data-scale"));
  const ox = Number(await canvas.getAttribute("data-offset-x"));
  const oy = Number(await canvas.getAttribute("data-offset-y"));
  const tx = box.x + ox + (200 + 4 * 300 + 100) * scale;
  const ty = box.y + oy + (200 + 2 * 300) * scale;
  out.venueDragFrame = await longestFrame(page, async () => {
    await page.mouse.move(tx, ty);
    await page.mouse.down();
    await page.mouse.move(tx + 120, ty + 60, { steps: 30 });
    await page.mouse.up();
  });
  out.venuePanFrame = await longestFrame(page, async () => {
    await page.mouse.move(box.x + 5, box.y + 5);
    await page.mouse.down();
    await page.mouse.move(box.x + 205, box.y + 105, { steps: 30 });
    await page.mouse.up();
  });
  out.venueZoomFrame = await longestFrame(page, async () => {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    for (let i = 0; i < 10; i += 1) await page.mouse.wheel(0, -100);
  });

  // Seating
  start = Date.now();
  await page.getByRole("link", { name: "3. Seating" }).click();
  await expect(page.getByTestId("seating-guest").first()).toBeVisible();
  out.seatingOpen = Date.now() - start;
  out.seatingAssignTable = await timed(
    page,
    setSelect("Table of Guest2 Müller-Sample", "table-7"),
  );
  out.seatingAssignSeat = await timed(
    page,
    setSelect("Seat of Guest2 Müller-Sample", "7"),
  );
  out.seatingSearch = await timed(
    page,
    typeInto('input[type="search"]', "Guest12"),
  );
  out.seatingSearchClear = await timed(
    page,
    typeInto('input[type="search"]', ""),
  );
  const handle = await page
    .getByRole("button", {
      name: "Drag Guest4 Müller-Sample to a table or a seat",
    })
    .boundingBox();
  const sbox = (await page.getByTestId("venue-canvas").boundingBox()) ?? box;
  out.seatingDragFrame = await longestFrame(page, async () => {
    await page.mouse.move((handle?.x ?? 0) + 5, (handle?.y ?? 0) + 5);
    await page.mouse.down();
    await page.mouse.move(sbox.x + 300, sbox.y + 300, { steps: 40 });
    await page.mouse.up();
  });

  // Export
  start = Date.now();
  await page.getByRole("link", { name: "4. Export" }).click();
  await expect(
    page.getByTestId("layout-preview").locator("canvas").first(),
  ).toBeVisible();
  out.exportOpen = Date.now() - start;

  const drawing = page.waitForEvent("download");
  start = Date.now();
  await page
    .getByRole("button", { name: "Download the drawing (SVG)" })
    .click();
  await drawing;
  out.exportSvg = Date.now() - start;

  const width = Math.max(...Object.keys(out).map((name) => name.length));
  console.log(
    [
      "",
      "Milliseconds with 400 guests and 50 tables:",
      ...Object.entries(out).map(
        ([name, value]) =>
          `  ${name.padEnd(width)}  ${String(value).padStart(5)}`,
      ),
      "",
    ].join("\n"),
  );
});
