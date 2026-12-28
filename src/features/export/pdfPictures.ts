/**
 * Texts that the font of the PDF files cannot print, put into a PDF as
 * pictures.
 *
 * The font holds Latin, Greek and Cyrillic letters. jsPDF prints a character
 * without a glyph as nothing, so a guest called 王小明 would be missing from
 * the guest list, from the cards and from the seating chart, with nothing to
 * say so. Such a text is drawn by the browser instead, with a font of the
 * computer, and goes into the page as a picture at the place and the size
 * the text would have had.
 *
 * The document itself is taught to do this, in the three functions that
 * every text goes through: `text` writes it, `getStringUnitWidth` measures
 * it and `splitTextToSize` breaks it into lines. jsPDF-AutoTable calls the
 * same three, so the cells of a table follow without any change to them.
 * https://github.com/parallax/jsPDF
 * https://github.com/simonbengtsson/jsPDF-AutoTable
 */
import type { jsPDF, TextOptionsLight } from "jspdf";

/**
 * Pixels of a picture for each point of the size of its text: 300 pixels to
 * the inch, which is what a print needs.
 */
const PIXELS_PER_POINT = 300 / 72;
/** The size at which a text is measured, in pixels. */
const MEASURE_SIZE = 100;
/** White space beside a text in its picture, as a part of the font size. */
const SIDE_ROOM = 0.15;

/** Finds the glyph of a character in a font. Zero when the font has none. */
type GlyphOf = (code: number) => number;

/** The glyphs of one style of the font, or `null` when they cannot be read. */
function glyphsOf(
  doc: jsPDF,
  family: string,
  style: "normal" | "bold",
): GlyphOf | null {
  doc.setFont(family, style);
  const { metadata } = doc.getFont() as unknown as {
    metadata?: { characterToGlyph?: GlyphOf };
  };
  return typeof metadata?.characterToGlyph === "function"
    ? (code) => metadata.characterToGlyph?.(code) ?? 0
    : null;
}

/** The text without its last character. A character can take two units. */
export function withoutLastCharacter(text: string): string {
  return Array.from(text).slice(0, -1).join("");
}

/**
 * Makes a document print every text, and returns the test that says whether
 * the font of the document has a glyph for every character of a text.
 *
 * A text that fails the test is drawn as a picture, measured as the browser
 * draws it, and broken into lines by that measure. A mark that joins the
 * letter before it, as in a name typed as "e" and then an accent, fails the
 * test too: the PDF would print it next to its letter.
 *
 * `family` is the name of the font, in the document and in the page. The
 * font must be loaded into the page, or the Latin letters of a picture look
 * different from those around it. When the glyphs of the font cannot be
 * read, the document is left as it is and the test fails for every text.
 */
