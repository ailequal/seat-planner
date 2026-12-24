---
title: 6. ESLint with TypeScript 6
description: >-
  The project lints with ESLint and typescript-eslint and therefore stays on
  TypeScript 6, instead of following the current Vite template to TypeScript 7
  with Oxlint. Two lint rules that protect data and translations need
  ESLint's stable plugin and type-aware support. The cost is a TypeScript
  major behind the newest one.
status: accepted
date: 2026-12-24
---

# 6. ESLint with TypeScript 6

Date: 2026-12-24

## Status

Accepted

## Context

The project was scaffolded from the official Vite template for React and TypeScript. At the time, that template installed TypeScript 7 and used Oxlint as its linter.

Two lint rules carry real weight in this project. The first reports a promise that nobody awaits. Saving to browser storage is asynchronous, and a forgotten `await` there would lose data without any error. This rule needs type information. The second reports text typed directly into a component, which would appear in one language only. It comes from a plugin written for ESLint.

ESLint with typescript-eslint supports both rules in stable form. typescript-eslint declares support for TypeScript below version 6.1, so it cannot be combined with TypeScript 7 yet.

Oxlint is faster and works with TypeScript 7. It runs plugins written for ESLint through a compatibility layer that its documentation describes as alpha, and that layer does not support rules that need type information.

The choice is between the newest compiler with a linter that cannot yet enforce these two rules reliably, and the previous compiler major with a linter that can.

## Decision

We will lint with ESLint and typescript-eslint, with type-aware linting enabled, and we will use TypeScript 6.

We will revisit this record when typescript-eslint supports TypeScript 7, or when Oxlint supports type-aware rules and ESLint plugins in stable form.

## Consequences

The two rules run on every lint, and a violation fails the check. A missed `await` in the save path and an untranslated text are caught before they are committed.

The project departs from the Vite template it started from. A developer who compares the two will find a different linter and an older compiler, and this record is the explanation.

TypeScript 6 is one major version behind. Language features and compiler speed that arrive only in TypeScript 7 are unavailable, and libraries may at some point require the newer version.

Type-aware linting is slower than syntax-only linting, because the linter builds the type information of the project. The lint time will grow with the code.

The upgrade is a known piece of future work with a clear trigger, not an open-ended one.
