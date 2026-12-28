import { Link } from "@tanstack/react-router";
import { ArmchairIcon, ScaleIcon, UsersIcon } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { fullName } from "@/domain/guests.ts";
import type { GroupColor, Project } from "@/domain/project.ts";
import { brokenRules, type RuleStatus } from "@/domain/rules.ts";
import {
  occupancyByTable,
  seatingSummary,
  type TableOccupancy,
} from "@/domain/seating.ts";
import { UNIT_SETTINGS } from "@/domain/units.ts";
import { venueBounds, venueWarnings } from "@/domain/venueGeometry.ts";
import { RulesDialog } from "@/features/guests/RulesDialog.tsx";
import { Tip } from "@/features/guidance/Tip.tsx";
import { useShortcuts } from "@/features/shell/useShortcuts.ts";
import { STEP_ROUTES } from "@/features/shell/stepRoutes.ts";
import { SHORTCUTS } from "@/features/venue/shortcuts.ts";
import { useRememberedView } from "@/features/venue/useRememberedView.ts";
import { VenueCanvas } from "@/features/venue/VenueCanvas.tsx";
import type { SeatingLayer } from "@/features/venue/VenueShapes.tsx";
import { fitToView, zoomAtCenter } from "@/features/venue/venueView.ts";
import { ZOOM_STEP, ZoomControls } from "@/features/venue/ZoomControls.tsx";
import { useProject } from "@/store/projectStore.ts";
import { useSessionStore } from "@/store/sessionStore.ts";

import { GuestPanel } from "./GuestPanel.tsx";
import { SeatingStatusBar } from "./SeatingStatusBar.tsx";
import {
  DROP_ZONE_ATTRIBUTE,
  resetSeatingView,
  selectGuest,
  selectTable,
  startGuestDrag,
  useSeatingView,
} from "./seatingView.ts";
import { TablePanel } from "./TablePanel.tsx";

/**
 * Step 3: seating. The guest list is on the left, the venue in the middle
 * and the guests of the selected table on the right.
 *
 * The layout is locked here. A guest is seated by dragging them onto a
 * table or a seat, or by choosing the table and the seat from the lists on
 * the guest, which needs no pointer.
 *
 * A seating rule that the plan breaks is shown in four places: on the seats
 * of the two guests, on their rows of the guest list, in the panel of their
 * table and in the status line.
 */
