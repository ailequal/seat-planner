/**
 * Breaks a text into lines with Konva itself, the library that draws the
 * canvas.
 *
 * Where a line ends depends on the font and on rules that Konva owns: where
 * a word may break, when a cut text gets "…", how many lines fit a box. The
 * SVG file must break every text where the canvas breaks it, so it asks
 * Konva, and does not carry rules of its own that could differ.
 * https://konvajs.org/api/Konva.Text.html
 */
import Konva from "konva";

import { DRAWING_FONT } from "@/features/venue/layoutStyle.ts";

import type { BreakText } from "./layoutSvg.ts";

/**
 * Breaks a text as the canvas would if it drew with the given font. The
 * browser must know the font already: with a font that is still loading it
 * measures with another one.
 */
export function breakTextIn(fontFamily: string): BreakText {
  return (request) => linesOf(request, fontFamily);
}

/** The lines of a text as the canvas draws them. */
export const breakTextLikeCanvas: BreakText = breakTextIn(DRAWING_FONT);

function linesOf(
  request: Parameters<BreakText>[0],
  fontFamily: string,
): ReturnType<BreakText> {
  const node = new Konva.Text({
    text: request.text,
    fontFamily,
    fontSize: request.fontSize,
    fontStyle: request.bold ? "bold" : "normal",
    lineHeight: request.lineHeight,
    width: request.width,
    height: request.height,
    wrap: "word",
    ellipsis: request.ellipsis,
  });
  try {
    // Konva puts the baseline of a line this far below its middle.
    const sample = node.measureSize("M");
    return {
      lines: node.textArr.map((line) => line.text),
      baselineShift:
        (sample.fontBoundingBoxAscent - sample.fontBoundingBoxDescent) / 2,
    };
  } finally {
    node.destroy();
  }
}
