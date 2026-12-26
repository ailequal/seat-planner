/**
 * Helpers that read the files the application exports.
 *
 * A PDF is checked by what it prints, not by its bytes. The text of a PDF
 * made with an embedded font is stored as glyph numbers, next to a table
 * that maps each glyph back to its character. `pdfText` applies that table,
 * so a test can ask whether "Zoë Álvarez" is really in the file. If the
 * font were missing a letter, or not embedded, the name would not come back.
 */
import { readFile, writeFile } from "node:fs/promises";
import { inflateSync } from "node:zlib";

import { type Download, type Page, test } from "@playwright/test";

/** A file the browser downloaded. */
export interface SavedFile {
  fileName: string;
  bytes: Buffer;
}

/** Runs an action that starts a download and returns the downloaded file. */
export async function downloadFrom(
  page: Page,
  trigger: () => Promise<void>,
): Promise<SavedFile> {
  const pending = page.waitForEvent("download");
  await trigger();
  const download: Download = await pending;
  const file = {
    fileName: download.suggestedFilename(),
    bytes: await readFile(await download.path()),
  };
  // Kept in the folder of the test, so a person can open what was tested.
  await writeFile(test.info().outputPath(file.fileName), file.bytes).catch(
    () => {
      // The copy is a convenience. The checks work on the bytes in memory.
    },
  );
  return file;
}

/** The streams of a PDF as text, unpacked when they are compressed. */
function pdfStreams(pdf: Buffer): string[] {
  const streams: string[] = [];
  let from = 0;
  for (;;) {
    const start = pdf.indexOf("stream", from, "latin1");
    if (start === -1) {
      break;
    }
    const end = pdf.indexOf("endstream", start, "latin1");
    if (end === -1) {
      break;
    }
    // The data starts after the line break that follows the keyword.
    let dataStart = start + "stream".length;
    if (pdf[dataStart] === 0x0d) dataStart += 1;
    if (pdf[dataStart] === 0x0a) dataStart += 1;
    const data = pdf.subarray(dataStart, end);
    try {
      streams.push(inflateSync(data).toString("latin1"));
    } catch {
      streams.push(data.toString("latin1"));
    }
    from = end + "endstream".length;
  }
  return streams;
}

/**
 * The text a PDF prints, one string per piece of text, in drawing order.
 *
 * Works for the PDFs of this application: text set in an embedded TrueType
 * font, written as hexadecimal glyph numbers.
 */
export function pdfText(pdf: Buffer): string[] {
  const streams = pdfStreams(pdf);
  const characters = glyphCharacters(streams);

  const pieces: string[] = [];
  for (const stream of streams) {
    for (const [, hex] of stream.matchAll(/<([0-9a-fA-F]+)>\s*Tj/g)) {
      pieces.push(decoded(characters, hex ?? ""));
    }
  }
  return pieces;
}

/** The glyph to character tables of the embedded fonts. */
function glyphCharacters(streams: string[]): Map<string, string> {
  const characters = new Map<string, string>();
  for (const stream of streams) {
    for (const block of stream.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
      for (const [, glyph, unicode] of (block[1] ?? "").matchAll(
        /<([0-9a-fA-F]{4})>\s*<([0-9a-fA-F]+)>/g,
      )) {
        if (glyph && unicode) {
          const codes = unicode.match(/.{4}/g) ?? [];
          characters.set(
            glyph.toLowerCase(),
            String.fromCharCode(...codes.map((code) => parseInt(code, 16))),
          );
        }
      }
    }
  }
  return characters;
}

/** The text of a run of glyph numbers. */
function decoded(characters: Map<string, string>, hex: string): string {
  return (hex.match(/.{4}/g) ?? [])
    .map((glyph) => characters.get(glyph.toLowerCase()) ?? "\uFFFD")
    .join("");
}

/** A piece of text of a PDF with where and how it is printed. */
export interface PdfTextRun {
  text: string;
  /** The page, counted from 1. */
  page: number;
  /** Where the text starts, in points from the left and the bottom edge. */
  x: number;
  y: number;
  /** The font size in points. */
  size: number;
  /** True for a text that is printed upside down. */
  turned: boolean;
}

/** A matrix of a PDF, as the six numbers of `cm` and `Tm`. */
type Matrix = [number, number, number, number, number, number];

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

