/**
 * The router. Routes are the files in `src/routes`. The TanStack Router
 * plugin turns them into `routeTree.gen.ts` during development and build.
 *
 * The application uses hash history: the route lives after the `#` in the
 * address, as in `index.html#/help`. The server therefore only ever serves
 * `index.html`, so the same build works at the root of a local server and
 * under the `/seat-planner/` path of GitHub Pages, with no server rules.
 *
 * https://tanstack.com/router/latest/docs/framework/react/guide/history-types
 */
import { createHashHistory, createRouter } from "@tanstack/react-router";

import { routeTree } from "./routeTree.gen.ts";

export const router = createRouter({
  routeTree,
  history: createHashHistory(),
  defaultPreload: "intent",
  scrollRestoration: true,
});

// Registers the router type, so links and navigation are type-checked.
declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
