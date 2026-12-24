import type { GroupColor } from "@/domain/project.ts";

/**
 * The shades of each group color: `fill` for the seat of a guest on the
 * layout, `mark` for the dot next to a name. They are fixed, like the
 * colors of the drawing, so a group looks the same on every screen.
 *
 * No shade is blue, yellow or light green: on the layout those mean a
 * guest without a group, tight seating and the place a guest is dropped on.
 */
export const GROUP_SHADES: Record<GroupColor, { fill: string; mark: string }> =
  {
    red: { fill: "#fecaca", mark: "#dc2626" },
    orange: { fill: "#fed7aa", mark: "#ea580c" },
    lime: { fill: "#d9f99d", mark: "#65a30d" },
    teal: { fill: "#99f6e4", mark: "#0d9488" },
    purple: { fill: "#e9d5ff", mark: "#9333ea" },
    pink: { fill: "#fbcfe8", mark: "#db2777" },
    brown: { fill: "#e7c9a9", mark: "#92400e" },
    gray: { fill: "#d6d3d1", mark: "#57534e" },
  };
