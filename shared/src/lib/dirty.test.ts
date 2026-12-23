import { describe, expect, it } from "vitest";

import { DirtyKeyTracker, DirtyTracker } from "./dirty.ts";

describe("DirtyTracker", () => {
  it("is empty to begin with", () => {
    expect(new DirtyTracker<number>(true).flush()).toEqual([]);
  });

  it("returns the ids marked since the last flush", () => {
    const tracker = new DirtyTracker<number>(true);

    tracker.mark(3);
    tracker.mark(1);

    expect(tracker.flush()).toEqual([3, 1]);
  });

  it("returns an id once however often it was marked", () => {
    const tracker = new DirtyTracker<number>(true);

    tracker.mark(2);
    tracker.mark(2);

    expect(tracker.flush()).toEqual([2]);
  });

  it("is empty after a flush", () => {
    const tracker = new DirtyTracker<number>(true);
    tracker.mark(2);
    tracker.flush();

    expect(tracker.flush()).toEqual([]);
  });

  it("starts again after a flush", () => {
    const tracker = new DirtyTracker<number>(true);
    tracker.mark(2);
    tracker.flush();

    tracker.mark(2);

    expect(tracker.flush()).toEqual([2]);
  });

  it("can be looked at without being flushed", () => {
    const tracker = new DirtyTracker<number>(true);
    tracker.mark(2);

    expect(tracker.peek()).toEqual([2]);
    expect(tracker.flush()).toEqual([2]);
  });

  it("remembers nothing when disabled", () => {
    const tracker = new DirtyTracker<number>(false);

    tracker.mark(2);

    expect(tracker.flush()).toEqual([]);
  });
});

describe("DirtyKeyTracker", () => {
  it("returns each key marked under its id once", () => {
    const tracker = new DirtyKeyTracker<number, string>(true);

    tracker.mark(1, "a");
    tracker.mark(1, "b");
    tracker.mark(1, "a");
    tracker.mark(2, "c");

    expect(tracker.flush()).toEqual(
      new Map([
        [1, new Set(["a", "b"])],
        [2, new Set(["c"])],
      ])
    );
  });

  it("is empty after a flush", () => {
    const tracker = new DirtyKeyTracker<number, string>(true);
    tracker.mark(1, "a");
    tracker.flush();

    expect(tracker.flush()).toEqual(new Map());
  });

  it("can be looked at without being flushed", () => {
    const tracker = new DirtyKeyTracker<number, string>(true);
    tracker.mark(1, "a");

    expect(tracker.peek()).toEqual([1]);
    expect(tracker.flush().size).toBe(1);
  });

  it("remembers nothing when disabled", () => {
    const tracker = new DirtyKeyTracker<number, string>(false);

    tracker.mark(1, "a");

    expect(tracker.flush()).toEqual(new Map());
  });
});
