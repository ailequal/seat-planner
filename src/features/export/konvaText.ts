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

/** The lines of a text as the canvas would draw them. */
export const breakTextLikeCanvas: BreakText = (request) => {
  const node = new Konva.Text({
    text: request.text,
    fontFamily: DRAWING_FONT,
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
};
