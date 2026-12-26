import {
  createPlayer,
  defaultWorldConfig,
  encClientMessage,
  encServerMessage,
  regionPosToId,
  SOCKET_PORT,
  tiles,
  tileToId,
  unsafeEntityId,
  unsafeRegionPos,
  World,
  type ClientMessage,
  type EntityId,
  type Pos,
  type RegionTiles,
  type ServerMessage,
  type Time,
} from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import { toElement } from "niall-utils/ui";
import { vector } from "vectyped/functional";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
} from "vitest";

import { defaultClientConfig, getClientConfig } from "./config/index.ts";
import { init, frame as runFrame } from "./index.ts";
import { INITIAL_POINTER_DETAILS } from "./input/clickable.ts";
import { Keyboard, Mouse, type Picking } from "./input/index.ts";
import type { State } from "./state.ts";
import type { ClientSystem } from "./system.ts";
import type { Dialog } from "./ui/dialog/dialog.ts";
import type { AppContext } from "./ui/index.ts";
import { createStateful } from "./ui/types.ts";
import { addTestDialog } from "#test/dialog";

const { systems } = vi.hoisted((): { systems: Mock<ClientSystem>[] } => ({
  systems: [vi.fn(), vi.fn()],
}));

vi.mock("./system.ts", () => ({ clientSystems: systems }));

class FakeWebSocket extends EventTarget {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static instances: FakeWebSocket[] = [];

  binaryType = "blob";
  readyState = FakeWebSocket.OPEN;
  readonly send = vi.fn();

  readonly url: string;

  constructor(url: string) {
    super();
    this.url = url;
    FakeWebSocket.instances.push(this);
  }
}

const lastSocket = () =>
  FakeWebSocket.instances.at(-1) ?? raise(new Error("No WebSocket was opened"));

class FakeWorker extends EventTarget {
  static instances: FakeWorker[] = [];

  readonly postMessage = vi.fn();

  constructor() {
    super();
    FakeWorker.instances.push(this);
  }
}

const lastWorker = () =>
  FakeWorker.instances.at(-1) ?? raise(new Error("No Worker was started"));

const createAppContext = (): AppContext => {
  const canvas = toElement("<canvas></canvas>");
  canvas.width = 100;
  canvas.height = 50;

  document.body.replaceChildren(
    toElement('<button id="inventory-btn"></button>')
  );
  addTestDialog();

  return {
    canvas,
    ctx: canvas.getContext("2d") ?? raise(new Error("No 2d context")),
    mouse: new Mouse(canvas),
    keyboard: new Keyboard(canvas),
    time: { now: 1, start: 0, lastFrame: 0.99, delta: 0.01 },
  };
};

const message = (data: unknown) => new MessageEvent("message", { data });

const serverMessage = (serverMsg: ServerMessage) =>
  message(encServerMessage.encode(serverMsg).buffer);

const serverTime: Time = { start: 1, lastFrame: 2, now: 3, delta: 1 };

const flatRegion: RegionTiles = Array.from(
  { length: defaultWorldConfig.world.regionSideLength ** 2 },
  () => tileToId(tiles[0])
);

beforeEach(() => {
  FakeWebSocket.instances = [];
  FakeWorker.instances = [];
  vi.stubGlobal("WebSocket", FakeWebSocket);
  vi.stubGlobal("Worker", FakeWorker);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  history.replaceState(null, "", "/");
});

