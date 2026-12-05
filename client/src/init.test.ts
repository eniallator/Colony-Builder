import { defaultDataConfig, World } from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import { getElement } from "niall-utils/ui";
import { Vector } from "vectyped";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
} from "vitest";

import type { State } from "./state.ts";
import { INITIAL_POINTER_DETAILS } from "./ui/clickable.ts";
import type { Dialog } from "./ui/dialog.ts";
import {
  createStateful,
  type AppContext,
  type Picking,
  type StatefulAppContext,
} from "./ui/index.ts";

interface MockApp {
  init: Mock<(ctx: AppContext) => State>;
  animationFrame?: Mock<(ctx: StatefulAppContext<State>) => void>;
  onResize?: Mock<(evt: UIEvent, ctx: StatefulAppContext<State>) => void>;
}

const { app, requestAnimationFrame, getAtlas, paintUiTextures } = vi.hoisted(
  (): {
    app: MockApp;
    requestAnimationFrame: Mock<(cb: () => void) => number>;
    getAtlas: Mock<() => object | undefined>;
    paintUiTextures: Mock<() => void>;
  } => ({
    app: { init: vi.fn(), animationFrame: vi.fn(), onResize: vi.fn() },
    requestAnimationFrame: vi.fn(() => 0),
    getAtlas: vi.fn(),
    paintUiTextures: vi.fn(),
  })
);

vi.mock("./index.ts", () => ({ app }));
vi.mock("./render/atlas.ts", () => ({ getAtlas }));
vi.mock("./ui/ui-textures.ts", () => ({ paintUiTextures }));

const NOW_MS = 1_000_000;

const createState = (): State => ({
  camera: { center: Vector.zero(2), zoom: 0 },
  world: new World(),
  pointerDetails: createStateful(INITIAL_POINTER_DETAILS),
  dialog: createStateful<Dialog | null>(null),
  picking: createStateful<Picking | null>(null),
  send: vi.fn(),
});

/** Loads the page as it is once the server has sent the config. */
const load = async () => {
  // A fresh copy of the module is loaded, which has no config yet.
  const { setDataConfig } = await import("@colony-builder/shared");
  setDataConfig(defaultDataConfig);
  await import("./init.ts");
};

const nextFrame = () => {
  requestAnimationFrame.mock.calls[0]?.[0]();
};

const initCtx = () =>
  app.init.mock.calls[0]?.[0] ?? raise(new Error("app.init was not called"));

const frameCtx = () =>
  app.animationFrame?.mock.calls[0]?.[0] ??
  raise(new Error("app.animationFrame was not called"));

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW_MS);
  vi.stubGlobal("requestAnimationFrame", requestAnimationFrame);

  document.head.innerHTML = "";
  document.body.innerHTML = `
    <main data-screen="loading">
      <canvas></canvas>
      <button id="fullscreen-btn"></button>
    </main>`;

  getAtlas.mockReset().mockReturnValue({});
  paintUiTextures.mockReset();
  app.init.mockReset().mockReturnValue(createState());
  app.animationFrame = vi.fn();
  app.onResize = vi.fn();
  requestAnimationFrame.mockClear();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("canvas", () => {
  it("is sized to its bounding rect", async () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 300, 150)
    );

    await load();

    const canvas = getElement<HTMLCanvasElement>("canvas");
    expect([canvas.width, canvas.height]).toEqual([300, 150]);
  });

  it("is resized with the window", async () => {
    await load();
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 640, 480)
    );

    const evt = new UIEvent("resize");
    window.onresize?.(evt);

    const canvas = getElement<HTMLCanvasElement>("canvas");
    expect([canvas.width, canvas.height]).toEqual([640, 480]);
    expect(app.onResize).toHaveBeenCalledExactlyOnceWith(evt, frameCtx());
  });

  it("resizes without an onResize handler", async () => {
    delete app.onResize;
    await load();

    expect(() => {
      window.onresize?.(new UIEvent("resize"));
    }).not.toThrow();
  });

  it("throws when there is no 2d context", async () => {
    getElement<HTMLCanvasElement>("canvas").getContext = () => null;

    await expect(load()).rejects.toThrow(
      "Could not get a 2D rendering context"
    );
  });
});

describe("app context", () => {
  it("initialises the app with the canvas, context and clock", async () => {
    await load();

    const ctx = initCtx();
    const canvas = getElement<HTMLCanvasElement>("canvas");
    expect(app.init).toHaveBeenCalledOnce();
    expect(ctx.canvas).toBe(canvas);
    expect(ctx.ctx).toBe(canvas.getContext("2d"));
    expect(ctx.time).toEqual({
      now: NOW_MS / 1000,
      start: NOW_MS / 1000,
      lastFrame: NOW_MS / 1000,
      delta: 0,
    });
  });

  it("exposes the app state through getState / setState", async () => {
    const state = createState();
    app.init.mockReturnValue(state);
    await load();

    const ctx = frameCtx();
    expect(ctx.getState()).toBe(state);

    const next = createState();
    ctx.setState(next);
    expect(ctx.getState()).toBe(next);
  });
});

