---
title: 13. Five languages, bundled and translated for meaning
description: >-
  The interface is offered in English, Italian, French, German and Spanish.
  The texts of all five stay bundled into the build, as ADR 7 decided for
  two. Each language is translated for its meaning with its own terms and
  form of address, kept in a glossary, and read by a second reader.
status: accepted
date: 2026-12-25
---

# 13. Five languages, bundled and translated for meaning

Date: 2026-12-25

## Status

Accepted

Amends [ADR 7](0007-i18next-with-bundled-translations.md), which bundled two languages and named a third or fourth one as the moment to reconsider.

## Context

The application gains French, German and Spanish next to English and Italian. [ADR 7](0007-i18next-with-bundled-translations.md) bundled the texts of every language into the build and said that this choice should be looked at again when more languages come.

The texts of one language are about 65 kB, and about 17 kB once the server compresses them. With five languages every user downloads about 85 kB of texts, of which they read a fifth. The main file of the application is about 300 kB compressed, so the four languages a user does not read are roughly a fifth of the first download.

Loading a language when it is needed would save that. It would also add a moment where the texts are not there yet: at the start, and at every change of language. The application works without a connection once it is loaded, and a language that was never chosen before could then not be fetched. A screen without words is the failure ADR 7 wanted to rule out.

A second question comes with any new language: how it is translated. A text translated word by word from English is correct and reads as foreign. The words of a wedding differ by country and are not found by translating the English ones: the chart at the entrance is a "plan de table" in French and a "Sitzplan" in German. Each language also has to choose how it speaks to the user, and has its own rules for plurals and for punctuation.

Some of what the application reads and writes depends on language as well. A couple writes the first row of their guest list in their own language, and writes "oui", "ja" or "sí" for a guest who is coming. A word such as "Name" is the first name next to "Surname" and the last name next to "Vorname".

## Decision

We will keep the texts of all five languages bundled into the build.

We will translate each language for its meaning. Each language has its own terms for the things of the application and its own form of address, written down in [translations](../translations.md), and every text of a language uses them. A new language is translated by one reader and read against the English by a second one before it is published.

We will let the import of a guest list read the column names and the words for yes, coming and not coming of every language of the interface. A column name that has two meanings takes the one that the columns next to it leave.

We will take the lists of those words in the help from the code that reads them, so the help needs no translation of a list and cannot fall behind it.

## Consequences

Changing the language stays instant and works without a connection, and no screen can be without its words.

Every user downloads four languages they do not read, about 70 kB compressed. A sixth language makes this larger again. Loading on demand, with English kept in the build as the language to fall back on, is the way out when that cost matters.

A new text has to be written five times, and four of them need a person who knows the language and the glossary. A text added in English only fails a test, but a test cannot tell a good translation from a literal one.

The terms of a language are a choice, and some are regional: the Spanish and the French are those of Spain and France. A speaker from another country may find a word unfamiliar.

The pictures of the help exist once per language and are taken again whenever a screen changes.

Every letter of every language has to be in the font of the PDF files. The five languages are, and a test fails for a text that would not be.
