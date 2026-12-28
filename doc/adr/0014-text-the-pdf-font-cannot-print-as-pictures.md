---
title: 14. Text the PDF font cannot print goes in as pictures
description: >-
  A text with a character that the font of the PDF files does not have is
  drawn by the browser and put into the page as a picture, in every PDF
  file. No name is printed as nothing, and no font for another script is
  bundled.
status: accepted
date: 2026-12-28
---

# 14. Text the PDF font cannot print goes in as pictures

Date: 2026-12-28

## Status

Accepted

Amends [ADR 10](0010-pdf-files-built-in-the-browser-with-a-bundled-font.md), which accepted that a name in a script the font does not hold prints as nothing.

## Context

The PDF files embed Noto Sans, which holds Latin, Greek and Cyrillic letters. jsPDF prints a character without a glyph as nothing and says nothing about it. A guest with a Chinese, Arabic, Hebrew or Japanese name was missing from the guest list, the tables list, the catering sheet, the place cards and the seating chart, and a table with such a name got an empty card. These are the files a couple sends to the venue and the caterer, and a missing guest is found on the wedding day.

[ADR 12](0012-layout-pdf-converted-from-the-svg-drawing.md) solved this for the layout PDF only, by keeping the picture of the canvas for a layout the font cannot print.

Three other ways were looked at:

- **A font for every script.** Noto Sans for Chinese, Japanese and Korean alone is several megabytes, and Arabic and Hebrew need shaping and a right-to-left order that jsPDF does only in part. The list of scripts never ends.
- **A warning in the Export step.** It tells the user that a name is missing and leaves them without a file they can send.
- **The whole page as a picture.** It makes every name of the page unsearchable and less sharp for the sake of one.

## Decision

We will put a text that the font cannot print into the page as a picture of that text alone. The browser draws it with a font of the computer, at 300 pixels to the inch, in the color, the size and the weight the text has, and the picture stands where the text would have stood.

A text is one that the font cannot print when it holds a character without a glyph in Noto Sans, or a mark that joins the letter before it. This is the test ADR 12 uses for the layout.

We will teach this to the document itself, in `src/features/export/pdfPictures.ts`. Every new document gets its own versions of the three jsPDF functions that all text goes through: `text` writes it, `getStringUnitWidth` measures it and `splitTextToSize` breaks it into lines. jsPDF-AutoTable calls the same three for the cells of a table. For a text the font can print, each function hands over to the original. The code that lays out a page does not know about pictures.

The layout PDF keeps the rule of ADR 12 for its drawing. The texts around the drawing follow this record.

## Consequences

Every guest and every table is in every PDF file, whatever the script of the name. An emoji in a name is printed too.

A text that is a picture cannot be searched or copied, and it is less sharp than the letters around it when the page is enlarged far beyond its paper size. The help says so.

The picture is drawn with a font of the computer that makes the file, so the same plan can look different when it is exported on another computer. A script whose font has no bold weight is printed in the regular weight.

A text is a picture as a whole, also when one character of it is missing from the font. A file holds each different picture once, so a name of a table that is printed for every guest adds one picture.

The functions of a library are replaced on each document, which its documentation does not describe. An update of jsPDF or jsPDF-AutoTable that writes or measures text in another way would let a text slip past. `e2e/export-edge.spec.ts` counts the pictures of every PDF file for a plan with such names and fails when one is missing, and it checks that a plan in Latin, Greek and Cyrillic letters gets no picture.
