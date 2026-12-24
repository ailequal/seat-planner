---
title: 4. Lengths stored in centimeters
description: >-
  Every length and position in a project is stored in centimeters. Metric or
  US units are a display setting of the project, applied when a value is shown
  or typed. Switching units therefore changes nothing in the stored plan, at
  the cost of US values that are not round numbers in storage.
status: accepted
date: 2026-12-24
---

# 4. Lengths stored in centimeters

Date: 2026-12-24

## Status

Accepted

## Context

A plan is drawn to scale. Table sizes, room sizes and positions are real measures, which is what lets the application answer whether ten tables fit in a room.

Users measure in two systems. Most of the world uses meters and centimeters. Users in the United States use feet and inches, and their rental tables come in sizes such as 60 inches.

There are two ways to support both. One stores each value in the units the user typed and records which units a project uses. Switching units then means converting every stored value, and repeated switching accumulates rounding. Every calculation, such as seat spacing or overlap, has to know which system it is in. The other way stores a single canonical unit and converts only at the edge, when a value is shown or read from a form. Calculations then have one system to deal with, but a value typed in the other system is stored as a fraction.

## Decision

We will store every length and position in centimeters, as floating-point numbers. The project carries a `units` setting, metric or US, that controls how values are displayed and how typed values are read.

We will keep the steps that depend on the unit system, such as the grid spacing and the snap distance, as settings per system, each expressed in centimeters.

## Consequences

Geometry is written once. Seat positions, overlap checks and spacing warnings work on centimeters and never ask which system the project uses.

Switching a project between metric and US units is instant and lossless. It changes one field, and nothing in the plan moves.

US values are not round in storage. A 60 inch table is stored as 152.4. Display code must round to the precision the user expects, whole inches or a tenth of a centimeter, and a value that went through a form in the other system may differ from the original in the last decimal.

Snapping has to be defined per system. A grid that is round in centimeters is not round in inches, so each system has its own steps, and a plan drawn on one grid does not sit on the other.

Exports and any future file exchange must state their units explicitly, because the stored numbers alone do not say what the user saw.
