import type { SaveStorage } from "@colony-builder/server-core";
import {
  defaultWorldConfig,
  setWorldConfig,
  type Time,
} from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
} from "vitest";

import { serveGame, type WorkerScope } from "./serve.ts";

// What the game does is not under test here, only how it is served.
const { game, session } = vi.hoisted(() => {
  const session = { receive: vi.fn(), disconnect: vi.fn() };
  return {
    session,
    game: {
      connect: vi.fn(
        (_send: (bytes: Uint8Array<ArrayBuffer>) => void) => session
      ),
      tick: vi.fn((_time: Time) => undefined),
    },
  };
});
const createGame = vi.hoisted(() => vi.fn());
vi.mock("@colony-builder/server-core", () => ({ createGame }));

const { maxDelta, tps } = defaultWorldConfig.time;
const TICK_MS = 1000 / tps;

interface Served {
  postMessage: Mock<WorkerScope["postMessage"]>;
  receive: (data: unknown) => void;
}

// Lets whatever waits on the game being made run.
const settle = () => vi.advanceTimersByTimeAsync(0);

const start = (storage?: SaveStorage): Served => {
  const postMessage = vi.fn<WorkerScope["postMessage"]>();
  const addEventListener = vi.fn<WorkerScope["addEventListener"]>();
  serveGame({ postMessage, addEventListener }, storage);

  const [, listener] =
    addEventListener.mock.calls[0] ??
    raise(new Error("No message listener was added"));

  return {
    postMessage,
    receive: data => {
      listener(new MessageEvent("message", { data }));
    },
  };
};

const serve = async (): Promise<Served> => {
  const served = start();
  await settle();
  return served;
};

beforeEach(() => {
  vi.useFakeTimers();
  setWorldConfig(defaultWorldConfig);
  game.connect.mockClear();
  game.tick.mockClear();
  session.receive.mockClear();
  createGame.mockReset().mockResolvedValue(game);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("serveGame", () => {
  it("makes the game from the storage it is given", () => {
    const storage = {
      read: () => Promise.resolve(undefined),
      write: () => Promise.resolve(),
    };

    start(storage);

    expect(createGame).toHaveBeenCalledExactlyOnceWith(storage);
  });

  it("passes on what the page sends before the game is made", async () => {
    const served = start();
    const bytes = Uint8Array.of(4);

    served.receive(bytes);
    await settle();

    expect(session.receive).toHaveBeenCalledExactlyOnceWith(bytes);
  });

  it("connects the page to the game, once", async () => {
    await serve();

    expect(game.connect).toHaveBeenCalledOnce();
  });

  it("hands each message the game sends over to the page, instead of copying it", async () => {
    const { postMessage } = await serve();
    const [send] = game.connect.mock.calls[0] ?? [];
    const bytes = new Uint8Array(new ArrayBuffer(4));

    send?.(bytes);

    expect(postMessage).toHaveBeenCalledExactlyOnceWith(bytes, [bytes.buffer]);
  });

  it("passes bytes the page sends to the game", async () => {
    const served = await serve();
    const bytes = Uint8Array.of(1, 2, 3);

    served.receive(bytes);
    await settle();

    expect(session.receive).toHaveBeenCalledExactlyOnceWith(bytes);
  });

  it("ignores messages that are not bytes", async () => {
    const served = await serve();

    served.receive("hello");
    await settle();

    expect(session.receive).not.toHaveBeenCalled();
  });

  it("ticks the game at once, and then on a timer", async () => {
    await serve();
    expect(game.tick).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(TICK_MS - 1);
    expect(game.tick).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1);
    expect(game.tick).toHaveBeenCalledTimes(2);

    vi.advanceTimersByTime(TICK_MS);
    expect(game.tick).toHaveBeenCalledTimes(3);
  });

  it("gives each tick the one clock, kept up to date", async () => {
    await serve();
    vi.advanceTimersByTime(TICK_MS);

    const [first, second] = game.tick.mock.calls.map(([time]) => time);
    expect(second).toBe(first);
    expect(second?.now).toBeGreaterThan(0);
  });

  it("caps a long gap between ticks at the longest step", async () => {
    await serve();
    vi.setSystemTime(Date.now() + 10 * maxDelta * 1000);

    vi.advanceTimersByTime(TICK_MS);

    const [, time] = game.tick.mock.calls.map(([tickTime]) => tickTime);
    expect(time?.delta).toBeLessThanOrEqual(maxDelta);
  });
});
