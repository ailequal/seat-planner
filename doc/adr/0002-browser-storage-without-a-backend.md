---
title: 2. Browser storage without a backend
description: >-
  Seat planner stores every project in the user's browser and has no server,
  account or database. A guest list is personal data, one person edits a plan
  at a time, and a static application can be hosted anywhere for free. Sharing
  happens through exported files and backup files.
status: accepted
date: 2026-12-24
---

# 2. Browser storage without a backend

Date: 2026-12-24

## Status

Accepted

## Context

Seat planner holds the guest list of a wedding: the names of real people and, later, where each of them sits. One person prepares the plan at a time. The finished plan is handed to others as a document, such as a PDF for the venue.

A conventional design would keep projects in a database behind a server with user accounts. That gives access from several devices, sharing through links and editing by two people at once. It also makes the project responsible for personal data on a server, for accounts and passwords, and for a hosting bill and its upkeep.

Storing the data in the browser removes those responsibilities. The application becomes a set of static files that any web server can deliver, including free static hosting and a container on the user's own computer. The cost moves to the user's side: data in a browser exists on one device, and it is deleted when the user clears the browser's site data.

The two designs pull in opposite directions on reach and on responsibility. The way a plan is actually made, by one person on one computer who then shares a document, makes the reach of a server worth little here.

## Decision

We will store all data in the user's browser. Projects live in IndexedDB, and small preferences live in `localStorage`. The application will have no server component, no account and no request to any other origin. The parts of the application itself, such as a step or the PDF code, are fetched from its own address when they are first needed.

We will give the user files as the way to move and protect data. A backup file holds one project or all of them, and restoring it works in any browser that runs the application.

We will not build sharing links, synchronization between devices or simultaneous editing. A change of this decision would be a new record.

## Consequences

No guest data ever leaves the user's device, so the project stores no personal data and has nothing to secure or to disclose in a breach. Hosting costs nothing and needs no maintenance, and the same build runs from a container on a laptop without a connection to the internet.

The user carries the risk of losing data. Clearing site data, a broken browser profile or a lost computer removes the projects. The application has to make backups easy and has to say plainly where the data lives, which is why the Help page, the welcome dialog and the backup actions exist. Saving also has to be dependable without a server to fall back on, which led to the design in [ADR 5](0005-journal-and-revisions-for-saving.md).

A project is tied to one origin. The same application at two addresses has two separate sets of data, and a backup file is the only bridge between them. Two people cannot work on one plan together, and one person cannot continue on a second device without moving a file.

The browser's storage limits and eviction rules now apply. The application asks for persistent storage to reduce the chance of eviction, and it must handle a refused write as a normal event.

Adding a server later remains possible, because a project is one self-contained document with a version number. It would require accounts, data protection work and a decision about conflicts between copies.
