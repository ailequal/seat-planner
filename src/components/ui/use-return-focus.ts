import { useRef } from "react";

const DIALOGS_AND_MENUS =
  '[role="dialog"], [role="alertdialog"], [role="menu"]';

/**
 * The control of the page that last had the focus, not counting anything
 * inside a dialog or a menu. It is where the focus belongs once those close.
 */
let lastOnPage: HTMLElement | null = null;

if (typeof document !== "undefined") {
  document.addEventListener(
    "focusin",
    (event) => {
      if (
        event.target instanceof HTMLElement &&
        !event.target.closest(DIALOGS_AND_MENUS)
      ) {
        lastOnPage = event.target;
      }
    },
    true,
  );
}

/**
 * Makes a dialog give the focus back to the control that opened it.
 *
 * The dialogs of this application are opened by setting state, not through
 * a trigger component, so the dialog library does not know which control to
 * return to and leaves the focus on the page. A person who works with the
 * keyboard would then have to start from the top after every dialog.
 *
 * The returned handlers remember what had the focus when the dialog opened
 * and focus it again when the dialog closes:
 *
 * - Usually that is the button that opened the dialog.
 * - A dialog opened from a menu returns to the button of that menu, because
 *   the menu item is gone by then.
 * - A dialog opened from another dialog returns into that dialog.
 *
 * They do nothing when the caller's own handler already decided where the
 * focus goes, or when the user has moved the focus elsewhere by the time
 * the dialog is gone.
 */
/** The id of the main area of the page, the last place the focus returns to. */
export const MAIN_AREA_ID = "main-area";

export function useReturnFocus<
  OpenEvent extends Event,
  CloseEvent extends Event,
>(handlers: {
  onOpenAutoFocus?: (event: OpenEvent) => void;
  onCloseAutoFocus?: (event: CloseEvent) => void;
}) {
  const opener = useRef<HTMLElement | null>(null);
  return {
    onOpenAutoFocus: (event: OpenEvent) => {
      const active = document.activeElement;
      const dialog = event.currentTarget;
      // A field that focuses itself has the focus already. It is inside
      // the dialog, so it is not what opened it.
      opener.current =
        active instanceof HTMLElement &&
        active !== document.body &&
        !(dialog instanceof Node && dialog.contains(active))
          ? active
          : lastOnPage;
      handlers.onOpenAutoFocus?.(event);
    },
    onCloseAutoFocus: (event: CloseEvent) => {
      handlers.onCloseAutoFocus?.(event);
      if (event.defaultPrevented) {
        return;
      }
      // The dialog closes a moment after the user leaves it. If they have
      // already put the focus somewhere else, it stays there.
      const active = document.activeElement;
      const dialog = event.currentTarget;
      const focusIsLost =
        !(active instanceof HTMLElement) ||
        active === document.body ||
        (dialog instanceof Node && dialog.contains(active));
      if (!focusIsLost) {
        event.preventDefault();
        return;
      }
      // What opened the dialog can be gone: a confirmed deletion removes
      // the row of its button. The focus then goes to the screen, from
      // where the Tab key reaches its first control, and not to the top of
      // the page.
      const target = [
        opener.current,
        lastOnPage,
        document.getElementById(MAIN_AREA_ID),
      ].find((element) => element?.isConnected);
      if (target) {
        event.preventDefault();
        target.focus();
      }
    },
  };
}
