import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { defaultUnitsForLocale } from "@/domain/units.ts";
import { toast } from "@/features/shell/toast.ts";
import { createSample } from "@/store/projectLibrary.ts";

/**
 * Returns a function that creates the sample project in the language of
 * the interface and opens its venue. The project list and the Help page
 * both offer it.
 */
export function useOpenSample(): () => void {
  const { t } = useTranslation("projects");
  const { t: tVenue } = useTranslation("venue");
  const navigate = useNavigate();

  return () => {
    void (async () => {
      try {
        const projectId = await createSample({
          name: t("sample.name"),
          units: defaultUnitsForLocale(navigator.language),
          texts: {
            hall: tVenue("defaultNames.indoor"),
            terrace: t("sample.terrace"),
            garden: tVenue("defaultNames.outdoor"),
            table: tVenue("defaultNames.table"),
            headTable: tVenue("defaultNames.headTable"),
            danceFloor: tVenue("fixtures.dance-floor"),
            bar: tVenue("fixtures.bar"),
            buffet: tVenue("fixtures.buffet"),
            family: t("sample.family"),
            friends: t("sample.friends"),
            colleagues: t("sample.colleagues"),
            vegetarian: t("sample.vegetarian"),
            noGluten: t("sample.noGluten"),
            highChair: t("sample.highChair"),
          },
        });
        toast.success(t("sample.created"));
        await navigate({
          to: "/projects/$projectId/venue",
          params: { projectId },
        });
      } catch {
        toast.error(t("messages.storageFailed"));
      }
    })();
  };
}
