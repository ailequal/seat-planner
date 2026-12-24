/**
 * Translations: English and Italian.
 *
 * Every text the user reads comes from the JSON files in `src/locales`, one
 * folder per language and one file per part of the application. The files are
 * bundled with the application, so no translation is fetched at runtime.
 *
 * https://www.i18next.com/overview/getting-started
 * https://react.i18next.com/
 *
 * Adding a text: add the key to the English file and to the Italian file.
 * The test in `locales.test.ts` fails when one of them is missing, and the
 * lint fails when a screen contains text that is not translated.
 */
import i18n from "i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import { initReactI18next } from "react-i18next";

import enCommon from "@/locales/en/common.json";
import enExport from "@/locales/en/export.json";
import enGuests from "@/locales/en/guests.json";
import enHelp from "@/locales/en/help.json";
import enProject from "@/locales/en/project.json";
import enProjects from "@/locales/en/projects.json";
import enSeating from "@/locales/en/seating.json";
import enVenue from "@/locales/en/venue.json";
import itCommon from "@/locales/it/common.json";
import itExport from "@/locales/it/export.json";
import itGuests from "@/locales/it/guests.json";
import itHelp from "@/locales/it/help.json";
import itProject from "@/locales/it/project.json";
import itProjects from "@/locales/it/projects.json";
import itSeating from "@/locales/it/seating.json";
import itVenue from "@/locales/it/venue.json";

/** The languages of the interface. The first one is the fallback. */
export const LANGUAGES = ["en", "it"] as const;
export type Language = (typeof LANGUAGES)[number];

export const DEFAULT_NAMESPACE = "common";

export const resources = {
  en: {
    common: enCommon,
    export: enExport,
    guests: enGuests,
    help: enHelp,
    project: enProject,
    projects: enProjects,
    seating: enSeating,
    venue: enVenue,
  },
  it: {
    common: itCommon,
    export: itExport,
    guests: itGuests,
    help: itHelp,
    project: itProject,
    projects: itProjects,
    seating: itSeating,
    venue: itVenue,
  },
} as const;

/** Where the chosen language is remembered in `localStorage`. */
const LANGUAGE_STORAGE_KEY = "seat-planner:language";

void i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    fallbackLng: LANGUAGES[0],
    supportedLngs: LANGUAGES,
    // "it-IT" and "it-CH" both use the Italian files.
    nonExplicitSupportedLngs: true,
    load: "languageOnly",
    defaultNS: DEFAULT_NAMESPACE,
    interpolation: {
      // React escapes text by itself.
      escapeValue: false,
    },
    detection: {
      // The stored choice wins. Without one, the browser language decides.
      order: ["localStorage", "navigator"],
      lookupLocalStorage: LANGUAGE_STORAGE_KEY,
      caches: ["localStorage"],
    },
  });

function applyDocumentLanguage(language: string): void {
  // Screen readers and the browser's own features rely on this attribute.
  document.documentElement.lang = language;
}

applyDocumentLanguage(currentLanguage());
i18n.on("languageChanged", () => applyDocumentLanguage(currentLanguage()));

/** The interface language in use right now. */
export function currentLanguage(): Language {
  const resolved = i18n.resolvedLanguage;
  return LANGUAGES.find((language) => language === resolved) ?? LANGUAGES[0];
}

/** Switches the interface language and remembers the choice. */
export function changeLanguage(language: Language): Promise<unknown> {
  return i18n.changeLanguage(language);
}

export default i18n;
