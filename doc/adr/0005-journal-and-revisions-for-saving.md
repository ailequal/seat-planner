---
title: 5. Journal and revisions for saving
description: >-
  Every change to the open project is written synchronously to a journal in
  localStorage and then, within 300 ms, to IndexedDB. Each project carries a
  revision that only goes up, and recovery on start keeps the copy with the
  higher revision. This protects work against a closed tab or browser at the
  cost of one synchronous write per change.
status: accepted
date: 2026-12-24
---

# 5. Journal and revisions for saving

Date: 2026-12-24

## Status

Accepted

## Context

All data lives in the browser, as decided in [ADR 2](0002-browser-storage-without-a-backend.md). There is no server copy to fall back on, so a change that fails to reach browser storage is lost for good. Losing the last edit of a seating plan without notice is the failure users forgive least.

IndexedDB is the storage suited to a project: it holds large structured values and its capacity is generous. Its writes are asynchronous. A page that is closed while a write is in flight gives no guarantee that the write completes. Browsers fire events when a page is hidden or unloaded, and a write can be started from them, but a browser that shuts down may end the page before those events run. A test that closed the whole browser right after an edit lost the edit when saving relied on those events alone.

`localStorage` has the opposite properties. A write is synchronous, so once the call returns the value is recorded. Its capacity is a few megabytes per origin and it blocks the page while it writes, which rules it out as the only store.

Writing to IndexedDB on every keystroke-sized change is wasteful, so writes are grouped with a short delay. That delay is exactly the window in which a closed page loses work.

Two copies of a project raise the question of which one is newer. Timestamps come from the computer's clock, which can be wrong or can jump. Undo complicates this further, because it brings back older content that must still count as the newest state.

## Decision

We will write every change to the open project to a journal in `localStorage` at the moment it is made, and then to IndexedDB through a queue that starts a write at most 300 ms later. We will remove the journal copy once IndexedDB holds the same change.

We will give every project a revision number that rises by one with each change and never goes down. Undo and redo will restore content under a new, higher revision. On start, before a project is listed or opened, we will compare the journal copy with the stored copy and keep the one with the higher revision.

We will let the queue run one write at a time, in order, and retry a refused write. We will allow one editing tab per project, using the Web Locks API, and show the project read-only in any other tab.

We will never modify or delete a stored record that fails validation.

## Consequences

A change is durable from the moment it is made, not from the moment a delayed write completes. Closing the tab, reloading the page or quitting the browser right after an edit keeps the edit. The remaining exposure is a failure of the device itself before the browser has written its own storage to disk.

Every change costs a synchronous serialization of the whole project, and that cost grows with the size of the plan. An interaction that changed the project many times per second, such as dragging, would feel it, so such interactions must commit one change at their end and keep intermediate states out of the project.

The journal is bounded by the capacity of `localStorage`. A project too large for it would be saved by IndexedDB alone, with the old exposure during the delay. The write to the journal reports failure so that this case is detectable.

Revisions make ordering independent of the clock, and they make undo safe. They also add a rule that every piece of code that changes a project must follow: a change that does not raise the revision can be discarded by recovery. All changes therefore go through one function.

Allowing one editing tab removes a whole class of silent overwrites. It also means a user who opens the same project twice sees a read-only tab and must be told why. The lock exists only on secure origins, which is one reason the tests run the application on `localhost`.

Leaving unreadable records untouched means the application can show a project it cannot open and must offer a way to download or delete it, instead of hiding the problem.

The save path now has several moving parts: a journal, a queue, recovery and a lock. They are covered by unit tests of each part and by end-to-end tests that close tabs and browsers, and changes to them need the same care.
