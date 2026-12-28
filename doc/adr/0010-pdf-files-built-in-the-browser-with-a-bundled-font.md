---
title: 10. PDF files built in the browser with a bundled font
description: >-
  The exported PDF files are built in the browser with jsPDF and
  jsPDF-AutoTable, with Noto Sans shipped inside the application, because
  there is no server and the standard PDF fonts cannot print accented names.
  The layout went into its PDF as an image of the canvas, which ADR 12
  changed.
status: accepted
date: 2026-12-24
---

# 10. PDF files built in the browser with a bundled font

Date: 2026-12-24

## Status

Accepted

Amended by [ADR 12](0012-layout-pdf-converted-from-the-svg-drawing.md): the layout goes into its PDF as shapes and texts, and as an image only when the font cannot print a name.

Amended by [ADR 14](0014-text-the-pdf-font-cannot-print-as-pictures.md): a text that the font cannot print goes into every PDF as a picture, and no longer prints as nothing.

## Context

A finished plan leaves the application as files: the layout, the guest list and the list of tables. The people who receive them print them, so the files are PDF.

The application has no server ([ADR 2](0002-browser-storage-without-a-backend.md)), so nothing outside the browser can produce a file. The browser can print a page to PDF by itself, but the result depends on the print dialog of each browser and on settings the user has to get right, and the application cannot name the file or choose the paper.

Guest names carry accents and letters from several alphabets. The fonts every PDF reader supplies by itself cover basic Latin letters only, so a file that relies on them prints "Zoë" and "Łukasz" wrong. A font that is embedded in the file prints the same everywhere, but it has to come from somewhere, and the application may not fetch anything from another origin.

The layout is drawn on a canvas ([ADR 8](0008-konva-canvas-with-a-dom-path-for-every-action.md)). Drawing it a second time with the vector commands of a PDF library would mean two drawings of every shape that have to stay alike.

Among the libraries that build a PDF in the browser, jsPDF has regular releases, embeds TrueType fonts and has a companion for tables. pdf-lib had no release for several years.

## Decision

We will build the PDF files in the browser with jsPDF, and their tables with jsPDF-AutoTable.

We will ship Noto Sans, regular and bold, inside the application and embed it in every PDF. The application loads the library and the font on the first export.

We will put the layout into its PDF as an image of the canvas, rendered at print resolution. The lists are real text.

## Consequences

The files are made without a server and without a request to another origin. The same code names the file, picks the paper and lays out the page in every browser.

Names in Latin, Greek and Cyrillic letters print correctly, and tests can read them back from the file. A name in a script the font does not hold, such as Chinese, prints as nothing in a PDF. The image export is not affected, because the browser draws it with the fonts of the system.

The application grows by two font files of about 630 kilobytes each and by the library. They are separate files that are fetched on the first export only, so the start of the application is not slower. jsPDF embeds only the letters a file uses, so each PDF stays small.

The font comes with the SIL Open Font License, which asks that its text travels with the font. The build places the license next to the font files.

The text of the layout PDF cannot be selected or searched, and its sharpness is fixed when it is rendered. The lists have selectable text.

What the user sees on the Export screen is the drawing that goes into the files, so the preview and the export cannot drift apart.

The page layout of the lists is written by hand in millimeters. A new kind of list means new layout code.
