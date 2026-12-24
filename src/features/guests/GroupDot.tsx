import type { GroupColor } from "@/domain/project.ts";

import { GROUP_SHADES } from "./groupColors.ts";

/**
 * The dot in the color of a group. With a name it is read out as that name.
 * Without one it is decoration, for places where the name stands next to it.
 */
export function GroupDot({
  color,
  name,
}: {
  color: GroupColor;
  name?: string;
}) {
  return (
    <span
      role={name === undefined ? undefined : "img"}
      aria-label={name}
      aria-hidden={name === undefined ? true : undefined}
      title={name}
      data-testid="group-dot"
      data-color={color}
      className="inline-block size-2.5 shrink-0 rounded-full"
      style={{ backgroundColor: GROUP_SHADES[color].mark }}
    />
  );
}
