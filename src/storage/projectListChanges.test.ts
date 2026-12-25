import { afterEach, describe, expect, test } from "vitest";

import {
  announceProjectListChange,
  onProjectListChange,
} from "./projectListChanges.ts";

/** A second channel of the same name stands for another tab. */
function otherTab(): BroadcastChannel {
  return new BroadcastChannel("seat-planner:projects");
}

/** Resolves with the next message that a channel receives. */
function nextMessage(channel: BroadcastChannel): Promise<unknown> {
  return new Promise((resolve) => {
    channel.onmessage = (event) => resolve(event.data);
  });
}

const opened: BroadcastChannel[] = [];
afterEach(() => {
  for (const channel of opened.splice(0)) {
    channel.close();
  }
});

describe("changes to the stored projects", () => {
  test("are announced to another tab", async () => {
    const other = otherTab();
    opened.push(other);
    const heard = nextMessage(other);

    announceProjectListChange();

    expect(await heard).toBe("changed");
  });

  test("of another tab reach a listener, until it stops listening", async () => {
    const other = otherTab();
    opened.push(other);
    let calls = 0;
    let heard: () => void = () => undefined;
    const stop = onProjectListChange(() => {
      calls += 1;
      heard();
    });

    const first = new Promise<void>((resolve) => {
      heard = resolve;
    });
    other.postMessage("changed");
    await first;
    expect(calls).toBe(1);

    stop();
    const echo = otherTab();
    opened.push(echo);
    const delivered = nextMessage(echo);
    other.postMessage("changed");
    await delivered;
    expect(calls).toBe(1);
  });

  test("of this tab do not reach its own listeners", async () => {
    const other = otherTab();
    opened.push(other);
    let calls = 0;
    const stop = onProjectListChange(() => {
      calls += 1;
    });
    const delivered = nextMessage(other);

    announceProjectListChange();
    await delivered;

    stop();
    expect(calls).toBe(0);
  });
});
