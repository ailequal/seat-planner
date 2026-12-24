import { CircleCheckIcon, InfoIcon, TriangleAlertIcon } from "lucide-react";

import { dismissToast, type Toast, useToasts } from "./toast.ts";

const ICONS = {
  success: CircleCheckIcon,
  info: InfoIcon,
  error: TriangleAlertIcon,
} as const;

/**
 * Draws the current messages in the bottom right corner, above the status
 * line of the venue and seating screens, which they must not cover.
 *
 * Confirmations go into a status region that is always in the page, empty
 * or not, because a screen reader announces what is added to a live region
 * that already exists. They are polite and wait for a pause. Problems go
 * into an alert, which is announced at the moment it appears.
 *
 * A click hides a message. The keyboard does not stop here: the messages
 * hold no control and go away by themselves.
 */
export function Toasts() {
  const toasts = useToasts((state) => state.toasts);
  const problems = toasts.filter((toast) => toast.kind === "error");
  const confirmations = toasts.filter((toast) => toast.kind !== "error");

  return (
    <div className="pointer-events-none fixed right-4 bottom-12 z-[60] flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2">
      <div role="status" className="flex flex-col gap-2">
        {confirmations.map((toast) => (
          <ToastCard key={toast.id} toast={toast} />
        ))}
      </div>
      {problems.length > 0 && (
        <div role="alert" className="flex flex-col gap-2">
          {problems.map((toast) => (
            <ToastCard key={toast.id} toast={toast} />
          ))}
        </div>
      )}
    </div>
  );
}

function ToastCard({ toast }: { toast: Toast }) {
  const Icon = ICONS[toast.kind];
  return (
    // The click is a convenience for the pointer. The message leaves by itself.
    <div
      data-testid="toast"
      data-kind={toast.kind}
      onClick={() => dismissToast(toast.id)}
      className={`pointer-events-auto flex items-start gap-2 rounded-lg border bg-popover p-3 text-sm text-popover-foreground shadow-md ${
        toast.kind === "error" ? "border-destructive/40" : ""
      }`}
    >
      <Icon
        aria-hidden
        className={`mt-0.5 size-4 shrink-0 ${
          toast.kind === "error" ? "text-destructive" : ""
        }`}
      />
      <p>{toast.text}</p>
    </div>
  );
}
