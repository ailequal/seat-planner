# Translations

The interface exists in English, Italian, French, German and Spanish. English is the source: a new text is written in English first and then in each other language.

This page holds what a translator needs: how a text is translated, how each language speaks to the user, and the one word each language has for each thing of the application. The reasons are in [ADR 13](adr/0013-five-languages-bundled-and-translated-for-meaning.md).

## How a text is translated

- **Meaning, not words.** Say what the English means in the way an application in that language would say it. A sentence that follows English syntax is rewritten.
- **One word per thing.** A thing has the same name on every screen, in the help and in the exported files. The terms are in the table below.
- **The words of a wedding in that country.** The chart at the entrance is a "plan de table" in French and a "Sitzplan" in German. They are not found by translating "seating chart".
- **A quoted control is quoted exactly.** When the help names a button, a step or a menu item, it uses the text that control has in the same language.
- **Short labels stay short.** A step name is one word. A reply has 16 characters at most and the state of a seating rule 14, because their fields are narrow. A unit test checks both.
- **A text with a name in it must work for any name.** A table can be called "Table 3" or "Roma", and a guest "Anna" or "Olivier". Where a preposition or an article would have to change with the name, the name stands apart: "Table 3: the table is full".
- **Placeholders stay.** `{{count}}` and `{{name}}` keep their names. They may move in the sentence.
- **Never translated:** the name Seat planner, file names and extensions, the column names of the exported spreadsheet, and the names of the languages in the language menu, which each stay in their own language.

Two readers work on a new language or a larger change: one translates, and a second one reads every text against the English and corrects it.

## Form of address and typography

| Language | Address       | Buttons                                | Quotation marks | Notes                                                                                    |
| -------- | ------------- | -------------------------------------- | --------------- | ---------------------------------------------------------------------------------------- |
| English  | you           | Imperative: "Add guest"                | "…"             | Sentence case                                                                            |
| Italian  | tu            | Imperative: "Aggiungi invitato"        | «…»             | Sentence case                                                                            |
| French   | vous          | Infinitive: "Ajouter un invité"        | « … »           | A no-break space inside « » and before `:` `;` `?` `!`. Never the narrow no-break space  |
| German   | du, lowercase | Noun and infinitive: "Gast hinzufügen" | „…“             | No forms with slash, colon or asterisk for gender. Wording that fits every guest instead |
| Spanish  | tú            | Infinitive: "Añadir invitado"          | «…»             | Opening ¿ and ¡. Words understood in Spain and in Latin America where both exist         |

No language uses the long dashes, and none uses an exclamation mark.

## Plural forms

English and German have two forms, `_one` and `_other`. Italian, French and Spanish have three: `_one`, `_many` and `_other`, where `_many` gets the text of `_other`. French uses `_one` for 0 as well, so its `_one` must read correctly with 0. A unit test checks that each language has exactly the forms of its grammar.

## Terms

