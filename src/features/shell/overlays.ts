/**
 * Tells whether a dialog, a menu or an open list covers the screen.
 *
 * The keyboard shortcuts listen on the whole page. While a dialog is open,
 * the keys belong to the dialog: the arrow keys must not move tables behind
 * a confirmation, and a letter typed to find a menu item must not rotate
 * the selection.
 */
export function overlayIsOpen(): boolean {
  return (
    document.querySelector(
      '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]',
    ) !== null
  );
}