/** The matrix that applies `first` and then `second`. */
function combined(first: Matrix, second: Matrix): Matrix {
  const [a, b, c, d, e, f] = first;
  const [g, h, i, j, k, l] = second;
  return [
    a * g + b * i,
    a * h + b * j,
    c * g + d * i,
    c * h + d * j,
    e * g + f * i + k,
    e * h + f * j + l,
  ];
}

/**
 * The text a PDF prints, with the page, the place and the size of each
 * piece, in drawing order. The place and the size are those on the page:
 * the matrices that a drawing sets around its texts are applied.
 *
 * Works for the PDFs of this application, where every page with text has
 * one content stream, and text is placed with `Td`, `Tm` and `T*` inside
 * the matrices of `q`, `cm` and `Q`.
 */
export function pdfTextRuns(pdf: Buffer): PdfTextRun[] {
  const streams = pdfStreams(pdf);
  const characters = glyphCharacters(streams);
  const number = "(-?[\\d.]+)";
  const six = Array.from({ length: 6 }, () => number).join("\\s+");
  const alone = (name: string) => `(?<![\\w./<])(${name})(?![\\w.*>])`;
  const operator = new RegExp(
    [
      `${six}\\s+cm(?!\\w)`,
      `${six}\\s+Tm(?!\\w)`,
      `${number}\\s+${number}\\s+Td(?!\\w)`,
      `${number}\\s+Tf(?!\\w)`,
      `${number}\\s+TL(?!\\w)`,
      `<([0-9a-fA-F]+)>\\s*Tj`,
      `(T\\*)`,
      alone("BT"),
      alone("q"),
      alone("Q"),
    ].join("|"),
    "g",
  );

  const runs: PdfTextRun[] = [];
  let page = 0;
  for (const stream of streams) {
    if (!/\bBT\b[\s\S]*?Tj[\s\S]*?\bET\b/.test(stream)) {
      continue;
    }
    page += 1;
    let current: Matrix = IDENTITY;
    const saved: Matrix[] = [];
    let text: Matrix = IDENTITY;
    let size = 0;
    let leading = 0;
    for (const match of stream.matchAll(operator)) {
      const values = match.slice(1).map((value) => Number(value));
      const given = (from: number) => match[from + 1] !== undefined;
      if (given(0)) {
        current = combined(values.slice(0, 6) as Matrix, current);
      } else if (given(6)) {
        text = values.slice(6, 12) as Matrix;
      } else if (given(12)) {
        text = combined([1, 0, 0, 1, values[12] ?? 0, values[13] ?? 0], text);
      } else if (given(14)) {
        size = values[14] ?? 0;
      } else if (given(15)) {
        leading = values[15] ?? 0;
      } else if (given(16)) {
        const [a, b, c, d, x, y] = combined(text, current);
        runs.push({
          text: decoded(characters, match[17] ?? ""),
          page,
          x,
          y,
          size: size * Math.sqrt(Math.abs(a * d - b * c)),
          turned: a < 0 && d < 0,
        });
      } else if (given(17)) {
        text = combined([1, 0, 0, 1, 0, -leading], text);
      } else if (given(18)) {
        text = IDENTITY;
      } else if (given(19)) {
        saved.push(current);
      } else if (given(20)) {
        current = saved.pop() ?? IDENTITY;
      }
    }
  }
  return runs;
}

/** A text of a PDF that is drawn as an outline, without a filling. */
export interface PdfTextOutline {
  text: string;
  /** How wide the line of the outline is on the page, in points. */
  width: number;
  /** The font size on the page, in points. */
  size: number;
}

/**
 * The texts a PDF draws as an outline, with the width of that line and the
 * size of the letters, both as they come out on the page.
 *
 * A PDF scales a line with the matrices of `cm` only. The matrix of a text,
 * `Tm`, makes the letters larger or smaller and leaves the line as it is.
 */
