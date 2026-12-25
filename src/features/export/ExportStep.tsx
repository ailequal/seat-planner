import {
  DownloadIcon,
  FileSpreadsheetIcon,
  UtensilsIcon,
  FileTextIcon,
  IdCardIcon,
  ImageIcon,
  LayoutGridIcon,
  LoaderCircleIcon,
  TentIcon,
} from "lucide-react";
import { type ReactNode, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { expectedGuests } from "@/domain/guests.ts";
import {
  exportChecklist,
  type ExportFile,
  exportFileName,
  layoutBounds,
} from "@/domain/planExport.ts";
import { occupancyByTable } from "@/domain/seating.ts";
import { type PaperSize, UNIT_SETTINGS } from "@/domain/units.ts";
import { Tip } from "@/features/guidance/Tip.tsx";
import { StepScreen } from "@/features/project/StepScreen.tsx";
import { currentLanguage } from "@/i18n/index.ts";
import { downloadBlob } from "@/storage/download.ts";
import { markOpenProjectExported } from "@/store/projectSession.ts";
import { useProject, useProjectStore } from "@/store/projectStore.ts";
import { toast } from "@/features/shell/toast.ts";
import { areaLabel } from "@/features/venue/areaLabel.ts";

import { ExportChecklist } from "./ExportChecklist.tsx";
import {
  cateringDocument,
  type ExportContext,
  guestListDocument,
  layoutDocument,
  layoutDrawing,
  layoutImage,
  placeCardsDocument,
  seatingChartDocument,
  seatingSpreadsheet,
  tableCardsDocument,
  tableListDocument,
} from "./exportFiles.ts";
import { LayoutPreview, type LayoutPreviewHandle } from "./LayoutPreview.tsx";

/** The longest side of the layout image, in pixels. */
const IMAGE_PIXELS = 8000;
/**
 * The longest side of the picture inside the layout PDF, for a plan whose
 * drawing goes in as a picture. An A3 page at 300 dots per inch is about
 * 5000 pixels wide, and a larger picture would only make the file heavy
 * and slow to build.
 */
const PDF_PIXELS = 5000;

/**
 * Step 4: export. A checklist says what is still unfinished, then each file
 * has its own download: the layout as a PDF, an image and a drawing, the guest
 * list, the tables, the seating chart, the place cards, the table cards and
 * the catering sheet as PDF, and the seating as a spreadsheet.
 *
 * Every file is made in the browser. A read-only tab can export too, since
 * exporting changes nothing in the plan.
 */
export function ExportStep({ projectId }: { projectId: string }) {
  const { t } = useTranslation("export");
  const { t: tVenue } = useTranslation("venue");
  const project = useProject();
  const preview = useRef<LayoutPreviewHandle>(null);
  const [chosenPaper, setChosenPaper] = useState<PaperSize | null>(null);
  /** The file that is being made, which can take a moment for a PDF. */
  const [busy, setBusy] = useState<ExportFile | null>(null);
  /** Whether the place cards carry the meal of the guest. */
  const [mealOnCards, setMealOnCards] = useState(true);

  const occupancy = useMemo(
    () => (project ? occupancyByTable(project) : new Map()),
    [project],
  );
  const bounds = useMemo(
    () => (project ? layoutBounds(project) : null),
    [project],
  );

  if (!project) {
    return null;
  }
  const settings = UNIT_SETTINGS[project.units];
  const paper = chosenPaper ?? settings.paperSizes[0] ?? "a4";
  const checklist = exportChecklist(project, settings.tightSeatingCm);
  // A guest who is not coming gets no place card.
  const someMeal = expectedGuests(project).some(
    (guest) => (guest.meal ?? "").trim() !== "",
  );
  const language = currentLanguage();
  const context: ExportContext = {
    t,
    language,
    // The region of the browser, when it matches the language of the
    // interface: British English writes "12 June", American "June 12".
    locale:
      navigator.languages.find((tag) =>
        tag.toLowerCase().startsWith(language),
      ) ?? language,
    areaKinds: {
      indoor: tVenue("areaKinds.indoor"),
      outdoor: tVenue("areaKinds.outdoor"),
      covered: tVenue("areaKinds.covered"),
    },
    areaLabel: (area) => areaLabel(tVenue, area, project.units, language),
    occupancyLabel: (seated, capacity) =>
      tVenue("canvas.occupancy", { seated, capacity }),
  };

  /** Makes a file, hands it to the browser and reports how it went. */
  async function download(
    file: ExportFile,
    build: () => Blob | Promise<Blob>,
  ): Promise<void> {
    if (!project) {
      return;
    }
    setBusy(file);
    try {
      // Drawing a large layout keeps the page busy. The browser gets one
      // frame first, so the button shows that the file is being made.
      await new Promise((resolve) =>
        requestAnimationFrame(() => setTimeout(resolve, 0)),
      );
      const name = exportFileName(project.name, file);
      downloadBlob(name, await build());
      // A long file can finish after the user opened another project.
      if (useProjectStore.getState().project?.id === project.id) {
        markOpenProjectExported();
      }
      toast.success(t("status.done", { file: name }));
    } catch (error) {
      console.error(error);
      toast.error(t("status.failed"));
    } finally {
      setBusy(null);
    }
  }

  /** The layout at print resolution. Fails when there is nothing to draw. */
  function drawing(maxPixels: number): HTMLCanvasElement {
    const canvas = preview.current?.toCanvas(maxPixels);
    if (!canvas) {
      throw new Error("The layout is not drawn yet.");
    }
    return canvas;
  }

  return (
    <StepScreen step="export" projectId={projectId}>
      <Tip
        name="export-files"
        title={t("tip.title")}
        dismissLabel={t("tip.dismiss")}
      >
        <p>{t("tip.body")}</p>
      </Tip>

      <ExportChecklist checklist={checklist} projectId={projectId} />

      <div className="grid gap-1.5">
        <Label htmlFor="paper-size">{t("paper.label")}</Label>
        <select
          id="paper-size"
          value={paper}
          aria-describedby="paper-size-hint"
          onChange={(event) => setChosenPaper(event.target.value as PaperSize)}
          className="h-9 w-48 rounded-md border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {settings.paperSizes.map((size) => (
            <option key={size} value={size}>
              {t(`paper.${size}`)}
            </option>
          ))}
        </select>
        <p id="paper-size-hint" className="text-sm text-muted-foreground">
          {t("paper.hint")}
        </p>
      </div>

      <ExportCard
        icon={<ImageIcon />}
        title={t("layout.title")}
        body={t("layout.body")}
        actions={
          <>
            <DownloadButton
              label={t("layout.pdf")}
              working={busy === "layoutPdf"}
              blocked={busy !== null}
              disabled={bounds === null}
              onClick={() =>
                void download("layoutPdf", () => {
                  if (!bounds) {
                    throw new Error("The venue is empty.");
                  }
                  return layoutDocument(
                    project,
                    occupancy,
                    () => drawing(PDF_PIXELS),
                    bounds,
                    paper,
                    context,
                  );
                })
              }
            />
            <DownloadButton
              label={t("layout.image")}
              working={busy === "layoutImage"}
              blocked={busy !== null}
              disabled={bounds === null}
              onClick={() =>
                void download("layoutImage", () =>
                  layoutImage(drawing(IMAGE_PIXELS)),
                )
              }
            />
            <DownloadButton
              label={t("layout.svg")}
              working={busy === "layoutSvg"}
              blocked={busy !== null}
              disabled={bounds === null}
              onClick={() =>
                void download("layoutSvg", () => {
                  if (!bounds) {
                    throw new Error("The venue is empty.");
                  }
                  return layoutDrawing(project, occupancy, bounds, context);
                })
              }
            />
          </>
        }
      >
        {bounds ? (
          <LayoutPreview
            ref={preview}
            project={project}
            occupancy={occupancy}
            bounds={bounds}
            label={t("layout.preview")}
          />
        ) : (
          <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
            {t("layout.empty")}
          </p>
        )}
        <p className="text-sm text-muted-foreground">{t("layout.formats")}</p>
      </ExportCard>

      <div className="grid gap-6 md:grid-cols-2">
        <ExportCard
          icon={<FileTextIcon />}
          title={t("guestList.title")}
          body={t("guestList.body")}
          actions={
            <DownloadButton
              label={t("guestList.action")}
              working={busy === "guestsPdf"}
              blocked={busy !== null}
              onClick={() =>
                void download("guestsPdf", () =>
                  guestListDocument(project, paper, context),
                )
              }
            />
          }
        />
        <ExportCard
          icon={<FileTextIcon />}
          title={t("tableList.title")}
          body={t("tableList.body")}
          actions={
            <DownloadButton
              label={t("tableList.action")}
              working={busy === "tablesPdf"}
              blocked={busy !== null}
              onClick={() =>
                void download("tablesPdf", () =>
                  tableListDocument(project, paper, context),
                )
              }
            />
          }
        />
        <ExportCard
          icon={<LayoutGridIcon />}
          title={t("seatingChart.title")}
          body={t("seatingChart.body")}
          actions={
            <DownloadButton
              label={t("seatingChart.action")}
              working={busy === "seatingChartPdf"}
              blocked={busy !== null}
              onClick={() =>
                void download("seatingChartPdf", () =>
                  seatingChartDocument(project, paper, context),
                )
              }
            />
          }
        />
        <ExportCard
          icon={<IdCardIcon />}
          title={t("placeCards.title")}
          body={t("placeCards.body")}
          actions={
            <DownloadButton
              label={t("placeCards.action")}
              working={busy === "placeCardsPdf"}
              blocked={busy !== null}
              onClick={() =>
                void download("placeCardsPdf", () =>
                  placeCardsDocument(project, paper, context, mealOnCards),
                )
              }
            />
          }
        >
          {someMeal && (
            <div className="flex items-center gap-2">
              <Checkbox
                id="cards-with-meal"
                checked={mealOnCards}
                onCheckedChange={(checked) => setMealOnCards(checked === true)}
              />
              <Label htmlFor="cards-with-meal">
                {t("placeCards.withMeal")}
              </Label>
            </div>
          )}
        </ExportCard>
        <ExportCard
          icon={<TentIcon />}
          title={t("tableCards.title")}
          body={t("tableCards.body")}
          actions={
            <DownloadButton
              label={t("tableCards.action")}
              working={busy === "tableCardsPdf"}
              blocked={busy !== null}
              onClick={() =>
                void download("tableCardsPdf", () =>
                  tableCardsDocument(project, paper, context),
                )
              }
            />
          }
        />
        <ExportCard
          icon={<UtensilsIcon />}
          title={t("catering.title")}
          body={t("catering.body")}
          actions={
            <DownloadButton
              label={t("catering.action")}
              working={busy === "cateringPdf"}
              blocked={busy !== null}
              onClick={() =>
                void download("cateringPdf", () =>
                  cateringDocument(project, paper, context),
                )
              }
            />
          }
        />
        <ExportCard
          icon={<FileSpreadsheetIcon />}
          title={t("spreadsheet.title")}
          body={t("spreadsheet.body")}
          actions={
            <DownloadButton
              label={t("spreadsheet.action")}
              working={busy === "seatingCsv"}
              blocked={busy !== null}
              onClick={() =>
                void download("seatingCsv", () => seatingSpreadsheet(project))
              }
            />
          }
        />
      </div>

      <p role="status" className="sr-only">
        {busy !== null ? t("status.preparing") : ""}
      </p>
    </StepScreen>
  );
}

/** A button that makes one file. It spins while that file is being made. */
function DownloadButton({
  label,
  working,
  blocked,
  disabled = false,
  onClick,
}: {
  label: string;
  /** This file is being made. */
  working: boolean;
  /** Some file is being made, so no other can start. */
  blocked: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      variant="outline"
      disabled={disabled || blocked}
      aria-busy={working}
      onClick={onClick}
    >
      {working ? (
        <LoaderCircleIcon className="animate-spin" />
      ) : (
        <DownloadIcon />
      )}
      {label}
    </Button>
  );
}

/** One kind of file: what it holds, an optional preview and its downloads. */
function ExportCard({
  icon,
  title,
  body,
  actions,
  children,
}: {
  icon: ReactNode;
  title: string;
  body: string;
  actions: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex items-center gap-2 [&>svg]:size-5 [&>svg]:text-muted-foreground">
        {icon}
        <h2 className="font-heading text-lg font-semibold">{title}</h2>
      </div>
      <p className="text-sm text-muted-foreground">{body}</p>
      {children}
      <div className="mt-auto flex flex-wrap gap-2">{actions}</div>
    </section>
  );
}
