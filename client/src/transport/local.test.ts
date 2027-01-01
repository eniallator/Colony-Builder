import {
  defaultWorldConfig,
  unsafeEntityId,
  worldConfigUpdateOf,
} from "@little-foundry/shared";
import { raise } from "niall-utils/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { WorkerReply, WorkerRequest } from "../../worker/protocol.ts";
import { claimGame, openWorldId } from "./local.ts";

const message = (data: unknown) => new MessageEvent("message", { data });

// What the worker answers each request with.
let answers: Partial<Record<WorkerRequest["type"], WorkerReply[]>> = {};

class FakePort extends EventTarget {
  readonly start = vi.fn();
  readonly close = vi.fn();
  readonly postMessage = vi.fn(
    (sent: Uint8Array | WorkerRequest, _transfer?: ArrayBuffer[]) => {
      if (sent instanceof Uint8Array) return;
      queueMicrotask(() => {
        for (const reply of answers[sent.type] ?? []) {
          this.dispatchEvent(message(reply));
        }
      });
    }
  );
}

class FakeWorker extends EventTarget {
  static instances: FakeWorker[] = [];

  readonly port = new FakePort();
  readonly url: URL;
  readonly options: WorkerOptions | undefined;

  constructor(url: URL, options?: WorkerOptions) {
    super();
    this.url = url;
    this.options = options;
    FakeWorker.instances.push(this);
  }
}

const lastWorker = () =>
  FakeWorker.instances.at(-1) ?? raise(new Error("No Worker was started"));

const claim = async () =>
  (await claimGame()) ?? raise(new Error("The claim was refused"));

beforeEach(() => {
  FakeWorker.instances = [];
  answers = { open: [{ type: "claimed" }], close: [{ type: "closed" }] };
  vi.stubGlobal("SharedWorker", FakeWorker);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("claimGame", () => {
  it("connects to the one game worker", async () => {
    await claimGame();

    expect(lastWorker().url.pathname).toMatch(/\/worker\/index\.ts$/);
    expect(lastWorker().options).toEqual({ name: "game-worker" });
    expect(lastWorker().port.start).toHaveBeenCalledOnce();
  });

  it("asks the worker to open the world", async () => {
    const world = { id: "world", config: defaultWorldConfig };

    await claimGame(world);

    expect(lastWorker().port.postMessage).toHaveBeenCalledWith({
      type: "open",
      world,
    });
  });

  it("gives nothing when another tab has the game", async () => {
    answers = { open: [{ type: "refused" }] };

    await expect(claimGame()).resolves.toBeUndefined();

    expect(lastWorker().port.close).toHaveBeenCalledOnce();
  });

  it("hands the bytes' buffer to the worker instead of copying it", async () => {
    const bytes = Uint8Array.of(1, 2, 3);
    const transport = await claim();

    transport.send(bytes);

    expect(lastWorker().port.postMessage).toHaveBeenLastCalledWith(bytes, [
      bytes.buffer,
    ]);
  });

  it("passes on the bytes from the worker, and nothing else", async () => {
    const listener = vi.fn();
    const bytes = Uint8Array.of(4, 5);
    (await claim()).onMessage(listener);

    lastWorker().port.dispatchEvent(message("hello"));
    lastWorker().port.dispatchEvent(message(bytes));

    expect(listener).toHaveBeenCalledExactlyOnceWith(bytes);
  });

  it("is open until the worker fails", async () => {
    const listener = vi.fn();
    (await claim()).onStatusChange(listener);
    lastWorker().port.dispatchEvent(message({ type: "claimed" }));
    expect(listener.mock.calls).toEqual([["open"]]);

    lastWorker().dispatchEvent(new Event("error"));

    expect(listener.mock.calls).toEqual([["open"], ["closed"]]);
  });

  it("is closed once the world fails to open", async () => {
    const listener = vi.fn();
    (await claim()).onStatusChange(listener);

    lastWorker().port.dispatchEvent(message({ type: "openFailed" }));

    expect(listener).toHaveBeenLastCalledWith("closed");
  });

  it("is closed from the start when the world had failed already", async () => {
    answers = { open: [{ type: "claimed" }, { type: "openFailed" }] };
    const listener = vi.fn();
    const transport = await claim();

    transport.onStatusChange(listener);

    expect(listener).toHaveBeenCalledExactlyOnceWith("closed");
  });

  it("asks the worker to kick a player", async () => {
    const transport = await claim();
    const id = unsafeEntityId(2);

    transport.kick(id);

    expect(lastWorker().port.postMessage).toHaveBeenLastCalledWith({
      type: "kick",
      id,
    });
  });

  it("asks the worker to change the config", async () => {
    const transport = await claim();

    transport.configure(defaultWorldConfig);

    expect(lastWorker().port.postMessage).toHaveBeenLastCalledWith({
      type: "configure",
      update: worldConfigUpdateOf(defaultWorldConfig),
    });
  });

  it("hands a guest's port to the worker", async () => {
    const guest = new MessageChannel().port1;
    const transport = await claim();

    transport.addGuest(guest);

    expect(lastWorker().port.postMessage).toHaveBeenLastCalledWith(
      { type: "guest" },
      [guest]
    );
  });

  describe("close", () => {
    it("closes the port once the worker has saved", async () => {
      const transport = await claim();

      await transport.close();

      expect(lastWorker().port.close).toHaveBeenCalledOnce();
    });

    it("fails, staying connected, when the save does", async () => {
      answers.close = [{ type: "saveFailed" }];
      const transport = await claim();

      await expect(transport.close()).rejects.toThrow("could not be saved");

      expect(lastWorker().port.close).not.toHaveBeenCalled();
    });
  });
});

describe("openWorldId", () => {
  it.each(["world", undefined])("gives %s when told so", async worldId => {
    answers = { query: [{ type: "status", worldId }] };

    await expect(openWorldId()).resolves.toBe(worldId);

    expect(lastWorker().port.close).toHaveBeenCalledOnce();
  });

  it("waits past anything which is not a reply", async () => {
    answers = {};
    const asked = openWorldId();

    lastWorker().port.dispatchEvent(message(Uint8Array.of(1)));
    lastWorker().port.dispatchEvent(
      message({ type: "status", worldId: "world" })
    );

    await expect(asked).resolves.toBe("world");
  });

  it("gives nothing for any other reply", async () => {
    answers = { query: [{ type: "claimed" }] };

    await expect(openWorldId()).resolves.toBeUndefined();
  });
});
