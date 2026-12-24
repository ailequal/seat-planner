import { useTranslation } from "react-i18next";

import type { Project } from "@/domain/project.ts";

import { select, toggleSelected, useVenueView } from "./venueView.ts";

/**
 * Everything in the venue as a list: areas, tables and fixtures.
 *
 * A canvas cannot be reached with the keyboard or read by a screen reader.
 * This list can. Choosing an entry selects the item, and the properties
 * panel then changes it. Shift adds to the selection, as on the canvas.
 */
export function ItemsList({ project }: { project: Project }) {
  const { t } = useTranslation("venue");
  const selection = useVenueView((view) => view.selection);
  const groups = [
    {
      title: t("items.areas"),
      items: project.areas.map((area) => ({ id: area.id, name: area.name })),
    },
    {
      title: t("items.tables"),
      items: project.tables.map((table) => ({
        id: table.id,
        name: table.label,
      })),
    },
    {
      title: t("items.fixtures"),
      items: project.fixtures.map((fixture) => ({
        id: fixture.id,
        name: fixture.label,
      })),
    },
  ];
  const isEmpty = groups.every((group) => group.items.length === 0);

  return (
    <nav
      aria-label={t("items.title")}
      data-testid="items-list"
      className="flex w-52 shrink-0 flex-col gap-3 overflow-y-auto border-r bg-background p-3"
    >
      <h2 className="font-heading text-sm font-semibold">{t("items.title")}</h2>
      {isEmpty && (
        <p className="text-sm text-muted-foreground">{t("items.none")}</p>
      )}
      {groups
        .filter((group) => group.items.length > 0)
        .map((group) => (
          <section key={group.title} className="grid gap-1">
            <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              {group.title}
            </h3>
            <ul className="grid gap-0.5">
              {group.items.map((item) => {
                const selected = selection.includes(item.id);
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      aria-label={t("items.select", { name: item.name })}
                      aria-pressed={selected}
                      onClick={(event) =>
                        event.shiftKey
                          ? toggleSelected(item.id)
                          : select([item.id])
                      }
                      className={`w-full truncate rounded-md px-2 py-1 text-left text-sm hover:bg-accent ${
                        selected ? "bg-accent font-medium" : ""
                      }`}
                    >
                      {item.name}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
    </nav>
  );
}
