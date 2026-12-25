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

/**
 * The text a PDF prints, with the page, the place and the size of each
 * piece, in drawing order.
 *
 * Works for the PDFs of this application, where every page with text has
 * one content stream and jsPDF places text with `Td`, `Tm` and `T*`.
 */
export function pdfTextRuns(pdf: Buffer): PdfTextRun[] {
  const streams = pdfStreams(pdf);
  const characters = glyphCharacters(streams);
  const number = "(-?[\\d.]+)";
  const operator = new RegExp(
    [
      `${number}\\s+Tf`,
      `${number}\\s+TL`,
      `${number}\\s+${number}\\s+${number}\\s+${number}\\s+${number}\\s+${number}\\s+Tm`,
      `${number}\\s+${number}\\s+Td`,
      `(T\\*)`,
      `<([0-9a-fA-F]+)>\\s*Tj`,
    ].join("|"),
    "g",
  );

  const runs: PdfTextRun[] = [];
  let page = 0;
  for (const stream of streams) {
    const blocks = [...stream.matchAll(/\bBT\b([\s\S]*?)\bET\b/g)].filter(
      (block) => /Tj/.test(block[1] ?? ""),
    );
    if (blocks.length === 0) {
      continue;
    }
    page += 1;
    for (const block of blocks) {
      let size = 0;
      let leading = 0;
      let x = 0;
      let y = 0;
      let turned = false;
      for (const match of (block[1] ?? "").matchAll(operator)) {
        const [, tf, tl, a, , , d, e, f, dx, dy, nextLine, hex] = match;
        if (tf !== undefined) {
          size = Number(tf);
        } else if (tl !== undefined) {
          leading = Number(tl);
        } else if (a !== undefined) {
          turned = Number(a) < 0 && Number(d) < 0;
          x = Number(e);
          y = Number(f);
        } else if (dx !== undefined) {
          x += Number(dx);
          y += Number(dy);
        } else if (nextLine !== undefined) {
          y -= leading;
        } else if (hex !== undefined) {
          runs.push({
            text: decoded(characters, hex),
            page,
            x,
            y,
            size,
            turned,
          });
        }
      }
    }
  }
  return runs;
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