describe("animation loop", () => {
  it("runs a frame immediately and schedules the next one", async () => {
    await load();

    expect(app.animationFrame).toHaveBeenCalledOnce();
    expect(requestAnimationFrame).toHaveBeenCalledOnce();
  });

  it("steps no frame until the server has sent the config", async () => {
    await import("./init.ts");

    expect(app.animationFrame).not.toHaveBeenCalled();
    expect(requestAnimationFrame).toHaveBeenCalledOnce();

    const { setDataConfig } = await import("@colony-builder/shared");
    setDataConfig(defaultDataConfig);
    nextFrame();

    expect(app.animationFrame).toHaveBeenCalledOnce();
  });

  it("steps no frame until the textures have loaded", async () => {
    getAtlas.mockReturnValue(undefined);
    await load();

    expect(app.animationFrame).not.toHaveBeenCalled();

    getAtlas.mockReturnValue({});
    nextFrame();

    expect(app.animationFrame).toHaveBeenCalledOnce();
  });

  it("does not ask for the textures before the config is there", async () => {
    await import("./init.ts");

    expect(getAtlas).not.toHaveBeenCalled();
  });

  it("shows the game once it is ready, not before", async () => {
    getAtlas.mockReturnValue(undefined);
    await load();
    const main = getElement("main");
    expect(main.dataset["screen"]).toBe("loading");

    getAtlas.mockReturnValue({});
    nextFrame();

    expect(main.dataset["screen"]).toBe("game");
  });

  it("paints the interface and sizes the canvas as the game is shown, once", async () => {
    getAtlas.mockReturnValue(undefined);
    await load();
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 320, 200)
    );

    getAtlas.mockReturnValue({});
    nextFrame();
    nextFrame();

    const canvas = getElement<HTMLCanvasElement>("canvas");
    expect([canvas.width, canvas.height]).toEqual([320, 200]);
    expect(paintUiTextures).toHaveBeenCalledOnce();
  });

  it("updates the clock on every frame", async () => {
    await load();

    // Short enough not to be capped, and a whole number, as the clock counts.
    const stepMs = Math.floor((defaultDataConfig.time.maxDelta * 1000) / 2);
    vi.setSystemTime(NOW_MS + stepMs);
    nextFrame();

    const { time } = frameCtx();
    expect(app.animationFrame).toHaveBeenCalledTimes(2);
    expect(time.lastFrame).toBe(NOW_MS / 1000);
    expect(time.now).toBe((NOW_MS + stepMs) / 1000);
    expect(time.delta).toBeCloseTo(stepMs / 1000);
  });

  it("steps no further than MAX_DT at once", async () => {
    await load();

    const gapMs = Math.ceil(10 * defaultDataConfig.time.maxDelta * 1000);
    vi.setSystemTime(NOW_MS + gapMs);
    nextFrame();

    const { time } = frameCtx();
    expect(time.delta).toBe(defaultDataConfig.time.maxDelta);
    expect(time.now).toBe((NOW_MS + gapMs) / 1000);
  });

  it("clears the keyboard's per-frame state at the end of a frame", async () => {
    await load();
    const { keyboard } = initCtx();

    document.body.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyA" }));
    expect(keyboard.wasPressed("KeyA")).toBe(true);

    nextFrame();

    expect(keyboard.wasPressed("KeyA")).toBe(false);
  });

  it("does not loop when the app has no animationFrame", async () => {
    delete app.animationFrame;

    await load();

    expect(requestAnimationFrame).not.toHaveBeenCalled();
  });
});

describe("fullscreen button", () => {
  it("requests fullscreen on the main element", async () => {
    await load();
    const requestFullscreen = vi.fn(() => Promise.resolve());
    getElement("main").requestFullscreen = requestFullscreen;

    getElement("#fullscreen-btn").click();

    expect(requestFullscreen).toHaveBeenCalledOnce();
  });

  it("exits fullscreen when already fullscreen", async () => {
    await load();
    const exitFullscreen = vi.fn(() => Promise.resolve());
    document.exitFullscreen = exitFullscreen;
    Object.defineProperty(document, "fullscreenElement", {
      value: getElement("main"),
      configurable: true,
    });

    getElement("#fullscreen-btn").click();

    expect(exitFullscreen).toHaveBeenCalledOnce();
    Reflect.deleteProperty(document, "fullscreenElement");
  });
});
