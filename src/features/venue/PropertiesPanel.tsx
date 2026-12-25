import {
  CopyIcon,
  MinusIcon,
  PlusIcon,
  RotateCwIcon,
  Trash2Icon,
  TriangleAlertIcon,
} from "lucide-react";
import { type KeyboardEvent, useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type {
  Area,
  AreaKind,
  Fixture,
  Project,
  Table,
} from "@/domain/project.ts";
import { TABLE_LIMITS } from "@/domain/tablePresets.ts";
import { formatLength, UNIT_SETTINGS } from "@/domain/units.ts";
import {
  type TableChange,
  updateArea,
  updateFixture,
  updateTable,
} from "@/domain/venueEdit.ts";
import {
  areaOfTable,
  edgePerSeat,
  type VenueWarnings,
} from "@/domain/venueGeometry.ts";
import { currentLanguage } from "@/i18n/index.ts";
import { editProject } from "@/store/projectStore.ts";
import { useCommitOnLeave } from "@/features/shell/pendingInput.ts";
import { toast } from "@/features/shell/toast.ts";

import { LengthField, NumberInput } from "./LengthField.tsx";
import { rotateSelection } from "./venueActions.ts";

/**
 * The panel on the right of the venue. It shows the properties of the
 * selected item and changes them. Everything the canvas can do to an item
 * can also be done here, with the keyboard.
 */
export function PropertiesPanel({
  project,
  selection,
  warnings,
  readOnly,
  onDuplicate,
  onDelete,
}: {
  project: Project;
  selection: string[];
  warnings: VenueWarnings;
  readOnly: boolean;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation("venue");
  const [onlyId] = selection.length === 1 ? selection : [];
  const area = project.areas.find((candidate) => candidate.id === onlyId);
  const table = project.tables.find((candidate) => candidate.id === onlyId);
  const fixture = project.fixtures.find((candidate) => candidate.id === onlyId);
  const canRotate = selection.some(
    (id) =>
      project.tables.some((candidate) => candidate.id === id) ||
      project.fixtures.some((candidate) => candidate.id === id),
  );

  return (
    <aside
      aria-label={t("panel.title")}
      data-testid="properties-panel"
      className="flex w-72 shrink-0 flex-col gap-4 overflow-y-auto border-l bg-background p-4"
    >
      <h2 className="font-heading text-base font-semibold">
        {area
          ? t("panel.area")
          : table
            ? t("panel.table")
            : fixture
              ? t("panel.fixture")
              : t("panel.title")}
      </h2>

      {selection.length === 0 && (
        <p className="text-sm text-muted-foreground">
          {t("panel.nothingSelected")}
        </p>
      )}
      {selection.length > 1 && (
        <p className="text-sm">
          {t("panel.multiple", { count: selection.length })}
        </p>
      )}

      {/* The key gives each item its own fields, so a draft never leaks. */}
      {area && (
        <AreaFields
          key={area.id}
          area={area}
          project={project}
          readOnly={readOnly}
        />
      )}
      {table && (
        <TableFields
          key={table.id}
          table={table}
          project={project}
          warnings={warnings}
          readOnly={readOnly}
        />
      )}
      {fixture && (
        <FixtureFields
          key={fixture.id}
          fixture={fixture}
          project={project}
          overlapping={warnings.overlapping.has(fixture.id)}
          readOnly={readOnly}
        />
      )}

      {selection.length > 0 && (
        <div className="mt-auto flex flex-wrap gap-2 border-t pt-4">
          <Button
            variant="outline"
            size="sm"
            onClick={onDuplicate}
            disabled={readOnly}
          >
            <CopyIcon />
            {t("panel.duplicate")}
          </Button>
          {canRotate && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => rotateSelection(15)}
              disabled={readOnly}
            >
              <RotateCwIcon />
              {t("panel.rotate")}
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={onDelete}
            disabled={readOnly}
          >
            <Trash2Icon />
            {t("panel.delete")}
          </Button>
        </div>
      )}
    </aside>
  );
}

/** A warning line with an icon. */
function Warning({ children }: { children: string }) {
  return (
    <p className="flex items-start gap-2 text-sm text-amber-700">
      <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
      {children}
    </p>
  );
}

/** A text field that commits on blur or Enter and gives up on Escape. */
function TextField({
  label,
  value,
  onCommit,
  disabled,
}: {
  label: string;
  value: string;
  onCommit: (value: string) => void;
  disabled: boolean;
}) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);

  function commit() {
    if (draft === null) {
      return;
    }
    const typed = draft.replace(/\s+/g, " ").trim();
    setDraft(null);
    if (typed !== "" && typed !== value) {
      onCommit(typed);
    }
  }

  useCommitOnLeave(commit);

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.currentTarget.blur();
    } else if (event.key === "Escape") {
      setDraft(null);
      const input = event.currentTarget;
      requestAnimationFrame(() => input.blur());
    }
  }

  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        value={draft ?? value}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={onKeyDown}
        maxLength={60}
        disabled={disabled}
        className="h-8"
      />
    </div>
  );
}

