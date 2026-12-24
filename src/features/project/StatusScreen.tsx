import { LoaderCircleIcon } from "lucide-react";
import type { ReactNode } from "react";

/**
 * A centered message that replaces a screen which cannot be shown: loading,
 * not found, or unreadable. The children are the actions the user can take.
 */
export function StatusScreen({
  title,
  body,
  busy = false,
  children,
}: {
  title: string;
  body?: string;
  busy?: boolean;
  children?: ReactNode;
}) {
  return (
    <div
      role={busy ? "status" : undefined}
      className="mx-auto flex max-w-xl flex-col items-center gap-4 px-6 py-24 text-center"
    >
      {busy && (
        <LoaderCircleIcon
          aria-hidden
          className="size-6 animate-spin text-muted-foreground"
        />
      )}
      <h1 className="font-heading text-2xl font-semibold">{title}</h1>
      {body && <p className="text-muted-foreground">{body}</p>}
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}
