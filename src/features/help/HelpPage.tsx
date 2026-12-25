import { SparklesIcon } from "lucide-react";
import { useTranslation } from "react-i18next";

import exportEn from "@/assets/help/en/export.png";
import guestsEn from "@/assets/help/en/guests.png";
import seatingEn from "@/assets/help/en/seating.png";
import venueEn from "@/assets/help/en/venue.png";
import exportIt from "@/assets/help/it/export.png";
import guestsIt from "@/assets/help/it/guests.png";
import seatingIt from "@/assets/help/it/seating.png";
import venueIt from "@/assets/help/it/venue.png";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { useOpenSample } from "@/features/projects/useOpenSample.ts";
import { toast } from "@/features/shell/toast.ts";
import { ShortcutsList } from "@/features/venue/ShortcutsList.tsx";
import { currentLanguage } from "@/i18n/index.ts";
import { APP_VERSION } from "@/lib/appVersion.ts";
import { resetDismissedTips } from "@/storage/settings.ts";

/**
 * The screenshots of the four steps, taken from the sample project by
 * `just screenshots`.
 */
const HELP_IMAGES = {
  en: {
    guests: guestsEn,
    venue: venueEn,
    seating: seatingEn,
    export: exportEn,
  },
  it: {
    guests: guestsIt,
    venue: venueIt,
    seating: seatingIt,
    export: exportIt,
  },
} as const;

/** The questions of the FAQ, in the order they are shown. */
const QUESTIONS = [
  "dataStored",
  "clearData",
  "moveComputer",
  "offline",
  "twoPeople",
  "browsers",
  "language",
  "units",
  "csvFormat",
  "rejectedRows",
  "groups",
  "guestDetails",
  "replies",
  "rules",
  "areaKinds",
  "lShapedRoom",
  "seatCount",
  "tableWarning",
  "seatGuest",
  "seatLater",
  "swapGuests",
  "fullTable",
  "seatGroup",
  "sharePlan",
  "catering",
  "printLarge",
  "editLayout",
  "pdfLetters",
  "spreadsheet",
  "autoSeat",
  "placeCards",
  "tableCards",
] as const;

/** The sections of the page, in order. Their ids are the link targets. */
const SECTIONS = [
  "gettingStarted",
  "csvFormat",
  "keyboardShortcuts",
  "yourData",
  "faq",
] as const;

/**
 * The Help page: how the application works, where the data lives and the
 * answers to common questions. It also shows the version.
 */
