/**
 * Asks the browser to keep this site's data.
 *
 * By default a browser may delete a site's storage when the disk runs low.
 * Persistent storage exempts the site from that cleanup. The browser decides
 * on its own whether to grant it and usually shows no prompt.
 *
 * https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/persist
 *
 * Returns whether the data is now persistent. A refusal is not an error: the
 * application works the same, and the backup reminder covers the risk.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) {
      return false;
    }
    if (await navigator.storage.persisted()) {
      return true;
    }
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
