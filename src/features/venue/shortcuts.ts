/**
 * The keyboard shortcuts of the application, in one place. The same list
 * registers the shortcuts and fills the list shown to the user, so the two
 * cannot disagree.
 *
 * `Mod` is Command on macOS and Control elsewhere.
 * https://tanstack.com/hotkeys/latest/docs/framework/react/quick-start
 */
import type { Hotkey } from "@tanstack/react-hotkeys";

export const SHORTCUTS = {
  undo: "Mod+Z",
  redo: "Mod+Shift+Z",
  delete: "Delete",
  deleteAlternative: "Backspace",
  duplicate: "Mod+D",
  rotate: "R",
  rotateBack: "Shift+R",
  selectAll: "Mod+A",
  deselect: "Escape",
  // The plus sign is a key of its own on many keyboards, such as the
  // Italian and the German one, where the equals sign needs Shift. On a US
  // keyboard it is the other way around, so the key next to the minus sign
  // zooms in as well, with and without Shift.
  zoomIn: "+",
  zoomInAlternative: "=",
  zoomOut: "-",
  fit: "0",
  // The key that types a question mark, whatever the keyboard layout.
  help: "?",
  left: "ArrowLeft",
  right: "ArrowRight",
  up: "ArrowUp",
  down: "ArrowDown",
  leftLarge: "Shift+ArrowLeft",
  rightLarge: "Shift+ArrowRight",
  upLarge: "Shift+ArrowUp",
  downLarge: "Shift+ArrowDown",
} as const satisfies Record<string, Hotkey>;

/** The shortcuts listed for the user, in the order they are shown. */
export const LISTED_SHORTCUTS = [
  "undo",
  "redo",
  "delete",
  "duplicate",
  "rotate",
  "rotateBack",
  "selectAll",
  "deselect",
  "zoomIn",
  "zoomOut",
  "fit",
  "help",
] as const satisfies readonly (keyof typeof SHORTCUTS)[];
