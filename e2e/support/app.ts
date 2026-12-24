/**
 * Helpers shared by the end-to-end tests. Each one does what a user would
 * do, through the same controls, and waits for the result a user would see.
 */
import {
  type BrowserContext,
  expect,
  type Locator,
  type Page,
} from "@playwright/test";

/** Where the browser remembers the interface language. */
export const LANGUAGE_KEY = "seat-planner:language";

/** Where the browser remembers that the welcome dialog was closed. */
export const WELCOME_SEEN_KEY = "seat-planner:welcome-seen";

/**
 * Prepares a browser context as a returning English-speaking user: the
 * welcome dialog was already closed and the language is English.
 *
 * The values are set before any page script runs, and only when they are
 * missing, so a test that switches the language keeps its choice on reload.
 */
export async function asReturningUser(context: BrowserContext): Promise<void> {
  await context.addInitScript(
    ([languageKey, welcomeKey]) => {
      if (languageKey && localStorage.getItem(languageKey) === null) {
        localStorage.setItem(languageKey, "en");
      }
      if (welcomeKey && localStorage.getItem(welcomeKey) === null) {
        localStorage.setItem(welcomeKey, "yes");
      }
    },
    [LANGUAGE_KEY, WELCOME_SEEN_KEY],
  );
}

/** Opens the project list and waits until it has loaded. */
export async function openProjectList(
  page: Page,
  basePath = "/",
): Promise<void> {
  await page.goto(basePath);
  await expect(
    page.getByRole("heading", { level: 1, name: "Projects" }),
  ).toBeVisible();
}

/**
 * Creates a project from the project list and waits for its first step.
 * Returns the id of the project, read from the address.
 */
export async function createProject(page: Page, name: string): Promise<string> {
  await page.getByRole("button", { name: "New project" }).click();
  await page.getByLabel("Project name").fill(name);
  await page.getByRole("button", { name: "Create" }).click();

  await expect(
    page.getByRole("heading", { level: 1, name: "Guests" }),
  ).toBeVisible();
  await expect(page.getByTestId("project-name")).toHaveText(name);
  return projectIdFromAddress(page);
}

/** Reads the project id from an address such as `#/projects/<id>/guests`. */
export function projectIdFromAddress(page: Page): string {
  const match = /#\/projects\/([^/]+)/.exec(page.url());
  if (!match?.[1]) {
    throw new Error(`The address ${page.url()} is not inside a project.`);
  }
  return match[1];
}

/**
 * Renames the open project through its settings dialog.
 *
 * Returns as soon as the dialog has closed. It does not wait for the save,
 * so a test can close the tab right after and check that nothing is lost.
 */
export async function renameOpenProject(
  page: Page,
  name: string,
): Promise<void> {
  await page.getByRole("button", { name: /^Project settings/ }).click();
  const dialog = page.getByRole("dialog", { name: "Project settings" });
  await dialog.getByLabel("Project name").fill(name);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
}

/** Waits until the top bar says the latest change is saved. */
export async function expectSaved(page: Page): Promise<void> {
  await expect(page.getByTestId("save-state")).toHaveAttribute(
    "data-state",
    "saved",
  );
}

/** The name of the open project, as the top bar shows it. */
export function openProjectName(page: Page) {
  return page.getByTestId("project-name");
}

/** The card of a project in the project list. */
export function projectCard(page: Page, name: string) {
  return page.getByTestId("project-card").filter({ hasText: name });
}

/** Chooses an action from the menu of a project card. */
export async function chooseCardAction(
  page: Page,
  projectName: string,
  action: "Rename" | "Duplicate" | "Back up" | "Delete",
): Promise<void> {
  await page
    .getByRole("button", { name: `Actions for "${projectName}"` })
    .click();
  await page.getByRole("menuitem", { name: action, exact: true }).click();
}

/** Reads a stored project straight from IndexedDB, as the browser holds it. */
export function readStoredProject(
  page: Page,
  projectId: string,
): Promise<Record<string, unknown> | undefined> {
  return page.evaluate(
    (id) =>
      new Promise<Record<string, unknown> | undefined>((resolve, reject) => {
        const open = indexedDB.open("seat-planner");
        open.onerror = () => reject(new Error("IndexedDB did not open."));
        open.onsuccess = () => {
          const request = open.result
            .transaction("projects", "readonly")
            .objectStore("projects")
            .get(id);
          request.onerror = () => reject(new Error("The read failed."));
          request.onsuccess = () => {
            open.result.close();
            resolve(request.result as Record<string, unknown> | undefined);
          };
        };
      }),
    projectId,
  );
}

/** Writes a record straight into IndexedDB, to set up damaged or large data. */
export function writeStoredRecord(
  page: Page,
  projectId: string,
  record: unknown,
): Promise<void> {
  return page.evaluate(
    ([id, value]) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("seat-planner");
        open.onerror = () => reject(new Error("IndexedDB did not open."));
        open.onsuccess = () => {
          const transaction = open.result.transaction("projects", "readwrite");
          transaction.objectStore("projects").put(value, id as string);
          transaction.onerror = () => reject(new Error("The write failed."));
          transaction.oncomplete = () => {
            open.result.close();
            resolve();
          };
        };
      }),
    [projectId, record] as const,
  );
}

/**
 * Chooses from one of the lists of a guest. The list fills when the user
 * reaches for it, so it is focused first, as a click or the Tab key does.
 */
export async function choose(
  list: Locator,
  option: Parameters<Locator["selectOption"]>[0],
): Promise<void> {
  await list.focus();
  await list.selectOption(option);
}
