import type { TFunction } from "i18next";

import type { Area, Project } from "@/domain/project.ts";
import { formatLength } from "@/domain/units.ts";

/**
 * The label written in the corner of an area: its name, its kind and its
 * size, such as "Hall · Indoor · 10 m × 8 m". The canvas and the SVG file
 * write the same one.
 */
export function areaLabel(
  t: TFunction<"venue">,
  area: Area,
  units: Project["units"],
  language: string,
): string {
  return t("canvas.areaLabel", {
    name: area.name,
    kind: t(`areaKinds.${area.kind}`),
    width: formatLength(area.width, units, "area", language),
    depth: formatLength(area.depth, units, "area", language),
  });
}
