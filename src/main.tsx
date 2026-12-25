import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import "./index.css";
// Loads the translations before the first screen renders.
import "./i18n/index.ts";
import { installUnsavedWorkRescue } from "./features/project/rescueUnsavedWork.ts";
import { installPendingInputCommit } from "./features/shell/pendingInput.ts";
import { installStaleFileRecovery } from "./lib/staleFiles.ts";
import { router } from "./router.ts";
import { requestPersistentStorage } from "./storage/persistentStorage.ts";
import { installPageLifecycle } from "./store/projectSession.ts";

// Hand over text that is still in a field when the page goes away. First,
// so that the text is part of what the next listeners save.
installPendingInputCommit();

// Save unsaved work whenever the tab is hidden or closed.
installPageLifecycle();

// Download what the browser refused to save, when its project is left.
installUnsavedWorkRescue();

// Fetch the new version when a file of the old one is gone from the server.
installStaleFileRecovery();

// Ask the browser not to clear this site's data when the disk runs low.
void requestPersistentStorage();

const root = document.getElementById("root");
if (!root) {
  throw new Error("The page has no #root element to render into.");
}

createRoot(root).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
