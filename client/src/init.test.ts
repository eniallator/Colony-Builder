import {
  defaultWorldConfig,
  unsafeEntityId,
  World,
} from "@little-foundry/shared";
import { raise } from "niall-utils/core";
import { getElement } from "niall-utils/ui";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
} from "vitest";

import { INITIAL_POINTER_DETAILS } from "./input/clickable.ts";
import type { Picking } from "./input/index.ts";
import type { State } from "./state.ts";
import type { Dialog } from "./ui/dialog/dialog.ts";
import { createStateful, type AppContext } from "./ui/index.ts";
import { loadPage } from "#test/page";

const {
  init,
  frame,
  requestAnimationFrame,
  getAtlas,
  paintUiTextures,
  showMenu,
  startGame,
  takeInvite,
  resumeHosting,
} = vi.hoisted(
  (): {
    init: Mock<(ctx: AppContext) => State>;
    frame: Mock<(state: State, ctx: AppContext) => void>;
    requestAnimationFrame: Mock<(cb: () => void) => number>;
    getAtlas: Mock<() => object | undefined>;
    paintUiTextures: Mock<() => void>;
    showMenu: Mock<() => void>;
    startGame: Mock<(state: State, choice: object) => Promise<void>>;
    takeInvite: Mock<() => string | undefined>;
    resumeHosting: Mock<(state: State) => Promise<void>>;
  } => ({
    startGame: vi.fn(),
    resumeHosting: vi.fn(),
    takeInvite: vi.fn(),
    init: vi.fn(),
    frame: vi.fn(),
    requestAnimationFrame: vi.fn(() => 0),
    getAtlas: vi.fn(),
    paintUiTextures: vi.fn(),
    showMenu: vi.fn(),
  })
);

vi.mock("./index.ts", () => ({ init, frame, startGame, resumeHosting }));
vi.mock("./invite.ts", () => ({ takeInvite }));
vi.mock("./render/atlas.ts", () => ({ getAtlas }));
vi.mock("./ui/ui-textures.ts", () => ({ paintUiTextures }));
vi.mock("./ui/menu/main.ts", () => ({ showMenu }));

const NOW_MS = 1e6;

// The state of a game under way.
const createState = (): State => ({
  camera: { center: [0, 0], zoom: 0 },
  world: new World(),
  worldId: "a",
  playerId: unsafeEntityId(1),
  pointerDetails: createStateful(INITIAL_POINTER_DETAILS),
  dialog: createStateful<Dialog | null>(null),
  picking: createStateful<Picking | null>(null),
  send: vi.fn(),
});

// Loads the page as it is once the server has sent the config.
const load = async () => {
  // A fresh copy of the module is loaded, which has no config yet.
  const { setWorldConfig } = await import("@little-foundry/shared");
  setWorldConfig(defaultWorldConfig);
  await import("./init.ts");
};

const nextFrame = () => {
  requestAnimationFrame.mock.calls[0]?.[0]();
};

const initCtx = () =>
  init.mock.calls[0]?.[0] ?? raise(new Error("init was not called"));

const frameCtx = () =>
  frame.mock.calls[0]?.[1] ?? raise(new Error("frame was not called"));

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW_MS);
  vi.stubGlobal("requestAnimationFrame", requestAnimationFrame);

  document.head.innerHTML = "";
  loadPage();

  getAtlas.mockReset().mockReturnValue({});
  paintUiTextures.mockReset();
  showMenu.mockReset();
  startGame.mockReset();
  takeInvite.mockReset();
  resumeHosting.mockReset();
  init.mockReset().mockReturnValue(createState());
  frame.mockReset();
  requestAnimationFrame.mockClear();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("an invite", () => {
  it("is joined once the page is ready", async () => {
    takeInvite.mockReturnValue("token");

    await load();

    expect(startGame).toHaveBeenCalledExactlyOnceWith(
      init.mock.results[0]?.value,
      { type: "invite", token: "token" }
    );
    expect(resumeHosting).not.toHaveBeenCalled();
  });

  it("goes back to what was hosted when opened without one", async () => {
    await load();

    expect(startGame).not.toHaveBeenCalled();
    expect(resumeHosting).toHaveBeenCalledExactlyOnceWith(
      init.mock.results[0]?.value
    );
  });
});

