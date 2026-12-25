import {
  ArmchairIcon,
  KeyboardIcon,
  MagnetIcon,
  SquareDashedIcon,
  SquarePlusIcon,
} from "lucide-react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Project } from "@/domain/project.ts";
import {
  FIXTURE_PRESETS,
  TABLE_PRESETS,
  type TablePreset,
} from "@/domain/tablePresets.ts";
import { formatLength } from "@/domain/units.ts";
import { currentLanguage } from "@/i18n/index.ts";

import {
  addAreaOfKind,
  addFixtureOfSize,
  addTableFromPreset,
} from "./venueActions.ts";
import { useVenueView } from "./venueView.ts";
import { ToolButton, ZoomControls } from "./ZoomControls.tsx";

/**
 * The tools above the canvas: add an area, a table or a fixture, switch
 * snapping, zoom, and open the list of shortcuts.
 */
export function VenueToolbar({
  project,
  readOnly,
  onShowShortcuts,
}: {
  project: Project;
  readOnly: boolean;
  onShowShortcuts: () => void;
}) {
  const { t } = useTranslation("venue");
  const language = currentLanguage();
  const snap = useVenueView((view) => view.snap);
  const length = (cm: number) =>
    formatLength(cm, project.units, "table", language);

  function presetName(preset: TablePreset): string {
    const { table } = preset;
    const seats = t("tablePresets.seats", { count: table.capacity });
    const name =
      table.shape === "round"
        ? t("tablePresets.round", { size: length(table.diameter) })
        : t(`tablePresets.${preset.kind === "head" ? "head" : "rectangular"}`, {
            width: length(table.width),
            depth: length(table.depth),
          });
    return `${name}, ${seats}`;
  }

  return (
    // A group and not a toolbar: every button is reached with the Tab key,
    // and the Left and Right arrows stay free to move the selected items. The
    // shortcuts leave those two keys to an element with the toolbar role.
    <div
      role="group"
      aria-label={t("toolbar.label")}
      className="flex flex-wrap items-center gap-2 border-b bg-background px-4 py-2"
    >
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" disabled={readOnly}>
            <SquareDashedIcon />
            {t("toolbar.addArea")}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {(["indoor", "outdoor", "covered"] as const).map((kind) => (
            <DropdownMenuItem
              key={kind}
              onSelect={() => addAreaOfKind(kind, t(`defaultNames.${kind}`))}
            >
              <div className="grid">
                <span>{t(`areaKinds.${kind}`)}</span>
                <span className="text-xs text-muted-foreground">
                  {t(`areaKindHints.${kind}`)}
                </span>
              </div>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" disabled={readOnly}>
            <ArmchairIcon />
            {t("toolbar.addTable")}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {TABLE_PRESETS[project.units].map((preset) => (
            <DropdownMenuItem
              key={preset.id}
              onSelect={() =>
                addTableFromPreset(
                  preset,
                  preset.kind === "head"
                    ? t("defaultNames.headTable")
                    : t("defaultNames.table"),
                )
              }
            >
              {presetName(preset)}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" disabled={readOnly}>
            <SquarePlusIcon />
            {t("toolbar.addFixture")}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {FIXTURE_PRESETS.map((preset) => (
            <DropdownMenuItem
              key={preset.id}
              onSelect={() =>
                addFixtureOfSize(t(`fixtures.${preset.id}`), {
                  width: preset.width,
                  depth: preset.depth,
                })
              }
            >
              {t(`fixtures.${preset.id}`)}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <div className="ml-auto flex items-center gap-1">
        <Button
          variant={snap ? "secondary" : "ghost"}
          size="sm"
          aria-pressed={snap}
          onClick={() => useVenueView.setState({ snap: !snap })}
        >
          <MagnetIcon />
          {t("toolbar.snap")}
        </Button>

        <ZoomControls project={project} />
        <ToolButton label={t("toolbar.shortcuts")} onClick={onShowShortcuts}>
          <KeyboardIcon />
        </ToolButton>
      </div>
    </div>
  );
}
