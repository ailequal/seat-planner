import { useHotkeys } from "@tanstack/react-hotkeys";

import { overlayIsOpen } from "./overlays.ts";

type Shortcuts = Parameters<typeof useHotkeys>[0];

/**
 * Registers keyboard shortcuts that never act behind a dialog, a menu or
 * an open list. Every screen registers its shortcuts through this hook.
 * https://tanstack.com/hotkeys/latest/docs/framework/react/quick-start
 */
export function useShortcuts(shortcuts: Shortcuts): void {
  useHotkeys(
    shortcuts.map((shortcut) => ({
      ...shortcut,
      callback: (...parameters: Parameters<typeof shortcut.callback>) => {
        if (!overlayIsOpen()) {
          shortcut.callback(...parameters);
        }
      },
    })),
  );
}