| English          | Italian                | French                   | German                   | Spanish               |
| ---------------- | ---------------------- | ------------------------ | ------------------------ | --------------------- |
| Project          | Progetto               | Projet                   | Projekt                  | Proyecto              |
| Guest            | Invitato               | Invité                   | Gast                     | Invitado              |
| Group            | Gruppo                 | Groupe                   | Gruppe                   | Grupo                 |
| Reply            | Risposta               | Réponse                  | Antwort                  | Respuesta             |
| No reply yet     | Nessuna risposta       | Pas de réponse           | Keine Antwort            | Sin respuesta         |
| Coming           | Viene                  | Vient                    | Kommt                    | Viene                 |
| Not coming       | Non viene              | Ne vient pas             | Kommt nicht              | No viene              |
| Meal             | Menù                   | Menu                     | Essen                    | Menú                  |
| Child            | Bambino                | Enfant                   | Kind                     | Niño                  |
| Reduced mobility | Mobilità ridotta       | Mobilité réduite         | Eingeschränkte Mobilität | Movilidad reducida    |
| Notes            | Note                   | Remarques                | Notizen                  | Notas                 |
| Step             | Passaggio              | Étape                    | Schritt                  | Paso                  |
| Guests (step)    | Invitati               | Invités                  | Gäste                    | Invitados             |
| Venue (step)     | Location               | Lieu                     | Location                 | Lugar                 |
| Seating (step)   | Posti                  | Placement                | Sitzordnung              | Asientos              |
| Export (step)    | Esporta                | Export                   | Export                   | Exportar              |
| Area             | Area                   | Zone                     | Bereich                  | Zona                  |
| Indoor           | Interno                | Intérieur                | Innen                    | Interior              |
| Outdoor          | Esterno                | Extérieur                | Außen                    | Exterior              |
| Covered          | Coperto                | Couvert                  | Überdacht                | Cubierta              |
| Table            | Tavolo                 | Table                    | Tisch                    | Mesa                  |
| Head table       | Tavolo degli sposi     | Table d'honneur          | Brauttisch               | Mesa presidencial     |
| Seat             | Posto                  | Place                    | Platz                    | Asiento               |
| Fixture          | Elemento               | Objet                    | Objekt                   | Objeto                |
| Item             | Elemento               | Élément                  | Element                  | Elemento              |
| Seating rule     | Regola per i posti     | Règle de placement       | Sitzregel                | Regla de asientos     |
| Layout           | Disposizione           | Plan de salle            | Raumplan                 | Plano                 |
| Seating chart    | Tableau de mariage     | Plan de table            | Sitzplan                 | Cartel de mesas       |
| Place cards      | Segnaposto             | Marque-places            | Platzkarten              | Tarjetas de asiento   |
| Table cards      | Segnatavolo            | Marque-tables            | Tischaufsteller          | Tarjetas de mesa      |
| Catering sheet   | Scheda per il catering | Fiche traiteur           | Catering-Liste           | Hoja para el catering |
| Spreadsheet      | Foglio di calcolo      | Tableur, fichier CSV     | Tabelle                  | Hoja de cálculo       |
| Backup           | Backup                 | Sauvegarde               | Backup                   | Copia de seguridad    |
| Restore          | Ripristina             | Restaurer                | Wiederherstellen         | Restaurar             |
| Undo             | Annulla modifica       | Annuler la modification  | Rückgängig               | Deshacer              |
| Redo             | Ripeti modifica        | Rétablir la modification | Wiederholen              | Rehacer               |

Three terms have a second form:

- **German "Barrierefrei"** is the heading of the column for reduced mobility in the guest list, where "Eingeschränkte Mobilität" does not fit. Sentences and exported files use the full term. The import reads both.
- **Spanish "Carta" and "Tabloide"** are the names of the paper sizes Letter and Tabloid. The other languages keep the English names.
- **French "carton"** is the card as an object, inside the descriptions of the place cards and the table cards only.

A fixture is a thing of the venue that is not a table, such as the dance floor or the bar. An item is anything that can be selected on the venue, tables and fixtures alike. French, German and Spanish have a word for each. Italian uses one word for both, which is a known flaw of the Italian texts.

## What depends on the language outside the texts

- **The import of a guest list** reads the column names and the words for yes, coming and not coming of all five languages, whatever the interface is set to. They are in `src/domain/guestImport.ts` and in [data format](data-format.md#guest-import). The help takes its lists from the code.
- **Numbers and dates** are written by the browser for the language of the interface: "12,5 m" in German, "12.5 m" in English.
- **The names in the alphabet** are sorted as the language sorts them.
- **The exported files** are written in the language of the interface. Their file names and the column names of the spreadsheet stay English.
- **The pictures of the help** are taken once per language with `just screenshots`.
- **The font of the PDF files** holds Latin, Greek and Cyrillic letters. A name in another script is printed as a picture, which is right for a name and wrong for the texts of a whole language: a language in another script needs another font first.
