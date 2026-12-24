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
  zoomIn: "=",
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
