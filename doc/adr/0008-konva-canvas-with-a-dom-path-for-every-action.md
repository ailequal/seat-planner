---
title: 8. Konva canvas with a DOM path for every action
description: >-
  The venue is drawn on an HTML canvas with Konva and react-konva. Because a
  canvas is opaque to the keyboard, to screen readers and to tests, every
  action on it also exists as an ordinary control: a list of items selects
  them and a properties panel changes them.
status: accepted
date: 2026-12-24
---

# 8. Konva canvas with a DOM path for every action

Date: 2026-12-24

## Status

Accepted

Amended by [ADR 11](0011-svg-layout-written-from-the-venue-data.md) and [ADR 12](0012-layout-pdf-converted-from-the-svg-drawing.md): the layout is also written as an SVG file, and the layout PDF holds shapes and texts that can be searched.

## Context

The venue editor shows areas, tables, chairs and fixtures to scale. The user selects items, drags them, rotates them, zooms and pans. A venue for a large wedding has a few dozen tables and a few hundred chairs, and the drawing also has to be exported as an image.

Two browser technologies can draw this. SVG makes every shape an element of the page. Elements can be focused, labeled and found by tests, and they print as vectors. Dragging, rotation handles, zoom and hit testing have to be built by hand or assembled from several libraries. An HTML canvas draws pixels. A canvas library supplies dragging, rotation, layers, zoom, hit testing and image export as built-in features, and it stays fast with many shapes. The price is that the page sees one opaque element: nothing inside it can be reached with the keyboard, read by a screen reader or selected by a test.

Konva is a canvas library with React bindings and an active release history. The two commercial seating editors examined before the project started both draw their room with it.

The opacity of a canvas is a real cost for this project. The application must be usable with the keyboard, and its end-to-end tests are the main protection against regressions.

## Decision

We will draw the venue on a canvas with Konva and react-konva. One unit of the drawing is one centimeter, and the view scales and moves the stage.

We will give every action on the canvas a second path through ordinary controls. A list names every area, table and fixture and selects it. A properties panel changes the name, size, seats, rotation and position of the selection. Adding, duplicating, rotating and deleting are buttons and keyboard shortcuts.

We will keep selection, zoom and scroll position outside the project, in a view store that is neither saved with the project nor undoable.

## Consequences

Dragging, zooming at the pointer, panning and hit testing come from the library, and the editor stays responsive with hundreds of shapes. The same stage can be rendered to an image for export.

Keyboard users and screen reader users work through the list and the panel, which offer everything the pointer does except free dragging. Typing a position in the panel is also the precise way to place an item, which the pointer cannot match.

Tests do not look inside the canvas. They act through the controls and read the result from browser storage. For pointer gestures they compute where an item is on screen from the stored project and from the view, which the canvas publishes as attributes. A test of a gesture therefore depends on that arithmetic staying correct.

Every new canvas interaction carries an obligation: it needs its control-based equivalent, or it is unavailable to part of the users and to the tests. This is a standing cost on each feature of the editor.

An export made from the canvas is an image. Its text cannot be selected or searched in a PDF, and its sharpness depends on the resolution it is rendered at.

Text and strokes on the canvas use fixed colors and sizes in drawing units, so the drawing does not follow the theme or the font settings of the page.