export function printEveryText(
  doc: jsPDF,
  family: string,
): (text: string) => boolean {
  const before = doc.getFont();
  const regular = glyphsOf(doc, family, "normal");
  const bold = glyphsOf(doc, family, "bold");
  doc.setFont(before.fontName, before.fontStyle);
  if (!regular || !bold) {
    return () => false;
  }

  const known = new Map<string, boolean>();
  const covers = (text: string): boolean => {
    const cached = known.get(text);
    if (cached !== undefined) {
      return cached;
    }
    let covered = true;
    for (let index = 0; index < text.length && covered; index += 1) {
      const code = text.charCodeAt(index);
      const joins = code >= 0x0300 && code <= 0x036f;
      covered = !joins && regular(code) !== 0 && bold(code) !== 0;
    }
    known.set(text, covered);
    return covered;
  };

  const ruler = document.createElement("canvas").getContext("2d");
  if (!ruler) {
    return covers;
  }
  const fontAt = (pixels: number, weight: string) =>
    `${weight === "bold" ? "700" : "400"} ${String(pixels)}px "${family}", sans-serif`;
  /** The width of a text as a part of its font size. */
  const drawnUnits = (text: string, weight: string): number => {
    ruler.font = fontAt(MEASURE_SIZE, weight);
    return ruler.measureText(text).width / MEASURE_SIZE;
  };

  const unitWidth = doc.getStringUnitWidth.bind(doc);
  doc.getStringUnitWidth = (text: string, options?: unknown): number =>
    covers(String(text))
      ? unitWidth(text, options)
      : drawnUnits(String(text), doc.getFont().fontStyle);

  const split = doc.splitTextToSize.bind(doc);
  doc.splitTextToSize = (
    text: string | string[],
    width: number,
    options?: { fontSize?: number },
  ): string[] => {
    const paragraphs = Array.isArray(text) ? text : text.split(/\r\n|\r|\n/);
    // The width in the unit of the measure: parts of the font size.
    const room =
      (width * doc.internal.scaleFactor) /
      (options?.fontSize ?? doc.getFontSize());
    return paragraphs.flatMap((paragraph) =>
      covers(paragraph)
        ? (split(paragraph, width, options) as string[])
        : brokenAt(paragraph, room, (piece) => doc.getStringUnitWidth(piece)),
    );
  };

  /** Puts one line into the page as a picture. */
  const draw = (
    line: string,
    x: number,
    y: number,
    options: TextOptionsLight | undefined,
  ): void => {
    const weight = doc.getFont().fontStyle;
    const size = doc.getFontSize() * PIXELS_PER_POINT;
    ruler.font = fontAt(size, weight);
    const measure = ruler.measureText(line);
    const ascent = Math.ceil(
      Math.max(measure.fontBoundingBoxAscent, measure.actualBoundingBoxAscent),
    );
    const descent = Math.ceil(
      Math.max(
        measure.fontBoundingBoxDescent,
        measure.actualBoundingBoxDescent,
      ),
    );
    const side = Math.ceil(size * SIDE_ROOM);

    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(measure.width) + side * 2;
    canvas.height = ascent + descent;
    const context = canvas.getContext("2d");
    if (!context || canvas.width === 0 || canvas.height === 0) {
      return;
    }
    // A text turned half a circle, as on the far half of a table card.
    const turned = options?.angle === 180;
    if (turned) {
      context.translate(canvas.width, canvas.height);
      context.rotate(Math.PI);
    }
    context.font = fontAt(size, weight);
    context.fillStyle = doc.getTextColor();
    context.textBaseline = "alphabetic";
    context.fillText(line, side, ascent);

    /** Pixels of the picture as a length on the page. */
    const onPage = (pixels: number) =>
      pixels / PIXELS_PER_POINT / doc.internal.scaleFactor;
    const width = onPage(measure.width);
    // A turned text starts at its right end and hangs under its line.
    const left = turned
      ? x - width
      : options?.align === "center"
        ? x - width / 2
        : options?.align === "right"
          ? x - width
          : x;
    const top = y - onPage(turned ? descent : ascent);
    doc.addImage(
      canvas,
      "PNG",
      left - onPage(side),
      top,
      onPage(canvas.width),
      onPage(canvas.height),
      undefined,
      "FAST",
    );
  };

  const write = doc.text.bind(doc);
  doc.text = (
    text: string | string[],
    x: number,
    y: number,
    options?: TextOptionsLight,
    transform?: unknown,
  ): jsPDF => {
    const lines = typeof text === "string" ? [text] : text;
    if (lines.every(covers)) {
      return write(text, x, y, options, transform);
    }
    const lineHeight =
      (doc.getFontSize() / doc.internal.scaleFactor) *
      (options?.lineHeightFactor ?? doc.getLineHeightFactor());
    lines.forEach((line, index) => {
      const lineY = y + index * lineHeight;
      if (covers(line)) {
        write(line, x, lineY, options, transform);
      } else {
        draw(line, x, lineY, options);
      }
    });
    return doc;
  };

  return covers;
}

/**
 * Breaks a text into lines no wider than `room`. A line ends at a space,
 * and inside a word only when the word alone is wider than the room, as in
 * a script that is written without spaces.
 */
function brokenAt(
  text: string,
  room: number,
  widthOf: (piece: string) => number,
): string[] {
  const lines: string[] = [];
  let line = "";
  const add = (piece: string) => {
    if (line !== "" && widthOf((line + piece).trimEnd()) > room) {
      lines.push(line.trimEnd());
      line = piece.trimStart();
    } else {
      line += piece;
    }
  };
  for (const word of text.match(/\S+\s*/g) ?? []) {
    if (widthOf(word.trimEnd()) <= room) {
      add(word);
    } else {
      // The word is cut where a line is full, one character at a time.
      for (const character of Array.from(word)) {
        add(character);
      }
    }
  }
  if (line.trim() !== "") {
    lines.push(line.trimEnd());
  }
  return lines.length > 0 ? lines : [""];
}