describe("init", () => {
  it("starts with an empty world and a centred camera", () => {
    const state = init(createAppContext());

    expect([...state.world.entities.query("position")]).toEqual([]);
    expect([...state.world.terrain.ids]).toEqual([]);
    expect(state.camera.center).toEqual([0, 0]);
    expect(state.playerId).toBeUndefined();
  });

  describe("client config", () => {
    const { camera } = defaultClientConfig;

    beforeEach(() => {
      localStorage.clear();
    });

    it("starts from the one the browser has stored", () => {
      const stored = {
        ...defaultClientConfig,
        camera: { ...camera, initialZoom: camera.initialZoom + 1 },
      };
      localStorage.setItem("client-config", JSON.stringify(stored));

      const state = init(createAppContext());

      expect(getClientConfig()).toEqual(stored);
      expect(state.camera.zoom).toBe(stored.camera.initialZoom);
    });

    it.each([
      ["nothing", null],
      ["something unreadable", "{"],
      ["something else", "{}"],
    ])("uses the default when %s is stored", (_, stored) => {
      if (stored != null) localStorage.setItem("client-config", stored);

      const state = init(createAppContext());

      expect(getClientConfig()).toBe(defaultClientConfig);
      expect(state.camera.zoom).toBe(camera.initialZoom);
    });
  });

  it("connects to the server on the page's host", () => {
    init(createAppContext());

    expect(lastSocket().url).toBe(`ws://${location.hostname}:${SOCKET_PORT}`);
    expect(lastSocket().binaryType).toBe("arraybuffer");
  });

  it("uses a secure socket on https pages", () => {
    vi.stubGlobal("location", { protocol: "https:", hostname: "example.com" });

    init(createAppContext());

    expect(lastSocket().url).toBe(`wss://example.com:${SOCKET_PORT}`);
  });

  describe("singleplayer", () => {
    beforeEach(() => {
      history.replaceState(null, "", "/?singleplayer");
    });

    it("runs the game in a worker instead of connecting to a server", () => {
      init(createAppContext());

      expect(FakeWorker.instances).toHaveLength(1);
      expect(FakeWebSocket.instances).toHaveLength(0);
    });

    it("applies messages from the worker to the world", () => {
      const state = init(createAppContext());

      lastWorker().dispatchEvent(
        message(
          encServerMessage.encode({
            type: "init",
            id: unsafeEntityId(4),
            time: serverTime,
            config: defaultWorldConfig,
          })
        )
      );

      expect(state.playerId).toBe(4);
    });
  });

  describe("connection", () => {
    const screen = () => document.querySelector("main")?.dataset["screen"];
    const withMain = () => {
      const ctx = createAppContext();
      document.body.append(
        toElement(
          '<main data-screen="game"><section data-screen="error"><output></output></section></main>'
        )
      );
      return ctx;
    };

    it("stays on its screen while the connection is up", () => {
      init(withMain());

      expect(screen()).toBe("game");
    });

    it("shows the error screen once the connection is lost", () => {
      init(withMain());

      lastSocket().dispatchEvent(new Event("close"));

      expect(screen()).toBe("error");
    });
  });

  it("does not track changes to the world, since nothing streams them", () => {
    const state = init(createAppContext());

    state.world.entities.spawn();
    state.world.terrain.add(regionPosToId(unsafeRegionPos([0, 0])), flatRegion);

    expect(state.world.entities.flushDirtyEntities()).toEqual(new Map());
    expect(state.world.terrain.flushDirtyRegions()).toEqual([]);
  });

  describe("joining", () => {
    // The ids of the players the socket has been asked to join as.
    const joinedAs = () =>
      lastSocket().send.mock.calls.flatMap(([bytes]) => {
        const sent = encClientMessage.decode(bytes as Uint8Array);
        return sent?.type === "join" ? [sent.playerId] : [];
      });

    beforeEach(() => {
      localStorage.clear();
    });

    it("asks to join once the connection opens", () => {
      init(createAppContext());

      expect(joinedAs()).toHaveLength(1);
    });

    it("joins as the same player again", () => {
      init(createAppContext());
      const first = joinedAs();

      init(createAppContext());

      expect(joinedAs()).toEqual(first);
    });

    it("replaces a stored id which is not one", () => {
      init(createAppContext());
      const [first] = joinedAs();
      for (const key of Object.keys(localStorage)) {
        localStorage.setItem(key, "nobody");
      }

      init(createAppContext());

      expect(joinedAs()).toHaveLength(1);
      expect(joinedAs()).not.toEqual([first]);
    });
  });

  describe("send", () => {
    it("encodes client messages onto the socket", () => {
      const state = init(createAppContext());
      lastSocket().send.mockClear();
      const unload: ClientMessage = {
        type: "unload",
        ids: [regionPosToId(unsafeRegionPos([3, -4]))],
      };

      state.send(unload);

      expect(lastSocket().send).toHaveBeenCalledExactlyOnceWith(
        encClientMessage.encode(unload)
      );
    });
  });

  describe("server messages", () => {
    it("stores the player id from an init message", () => {
      const state = init(createAppContext());

      lastSocket().dispatchEvent(
        serverMessage({
          type: "init",
          id: unsafeEntityId(4),
          time: serverTime,
          config: defaultWorldConfig,
        })
      );

      expect(state.playerId).toBe(4);
    });

    it("ignores messages that are not binary", () => {
      const state = init(createAppContext());

      lastSocket().dispatchEvent(message("hello"));

      expect(state.playerId).toBeUndefined();
    });

    it("ignores binary data that is not a valid message", () => {
      const state = init(createAppContext());

      lastSocket().dispatchEvent(message(Uint8Array.of(9, 9, 9).buffer));

      expect(state.playerId).toBeUndefined();
      expect([...state.world.entities.query("position")]).toEqual([]);
      expect([...state.world.terrain.ids]).toEqual([]);
    });
  });

  describe("inventory dialog", () => {
    it("opens from the inventory button once the player is known", () => {
      const state = init(createAppContext());
      const id = unsafeEntityId(1);
      lastSocket().dispatchEvent(
        serverMessage({
          type: "init",
          id,
          time: serverTime,
          config: defaultWorldConfig,
        })
      );

      document.querySelector<HTMLButtonElement>("#inventory-btn")?.click();

      expect(state.dialog.value).toEqual({ type: "inventory", entityId: id });
      expect(document.querySelector("dialog")?.open).toBe(true);
    });
  });

  describe("mouse", () => {
    it("sends the right-clicked world position as the destination", () => {
      const ctx = createAppContext();
      const state = init(ctx);
      lastSocket().send.mockClear();

      ctx.canvas.onmousedown?.(
        new MouseEvent("mousedown", { clientX: 60, clientY: 30, button: 2 })
      );

      // The click is (10, 5) from the canvas centre, scaled down by 2 ** zoom.
      expect(lastSocket().send).toHaveBeenCalledExactlyOnceWith(
        encClientMessage.encode({
          type: "move",
          position: vector.divide([10, 5], 2 ** state.camera.zoom),
        })
      );
    });

    it("accounts for the camera", () => {
      const ctx = createAppContext();
      const state = init(ctx);
      state.camera.center = [100, 100];
      state.camera.zoom = 1;
      lastSocket().send.mockClear();

      ctx.canvas.onmousedown?.(
        new MouseEvent("mousedown", { clientX: 60, clientY: 30, button: 2 })
      );

      expect(lastSocket().send).toHaveBeenCalledExactlyOnceWith(
        encClientMessage.encode({
          type: "move",
          position: [105, 102.5],
        })
      );
    });

    const picking: Picking = { type: "gather", entityId: unsafeEntityId(1) };

    it("gives up on picking, on moving", () => {
      const ctx = createAppContext();
      const state = init(ctx);
      state.picking.setValue(picking);

      ctx.canvas.onmousedown?.(
        new MouseEvent("mousedown", { clientX: 60, clientY: 30, button: 2 })
      );

      expect(state.picking.value).toBeNull();
    });

    it("keeps picking on a click which does not move", () => {
      const ctx = createAppContext();
      const state = init(ctx);
      state.picking.setValue(picking);

      ctx.canvas.onmousedown?.(new MouseEvent("mousedown", { button: 0 }));

      expect(state.picking.value).toBe(picking);
    });

    it.each([0, 1])("ignores mouse button %d", button => {
      const ctx = createAppContext();
      init(ctx);
      lastSocket().send.mockClear();

      ctx.canvas.onmousedown?.(
        new MouseEvent("mousedown", { clientX: 60, clientY: 30, button })
      );

      expect(lastSocket().send).not.toHaveBeenCalled();
    });

    it("suppresses the browser context menu over the canvas", () => {
      const ctx = createAppContext();
      init(ctx);
      const evt = new MouseEvent("contextmenu", { cancelable: true });

      ctx.canvas.dispatchEvent(evt);

      expect(evt.defaultPrevented).toBe(true);
    });
  });

  describe("keyboard zoom", () => {
    const press = ({ canvas }: AppContext, code: string) => {
      canvas.dispatchEvent(new KeyboardEvent("keydown", { code }));
      canvas.dispatchEvent(new KeyboardEvent("keyup", { code }));
    };

    it.each([
      ["Equal", 1],
      ["NumpadAdd", 1],
      ["Minus", -1],
      ["NumpadSubtract", -1],
    ])("%s changes the zoom by %d", (code, change) => {
      const ctx = createAppContext();
      const state = init(ctx);
      // Clear of both limits, so it can move either way.
      const zoom = defaultClientConfig.camera.minZoom + 1;
      state.camera.zoom = zoom;

      press(ctx, code);

      expect(state.camera.zoom).toBe(zoom + change);
    });

    it("ignores other keys", () => {
      const ctx = createAppContext();
      const state = init(ctx);
      state.camera.zoom = defaultClientConfig.camera.minZoom + 1;
      const { zoom } = state.camera;

      press(ctx, "KeyA");

      expect(state.camera.zoom).toBe(zoom);
    });

    it("stops at the maximum zoom", () => {
      const ctx = createAppContext();
      const state = init(ctx);

      for (let i = 0; i <= defaultClientConfig.camera.maxZoom; i++)
        press(ctx, "Equal");

      expect(state.camera.zoom).toBe(defaultClientConfig.camera.maxZoom);
    });

    it("stops at the minimum zoom", () => {
      const ctx = createAppContext();
      const state = init(ctx);

      for (
        let i = 0;
        i <=
        defaultClientConfig.camera.initialZoom -
          defaultClientConfig.camera.minZoom +
          1;
        i++
      ) {
        press(ctx, "Minus");
      }

      expect(state.camera.zoom).toBe(defaultClientConfig.camera.minZoom);
    });
  });
});

