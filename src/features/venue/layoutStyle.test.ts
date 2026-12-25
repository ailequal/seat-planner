import { describe, expect, test } from "vitest";

import { seatName } from "./layoutStyle.ts";

const guest = (firstName: string, lastName: string) => ({
  id: "g",
  firstName,
  lastName,
});

describe("the name written next to a seat", () => {
  test.each([
    ["Anna", "Rossi", "Anna R."],
    ["Maria Grazia", "De Luca", "Maria Grazia D."],
    ["Zoë", "Álvarez", "Zoë Á."],
    ["Cher", "", "Cher"],
    ["  Anna ", " Rossi ", "Anna R."],
    // A last name alone is written whole: its initial would say nothing.
    ["", "Rossi", "Rossi"],
    ["  ", "De Luca", "De Luca"],
    ["", "", ""],
  ])("of %j %j is %j", (firstName, lastName, expected) => {
    expect(seatName(guest(firstName, lastName))).toBe(expected);
  });

  test("takes a whole character as the initial, also outside the basic plane", () => {
    expect(seatName(guest("Li", "𠀀明"))).toBe("Li 𠀀.");
  });
});
