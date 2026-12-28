import { describe, expect, it, vi } from "vitest";

import { memoryBroker } from "./memory.ts";

describe("memoryBroker", () => {
  it("delivers to the connection named, until it stops listening", async () => {
    const broker = memoryBroker();
    const [first, second] = [vi.fn(), vi.fn()];
    const stop = await broker.subscribe("first", first);
    await broker.subscribe("second", second);

    await broker.publish("first", { type: "closed" });
    await stop();
    await broker.publish("first", { type: "closed" });

    expect(first).toHaveBeenCalledExactlyOnceWith({ type: "closed" });
    expect(second).not.toHaveBeenCalled();
  });
});
