/**
 * Short messages that confirm an action or report a problem, shown for a
 * few seconds in a corner of the window.
 *
 * They are plain text in a live region: a screen reader announces them, and
 * the Tab key never stops on them. A toast library was used before. Its
 * toasts took the focus on the way out of the page and sent it back to the
 * control it came from, so the Tab key could not leave the bottom of a
 * screen while a message was showing.
 */
import { create } from "zustand";

export type ToastKind = "success" | "info" | "error";

export interface Toast {
  id: number;
  kind: ToastKind;
  text: string;
}

/** How long each kind stays, in milliseconds. A problem needs more reading time. */
const LIFETIME_MS: Record<ToastKind, number> = {
  success: 4000,
  info: 5000,
  error: 8000,
};

/** The most messages shown at once. Older ones make room. */
const MAX_SHOWN = 3;

export const useToasts = create<{ toasts: Toast[] }>(() => ({ toasts: [] }));

let lastId = 0;

function show(kind: ToastKind, text: string): void {
  lastId += 1;
  const id = lastId;
  useToasts.setState((state) => ({
    toasts: [...state.toasts, { id, kind, text }].slice(-MAX_SHOWN),
  }));
  window.setTimeout(() => dismissToast(id), LIFETIME_MS[kind]);
}

/** Removes a message before its time is up. */
export function dismissToast(id: number): void {
  useToasts.setState((state) => ({
    toasts: state.toasts.filter((toast) => toast.id !== id),
  }));
}

/** Shows a message. `toast.success("Saved")`, `toast.error("Not saved")`. */
export const toast = {
  success: (text: string) => show("success", text),
  info: (text: string) => show("info", text),
  error: (text: string) => show("error", text),
};
