import { MaximizeIcon, ZoomInIcon, ZoomOutIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { Project } from "@/domain/project.ts";
import { venueBounds } from "@/domain/venueGeometry.ts";

import { fitToView, useVenueView, zoomAtCenter } from "./venueView.ts";

/** How much the zoom buttons change the zoom. */
export const ZOOM_STEP = 1.25;

/** Zoom out, the zoom level, zoom in and fit to view. */
export function ZoomControls({ project }: { project: Project }) {
  const { t } = useTranslation("venue");
  const scale = useVenueView((view) => view.scale);

  return (
    <>
      <ToolButton
        label={t("toolbar.zoomOut")}
        onClick={() => zoomAtCenter(1 / ZOOM_STEP)}
      >
        <ZoomOutIcon />
      </ToolButton>
      <span
        className="w-12 text-center text-sm text-muted-foreground tabular-nums"
        data-testid="zoom-level"
      >
        {t("toolbar.zoomLevel", { percent: Math.round(scale * 100) })}
      </span>
      <ToolButton
        label={t("toolbar.zoomIn")}
        onClick={() => zoomAtCenter(ZOOM_STEP)}
      >
        <ZoomInIcon />
      </ToolButton>
      <ToolButton
        label={t("toolbar.fit")}
        onClick={() => fitToView(venueBounds(project))}
      >
        <MaximizeIcon />
      </ToolButton>
    </>
  );
}

/** An icon button with a tooltip that names it. */
export function ToolButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          onClick={onClick}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
