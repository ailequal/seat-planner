import {
  createRootRoute,
  Link,
  Outlet,
  useRouterState,
} from "@tanstack/react-router";
import { useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { MAIN_AREA_ID } from "@/components/ui/use-return-focus.ts";
import { StatusScreen } from "@/features/project/StatusScreen.tsx";
import { NarrowWindowNotice } from "@/features/shell/NarrowWindowNotice.tsx";
import { Toasts } from "@/features/shell/Toasts.tsx";
import { TopBar } from "@/features/shell/TopBar.tsx";

export const Route = createRootRoute({
  component: RootLayout,
  notFoundComponent: PageNotFound,
  errorComponent: ScreenFailed,
});

/** The frame of every screen: the top bar, the screen itself and the messages. */
function RootLayout() {
  const main = useRef<HTMLElement>(null);
  // The address of the screen that is drawn, which changes once the new
  // screen has replaced the old one.
  const path = useRouterState({
    select: (state) => state.resolvedLocation?.pathname,
  });

  // The screens scroll inside the main area, not the window, so the router
  // does not bring a new screen back to its top. Without this, the Export
  // step would open as far down as the guest list was scrolled.
  useLayoutEffect(() => {
    main.current?.scrollTo({ top: 0 });
  }, [path]);

  return (
    <TooltipProvider>
      {/* A frame as tall as the window. Most screens scroll inside the main
          area. The venue fills it and scrolls its own parts. */}
      <div className="flex h-svh flex-col">
        <TopBar />
        <NarrowWindowNotice />
        <main
          ref={main}
          id={MAIN_AREA_ID}
          // Can take the focus from a script, and is skipped by the Tab key.
          // It is where the focus goes when what had it is gone.
          tabIndex={-1}
          className="flex min-h-0 flex-1 flex-col overflow-y-auto outline-none"
        >
          <Outlet />
        </main>
      </div>
      <Toasts />
    </TooltipProvider>
  );
}

/**
 * Shown when a screen cannot be loaded or fails while it is drawn. The
 * user's work is safe: it is saved before it is shown.
 */
function ScreenFailed() {
  const { t } = useTranslation();
  return (
    <StatusScreen
      title={t("errors.screenFailedTitle")}
      body={t("errors.screenFailedBody")}
    >
      <Button onClick={() => window.location.reload()}>
        {t("errors.reload")}
      </Button>
    </StatusScreen>
  );
}

function PageNotFound() {
  const { t } = useTranslation();
  return (
    <StatusScreen
      title={t("errors.pageNotFoundTitle")}
      body={t("errors.pageNotFoundBody")}
    >
      <Button asChild>
        <Link to="/">{t("actions.backToProjects")}</Link>
      </Button>
    </StatusScreen>
  );
}
