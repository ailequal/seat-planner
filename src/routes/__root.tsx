import { createRootRoute, Link, Outlet } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { StatusScreen } from "@/features/project/StatusScreen.tsx";
import { TopBar } from "@/features/shell/TopBar.tsx";

export const Route = createRootRoute({
  component: RootLayout,
  notFoundComponent: PageNotFound,
});

/** The frame of every screen: the top bar, the screen itself and the toasts. */
function RootLayout() {
  return (
    <TooltipProvider>
      <div className="flex min-h-svh flex-col">
        <TopBar />
        <main className="flex-1">
          <Outlet />
        </main>
      </div>
      <Toaster position="bottom-right" />
    </TooltipProvider>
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
