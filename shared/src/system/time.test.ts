import { describe, expect, it } from "vitest";

import { defaultDataConfig } from "../config/index.ts";
import { advanceTime, encTime, type Time } from "./time.ts";

const time: Time = {
  start: 1.5,
  lastFrame: 1_000_000.25,
  now: 1_000_000.75,
  delta: 0.5,
};

describe("encTime", () => {
  it("round-trips a time", () => {
    expect(encTime.decode(encTime.encode(time))).toEqual(time);
  });

  it("keeps the precision of a clock that has run for a long time", () => {
    const late: Time = { ...time, now: 1_700_000_000.123, delta: 1 / 60 };

    expect(encTime.decode(encTime.encode(late))).toEqual(late);
  });

  it("rejects a value that is not a time", () => {
    expect(encTime.guard({ ...time, now: "now" })).toBe(false);
    expect(encTime.guard({ start: 0, lastFrame: 0, now: 0 })).toBe(false);
  });

  it("rejects truncated bytes", () => {
    expect(encTime.decode(encTime.encode(time).slice(1))).toBeUndefined();
  });
});

describe("advanceTime", () => {
  const { maxDelta } = defaultDataConfig.time;
  const startedAt = (now: number): Time => ({
    start: now,
    lastFrame: now,
    now,
    delta: 0,
  });

  it("moves the clock on to the time given, which is in milliseconds", () => {
    const clock = startedAt(10);

    advanceTime(clock, 10_000 + (maxDelta * 1000) / 2);

    expect(clock.now).toBeCloseTo(10 + maxDelta / 2);
    expect(clock.delta).toBeCloseTo(maxDelta / 2);
  });

  it("remembers where the clock was", () => {
    const clock = startedAt(10);

    advanceTime(clock, 10_000 + (maxDelta * 1000) / 2);

    expect(clock.lastFrame).toBe(10);
    expect(clock.start).toBe(10);
  });

  it("steps no further than the longest step at once", () => {
    const clock = startedAt(10);

    advanceTime(clock, 10_000 + 10 * maxDelta * 1000);

    expect(clock.delta).toBe(maxDelta);
    expect(clock.now).toBeCloseTo(10 + 10 * maxDelta);
  });

  it("doesn't step backwards when the clock does", () => {
    const clock = startedAt(10);

    advanceTime(clock, 5_000);

    expect(clock.delta).toBe(0);
  });
});