describe("frame", () => {
  const frame = (state: State) => {
    const ctx = createAppContext();
    runFrame(state, ctx);
    return ctx;
  };

  const createState = (playerPosition?: Pos): State => {
    const world = new World();

    return {
      camera: { center: [0, 0], zoom: 0 },
      world,
      playerId: createPlayer(world, playerPosition),
      pointerDetails: createStateful(INITIAL_POINTER_DETAILS),
      dialog: createStateful<Dialog | null>(null),
      picking: createStateful<Picking | null>(null),
      send: vi.fn(),
    };
  };

  const firstCtx = (system: Mock<ClientSystem> | undefined) =>
    system?.mock.calls[0]?.[0] ?? raise(new Error("System was not called"));

  it("runs every client system once, in order", () => {
    const order: number[] = [];
    systems.forEach((system, i) => {
      system.mockImplementation(() => {
        order.push(i);
      });
    });

    frame(createState());

    expect(order).toEqual([0, 1]);
  });

  it("gives the systems the state and the app context", () => {
    const state = createState();

    const ctx = frame(state);

    const systemCtx = firstCtx(systems[0]);
    expect(systemCtx.world).toBe(state.world);
    expect(systemCtx.camera).toBe(state.camera);
    expect(systemCtx.playerId).toBe(state.playerId);
    expect(systemCtx.canvas).toBe(ctx.canvas);
    expect(systemCtx.ctx).toBe(ctx.ctx);
    expect(systemCtx.time).toBe(ctx.time);
  });

  it("has the systems run only around the player", () => {
    const state = createState();

    frame(state);

    expect(state.world.isSimulated([0, 0])).toBe(true);
    expect(
      state.world.isSimulated([
        defaultWorldConfig.world.regionSideLength * 100,
        0,
      ])
    ).toBe(false);
  });

  it("shares one context between all systems", () => {
    frame(createState());

    expect(firstCtx(systems[1])).toBe(firstCtx(systems[0]));
  });

  describe("when the player has no position yet", () => {
    const far = regionPosToId(
      unsafeRegionPos([defaultWorldConfig.world.unloadedSideLength, 0])
    );

    const stateWithout = (playerId?: EntityId): State => {
      const world = new World();
      world.terrain.add(far, flatRegion);

      return {
        camera: { center: [0, 0], zoom: 0 },
        world,
        playerId,
        pointerDetails: createStateful(INITIAL_POINTER_DETAILS),
        dialog: createStateful<Dialog | null>(null),
        picking: createStateful<Picking | null>(null),
        send: vi.fn(),
      };
    };

    it("keeps all terrain without a player id", () => {
      const state = stateWithout();

      frame(state);

      expect(state.world.terrain.optGet(far)).toBe(flatRegion);
      expect(state.send).not.toHaveBeenCalled();
    });

    it("keeps all terrain while the player entity has not arrived", () => {
      const state = stateWithout(unsafeEntityId(1));

      frame(state);

      expect(state.world.terrain.optGet(far)).toBe(flatRegion);
      expect(state.send).not.toHaveBeenCalled();
    });

    it("still runs the systems", () => {
      frame(stateWithout());

      expect(systems[0]).toHaveBeenCalledOnce();
      expect(systems[1]).toHaveBeenCalledOnce();
    });
  });

  describe("unloading entities", () => {
    const half = defaultWorldConfig.world.unloadedSideLength / 2;
    const atRegion = (x: number): Pos => [
      (x + 0.5) * defaultWorldConfig.world.regionSideLength,
      0,
    ];

    it("drops entities outside the unload square without telling the server", () => {
      const state = createState();
      const far = state.world.entities.spawn({ position: atRegion(half) });
      const near = state.world.entities.spawn({ position: atRegion(0) });

      frame(state);

      expect(state.world.entities.optGet(far, "position")).toBeUndefined();
      expect(state.world.entities.optGet(near, "position")).toBeDefined();
      expect(state.send).not.toHaveBeenCalled();
    });

    it("keeps entities on the inclusive lower and exclusive upper edge", () => {
      const state = createState();
      const low = state.world.entities.spawn({ position: atRegion(-half) });
      const high = state.world.entities.spawn({ position: atRegion(half - 1) });

      frame(state);

      expect(state.world.entities.optGet(low, "position")).toBeDefined();
      expect(state.world.entities.optGet(high, "position")).toBeDefined();
      expect(state.send).not.toHaveBeenCalled();
    });

    it("is centred on the region the player is in", () => {
      const state = createState([
        5.5 * defaultWorldConfig.world.regionSideLength,
        0,
      ]);
      const behind = state.world.entities.spawn({
        position: atRegion(5 - half - 1),
      });

      frame(state);

      expect(state.world.entities.optGet(behind, "position")).toBeUndefined();
    });
  });

  describe("unloading terrain", () => {
    const half = defaultWorldConfig.world.unloadedSideLength / 2;

    it("drops regions outside the unload square and tells the server", () => {
      const state = createState();
      const far = regionPosToId(unsafeRegionPos([half, 0]));
      state.world.terrain.add(
        regionPosToId(unsafeRegionPos([0, 0])),
        flatRegion
      );
      state.world.terrain.add(far, flatRegion);

      frame(state);

      expect([...state.world.terrain.ids]).toEqual([
        regionPosToId(unsafeRegionPos([0, 0])),
      ]);
      expect(state.send).toHaveBeenCalledExactlyOnceWith({
        type: "unload",
        ids: [far],
      });
    });

    it("keeps regions on the inclusive lower and exclusive upper edge", () => {
      const state = createState();
      state.world.terrain.add(
        regionPosToId(unsafeRegionPos([-half, 0])),
        flatRegion
      );
      state.world.terrain.add(
        regionPosToId(unsafeRegionPos([half - 1, 0])),
        flatRegion
      );

      frame(state);

      expect([...state.world.terrain.ids]).toEqual([
        regionPosToId(unsafeRegionPos([-half, 0])),
        regionPosToId(unsafeRegionPos([half - 1, 0])),
      ]);
      expect(state.send).not.toHaveBeenCalled();
    });

    it("sends nothing when there is nothing to unload", () => {
      const state = createState();
      state.world.terrain.add(
        regionPosToId(unsafeRegionPos([0, 0])),
        flatRegion
      );

      frame(state);

      expect(state.send).not.toHaveBeenCalled();
    });

    it("is centred on the region the player is in", () => {
      const state = createState([
        5.5 * defaultWorldConfig.world.regionSideLength,
        0,
      ]);
      const behind = regionPosToId(unsafeRegionPos([5 - half - 1, 0]));
      state.world.terrain.add(
        regionPosToId(unsafeRegionPos([0, 0])),
        flatRegion
      );
      state.world.terrain.add(behind, flatRegion);

      frame(state);

      expect([...state.world.terrain.ids]).toEqual([
        regionPosToId(unsafeRegionPos([0, 0])),
      ]);
      expect(state.send).toHaveBeenCalledExactlyOnceWith({
        type: "unload",
        ids: [behind],
      });
    });

    it("unloads in one message, in store order", () => {
      const state = createState();
      const [a, b] = [
        regionPosToId(unsafeRegionPos([half, 0])),
        regionPosToId(unsafeRegionPos([0, -half - 1])),
      ];
      state.world.terrain.add(a, flatRegion);
      state.world.terrain.add(b, flatRegion);

      frame(state);

      expect(state.send).toHaveBeenCalledExactlyOnceWith({
        type: "unload",
        ids: [a, b],
      });
    });

    it("happens before the systems run", () => {
      const state = createState();
      const far = regionPosToId(unsafeRegionPos([half, 0]));
      state.world.terrain.add(far, flatRegion);
      const seenByFirstSystem: boolean[] = [];
      systems[0]?.mockImplementation(({ world }) => {
        seenByFirstSystem.push(world.terrain.optGet(far) != null);
      });

      frame(state);

      expect(seenByFirstSystem).toEqual([false]);
    });
  });
});
