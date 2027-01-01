import { unsafeConnectionId } from "@little-foundry/shared";
import { describe, expect, it, vi } from "vitest";

import { memoryBroker } from "./memory.ts";

describe("memoryBroker", () => {
  it("delivers to the connection named, until it stops listening", async () => {
    const broker = memoryBroker();
    const [first, second] = [vi.fn(), vi.fn()];
    const id = unsafeConnectionId("first");
    const stop = await broker.subscribe(id, first);
    await broker.subscribe(unsafeConnectionId("second"), second);

    await broker.publish(id, { type: "closed" });
    await stop();
    await broker.publish(id, { type: "closed" });

    expect(first).toHaveBeenCalledExactlyOnceWith({ type: "closed" });
    expect(second).not.toHaveBeenCalled();
  });
});