describe("canvas", () => {
  it("is sized to its bounding rect", async () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 300, 150)
    );

    await load();

    const canvas = getElement<HTMLCanvasElement>("#canvas");
    expect([canvas.width, canvas.height]).toEqual([300, 150]);
  });

  it("is resized with the window", async () => {
    await load();
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 640, 480)
    );

    window.onresize?.(new UIEvent("resize"));

    const canvas = getElement<HTMLCanvasElement>("#canvas");
    expect([canvas.width, canvas.height]).toEqual([640, 480]);
  });

  it("throws when there is no 2d context", async () => {
    getElement<HTMLCanvasElement>("#canvas").getContext = () => null;

    await expect(load()).rejects.toThrow(
      "Could not get a 2D rendering context"
    );
  });
});

describe("app context", () => {
  it("initialises the app with the canvas, context and clock", async () => {
    await load();

    const ctx = initCtx();
    const canvas = getElement<HTMLCanvasElement>("#canvas");
    expect(init).toHaveBeenCalledOnce();
    expect(ctx.canvas).toBe(canvas);
    expect(ctx.ctx).toBe(canvas.getContext("2d"));
    expect(ctx.time).toEqual({
      now: NOW_MS / 1e3,
      start: NOW_MS / 1e3,
      lastFrame: NOW_MS / 1e3,
      delta: 0,
    });
  });

  it("steps each frame with the state the app started with", async () => {
    const state = createState();
    init.mockReturnValue(state);
    await load();

    expect(frame.mock.calls[0]?.[0]).toBe(state);
  });
});

describe("animation loop", () => {
  it("runs a frame immediately and schedules the next one", async () => {
    await load();

    expect(frame).toHaveBeenCalledOnce();
    expect(requestAnimationFrame).toHaveBeenCalledOnce();
  });

  it("steps no frame until the server has said who the player is", async () => {
    const state = createState();
    delete state.playerId;
    init.mockReturnValue(state);
    await load();

    expect(frame).not.toHaveBeenCalled();
    expect(requestAnimationFrame).toHaveBeenCalledOnce();

    state.playerId = unsafeEntityId(1);
    nextFrame();

    expect(frame).toHaveBeenCalledOnce();
  });

  it("steps no frame until the textures have loaded", async () => {
    getAtlas.mockReturnValue(undefined);
    await load();

    expect(frame).not.toHaveBeenCalled();

    getAtlas.mockReturnValue({});
    nextFrame();

    expect(frame).toHaveBeenCalledOnce();
  });

  it("paints the interface and shows the menu once the textures are there", async () => {
    getAtlas.mockReturnValue(undefined);
    await load();
    expect(showMenu).not.toHaveBeenCalled();

    getAtlas.mockReturnValue({});
    nextFrame();
    nextFrame();

    expect(paintUiTextures).toHaveBeenCalledOnce();
    expect(showMenu).toHaveBeenCalledOnce();
  });

  it("shows the game and sizes the canvas once for each world", async () => {
    const state = createState();
    delete state.playerId;
    init.mockReturnValue(state);
    await load();
    const main = getElement("main");
    const canvas = getElement<HTMLCanvasElement>("#canvas");
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 320, 200)
    );

    state.playerId = unsafeEntityId(1);
    nextFrame();
    expect(main.dataset["screen"]).toBe("game");
    expect([canvas.width, canvas.height]).toEqual([320, 200]);

    main.dataset["screen"] = "error";
    nextFrame();
    expect(main.dataset["screen"]).toBe("error");

    state.worldId = "another";
    nextFrame();
    expect(main.dataset["screen"]).toBe("game");
  });

  it("updates the clock on every frame", async () => {
    await load();

    // Short enough not to be capped, and a whole number, as the clock counts.
    const stepMs = Math.floor((defaultWorldConfig.time.maxDelta * 1e3) / 2);
    vi.setSystemTime(NOW_MS + stepMs);
    nextFrame();

    const { time } = frameCtx();
    expect(frame).toHaveBeenCalledTimes(2);
    expect(time.lastFrame).toBe(NOW_MS / 1e3);
    expect(time.now).toBe((NOW_MS + stepMs) / 1e3);
    expect(time.delta).toBeCloseTo(stepMs / 1e3);
  });

  it("steps no further than MAX_DT at once", async () => {
    await load();

    const gapMs = Math.ceil(10 * defaultWorldConfig.time.maxDelta * 1e3);
    vi.setSystemTime(NOW_MS + gapMs);
    nextFrame();

    const { time } = frameCtx();
    expect(time.delta).toBe(defaultWorldConfig.time.maxDelta);
    expect(time.now).toBe((NOW_MS + gapMs) / 1e3);
  });

  it("clears the keyboard's per-frame state at the end of a frame", async () => {
    await load();
    const { keyboard } = initCtx();

    document.body.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyA" }));
    expect(keyboard.wasPressed("KeyA")).toBe(true);

    nextFrame();

    expect(keyboard.wasPressed("KeyA")).toBe(false);
  });
});
