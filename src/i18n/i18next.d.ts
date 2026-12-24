// Tells TypeScript which translation keys exist, read from the English
// files. A mistyped key then fails the type check instead of showing the raw
// key on screen. https://www.i18next.com/overview/typescript
import "i18next";

import type { DEFAULT_NAMESPACE, resources } from "./index.ts";

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: typeof DEFAULT_NAMESPACE;
    resources: (typeof resources)["en"];
  }
}
