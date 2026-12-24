import type { Step } from "@/domain/steps.ts";

/** The route of each step. Spelled out so the router can type-check them. */
export const STEP_ROUTES = {
  guests: "/projects/$projectId/guests",
  venue: "/projects/$projectId/venue",
  seating: "/projects/$projectId/seating",
  export: "/projects/$projectId/export",
} as const satisfies Record<Step, string>;
