---
title: 9. Pointer events and geometry for dragging guests
description: >-
  A guest is dragged from the guest list, which is made of page elements,
  onto a seat or a table of the venue, which is a canvas. The drag is tracked
  with plain pointer events and the drop target is computed from the geometry
  of the venue, without a drag and drop library.
status: accepted
date: 2026-12-24
---

# 9. Pointer events and geometry for dragging guests

Date: 2026-12-24

## Status

Accepted

## Context

On the Seating step a guest is dragged from a list onto a table or a seat. The list is made of ordinary page elements. The tables and seats are shapes on a canvas, which the page sees as one opaque element ([ADR 8](0008-konva-canvas-with-a-dom-path-for-every-action.md)). A guest who already has a seat is also dragged the other way: from a seat on the canvas to another seat, or back onto the list.

Drag and drop libraries for React register page elements as sources and targets. A seat on the canvas is not an element, so such a library can describe the source of a drag from the list but not its target, and it cannot describe a drag that starts on the canvas at all. The drag and drop interface built into browsers has the same limit, and it replaces the pointer events that the canvas relies on while a drag is in progress.

The canvas library can report which shape lies under a point. That answer depends on what is drawn: a seat hidden by a label, or one that is a few pixels wide at a low zoom, is easy to miss.

The positions of all tables and seats are already computed from the project by pure functions, because the canvas, the warnings and the export need them.

## Decision

We will track the drag of a guest with pointer events on the window, from the press to the release, whether it starts on the list or on the canvas.

We will find the drop target from the geometry of the venue. The pointer position is converted to venue coordinates, and a function of the domain layer returns the seat or the table at that point. A seat wins over its table, and a drop near a seat counts as on the seat.

We will not add a drag and drop library.

## Consequences

One mechanism covers every direction of the drag: list to canvas, canvas to canvas and canvas to list. The rules for what a drop means live in the domain layer and are unit tested without a browser.

A drop is forgiving. The area that counts as a seat is larger than the drawn chair and does not depend on the zoom or on what is drawn on top.

The application has one dependency fewer to keep up to date.

Dragging is pointer only. A drag and drop library would have supplied keyboard dragging and screen reader announcements. Seating without the pointer goes through the lists of tables and seats on each guest instead, which ADR 8 requires in any case.

The drag behavior is ours to maintain: the distance before a press becomes a drag, the label that follows the pointer, and cancelling with the Escape key. Touch screens are not handled, which matches the desktop-only scope of the application.

The geometry used for drawing and the geometry used for dropping must stay the same functions. If a table shape were drawn in a way those functions do not describe, drops would land beside the drawing.