/** The two position fields shared by every kind of item. */
function PositionFields({
  x,
  y,
  units,
  onCommit,
  disabled,
}: {
  x: number;
  y: number;
  units: Project["units"];
  onCommit: (position: { x?: number; y?: number }) => void;
  disabled: boolean;
}) {
  const { t } = useTranslation("venue");
  return (
    <>
      <LengthField
        label={t("panel.positionX")}
        value={x}
        units={units}
        kind="area"
        onCommit={(value) => onCommit({ x: value })}
        disabled={disabled}
      />
      <LengthField
        label={t("panel.positionY")}
        value={y}
        units={units}
        kind="area"
        onCommit={(value) => onCommit({ y: value })}
        disabled={disabled}
      />
    </>
  );
}

function AreaFields({
  area,
  project,
  readOnly,
}: {
  area: Area;
  project: Project;
  readOnly: boolean;
}) {
  const { t } = useTranslation("venue");
  const kindId = useId();
  const change = (update: Partial<Omit<Area, "id">>) =>
    editProject((current) => updateArea(current, area.id, update));

  return (
    <>
      <TextField
        label={t("panel.name")}
        value={area.name}
        onCommit={(name) => change({ name })}
        disabled={readOnly}
      />
      <div className="grid gap-1.5">
        <Label htmlFor={kindId}>{t("panel.kind")}</Label>
        <Select
          value={area.kind}
          onValueChange={(kind) => change({ kind: kind as AreaKind })}
          disabled={readOnly}
        >
          <SelectTrigger id={kindId} className="h-8 w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(["indoor", "outdoor", "covered"] as const).map((kind) => (
              <SelectItem key={kind} value={kind}>
                {t(`areaKinds.${kind}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-sm text-muted-foreground">
          {t(`areaKindHints.${area.kind}`)}
        </p>
      </div>
      <LengthField
        label={t("panel.width")}
        value={area.width}
        units={project.units}
        kind="area"
        onCommit={(width) => change({ width })}
        disabled={readOnly}
      />
      <LengthField
        label={t("panel.depth")}
        value={area.depth}
        units={project.units}
        kind="area"
        onCommit={(depth) => change({ depth })}
        disabled={readOnly}
      />
      <PositionFields
        x={area.x}
        y={area.y}
        units={project.units}
        onCommit={change}
        disabled={readOnly}
      />
    </>
  );
}

function FixtureFields({
  fixture,
  project,
  overlapping,
  readOnly,
}: {
  fixture: Fixture;
  project: Project;
  overlapping: boolean;
  readOnly: boolean;
}) {
  const { t } = useTranslation("venue");
  const change = (update: Partial<Omit<Fixture, "id">>) =>
    editProject((current) => updateFixture(current, fixture.id, update));

  return (
    <>
      {overlapping && <Warning>{t("warnings.overlap")}</Warning>}
      <TextField
        label={t("panel.label")}
        value={fixture.label}
        onCommit={(label) => change({ label })}
        disabled={readOnly}
      />
      <LengthField
        label={t("panel.width")}
        value={fixture.width}
        units={project.units}
        kind="table"
        onCommit={(width) => change({ width })}
        disabled={readOnly}
      />
      <LengthField
        label={t("panel.depth")}
        value={fixture.depth}
        units={project.units}
        kind="table"
        onCommit={(depth) => change({ depth })}
        disabled={readOnly}
      />
      <RotationField
        value={fixture.rotation}
        onCommit={(rotation) => change({ rotation })}
        disabled={readOnly}
      />
      <PositionFields
        x={fixture.x}
        y={fixture.y}
        units={project.units}
        onCommit={change}
        disabled={readOnly}
      />
    </>
  );
}

function RotationField({
  value,
  onCommit,
  disabled,
}: {
  value: number;
  onCommit: (degrees: number) => void;
  disabled: boolean;
}) {
  const { t } = useTranslation("venue");
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{t("panel.rotation")}</Label>
      <NumberInput
        id={id}
        shown={String(Math.round(value * 10) / 10)}
        suffix={t("panel.degrees")}
        example="45"
        disabled={disabled}
        onCommit={onCommit}
      />
    </div>
  );
}

function TableFields({
  table,
  project,
  warnings,
  readOnly,
}: {
  table: Table;
  project: Project;
  warnings: VenueWarnings;
  readOnly: boolean;
}) {
  const { t } = useTranslation("venue");
  const language = currentLanguage();
  const seatsId = useId();
  const sidesId = useId();
  const endsId = useId();
  const area = areaOfTable(project.areas, table);
  const limit = UNIT_SETTINGS[project.units].tightSeatingCm;

  /** Applies a change, and explains why when the seats cannot be removed. */
  function change(update: TableChange) {
    let refused: number | null = null;
    editProject((current) => {
      const result = updateTable(current, table.id, update);
      if (result.ok) {
        return result.change;
      }
      if (result.reason === "guests-seated") {
        refused = result.seated;
      }
      return null;
    });
    if (refused !== null) {
      toast.error(t("messages.guestsSeated", { count: refused }));
    }
  }

  return (
    <>
      <div className="grid gap-1.5 text-sm text-muted-foreground">
        <p>
          {area ? t("panel.inArea", { name: area.name }) : t("panel.noArea")}
        </p>
        <p>
          {t("panel.edgePerSeat", {
            length: formatLength(
              edgePerSeat(table),
              project.units,
              "table",
              language,
            ),
          })}
        </p>
      </div>
      {warnings.overlapping.has(table.id) && (
        <Warning>{t("warnings.overlap")}</Warning>
      )}
      {warnings.outsideAreas.has(table.id) && (
        <Warning>{t("warnings.outside")}</Warning>
      )}
      {warnings.tightSeating.has(table.id) && (
        <Warning>
          {t("warnings.tight", {
            limit: formatLength(limit, project.units, "table", language),
          })}
        </Warning>
      )}

      <TextField
        label={t("panel.label")}
        value={table.label}
        onCommit={(label) => change({ label })}
        disabled={readOnly}
      />

      <div className="grid gap-1.5">
        <Label htmlFor={seatsId}>{t("panel.seats")}</Label>
        <div className="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={t("panel.fewerSeats")}
            disabled={readOnly || table.capacity <= TABLE_LIMITS.minCapacity}
            onClick={() => change({ capacity: table.capacity - 1 })}
          >
            <MinusIcon />
          </Button>
          <NumberInput
            id={seatsId}
            shown={String(table.capacity)}
            suffix=""
            example="8"
            disabled={readOnly}
            onCommit={(capacity) => change({ capacity })}
          />
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={t("panel.moreSeats")}
            disabled={readOnly || table.capacity >= TABLE_LIMITS.maxCapacity}
            onClick={() => change({ capacity: table.capacity + 1 })}
          >
            <PlusIcon />
          </Button>
        </div>
      </div>

      {table.shape === "round" ? (
        <LengthField
          label={t("panel.diameter")}
          value={table.diameter}
          units={project.units}
          kind="table"
          onCommit={(diameter) => change({ diameter })}
          disabled={readOnly}
        />
      ) : (
        <>
          <LengthField
            label={t("panel.width")}
            value={table.width}
            units={project.units}
            kind="table"
            onCommit={(width) => change({ width })}
            disabled={readOnly}
          />
          <LengthField
            label={t("panel.depth")}
            value={table.depth}
            units={project.units}
            kind="table"
            onCommit={(depth) => change({ depth })}
            disabled={readOnly}
          />
          <div className="grid gap-1.5">
            <Label htmlFor={sidesId}>{t("panel.seatedSides")}</Label>
            <Select
              value={table.seatedSides}
              onValueChange={(sides) =>
                change({ seatedSides: sides as "both" | "one" })
              }
              disabled={readOnly}
            >
              <SelectTrigger id={sidesId} className="h-8 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="both">{t("panel.bothSides")}</SelectItem>
                <SelectItem value="one">{t("panel.oneSide")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox
              id={endsId}
              checked={table.endSeats}
              onCheckedChange={(checked) =>
                change({ endSeats: checked === true })
              }
              disabled={readOnly}
            />
            <Label htmlFor={endsId}>{t("panel.endSeats")}</Label>
          </div>
        </>
      )}

      <RotationField
        value={table.rotation}
        onCommit={(rotation) => change({ rotation })}
        disabled={readOnly}
      />
      <PositionFields
        x={table.x}
        y={table.y}
        units={project.units}
        onCommit={change}
        disabled={readOnly}
      />
    </>
  );
}
