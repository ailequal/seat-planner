---
title: 11. SVG layout written from the venue data
description: >-
  The layout is also exported as an SVG file that a drawing program can open
  and change. The application writes that file itself from the venue data,
  with the same measures and the same line breaks as the canvas, uses only
  the plain parts of SVG, and a test lays the SVG over the image so the two
  drawings cannot drift apart.
status: accepted
date: 2026-12-25
---

# 11. SVG layout written from the venue data

Date: 2026-12-25

## Status

Accepted

Amended by [ADR 12](0012-layout-pdf-converted-from-the-svg-drawing.md): the layout PDF is converted from this SVG file, and its text can be searched.

## Context

The layout leaves the application as a picture: a PNG file, and a picture inside the layout PDF ([ADR 10](0010-pdf-files-built-in-the-browser-with-a-bundled-font.md)). A picture is sharp only up to its size, and nobody can change it. People who make a welcome board for the day, or who hand the plan to a designer, need a drawing whose texts, colors and shapes can still be edited. SVG is the format that drawing programs share for that.

The layout is drawn on a canvas with Konva ([ADR 8](0008-konva-canvas-with-a-dom-path-for-every-action.md)). A canvas holds pixels, and Konva has no export to SVG. The libraries that add one record the drawing calls of a canvas and replay them as SVG. The ones that exist are tied to older versions of React and Konva or have had no release for years, and what they write is the trace of a canvas: text positioned glyph run by glyph run, patterns as embedded pictures, no names for the parts. That defeats the purpose, which is a file a person edits.

Writing the drawing a second time has a cost that ADR 10 named when it chose a picture for the PDF: two drawings of every shape have to stay alike. A table that looks one way on screen and another way in the file would be a defect that no one sees until the file is printed.

The programs that open SVG files differ in how much of the format they know. Style sheets, patterns, clipping, the order of fill and outline and the rules for white space are each ignored by at least one common program.

Where a text breaks into lines depends on the font and on rules that belong to Konva: where a word may break, how many lines fit, when a cut text ends with "…".

## Decision

We will write the SVG file of the layout ourselves, from the project, as shapes and texts grouped and named by item.

We will keep the measures of the drawing in one place that both the canvas shapes and the SVG writer read, and we will ask Konva where each text breaks, so the file carries no rules of its own that could differ from the canvas.

We will use only the plain parts of SVG: rectangles, circles, paths, texts and groups with numbers for every position. A hatch is a set of stripes, the outline around a name is a second text under the first, and nothing in the file points outside the file.

We will guard the two drawings with a test that lays the SVG over the image and fails when they differ by more than the soft edge of a letter, and that fails as well when it stops noticing a moved table or a missing name.

The layout PDF keeps its picture.

## Consequences

A plan can be restyled in a drawing program, and it prints sharp at any size. Names in any script appear, because the file uses the fonts of the computer and not the font bundled for the PDFs.

There are now two drawings of the venue. A new shape, a new color or a new label has to be added to both, and the comparison test is what tells when one was forgotten. The shared measures make most changes a change in one place, but not all.

The comparison runs in a browser and takes a tolerance. It notices a shape, a color or a text that is elsewhere, and it does not notice one letter replaced by a similar one. The exact texts are checked by reading the file, which a second kind of test does.

The file names the font Arial and does not carry it. On a computer without it, a similar font is used and a line can be a little wider or narrower than on the image. The line breaks are the ones of the computer that exported the file and do not move.

The file is plain on purpose, so it is larger than it could be and uses none of the features that would make it shorter. In return it is drawn the same way by Chrome, Firefox and the engine of Safari, which a test checks, and by Inkscape and librsvg, where it was tried by hand. Other drawing programs were not tried.

The text of the layout PDF still cannot be selected or searched. Putting the SVG into the PDF would need another library, which is a decision of its own.

Every text of the plan goes into a file that other programs execute as markup. The writer therefore treats every name as text to be escaped and leaves out the characters that XML does not allow.
