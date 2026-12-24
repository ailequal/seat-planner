import { createRootRoute, Link, Outlet } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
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
  return (
    <TooltipProvider>
      {/* A frame as tall as the window. Most screens scroll inside the main
          area. The venue fills it and scrolls its own parts. */}
      <div className="flex h-svh flex-col">
        <TopBar />
        <NarrowWindowNotice />
        <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">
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
