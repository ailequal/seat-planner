---
title: 7. i18next with bundled translations
description: >-
  The interface is translated with i18next and react-i18next. The English and
  Italian texts are JSON files bundled into the build, so no translation is
  fetched at runtime and the application keeps working without a network.
  Key types, a lint rule and a parity test keep the two languages complete.
status: accepted
date: 2026-12-24
---

# 7. i18next with bundled translations

Date: 2026-12-24

## Status

Accepted

Amended by [ADR 13](0013-five-languages-bundled-and-translated-for-meaning.md): the interface has five languages, and all of them stay bundled.

## Context

The application is offered in English and Italian from its first version. Every text has to exist in both, including messages, the Help page and the text printed in exported files. Numbers and dates have to follow the language too.

Several libraries do this for React. i18next with react-i18next has by far the most users and stores texts as plain JSON files with its own interpolation and plural syntax. FormatJS uses the ICU message syntax, a standard shared with translation tools, at the price of a more involved setup. Lingui and Paraglide compile messages at build time, which gives smaller bundles and typed messages, and adds a compilation step and a smaller community.

Translations can be loaded on demand over the network or bundled into the application. Loading on demand keeps the first download small when there are many languages. This application has two languages of modest size, and a text that fails to load would leave a screen without words.

The usual weakness of any translation setup is drift: a text added in one language and forgotten in the other, or typed straight into a component.

## Decision

We will translate the interface with i18next and react-i18next. The texts will live in JSON files, one folder per language and one file per part of the application, and they will be bundled into the build.

We will derive the TypeScript types of the translation keys from the English files. We will fail the lint on text typed directly into a component, and we will fail a unit test when the two languages differ in keys, placeholders or empty texts.

We will format numbers and dates with the browser's `Intl` functions, using the interface language.

## Consequences

Switching language is instant and works offline, because both languages are already in memory. The application makes no request for translations.

Both languages are downloaded by every user, whichever one they read. With two languages this is a small cost. It would grow with every language added, and a third or fourth language would be the moment to reconsider loading on demand.

A mistyped key fails the type check, a forgotten Italian text fails a test, and a hard-coded text fails the lint. Adding a text therefore always means touching two files, which is the intended friction.

The texts use i18next's own syntax for placeholders and plurals. Moving to a library based on the ICU syntax later would mean converting every text. Plural forms differ between the two languages, since Italian has a form English lacks, and the parity test has to account for that.

Long texts such as the Help page and the FAQ live in JSON strings. That keeps one mechanism for every text, and it makes rich formatting inside those texts awkward. A text that needs links or emphasis has to be split into several keys.
