import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { installStaleFileRecovery, reloadForNewVersion } from "./staleFiles.ts";

const reload = vi.fn();
let online = true;

beforeEach(() => {
  sessionStorage.clear();
  reload.mockClear();
  online = true;
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
  // jsdom does not let `location.reload` be replaced, so the whole object is.
  vi.stubGlobal("location", { ...window.location, reload });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("a file of the application that is gone from the server", () => {
  test("makes the page load again, once", () => {
    expect(reloadForNewVersion(1_000_000)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  test("does not load the page again a second time within a minute", () => {
    reloadForNewVersion(1_000_000);

    expect(reloadForNewVersion(1_030_000)).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  test("loads the page again when the last time was more than a minute ago", () => {
    reloadForNewVersion(1_000_000);
    reloadForNewVersion(1_030_000);

    expect(reloadForNewVersion(1_100_000)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  test("does nothing without a connection, where a reload shows an error page", () => {
    online = false;

    expect(reloadForNewVersion(1_000_000)).toBe(false);
    expect(reload).not.toHaveBeenCalled();
    // The try is not counted, so the reload happens once the connection is back.
    online = true;
    expect(reloadForNewVersion(1_001_000)).toBe(true);
  });

  test("does nothing when the session storage cannot be used, as a loop could not be told", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("Denied.", "SecurityError");
    });

    expect(reloadForNewVersion(1_000_000)).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });
});

describe("the listener for files that fail to load", () => {
  test("reloads and keeps the error from being reported", () => {
    installStaleFileRecovery();
    const failure = new Event("vite:preloadError", { cancelable: true });

    window.dispatchEvent(failure);

    expect(reload).toHaveBeenCalledTimes(1);
    expect(failure.defaultPrevented).toBe(true);
  });

  test("lets the error through when the page was just loaded again", () => {
    installStaleFileRecovery();
    window.dispatchEvent(new Event("vite:preloadError", { cancelable: true }));
    reload.mockClear();
    const again = new Event("vite:preloadError", { cancelable: true });

    window.dispatchEvent(again);

    expect(reload).not.toHaveBeenCalled();
    expect(again.defaultPrevented).toBe(false);
  });
});
