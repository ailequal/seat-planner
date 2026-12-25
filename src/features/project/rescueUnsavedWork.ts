import {
  createBackup,
  projectBackupFileName,
  serializeBackup,
} from "@/domain/backup.ts";
import { toast } from "@/features/shell/toast.ts";
import i18n from "@/i18n/index.ts";
import { APP_VERSION } from "@/lib/appVersion.ts";
import { downloadTextFile } from "@/storage/download.ts";
import { onUnsavedWorkAtClose } from "@/store/projectSession.ts";

/**
 * Makes sure that work is never dropped without a trace.
 *
 * When the browser refuses to save a project and to journal it, and the
 * user leaves the project all the same, the latest state exists only in the
 * memory of the tab. It is downloaded as a backup file at that moment, and
 * a message says so. Restoring the file brings the work back.
 */
export function installUnsavedWorkRescue(): void {
  onUnsavedWorkAtClose((project) => {
    const file = projectBackupFileName(project);
    downloadTextFile(
      file,
      serializeBackup(createBackup([project], APP_VERSION)),
      "application/json",
    );
    toast.error(
      i18n.t("project:saveError.rescued", { name: project.name, file }),
    );
  });
}