export function SeatingStep({ projectId }: { projectId: string }) {
  const { t } = useTranslation("seating");
  const { t: tProject } = useTranslation("project");
  const project = useProject();
  const readOnly = useSessionStore((state) => state.readOnly);
  const selectedGuestId = useSeatingView((state) => state.selectedGuestId);
  const selectedTableId = useSeatingView((state) => state.selectedTableId);
  const refusedTableId = useSeatingView((state) => state.refusedTableId);
  // Only what changes rarely is read here. The position of the pointer
  // changes on every move, and `DragGhost` alone follows it.
  const dropTarget = useSeatingView((state) =>
    state.drag?.active && state.drag.target !== "unseat"
      ? state.drag.target
      : null,
  );
  const dragging = useSeatingView((state) => state.drag?.active === true);
  const [managingRules, setManagingRules] = useState(false);

  const occupancy = useMemo(
    () =>
      project ? occupancyByTable(project) : new Map<string, TableOccupancy>(),
    [project],
  );
  const summary = useMemo(
    () => (project ? seatingSummary(project) : null),
    [project],
  );
  const groupColors = useMemo(() => {
    const colors = new Map(
      (project?.groups ?? []).map((group) => [group.id, group.color]),
    );
    const byGuest = new Map<string, GroupColor>();
    for (const guest of project?.guests ?? []) {
      const color = colors.get(guest.groupId ?? "");
      if (color) {
        byGuest.set(guest.id, color);
      }
    }
    return byGuest;
  }, [project?.groups, project?.guests]);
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

  const broken = useMemo(
    () => (project ? brokenRules(project) : []),
    [project],
  );
  // The broken rules of each guest who is part of one, by guest id.
  const conflicts = useMemo(() => {
    const byGuest = new Map<string, RuleStatus[]>();
    for (const status of broken) {
      for (const guest of status.guests) {
        byGuest.set(guest.id, [...(byGuest.get(guest.id) ?? []), status]);
      }
    }
    return byGuest;
  }, [broken]);
  const conflictGuestIds = useMemo(
    () => new Set(conflicts.keys()),
    [conflicts],
  );

  useRememberedView(projectId, project);
  useEffect(() => resetSeatingView, []);

  useShortcuts([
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
    {
      hotkey: SHORTCUTS.deselect,
      callback: () => {
        selectGuest(null);
        selectTable(null);
      },
      options: { ignoreInputs: true },
    },
  ]);

  if (!project || !summary) {
    return null;
  }

  const header = (
    <header className="flex flex-col gap-2 border-b px-4 py-3">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h1 id="step-title" className="font-heading text-xl font-semibold">
          {tProject("seating.title")}
        </h1>
        <p className="text-sm text-muted-foreground">
          {tProject("seating.purpose")}
        </p>
      </div>
    </header>
  );

  if (project.guests.length === 0 || project.tables.length === 0) {
    const missing = project.guests.length === 0 ? "noGuests" : "noTables";
    return (
      <section
        aria-labelledby="step-title"
        className="flex min-h-0 flex-1 flex-col"
        data-testid="seating-step"
      >
        {header}
        <EmptyState
          icon={missing === "noGuests" ? <UsersIcon /> : <ArmchairIcon />}
          title={t(`empty.${missing}Title`)}
          body={t(`empty.${missing}Body`)}
        >
          <Button asChild>
            <Link
              to={
                missing === "noGuests" ? STEP_ROUTES.guests : STEP_ROUTES.venue
              }
              params={{ projectId }}
            >
              {t(`empty.${missing}Action`)}
            </Link>
          </Button>
        </EmptyState>
      </section>
    );
  }

  const layer: SeatingLayer = {
    occupancy,
    selectedGuestId,
    selectedTableId,
    groupColors,
    conflictGuestIds,
    dropTarget,
    onSelectTable: selectTable,
    onGuestPointerDown: (guest, pointer) => {
      selectGuest(guest.id);
      if (!readOnly) {
        startGuestDrag(guest.id, pointer);
      }
    },
  };
  // The message about a full table is shown only while the table is full.
  const refused = refusedTableId ? occupancy.get(refusedTableId) : undefined;
  const refusedTable =
    refused && refused.free === 0 ? refused.table.label : null;

  return (
    <section
      aria-labelledby="step-title"
      className={`flex min-h-0 flex-1 flex-col ${dragging ? "cursor-grabbing select-none" : ""}`}
      data-testid="seating-step"
    >
      {header}
      <div className="flex items-center gap-2 border-b px-4 py-2">
        <div className="min-w-0 flex-1">
          <Tip
            name="seating-two-ways"
            title={t("tip.title")}
            dismissLabel={t("tip.dismiss")}
          >
            <p>{t("tip.body")}</p>
          </Tip>
        </div>
        <div className="flex shrink-0 items-center gap-1 self-start">
          <Button
            variant="outline"
            size="sm"
            // A tab that cannot edit may still look at the rules.
            disabled={
              readOnly ? project.rules.length === 0 : project.guests.length < 2
            }
            onClick={() => setManagingRules(true)}
          >
            <ScaleIcon />
            {t("rules.manage", { count: project.rules.length })}
          </Button>
          <ZoomControls project={project} />
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        <GuestPanel
          project={project}
          conflicts={conflicts}
          readOnly={readOnly}
        />
        <div
          className="relative min-w-0 flex-1"
          {...{ [DROP_ZONE_ATTRIBUTE]: "layout" }}
        >
          <VenueCanvas
            project={project}
            warnings={warnings}
            readOnly={readOnly}
            label={t("canvas.label")}
            seating={layer}
          />
        </div>
        <TablePanel
          project={project}
          occupancy={
            selectedTableId ? occupancy.get(selectedTableId) : undefined
          }
          selectedGuestId={selectedGuestId}
          conflicts={conflicts}
          readOnly={readOnly}
        />
      </div>

      <SeatingStatusBar
        summary={summary}
        refusedTable={refusedTable}
        brokenRules={broken.length}
      />
      <RulesDialog
        open={managingRules}
        onOpenChange={setManagingRules}
        readOnly={readOnly}
      />

      <DragGhost project={project} />
    </section>
  );
}

/** The name of the guest being dragged, next to the pointer. */
function DragGhost({ project }: { project: Project }) {
  const drag = useSeatingView((state) => state.drag);
  const guest = drag?.active
    ? project.guests.find((each) => each.id === drag.guestId)
    : undefined;
  if (!drag || !guest) {
    return null;
  }
  return (
    <div
      aria-hidden
      data-testid="drag-ghost"
      className="pointer-events-none fixed z-50 rounded-md border bg-background px-2 py-1 text-sm font-medium shadow-md"
      style={{ left: drag.pointer.x + 12, top: drag.pointer.y + 12 }}
    >
      {fullName(guest)}
    </div>
  );
}

function EmptyState({
  icon,
  title,
  body,
  children,
}: {
  icon: ReactNode;
  title: string;
  body: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <div className="flex max-w-sm flex-col items-center gap-3 rounded-lg border p-6 text-center [&>svg]:size-8 [&>svg]:text-muted-foreground">
        {icon}
        <h2 className="font-heading text-lg font-semibold">{title}</h2>
        <p className="text-sm text-muted-foreground">{body}</p>
        {children}
      </div>
    </div>
  );
}
