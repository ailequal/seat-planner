import { afterEach, describe, expect, it, vi } from "vitest";

import { newId } from "./ids.ts";

const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("newId", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns a different identifier each time", () => {
    const ids = new Set(Array.from({ length: 200 }, () => newId()));
    expect(ids.size).toBe(200);
  });

  it("works on a plain HTTP address, where the browser has no randomUUID", () => {
    // What a browser offers on an address that is not secure.
    const secure = globalThis.crypto;
    vi.stubGlobal("crypto", {
      getRandomValues: (bytes: Uint8Array<ArrayBuffer>) =>
        secure.getRandomValues(bytes),
    });

    const ids = Array.from({ length: 200 }, () => newId());

    for (const id of ids) {
      expect(id).toMatch(UUID_V4);
    }
    expect(new Set(ids).size).toBe(200);
  });
});
