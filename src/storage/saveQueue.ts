/**
 * The save queue: turns a stream of changes into ordered writes.
 *
 * Every change to the open project is handed to `schedule`. The queue then
 * guarantees three things:
 *
 * - **Soon.** A write starts at most `delayMs` after the first unsaved
 *   change. The delay groups a burst of changes, such as typing a name, into
 *   one write. Later changes do not push the write back.
 * - **In order.** Only one write runs at a time. A change that arrives during
 *   a write is written right after it, so an older value can never land on
 *   top of a newer one.
 * - **Latest wins.** Between two writes only the most recent value is kept.
 *   Each value is the whole project, so nothing is lost by skipping the
 *   values in between.
 *
 * When a write fails, the value is kept and tried again after
 * `retryDelayMs`. The state stays "error" until a write succeeds.
 */

/** What the user is told about their work. */
export type SaveState = "saved" | "saving" | "error";

export interface SaveQueueOptions<T> {
  /** Performs one write. Must reject when the write did not happen. */
  write: (value: T) => Promise<void>;
  /** Longest time between a change and the start of its write. */
  delayMs: number;
  /** Time to wait before trying a failed write again. */
  retryDelayMs: number;
  /** Called whenever the state changes. */
  onStateChange?: (state: SaveState) => void;
  /** Called after each successful write, with the value that was written. */
  onSaved?: (value: T) => void;
}

export interface SaveQueue<T> {
  /** Hands the queue a new value to write. */
  schedule(value: T): void;
  /**
   * Writes what is pending now, without waiting for the delay. Resolves once
   * everything is written, or once a write has failed.
   */
  flush(): Promise<void>;
  /** True while a value is waiting or being written, or after a failure. */
  hasUnsavedChanges(): boolean;
  /** The most recent value that is not known to be written yet. */
  latestUnsaved(): T | undefined;
  /** Current state. */
  state(): SaveState;
  /** Stops the timers. The queue must not be used afterwards. */
  dispose(): void;
}

export function createSaveQueue<T>(options: SaveQueueOptions<T>): SaveQueue<T> {
  const { write, delayMs, retryDelayMs, onStateChange, onSaved } = options;

  /** The newest value that no write has picked up yet. */
  let pending: { value: T } | undefined;
  /** The value of the write that is running now. */
  let writing: { value: T; done: Promise<boolean> } | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let current: SaveState = "saved";
  let disposed = false;

  function setState(next: SaveState): void {
    if (next !== current) {
      current = next;
      onStateChange?.(next);
    }
  }

  function startTimer(delay: number): void {
    if (timer === undefined && !disposed) {
      timer = setTimeout(() => {
        timer = undefined;
        void writePending();
      }, delay);
    }
  }

  function stopTimer(): void {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
  }

  /**
   * Writes the pending value, unless a write is already running. Resolves to
   * `true` when the write succeeded or there was nothing to write.
   */
  async function writePending(): Promise<boolean> {
    if (writing || !pending) {
      return true;
    }

    const { value } = pending;
    pending = undefined;
    const done = write(value).then(
      () => true,
      () => false,
    );
    writing = { value, done };
    const succeeded = await done;
    writing = undefined;

    if (succeeded) {
      onSaved?.(value);
      if (pending) {
        // A change arrived during the write. Write it next.
        setState("saving");
        startTimer(0);
      } else {
        setState("saved");
      }
      return true;
    }

    // Keep the failed value unless a newer one arrived meanwhile.
    pending ??= { value };
    setState("error");
    startTimer(retryDelayMs);
    return false;
  }

  return {
    schedule(value) {
      pending = { value };
      if (current === "saved") {
        setState("saving");
      }
      if (!writing) {
        startTimer(delayMs);
      }
    },

    async flush() {
      stopTimer();
      // A running write must finish first, to keep the order.
      if (writing) {
        await writing.done;
      }
      while (pending && !disposed) {
        stopTimer();
        const succeeded = await writePending();
        if (!succeeded) {
          return;
        }
      }
      if (writing) {
        await writing.done;
      }
    },

    hasUnsavedChanges() {
      return pending !== undefined || writing !== undefined;
    },

    latestUnsaved() {
      return pending?.value ?? writing?.value;
    },

    state() {
      return current;
    },

    dispose() {
      disposed = true;
      stopTimer();
    },
  };
}