export function pdfTextOutlines(pdf: Buffer): PdfTextOutline[] {
  const streams = pdfStreams(pdf);
  const characters = glyphCharacters(streams);
  const number = "(-?[\\d.]+)";
  const six = Array.from({ length: 6 }, () => number).join("\\s+");
  const alone = (name: string) => `(?<![\\w./<])(${name})(?![\\w.*>])`;
  const operator = new RegExp(
    [
      `${six}\\s+cm(?!\\w)`,
      `${six}\\s+Tm(?!\\w)`,
      `${number}\\s+Tf(?!\\w)`,
      `${number}\\s+w(?!\\w)`,
      `${number}\\s+Tr(?!\\w)`,
      `<([0-9a-fA-F]+)>\\s*Tj`,
      alone("BT"),
      alone("q"),
      alone("Q"),
    ].join("|"),
    "g",
  );
  const scale = ([a, b, c, d]: Matrix) => Math.sqrt(Math.abs(a * d - b * c));

  const outlines: PdfTextOutline[] = [];
  for (const stream of streams) {
    if (!/\bBT\b[\s\S]*?Tj[\s\S]*?\bET\b/.test(stream)) {
      continue;
    }
    let state = { matrix: IDENTITY, lineWidth: 1, mode: 0 };
    const saved: (typeof state)[] = [];
    let text: Matrix = IDENTITY;
    let size = 0;
    for (const match of stream.matchAll(operator)) {
      const values = match.slice(1).map((value) => Number(value));
      const given = (from: number) => match[from + 1] !== undefined;
      if (given(0)) {
        state = {
          ...state,
          matrix: combined(values.slice(0, 6) as Matrix, state.matrix),
        };
      } else if (given(6)) {
        text = values.slice(6, 12) as Matrix;
      } else if (given(12)) {
        size = values[12] ?? 0;
      } else if (given(13)) {
        state = { ...state, lineWidth: values[13] ?? 0 };
      } else if (given(14)) {
        state = { ...state, mode: values[14] ?? 0 };
      } else if (given(15)) {
        // Mode 1 draws the outline of the letters and does not fill them.
        if (state.mode === 1) {
          outlines.push({
            text: decoded(characters, match[16] ?? ""),
            width: state.lineWidth * scale(state.matrix),
            size: size * scale(combined(text, state.matrix)),
          });
        }
      } else if (given(16)) {
        text = IDENTITY;
      } else if (given(17)) {
        saved.push(state);
      } else if (given(18)) {
        state = saved.pop() ?? state;
      }
    }
  }
  return outlines;
}

/**
 * How many pictures a PDF holds. A picture with see-through parts is stored
 * with a second image, its mask, which is not counted.
 */
export function pdfImageCount(pdf: Buffer): number {
  const text = pdf.toString("latin1");
  const images = text.match(/\/Subtype\s*\/Image\b/g) ?? [];
  const masks = text.match(/\/SMask\s+\d+\s+\d+\s+R/g) ?? [];
  return images.length - masks.length;
}

/** The number of pages of a PDF. */
export function pdfPageCount(pdf: Buffer): number {
  return (pdf.toString("latin1").match(/\/Type\s*\/Page(?!s)/g) ?? []).length;
}

/** The size of the first page of a PDF in points, rounded. */
export function pdfPageSize(pdf: Buffer): { width: number; height: number } {
  const match = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(
    pdf.toString("latin1"),
  );
  return {
    width: Math.round(Number(match?.[1])),
    height: Math.round(Number(match?.[2])),
  };
}

/** The size of a PNG image in pixels, read from its header. */
export function pngSize(png: Buffer): { width: number; height: number } {
  const signature = png.subarray(0, 8).toString("latin1");
  if (signature !== "\x89PNG\r\n\x1a\n") {
    throw new Error("The file is not a PNG image.");
  }
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

/**
 * Decodes an image in the browser and counts its different colors on a
 * coarse grid. A blank image has one color.
 */
export function countColors(page: Page, image: Buffer): Promise<number> {
  return page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes]));
    const canvas = document.createElement("canvas");
    canvas.width = 300;
    canvas.height = Math.max(
      1,
      Math.round((300 * bitmap.height) / bitmap.width),
    );
    const context = canvas.getContext("2d");
    if (!context) {
      return 0;
    }
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    const colors = new Set<number>();
    for (let index = 0; index < data.length; index += 4) {
      colors.add(
        ((data[index] ?? 0) << 16) |
          ((data[index + 1] ?? 0) << 8) |
          (data[index + 2] ?? 0),
      );
    }
    return colors.size;
  }, image.toString("base64"));
}
