import { SquareDashedIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { UNIT_SETTINGS } from "@/domain/units.ts";
import { venueBounds, venueWarnings } from "@/domain/venueGeometry.ts";
import { Tip } from "@/features/guidance/Tip.tsx";
import { useShortcuts } from "@/features/shell/useShortcuts.ts";
import { useProject } from "@/store/projectStore.ts";
import { useSessionStore } from "@/store/sessionStore.ts";

import { ItemsList } from "./ItemsList.tsx";
import { PropertiesPanel } from "./PropertiesPanel.tsx";
import { SHORTCUTS } from "./shortcuts.ts";
import { ShortcutsDialog } from "./ShortcutsList.tsx";
import {
  addAreaOfKind,
  deleteSelection,
  duplicateSelection,
  guestsSeatedInSelection,
  nudgeSelection,
  rotateSelection,
  selectAllTables,
} from "./venueActions.ts";
import { useRememberedView } from "./useRememberedView.ts";
import { VenueCanvas } from "./VenueCanvas.tsx";
import { VenueStatusBar } from "./VenueStatusBar.tsx";
import { VenueToolbar } from "./VenueToolbar.tsx";
import { fitToView, select, useVenueView, zoomAtCenter } from "./venueView.ts";
import { ZOOM_STEP } from "./ZoomControls.tsx";

/**
 * Step 2: the venue. Areas, tables and fixtures are drawn to scale on a
 * canvas, with a list of the items on the left and the properties of the
 * selected item on the right.
 */
export function VenueStep({ projectId }: { projectId: string }) {
  const { t } = useTranslation("venue");
  const { t: tProject } = useTranslation("project");
  const { t: tCommon } = useTranslation();
  const project = useProject();
  const readOnly = useSessionStore((state) => state.readOnly);
  const storedSelection = useVenueView((view) => view.selection);
  // Undo can remove an item that is still selected. The panel and the
  // counts show only what exists.
  const selection = useMemo(() => {
    if (!project) {
      return storedSelection;
    }
    const existing = new Set(
      [...project.areas, ...project.tables, ...project.fixtures].map(
        (item) => item.id,
      ),
    );
    return storedSelection.filter((id) => existing.has(id));
  }, [project, storedSelection]);
  const [showShortcuts, setShowShortcuts] = useState(false);
  /** Number of guests that a pending delete would unseat. */
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);

  const warnings = useMemo(
    () =>
      project
        ? venueWarnings(project, UNIT_SETTINGS[project.units].tightSeatingCm)
        : {
            overlapping: new Set<string>(),
            outsideAreas: new Set<string>(),
            tightSeating: new Set<string>(),
          },
    [project],
  );

  useRememberedView(projectId, project);

  function requestDelete() {
    if (readOnly || useVenueView.getState().selection.length === 0) {
      return;
    }
    const seated = guestsSeatedInSelection();
    if (seated > 0) {
      setConfirmDelete(seated);
    } else {
      deleteSelection();
    }
  }

  const tableWord = t("defaultNames.table");
  const editing = !readOnly;
  useShortcuts([
    {
      hotkey: SHORTCUTS.delete,
      callback: requestDelete,
      options: { enabled: editing },
    },
    {
      hotkey: SHORTCUTS.deleteAlternative,
      callback: requestDelete,
      options: { enabled: editing },
    },
    {
      hotkey: SHORTCUTS.duplicate,
      callback: () => duplicateSelection(tableWord),
      options: { enabled: editing, ignoreInputs: true },
    },
    {
      hotkey: SHORTCUTS.rotate,
      callback: () => rotateSelection(15),
      options: { enabled: editing },
    },
    {
      hotkey: SHORTCUTS.rotateBack,
      callback: () => rotateSelection(-15),
      options: { enabled: editing },
    },
    {
      hotkey: SHORTCUTS.selectAll,
      callback: selectAllTables,
      options: { ignoreInputs: true },
    },
    {
      hotkey: SHORTCUTS.deselect,
      callback: () => select([]),
      options: { ignoreInputs: true },
    },
    { hotkey: SHORTCUTS.zoomIn, callback: () => zoomAtCenter(ZOOM_STEP) },
    {
      hotkey: SHORTCUTS.zoomInAlternative,
      callback: () => zoomAtCenter(ZOOM_STEP),
    },
    { hotkey: SHORTCUTS.zoomOut, callback: () => zoomAtCenter(1 / ZOOM_STEP) },
    {
      hotkey: SHORTCUTS.fit,
      callback: () => project && fitToView(venueBounds(project)),
    },
    { hotkey: SHORTCUTS.help, callback: () => setShowShortcuts(true) },
    {
      hotkey: SHORTCUTS.left,
      callback: () => nudgeSelection({ x: -1, y: 0 }, false),
      options: { enabled: editing },
    },
    {
      hotkey: SHORTCUTS.right,
      callback: () => nudgeSelection({ x: 1, y: 0 }, false),
      options: { enabled: editing },
    },
    {
      hotkey: SHORTCUTS.up,
      callback: () => nudgeSelection({ x: 0, y: -1 }, false),
      options: { enabled: editing },
    },
    {
      hotkey: SHORTCUTS.down,
      callback: () => nudgeSelection({ x: 0, y: 1 }, false),
      options: { enabled: editing },
    },
    {
      hotkey: SHORTCUTS.leftLarge,
      callback: () => nudgeSelection({ x: -1, y: 0 }, true),
      options: { enabled: editing },
    },
    {
      hotkey: SHORTCUTS.rightLarge,
      callback: () => nudgeSelection({ x: 1, y: 0 }, true),
      options: { enabled: editing },
    },
    {
      hotkey: SHORTCUTS.upLarge,
      callback: () => nudgeSelection({ x: 0, y: -1 }, true),
      options: { enabled: editing },
    },
    {
      hotkey: SHORTCUTS.downLarge,
      callback: () => nudgeSelection({ x: 0, y: 1 }, true),
      options: { enabled: editing },
    },
  ]);

  if (!project) {
    return null;
  }
  const isEmpty =
    project.areas.length === 0 &&
    project.tables.length === 0 &&
    project.fixtures.length === 0;

  return (
    <section
      aria-labelledby="step-title"
      className="flex min-h-0 flex-1 flex-col"
      data-testid="venue-step"
    >
      <header className="flex flex-col gap-2 border-b px-4 py-3">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h1 id="step-title" className="font-heading text-xl font-semibold">
            {tProject("venue.title")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {tProject("venue.purpose")}
          </p>
        </div>
        <Tip
          name="venue-scale"
          title={t("tip.title")}
          dismissLabel={t("tip.dismiss")}
        >
          <p>{t("tip.body")}</p>
        </Tip>
      </header>

      <VenueToolbar
        project={project}
        readOnly={readOnly}
        onShowShortcuts={() => setShowShortcuts(true)}
      />

      <div className="flex min-h-0 flex-1">
        <ItemsList project={project} />
        <div className="relative min-w-0 flex-1">
          <VenueCanvas
            project={project}
            warnings={warnings}
            readOnly={readOnly}
            label={t("canvas.label")}
          />
          {isEmpty && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
              <div className="pointer-events-auto flex max-w-sm flex-col items-center gap-3 rounded-lg border bg-background/95 p-6 text-center shadow-sm">
                <SquareDashedIcon
                  aria-hidden
                  className="size-8 text-muted-foreground"
                />
                <h2 className="font-heading text-lg font-semibold">
                  {t("canvas.empty.title")}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {t("canvas.empty.body")}
                </p>
                <Button
                  disabled={readOnly}
                  onClick={() =>
                    addAreaOfKind("indoor", t("defaultNames.indoor"))
                  }
                >
                  {t("canvas.empty.action")}
                </Button>
              </div>
            </div>
          )}
        </div>
        <PropertiesPanel
          project={project}
          selection={selection}
          warnings={warnings}
          readOnly={readOnly}
          onDuplicate={() => duplicateSelection(tableWord)}
          onDelete={requestDelete}
        />
      </div>

      <VenueStatusBar project={project} warnings={warnings} />

      <ShortcutsDialog open={showShortcuts} onOpenChange={setShowShortcuts} />

      <AlertDialog
        open={confirmDelete !== null}
        onOpenChange={(open) => !open && setConfirmDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("deleteDialog.title", { count: confirmDelete ?? 0 })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("deleteDialog.body")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tCommon("actions.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setConfirmDelete(null);
                deleteSelection();
              }}
            >
              {t("deleteDialog.confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
