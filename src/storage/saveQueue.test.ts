import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { createSaveQueue, type SaveState } from "./saveQueue.ts";

/** A write whose completion the test controls. */
function controlledWriter() {
  const started: number[] = [];
  const finished: number[] = [];
  const waiting: { resolve: () => void; reject: (error: Error) => void }[] = [];

  const write = vi.fn((value: number) => {
    started.push(value);
    return new Promise<void>((resolve, reject) => {
      waiting.push({
        resolve: () => {
          finished.push(value);
          resolve();
        },
        reject,
      });
    });
  });

  return {
    write,
    started,
    finished,
    /** Lets the oldest running write succeed. */
    async succeed() {
      waiting.shift()?.resolve();
      await vi.advanceTimersByTimeAsync(0);
    },
    /** Lets the oldest running write fail. */
    async fail() {
      waiting.shift()?.reject(new Error("The disk is full."));
      await vi.advanceTimersByTimeAsync(0);
    },
  };
}

function setup() {
  const writer = controlledWriter();
  const states: SaveState[] = [];
  const saved: number[] = [];
  const queue = createSaveQueue<number>({
    write: writer.write,
    delayMs: 300,
    retryDelayMs: 5000,
    onStateChange: (state) => states.push(state),
    onSaved: (value) => saved.push(value),
  });
  return { queue, writer, states, saved };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("timing", () => {
  test("a change is written 300 ms after it happens", async () => {
    const { queue, writer } = setup();

    queue.schedule(1);
    await vi.advanceTimersByTimeAsync(299);
    expect(writer.started).toEqual([]);

    await vi.advanceTimersByTimeAsync(1);
    expect(writer.started).toEqual([1]);
  });

  test("later changes do not push the write back", async () => {
    const { queue, writer } = setup();

    queue.schedule(1);
    await vi.advanceTimersByTimeAsync(200);
    queue.schedule(2);
    await vi.advanceTimersByTimeAsync(100);

    // 300 ms after the first change, with the latest value.
    expect(writer.started).toEqual([2]);
  });

  test("a burst of changes becomes one write of the last value", async () => {
    const { queue, writer } = setup();

    for (let value = 1; value <= 50; value += 1) {
      queue.schedule(value);
    }
    await vi.advanceTimersByTimeAsync(300);
    await writer.succeed();

    expect(writer.started).toEqual([50]);
  });
});

describe("order", () => {
  test("only one write runs at a time", async () => {
    const { queue, writer } = setup();

    queue.schedule(1);
    await vi.advanceTimersByTimeAsync(300);
    queue.schedule(2);
    await vi.advanceTimersByTimeAsync(1000);

    expect(writer.started).toEqual([1]);

    await writer.succeed();
    expect(writer.started).toEqual([1, 2]);
  });

  test("changes made during a write are saved in order, and the last one wins", async () => {
    const { queue, writer, saved } = setup();

    queue.schedule(1);
    await vi.advanceTimersByTimeAsync(300);
    queue.schedule(2);
    queue.schedule(3);
    queue.schedule(4);
    await writer.succeed();
    await writer.succeed();

    expect(writer.started).toEqual([1, 4]);
    expect(writer.finished).toEqual([1, 4]);
    expect(saved).toEqual([1, 4]);
  });
});

describe("state", () => {
  test("goes from saved to saving to saved", async () => {
    const { queue, writer, states } = setup();
    expect(queue.state()).toBe("saved");

    queue.schedule(1);
    expect(queue.state()).toBe("saving");
    expect(queue.hasUnsavedChanges()).toBe(true);

    await vi.advanceTimersByTimeAsync(300);
    await writer.succeed();

    expect(states).toEqual(["saving", "saved"]);
    expect(queue.hasUnsavedChanges()).toBe(false);
  });

  test("stays on saving while more changes are waiting", async () => {
    const { queue, writer, states } = setup();

    queue.schedule(1);
    await vi.advanceTimersByTimeAsync(300);
    queue.schedule(2);
    await writer.succeed();
    expect(queue.state()).toBe("saving");

    await writer.succeed();
    expect(states).toEqual(["saving", "saved"]);
  });

  test("latestUnsaved returns the newest value that is not written yet", async () => {
    const { queue, writer } = setup();
    expect(queue.latestUnsaved()).toBeUndefined();

    queue.schedule(1);
    expect(queue.latestUnsaved()).toBe(1);

    await vi.advanceTimersByTimeAsync(300);
    expect(queue.latestUnsaved()).toBe(1);

    queue.schedule(2);
    expect(queue.latestUnsaved()).toBe(2);

    await writer.succeed();
    await writer.succeed();
    expect(queue.latestUnsaved()).toBeUndefined();
  });
});

describe("a refused write", () => {
  test("sets the error state and keeps the value", async () => {
    const { queue, writer, states, saved } = setup();

    queue.schedule(1);
    await vi.advanceTimersByTimeAsync(300);
    await writer.fail();

    expect(states).toEqual(["saving", "error"]);
    expect(saved).toEqual([]);
    expect(queue.hasUnsavedChanges()).toBe(true);
    expect(queue.latestUnsaved()).toBe(1);
  });

  test("is tried again after the retry delay", async () => {
    const { queue, writer, states } = setup();

    queue.schedule(1);
    await vi.advanceTimersByTimeAsync(300);
    await writer.fail();
    await vi.advanceTimersByTimeAsync(4999);
    expect(writer.started).toEqual([1]);

    await vi.advanceTimersByTimeAsync(1);
    expect(writer.started).toEqual([1, 1]);

    await writer.succeed();
    expect(states).toEqual(["saving", "error", "saved"]);
    expect(queue.hasUnsavedChanges()).toBe(false);
  });

  test("retries the newest value when a change arrived meanwhile", async () => {
    const { queue, writer } = setup();

    queue.schedule(1);
    await vi.advanceTimersByTimeAsync(300);
    queue.schedule(2);
    await writer.fail();
    await vi.advanceTimersByTimeAsync(5000);

    expect(writer.started).toEqual([1, 2]);
  });
});

describe("flush", () => {
  test("writes at once, without waiting for the delay", async () => {
    const { queue, writer } = setup();

    queue.schedule(1);
    const flushed = queue.flush();
    await vi.advanceTimersByTimeAsync(0);

    expect(writer.started).toEqual([1]);

    await writer.succeed();
    await flushed;
    expect(queue.hasUnsavedChanges()).toBe(false);
  });

  test("waits for the running write, then writes what is pending", async () => {
    const { queue, writer } = setup();

    queue.schedule(1);
    await vi.advanceTimersByTimeAsync(300);
    queue.schedule(2);

    let done = false;
    const flushed = queue.flush().then(() => {
      done = true;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe(false);

    await writer.succeed();
    expect(writer.started).toEqual([1, 2]);
    expect(done).toBe(false);

    await writer.succeed();
    await flushed;
    expect(done).toBe(true);
    expect(writer.finished).toEqual([1, 2]);
  });

  test("resolves when there is nothing to write", async () => {
    const { queue, writer } = setup();

    await queue.flush();

    expect(writer.started).toEqual([]);
  });

  test("resolves after a failed write instead of looping", async () => {
    const { queue, writer } = setup();

    queue.schedule(1);
    const flushed = queue.flush();
    await vi.advanceTimersByTimeAsync(0);
    await writer.fail();
    await flushed;

    expect(queue.state()).toBe("error");
    expect(queue.latestUnsaved()).toBe(1);
  });
});

describe("dispose", () => {
  test("stops the pending write", async () => {
    const { queue, writer } = setup();

    queue.schedule(1);
    queue.dispose();
    await vi.advanceTimersByTimeAsync(10_000);

    expect(writer.started).toEqual([]);
  });
});