export function HelpPage() {
  const { t } = useTranslation("help");
  const { t: tProjects } = useTranslation("projects");
  const openSample = useOpenSample();
  // The pictures exist in the languages of the interface.
  const language = currentLanguage() === "it" ? "it" : "en";

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-10 p-6">
      <header className="flex flex-col gap-2">
        <h1 className="font-heading text-2xl font-semibold">{t("title")}</h1>
        <p className="text-muted-foreground">{t("purpose")}</p>
        <nav aria-label={t("contents")} className="mt-2">
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {SECTIONS.map((section) => (
              <li key={section}>
                {/* A hash link would replace the route, which also lives in
                    the hash. The button scrolls to the section instead. */}
                <Button
                  variant="link"
                  className="h-auto p-0"
                  onClick={() =>
                    document
                      .getElementById(section)
                      ?.scrollIntoView({ behavior: "smooth" })
                  }
                >
                  {t(`${section}.title`)}
                </Button>
              </li>
            ))}
          </ul>
        </nav>
      </header>

      <section
        id="gettingStarted"
        aria-labelledby="getting-started-title"
        className="flex scroll-mt-20 flex-col gap-4"
      >
        <h2
          id="getting-started-title"
          className="font-heading text-xl font-semibold"
        >
          {t("gettingStarted.title")}
        </h2>
        <p>{t("gettingStarted.intro")}</p>
        <ol className="grid gap-8">
          {(["guests", "venue", "seating", "export"] as const).map((step) => (
            <li key={step} className="grid gap-2">
              <h3 className="font-medium">
                {t(`gettingStarted.${step}Title`)}
              </h3>
              <p className="text-muted-foreground">
                {t(`gettingStarted.${step}Body`)}
              </p>
              <img
                src={HELP_IMAGES[language][step]}
                alt={t(`gettingStarted.${step}Image`)}
                width={1280}
                height={800}
                loading="lazy"
                data-testid="help-screenshot"
                className="h-auto w-full rounded-lg border"
              />
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap items-center gap-3 rounded-md bg-muted p-3 text-sm">
          <p className="flex-1">{t("gettingStarted.sample")}</p>
          <Button variant="outline" size="sm" onClick={openSample}>
            <SparklesIcon />
            {tProjects("sample.action")}
          </Button>
        </div>
      </section>

      <section
        id="csvFormat"
        aria-labelledby="csv-format-title"
        className="flex scroll-mt-20 flex-col gap-3"
      >
        <h2
          id="csv-format-title"
          className="font-heading text-xl font-semibold"
        >
          {t("csvFormat.title")}
        </h2>
        <p>{t("csvFormat.intro")}</p>
        <p>{t("csvFormat.columns")}</p>
        <ul className="list-disc pl-5 text-muted-foreground">
          <li>{t("csvFormat.firstNames")}</li>
          <li>{t("csvFormat.lastNames")}</li>
          <li>{t("csvFormat.fullNames")}</li>
          <li>{t("csvFormat.groupNames")}</li>
          <li>{t("csvFormat.mealNames")}</li>
          <li>{t("csvFormat.childNames")}</li>
          <li>{t("csvFormat.mobilityNames")}</li>
          <li>{t("csvFormat.notesNames")}</li>
          <li>{t("csvFormat.replyNames")}</li>
        </ul>
        <p>{t("csvFormat.noHeader")}</p>
        <p>{t("csvFormat.oneColumn")}</p>
        <p>{t("csvFormat.marks")}</p>
        <p>{t("csvFormat.replies")}</p>
        <p>{t("csvFormat.mapping")}</p>
        <p>{t("csvFormat.groups")}</p>
        <p>{t("csvFormat.details")}</p>
        <div className="flex flex-wrap items-center gap-4">
          <a
            href="./samples/guests.csv"
            download="guests-sample.csv"
            className="underline underline-offset-4"
          >
            {t("csvFormat.sample")}
          </a>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              resetDismissedTips();
              toast.success(t("csvFormat.tipsShown"));
            }}
          >
            {t("csvFormat.tips")}
          </Button>
        </div>
      </section>

      <section
        id="keyboardShortcuts"
        aria-labelledby="keyboard-shortcuts-title"
        className="flex scroll-mt-20 flex-col gap-3"
      >
        <h2
          id="keyboard-shortcuts-title"
          className="font-heading text-xl font-semibold"
        >
          {t("keyboardShortcuts.title")}
        </h2>
        <p>{t("keyboardShortcuts.intro")}</p>
        <ShortcutsList />
      </section>

      <section
        id="yourData"
        aria-labelledby="your-data-title"
        className="flex scroll-mt-20 flex-col gap-3"
      >
        <h2 id="your-data-title" className="font-heading text-xl font-semibold">
          {t("yourData.title")}
        </h2>
        <p>{t("yourData.where")}</p>
        <p>{t("yourData.saving")}</p>
        <p>{t("yourData.backup")}</p>
        <p>{t("yourData.restore")}</p>
      </section>

      <section
        id="faq"
        aria-labelledby="faq-title"
        className="flex scroll-mt-20 flex-col gap-3"
      >
        <h2 id="faq-title" className="font-heading text-xl font-semibold">
          {t("faq.title")}
        </h2>
        <Accordion type="multiple">
          {QUESTIONS.map((question) => (
            <AccordionItem key={question} value={question}>
              <AccordionTrigger>
                {t(`faq.${question}.question`)}
              </AccordionTrigger>
              <AccordionContent>{t(`faq.${question}.answer`)}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </section>

      <footer className="border-t pt-4 text-sm text-muted-foreground">
        <p data-testid="app-version">
          {t("version", { version: APP_VERSION })}
        </p>
      </footer>
    </div>
  );
}
