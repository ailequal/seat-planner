import { afterEach, describe, expect, test, vi } from "vitest";

import { requestPersistentStorage } from "./persistentStorage.ts";

function withStorage(storage: unknown): void {
  vi.stubGlobal("navigator", { ...navigator, storage });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("asking the browser to keep the data", () => {
  test("asks, and reports what the browser answers", async () => {
    const persist = vi.fn().mockResolvedValue(true);
    withStorage({ persisted: () => Promise.resolve(false), persist });

    expect(await requestPersistentStorage()).toBe(true);
    expect(persist).toHaveBeenCalledTimes(1);
  });

  test("does not ask again when the data is kept already", async () => {
    const persist = vi.fn();
    withStorage({ persisted: () => Promise.resolve(true), persist });

    expect(await requestPersistentStorage()).toBe(true);
    expect(persist).not.toHaveBeenCalled();
  });

  test("a refusal is an answer, not an error", async () => {
    withStorage({
      persisted: () => Promise.resolve(false),
      persist: () => Promise.resolve(false),
    });

    expect(await requestPersistentStorage()).toBe(false);
  });

  test.each([
    ["has no such feature", undefined],
    ["has it without the request", {}],
    [
      "fails",
      {
        persisted: () => Promise.reject(new Error("Denied.")),
        persist: () => Promise.resolve(true),
      },
    ],
  ])("answers no when the browser %s", async (_label, storage) => {
    withStorage(storage);

    expect(await requestPersistentStorage()).toBe(false);
  });
});
