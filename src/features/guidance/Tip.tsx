import { LightbulbIcon, XIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { Button } from "@/components/ui/button";
import { dismissTip, getDismissedTips } from "@/storage/settings.ts";

/**
 * A short explanation shown on the first visits to a screen.
 *
 * The user can hide it, and it then stays hidden in this browser. Each tip
 * has a `name` so that hiding one leaves the others visible. "Show the tips
 * again" on the Help page brings all of them back.
 */
export function Tip({
  name,
  title,
  dismissLabel,
  children,
}: {
  /** Identifies the tip in the browser's settings. Never shown. */
  name: string;
  title: string;
  /** Accessible name of the button that hides the tip. */
  dismissLabel: string;
  children: ReactNode;
}) {
  const [hidden, setHidden] = useState(() => getDismissedTips().includes(name));
  if (hidden) {
    return null;
  }

  return (
    <aside
      data-testid={`tip-${name}`}
      className="relative flex gap-3 rounded-lg border bg-accent/40 p-4 pr-12 text-sm"
    >
      <LightbulbIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div className="grid gap-1">
        <p className="font-medium">{title}</p>
        <div className="text-muted-foreground">{children}</div>
      </div>
      <Button
        variant="ghost"
        size="icon-sm"
        className="absolute top-2 right-2"
        aria-label={dismissLabel}
        onClick={() => {
          dismissTip(name);
          setHidden(true);
        }}
      >
        <XIcon />
      </Button>
    </aside>
  );
}
