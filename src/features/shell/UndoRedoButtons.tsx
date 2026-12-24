import { Redo2Icon, Undo2Icon } from "lucide-react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { redo, undo, useCanRedo, useCanUndo } from "@/store/projectStore.ts";
import { useSessionStore } from "@/store/sessionStore.ts";

/**
 * Undo and redo for the open project. Both are disabled when there is
 * nothing to undo or redo, and in a read-only tab.
 */
export function UndoRedoButtons() {
  const { t } = useTranslation();
  const readOnly = useSessionStore((state) => state.readOnly);
  const canUndo = useCanUndo();
  const canRedo = useCanRedo();

  return (
    <div className="mr-2 flex items-center">
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("actions.undo")}
            disabled={readOnly || !canUndo}
            onClick={undo}
          >
            <Undo2Icon />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{t("actions.undo")}</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("actions.redo")}
            disabled={readOnly || !canRedo}
            onClick={redo}
          >
            <Redo2Icon />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{t("actions.redo")}</TooltipContent>
      </Tooltip>
    </div>
  );
}
