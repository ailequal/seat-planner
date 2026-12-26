---
title: 12. Layout PDF converted from the SVG drawing
description: >-
  The layout goes into its PDF as shapes and texts, converted by svg2pdf.js
  from the SVG file that the application writes, set in the font of the PDF
  files. A layout with a character that this font does not have keeps the
  picture of the canvas, so no name is ever printed wrong.
status: accepted
date: 2026-12-25
---

# 12. Layout PDF converted from the SVG drawing

Date: 2026-12-25

## Status

Accepted

Amends [ADR 10](0010-pdf-files-built-in-the-browser-with-a-bundled-font.md), which put the layout into its PDF as an image.

## Context

The layout PDF is the file a couple sends to the venue and to a print shop. [ADR 10](0010-pdf-files-built-in-the-browser-with-a-bundled-font.md) put the drawing into it as an image of the canvas, because a drawing made of the vector commands of a PDF would have been a second drawing of every shape. An image has a fixed number of pixels. It is sharp on the paper size it was made for and blurry when a print shop enlarges it, its file is several times heavier than the other PDF files, and a reader cannot search it for a name.

Since [ADR 11](0011-svg-layout-written-from-the-venue-data.md) the application writes the layout a second time anyway, as an SVG file of plain shapes and texts, and a test keeps that file and the canvas alike. A PDF can hold the same shapes and texts.

There are two ways to get them there. The application can draw the venue a third time, with the drawing commands of jsPDF, and then three drawings have to stay alike. Or a library can convert the SVG file. svg2pdf.js does that on top of jsPDF, is maintained and released regularly, and has the MIT license. Its documentation says that it covers a part of SVG only and is meant for SVG files that the application controls, which is the case here: the writer uses eight element types and no style sheet, and every text in the file is escaped.

Two things stand in the way of a plain conversion.

- **The font.** The SVG file names the font of the canvas, and the PDF files embed Noto Sans. A text set in another font has another width, so a line that was broken for the canvas does not fit its place in the PDF. svg2pdf.js also asks the browser how wide a text is when it centers it, and the browser can only answer for a font it knows.
- **The letters.** Noto Sans holds Latin, Greek and Cyrillic letters. The canvas draws any script with the fonts of the computer, so the image shows a Chinese or an Arabic name and an emoji. As text in the PDF they would be printed as nothing.

## Decision

We will put the layout into its PDF as shapes and texts, converted with svg2pdf.js from the SVG file that our own writer produces.

The SVG file for the PDF is a variant of the downloaded one: it names the font of the PDF files, and its texts are broken into lines with that font. We will make the bundled font known to the page under that name before the file is written, so the browser measures with the font the PDF prints.

We will keep the image of the canvas for a layout that the font cannot print. When a text of the drawing holds a character without a glyph in the font, or a mark that joins the letter before it, the PDF holds the image as before. The same happens when the converter cannot be fetched or fails, so the user always gets a file.

We will pass no SVG to the converter other than the one our writer produces.

## Consequences

The layout PDF stays sharp at any size, its names can be searched and copied, and the file is a fraction of its former size.

The application has one more dependency, and it is loaded with the first layout PDF only. The converter decides how a shape of the SVG file becomes a shape of the PDF. A part of SVG that it does not cover would be drawn wrong or not at all, so a change to the SVG writer has to stay within the plain parts that the converter handles, and has to be looked at in the PDF as well.

The converter scales a text through the text matrix of the PDF, which makes the letters smaller and leaves the width of a line as it is. An outlined text, such as the white around a name, would get an outline in the measures of the page, ten times too wide for a usual venue. The application therefore gives each outlined text the width it has on the page before it passes the SVG to the converter, and a test compares that width with the SVG file.

The layout PDF no longer breaks every line exactly where the image and the screen do, since its texts are set in another font. A long name can be cut one letter earlier or later.

The layout PDF is made in two ways, and both need tests: one for a plan in Latin, Greek or Cyrillic letters and one for every other plan. A plan can move from one to the other when a single guest is added.

The bundled font is known to the page after the first layout PDF. The page itself and the canvas do not name it, so they look as before.

A plan with a name in another script still gets the less sharp picture. Printing such a name as text needs a font that holds that script, which is several megabytes for Chinese alone.
