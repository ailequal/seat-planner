// Colors of the drawing. They are fixed, so an export looks the same on
// every screen.
export const COLOR = {
  grid: "#e7e5e4",
  gridMajor: "#d6d3d1",
  table: "#ffffff",
  tableStroke: "#1f3a34",
  seat: "#f5f5f4",
  seatTight: "#fde68a",
  seatStroke: "#57534e",
  text: "#1c1917",
  textMuted: "#57534e",
  selected: "#2563eb",
  overlap: "#dc2626",
  outside: "#d97706",
  fixture: "#e7e5e4",
  fixtureStroke: "#78716c",
  area: {
    indoor: { fill: "#faf6ee", stroke: "#8a7f6a" },
    outdoor: { fill: "#e8f3e2", stroke: "#5f8f4e" },
    covered: { fill: "#eef2f7", stroke: "#64748b" },
  },
} as const;
