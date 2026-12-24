import { MonitorIcon, XIcon } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";

/** The application is laid out for windows at least this wide, in pixels. */
export const MIN_WINDOW_WIDTH = 1280;

const QUERY = `(max-width: ${MIN_WINDOW_WIDTH - 1}px)`;

function subscribe(onChange: () => void): () => void {
  const media = window.matchMedia(QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

/**
 * Says that the window is too narrow, and what to do about it.
 *
 * The venue and the seating screens put three panels side by side, which
 * need a desktop window. The application is not built for phones. A narrow
 * window still works, but parts of those screens are cut off, and without
 * this notice the user would not know why.
 *
 * It can be hidden, and then stays hidden until the page is loaded again.
 */
export function NarrowWindowNotice() {
  const { t } = useTranslation();
  const narrow = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(QUERY).matches,
    () => false,
  );
  const [hidden, setHidden] = useState(false);
  if (!narrow || hidden) {
    return null;
  }

  return (
    <div
      role="status"
      data-testid="narrow-window-notice"
      className="flex items-start gap-3 border-b bg-amber-50 px-4 py-2 text-sm text-amber-950"
    >
      <MonitorIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <p className="flex-1">
        <span className="font-medium">{t("narrowWindow.title")}</span>{" "}
        {t("narrowWindow.body", { width: MIN_WINDOW_WIDTH })}
      </p>
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={t("narrowWindow.hide")}
        onClick={() => setHidden(true)}
      >
        <XIcon />
      </Button>
    </div>
  );
}
