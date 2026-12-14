import {
  defaultDataConfig,
  setDataConfig,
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
vi.mock("@colony-builder/server-core", () => ({ createGame: () => game }));

const { maxDelta, tps } = defaultDataConfig.time;
const TICK_MS = 1000 / tps;

interface Served {
  postMessage: Mock<WorkerScope["postMessage"]>;
  receive: (data: unknown) => void;
}

const serve = (): Served => {
  const postMessage = vi.fn<WorkerScope["postMessage"]>();
  const addEventListener = vi.fn<WorkerScope["addEventListener"]>();
  serveGame({ postMessage, addEventListener });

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

beforeEach(() => {
  vi.useFakeTimers();
  setDataConfig(defaultDataConfig);
  game.connect.mockClear();
  game.tick.mockClear();
  session.receive.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("serveGame", () => {
  it("connects the page to the game, once", () => {
    serve();

    expect(game.connect).toHaveBeenCalledOnce();
  });

  it("hands each message the game sends over to the page, instead of copying it", () => {
    const { postMessage } = serve();
    const [send] = game.connect.mock.calls[0] ?? [];
    const bytes = new Uint8Array(new ArrayBuffer(4));

    send?.(bytes);

    expect(postMessage).toHaveBeenCalledExactlyOnceWith(bytes, [bytes.buffer]);
  });

  it("passes bytes the page sends to the game", () => {
    const served = serve();
    const bytes = Uint8Array.of(1, 2, 3);

    served.receive(bytes);

    expect(session.receive).toHaveBeenCalledExactlyOnceWith(bytes);
  });

  it("ignores messages that are not bytes", () => {
    const served = serve();

    served.receive("hello");

    expect(session.receive).not.toHaveBeenCalled();
  });

  it("ticks the game at once, and then on a timer", () => {
    serve();
    expect(game.tick).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(TICK_MS - 1);
    expect(game.tick).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1);
    expect(game.tick).toHaveBeenCalledTimes(2);

    vi.advanceTimersByTime(TICK_MS);
    expect(game.tick).toHaveBeenCalledTimes(3);
  });

  it("gives each tick the one clock, kept up to date", () => {
    serve();
    vi.advanceTimersByTime(TICK_MS);

    const [first, second] = game.tick.mock.calls.map(([time]) => time);
    expect(second).toBe(first);
    expect(second?.now).toBeGreaterThan(0);
  });

  it("caps a long gap between ticks at the longest step", () => {
    serve();
    vi.setSystemTime(Date.now() + 10 * maxDelta * 1000);

    vi.advanceTimersByTime(TICK_MS);

    const [, time] = game.tick.mock.calls.map(([tickTime]) => tickTime);
    expect(time?.delta).toBeLessThanOrEqual(maxDelta);
  });
});
