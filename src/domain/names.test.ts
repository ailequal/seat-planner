import * as fc from "fast-check";
import { describe, expect, test } from "vitest";

import { fileNameStem, uniqueName } from "./names.ts";

describe("uniqueName", () => {
  test("keeps a name that is free", () => {
    expect(uniqueName("Garden party", ["City hall"])).toBe("Garden party");
  });

  test("numbers a name that is taken", () => {
    expect(uniqueName("Garden party", ["Garden party"])).toBe(
      "Garden party (2)",
    );
  });

  test("skips numbers that are taken too", () => {
    const existing = ["Garden party", "Garden party (2)", "Garden party (3)"];

    expect(uniqueName("Garden party", existing)).toBe("Garden party (4)");
  });

  test("counts on from a name that already has a number", () => {
    const existing = ["Garden party", "Garden party (2)"];

    expect(uniqueName("Garden party (2)", existing)).toBe("Garden party (3)");
  });

  test("ignores case and surrounding spaces when comparing", () => {
    expect(uniqueName("  garden PARTY ", ["Garden party"])).toBe(
      "garden PARTY (2)",
    );
  });

  test("never returns a name that exists", async () => {
    await fc.assert(
      fc.property(fc.string(), fc.array(fc.string()), (wanted, existing) => {
        const result = uniqueName(wanted, existing);
        const taken = existing.map((name) => name.trim().toLocaleLowerCase());

        expect(taken).not.toContain(result.trim().toLocaleLowerCase());
      }),
    );
  });
});

describe("fileNameStem", () => {
  test.each([
    ["Garden party", "garden-party"],
    ["Città Alta", "citta-alta"],
    ["  Anna & Marco — 12/06  ", "anna-marco-12-06"],
    ["../../etc/passwd", "etc-passwd"],
    ["", "project"],
    ["???", "project"],
  ])("%j becomes %j", (name, expected) => {
    expect(fileNameStem(name)).toBe(expected);
  });

  test("only ever contains lowercase letters, digits and hyphens", async () => {
    await fc.assert(
      fc.property(fc.string(), (name) => {
        expect(fileNameStem(name)).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      }),
    );
  });
});
