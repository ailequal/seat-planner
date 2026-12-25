/**
 * Tells the other tabs when the stored projects changed.
 *
 * Each tab reads the projects when it shows the project list. A second tab
 * or window can then restore a backup, delete a project or rename one, and
 * the first list would go on offering projects that are gone and hiding
 * the ones that came back. So a tab that changes the stored projects says
 * so on a channel, and a tab that shows the list reads it again.
 *
 * https://developer.mozilla.org/en-US/docs/Web/API/Broadcast_Channel_API
 *
 * Where the browser has no such channel, nothing is announced, and the
 * list is only read again when its tab gets the focus back.
 */

const CHANNEL_NAME = "seat-planner:projects";

const listeners = new Set<() => void>();

/** `undefined` until first needed, `null` when the browser has no channel. */
let channel: BroadcastChannel | null | undefined;

/**
 * The one channel of this tab. A channel does not hear its own messages,
 * so a tab is never told about a change it made itself.
 */
function sharedChannel(): BroadcastChannel | null {
  if (channel === undefined) {
    try {
      channel =
        typeof BroadcastChannel === "undefined"
          ? null
          : new BroadcastChannel(CHANNEL_NAME);
      if (channel) {
        channel.onmessage = () => {
          for (const listener of [...listeners]) {
            listener();
          }
        };
        // Outside a browser an open channel keeps the process running.
        // Browsers have no such method and need none.
        (channel as { unref?: () => void }).unref?.();
      }
    } catch {
      channel = null;
    }
  }
  return channel;
}

/** Tells the other tabs that a project was added, changed or removed. */
export function announceProjectListChange(): void {
  try {
    sharedChannel()?.postMessage("changed");
  } catch {
    // The other tabs read the list again when they get the focus back.
  }
}

/**
 * Calls `listener` whenever another tab announces a change. Returns a
 * function that stops it.
 */
export function onProjectListChange(listener: () => void): () => void {
  sharedChannel();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
