import {
  defaultWorldConfig,
  encClientMessage,
  encServerMessage,
  regionPosToId,
  tiles,
  tileToId,
  unsafeEntityId,
  unsafePublicHostId,
  unsafeRawPassword,
  unsafeRawToken,
  unsafeRegionPos,
  unsafeRoomCode,
  World,
  type ClientMessage,
  type EntityId,
  type Pos,
  type RegionTiles,
  type ServerMessage,
  type Time,
} from "@little-foundry/shared";
import { raise } from "niall-utils/core";
import { getElement } from "niall-utils/ui";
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

import { defaultClientConfig, setClientConfig } from "./config/index.ts";
import { recallRoom } from "./hosted-room.ts";
import { closeRoom, getCurrentRoom, lockRoom, openRoom } from "./hosting.ts";
import { playerIdFor } from "./identity.ts";
import {
  init,
  leaveGame,
  resumeHosting,
  frame as runFrame,
  startGame,
} from "./index.ts";
import { INITIAL_POINTER_DETAILS } from "./input/clickable.ts";
import { pressControl, zoomBy } from "./input/controls.ts";
import { Keyboard, Mouse, type Picking } from "./input/index.ts";
import { dismissClickHud, setupClickHud } from "./render/system/hud/index.ts";
import { hidePickingHud } from "./render/system/hud/picking-hud.ts";
import type { State } from "./state.ts";
import type { ClientSystem } from "./system.ts";
import {
  claimGame,
  connectWebSocket,
  joinRoom,
  type ClientTransport,
  type ConnectionStatus,
  type GuestTransport,
  type HostedRoom,
  type LocalTransport,
} from "./transport/index.ts";
import type { Dialog } from "./ui/dialog/dialog.ts";
import type { AppContext, GameChoice } from "./ui/index.ts";
import { setupMenu, showMenu } from "./ui/menu/main.ts";
import { setupPlayers } from "./ui/menu/players.ts";
import { setupRoom, showRoom } from "./ui/menu/room.ts";
import { setupGameMenu } from "./ui/settings/game-menu.ts";
import { newWorldConfig, setupSettings } from "./ui/settings/settings.ts";
import { setupWorldMenu } from "./ui/settings/world-menu.ts";
import { createStateful } from "./ui/types.ts";
import { listWorlds, updateWorld } from "./worlds/index.ts";
import { addTestDialog } from "#test/dialog";
import { loadPage } from "#test/page";

const { systems } = vi.hoisted((): { systems: Mock<ClientSystem>[] } => ({
  systems: [vi.fn(), vi.fn()],
}));

vi.mock("./system.ts", () => ({ clientSystems: systems }));
vi.mock("./transport/index.ts", () => ({
  claimGame: vi.fn(),
  connectWebSocket: vi.fn(),
  joinRoom: vi.fn(),
}));
vi.mock("./ui/menu/main.ts", () => ({
  setupMenu: vi.fn(),
  showMenu: vi.fn(),
}));
vi.mock("./ui/menu/room.ts", () => ({
  setupRoom: vi.fn(),
  showRoom: vi.fn(),
}));
vi.mock("./ui/menu/players.ts", () => ({
  setupPlayers: vi.fn(),
  showPlayers: vi.fn(),
}));
vi.mock("./env.ts", () => ({ env: { dispatchUrl: "ws://dispatch" } }));
vi.mock("./hosting.ts", () => ({
  closeRoom: vi.fn(),
  getCurrentRoom: vi.fn(),
  lockRoom: vi.fn(),
  openRoom: vi.fn(),
}));
vi.mock("./identity.ts", () => ({
  playerIdFor: vi.fn(() => "01900000-0000-7000-8000-000000000000"),
}));
vi.mock("./input/controls.ts", () => ({
  pressControl: vi.fn(),
  zoomBy: vi.fn(),
}));
vi.mock("./ui/settings/game-menu.ts", () => ({ setupGameMenu: vi.fn() }));
vi.mock("./ui/settings/world-menu.ts", () => ({ setupWorldMenu: vi.fn() }));
vi.mock("./ui/settings/settings.ts", () => ({
  newWorldConfig: vi.fn(),
  newWorldSeed: vi.fn(),
  setupSettings: vi.fn(),
}));
vi.mock("./render/system/hud/index.ts", () => ({
  dismissClickHud: vi.fn(),
  setupClickHud: vi.fn(),
}));
vi.mock("./render/system/hud/picking-hud.ts", () => ({
  hidePickingHud: vi.fn(),
}));
vi.mock("./worlds/index.ts", () => ({
  listWorlds: vi.fn(),
  updateWorld: vi.fn(),
}));
vi.mock("./hosted-room.ts", () => ({ recallRoom: vi.fn() }));

// A connection which the test drives from the far end.
const createTransport = () => {
  let toMessage: (bytes: Uint8Array) => void = () => undefined;
  let toStatus: (status: ConnectionStatus) => void = () => undefined;

  return {
    addGuest: vi.fn<(port: MessagePort) => void>(),
    kick: vi.fn<LocalTransport["kick"]>(),
    configure: vi.fn<LocalTransport["configure"]>(),
    send: vi.fn<ClientTransport["send"]>(),
    close: vi.fn<ClientTransport["close"]>(() => Promise.resolve()),
    onMessage: vi.fn<ClientTransport["onMessage"]>(listener => {
      toMessage = listener;
    }),
    onStatusChange: vi.fn<ClientTransport["onStatusChange"]>(listener => {
      toStatus = listener;
      listener("open");
    }),
    receive: (message: ServerMessage) => {
      toMessage(encServerMessage.encode(message));
    },
    receiveBytes: (bytes: Uint8Array) => {
      toMessage(bytes);
    },
    setStatus: (status: ConnectionStatus) => {
      toStatus(status);
    },
  };
};

const worldChoice: GameChoice = {
  type: "world",
  world: { id: "a", name: "Home", seed: "seed", lastPlayed: 0 },
};

const createAppContext = (): AppContext => {
  loadPage();
  getElement("main").dataset["screen"] = "menu";
  // Swapped for one built from the real dialogs.
  getElement("#dialog").remove();
  addTestDialog();

  const canvas = getElement<HTMLCanvasElement>("#canvas");
  canvas.width = 100;
  canvas.height = 50;

  return {
    canvas,
    ctx: canvas.getContext("2d") ?? raise(new Error("No 2d context")),
    mouse: new Mouse(canvas),
    keyboard: new Keyboard(canvas),
    time: { now: 1, start: 0, lastFrame: 0.99, delta: 0.01 },
  };
};

const screen = () => getElement("main").dataset["screen"];

const serverTime: Time = { start: 1, lastFrame: 2, now: 3, delta: 1 };
const initMessage: ServerMessage = {
  type: "init",
  id: unsafeEntityId(4),
  time: serverTime,
  config: defaultWorldConfig,
};

const flatRegion: RegionTiles = Array.from(
  { length: defaultWorldConfig.world.regionSideLength ** 2 },
  () => tileToId(tiles[0])
);

let transport = createTransport();

// A page with a game of the chosen kind under way.
const started = async (choice: GameChoice = worldChoice) => {
  const ctx = createAppContext();
  const state = init(ctx);
  await startGame(state, choice);
  return { ctx, state };
};

// The ids of the players the connection has been asked to join as.
const joinedAs = () =>
  transport.send.mock.calls.flatMap(([bytes]) => {
    const sent = encClientMessage.decode(bytes);
    return sent?.type === "join" ? [sent.playerId] : [];
  });

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  transport = createTransport();
  vi.mocked(claimGame).mockResolvedValue(transport);
  vi.mocked(newWorldConfig).mockReturnValue(defaultWorldConfig);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("init", () => {
  it("starts with an empty world, a centred camera and no game", () => {
    const state = init(createAppContext());

    expect([...state.world.entities.query("position")]).toEqual([]);
    expect([...state.world.terrain.ids]).toEqual([]);
    expect(state.camera.center).toEqual([0, 0]);
    expect(state.playerId).toBeUndefined();
    expect(state.transport).toBeUndefined();
    expect(claimGame).not.toHaveBeenCalled();
  });

  it("sets up the click popover and the menu, once each", () => {
    init(createAppContext());

    expect(setupClickHud).toHaveBeenCalledOnce();
    expect(setupMenu).toHaveBeenCalledOnce();
  });

  it("starts the game chosen in the menu", async () => {
    const state = init(createAppContext());

    vi.mocked(setupMenu).mock.calls[0]?.[0](worldChoice);

    await vi.waitFor(() => {
      expect(state.transport).toBe(transport);
    });
  });

  it("sends nothing while there is no game", () => {
    const state = init(createAppContext());

    state.send({
      type: "unload",
      ids: [regionPosToId(unsafeRegionPos([0, 0]))],
    });

    expect(transport.send).not.toHaveBeenCalled();
  });

  it.each(["#leave-btn", "#back-btn"])("leaves on %s", async button => {
    const { state } = await started();

    getElement(button).click();

    expect(state.transport).toBeUndefined();
    await vi.waitFor(() => {
      expect(showMenu).toHaveBeenCalled();
    });
  });

  it("leaves as the page is left", async () => {
    await started();

    window.dispatchEvent(new Event("pagehide"));

    expect(transport.close).toHaveBeenCalled();
  });

  it.each([
    ["keeps the room of a page which may be reloading", false, false],
    ["closes the room of a page which is only put away", true, true],
  ])("%s", async (_, persisted, isClosed) => {
    const { state } = await started();

    window.dispatchEvent(
      Object.assign(new Event("pagehide"), { persisted: persisted })
    );
    await vi.waitFor(() => {
      expect(state.hosting).toBeUndefined();
    });

    // Pages of earlier tests are listening too.
    expect(
      vi.mocked(closeRoom).mock.calls.some(([closed]) => closed === state)
    ).toBe(isClosed);
  });

  it("sets up the settings before reading the client config", () => {
    const { camera } = defaultClientConfig;
    const initialZoom = camera.initialZoom - 1;
    vi.mocked(setupSettings).mockImplementationOnce(() => {
      setClientConfig({
        ...defaultClientConfig,
        camera: { ...camera, initialZoom },
      });
    });

    const state = init(createAppContext());

    expect(state.camera.zoom).toBe(initialZoom);
    setClientConfig(defaultClientConfig);
  });

  describe("mouse", () => {
    const rightClick = ({ canvas }: AppContext) => {
      canvas.onmousedown?.(
        new MouseEvent("mousedown", { clientX: 60, clientY: 30, button: 2 })
      );
    };

    it("sends the right-clicked world position as the destination", async () => {
      const { ctx, state } = await started();
      transport.send.mockClear();

      rightClick(ctx);

      // The click is (10, 5) from the canvas centre, scaled down by 2 ** zoom.
      expect(transport.send).toHaveBeenCalledExactlyOnceWith(
        encClientMessage.encode({
          type: "move",
          position: vector.divide([10, 5], 2 ** state.camera.zoom),
        })
      );
    });

    it("accounts for the camera", async () => {
      const { ctx, state } = await started();
      state.camera.center = [100, 100];
      state.camera.zoom = 1;
      transport.send.mockClear();

      rightClick(ctx);

      expect(transport.send).toHaveBeenCalledExactlyOnceWith(
        encClientMessage.encode({ type: "move", position: [105, 102.5] })
      );
    });

    const picking: Picking = { type: "gather", entityId: unsafeEntityId(1) };

    it("gives up on picking, on moving", async () => {
      const { ctx, state } = await started();
      state.picking.setValue(picking);

      rightClick(ctx);

      expect(state.picking.value).toBeNull();
    });

    it("keeps picking on a click which does not move", async () => {
      const { ctx, state } = await started();
      state.picking.setValue(picking);

      ctx.canvas.onmousedown?.(new MouseEvent("mousedown", { button: 0 }));

      expect(state.picking.value).toBe(picking);
    });

    it.each([0, 1])("ignores mouse button %d", async button => {
      const { ctx } = await started();
      transport.send.mockClear();

      ctx.canvas.onmousedown?.(
        new MouseEvent("mousedown", { clientX: 60, clientY: 30, button })
      );

      expect(transport.send).not.toHaveBeenCalled();
    });

    it("suppresses the browser context menu over the canvas", () => {
      const ctx = createAppContext();
      init(ctx);
      const evt = new MouseEvent("contextmenu", { cancelable: true });

      ctx.canvas.dispatchEvent(evt);

      expect(evt.defaultPrevented).toBe(true);
    });
  });

  describe("keyboard", () => {
    const press = (target: Element) => {
      const init = { code: "KeyA", bubbles: true };
      target.dispatchEvent(new KeyboardEvent("keydown", init));
      target.dispatchEvent(new KeyboardEvent("keyup", init));
    };

    it("hands a pressed key to the controls", () => {
      const ctx = createAppContext();
      const state = init(ctx);

      press(ctx.canvas);

      expect(pressControl).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ code: "KeyA" }),
        state
      );
    });

    it("leaves a key typed into a field alone", () => {
      const ctx = createAppContext();
      init(ctx);
      const input = document.createElement("input");
      ctx.canvas.append(input);

      press(input);

      expect(pressControl).not.toHaveBeenCalled();
    });
  });

  it("keeps the zoom in range as the game menu changes the limits", () => {
    const state = init(createAppContext());

    vi.mocked(setupGameMenu).mock.calls[0]?.[0]();

    expect(zoomBy).toHaveBeenCalledExactlyOnceWith(state, 0);
  });
});

describe("startGame", () => {
  it("claims the game for the chosen world, and notes it was played", async () => {
    await started();

    expect(newWorldConfig).toHaveBeenCalledExactlyOnceWith("seed");
    expect(claimGame).toHaveBeenCalledExactlyOnceWith({
      id: "a",
      config: defaultWorldConfig,
    });
    expect(updateWorld).toHaveBeenCalledExactlyOnceWith("a", {
      lastPlayed: expect.any(Number) as number,
    });
    expect(screen()).toBe("loading");
  });

  it("says so when another tab has the game", async () => {
    vi.mocked(claimGame).mockResolvedValue(undefined);

    const { state } = await started();

    expect(screen()).toBe("error");
    expect(state.transport).toBeUndefined();
    expect(updateWorld).not.toHaveBeenCalled();
  });

  it("starts each game over, with a world and ID of its own", async () => {
    const { state } = await started();
    const { world, worldId } = state;
    state.playerId = unsafeEntityId(1);
    state.serverOffset = 1;
    state.camera = { center: [3, 4], zoom: 0 };
    state.picking.setValue({ type: "gather", entityId: unsafeEntityId(1) });

    await startGame(state, worldChoice);

    expect(state.world).not.toBe(world);
    expect(state.worldId).not.toBe(worldId);
    expect(state.playerId).toBeUndefined();
    expect(state.serverOffset).toBeUndefined();
    expect(state.camera.center).toEqual([0, 0]);
    expect(state.camera.zoom).toBe(defaultClientConfig.camera.initialZoom);
    expect(state.picking.value).toBeNull();
  });

  it("does not track changes to the world, since nothing streams them", async () => {
    const { state } = await started();

    state.world.entities.spawn();
    state.world.terrain.add(regionPosToId(unsafeRegionPos([0, 0])), flatRegion);

    expect(state.world.entities.flushDirtyEntities()).toEqual(new Map());
    expect(state.world.terrain.flushDirtyRegions()).toEqual([]);
  });

  describe("on a dedicated server", () => {
    const choice: GameChoice = { type: "server", host: "host.test" };
    let socket = createTransport();

    beforeEach(() => {
      socket = createTransport();
      vi.mocked(connectWebSocket).mockReturnValue(socket);
    });

    it("claims the game without a world, and connects to the host", async () => {
      await started(choice);

      expect(claimGame).toHaveBeenCalledExactlyOnceWith();
      expect(connectWebSocket).toHaveBeenCalledExactlyOnceWith("host.test");
      expect(updateWorld).not.toHaveBeenCalled();
    });

    it("gives up the claim as it disconnects", async () => {
      const { state } = await started(choice);

      await leaveGame(state);

      expect(socket.close).toHaveBeenCalledOnce();
      expect(transport.close).toHaveBeenCalledOnce();
    });

    it("does not connect while another tab has the game", async () => {
      vi.mocked(claimGame).mockResolvedValue(undefined);

      await started(choice);

      expect(connectWebSocket).not.toHaveBeenCalled();
      expect(screen()).toBe("error");
    });
  });

  describe("joining", () => {
    it("asks to join once the connection opens, as known there", async () => {
      await started();

      expect(playerIdFor).toHaveBeenCalledExactlyOnceWith("world:a");
      expect(joinedAs()).toEqual([
        vi.mocked(playerIdFor).mock.results[0]?.value,
      ]);
    });

    it("is known to a dedicated server by its address", async () => {
      vi.mocked(connectWebSocket).mockReturnValue(createTransport());

      await started({ type: "server", host: "host.test" });

      expect(playerIdFor).toHaveBeenCalledExactlyOnceWith("server:host.test");
    });
  });

  describe("in a room", () => {
    const choice: GameChoice = {
      type: "room",
      code: unsafeRoomCode("CODE"),
      password: undefined,
    };
    const publicHostId = unsafePublicHostId("host");
    let guest: GuestTransport & ReturnType<typeof createTransport>; // no-named-type: a fake with a host

    beforeEach(() => {
      guest = { ...createTransport(), publicHostId };
      vi.mocked(joinRoom).mockResolvedValue(guest);
    });

    it("claims the game, and joins by the code and password", async () => {
      await started(choice);

      expect(claimGame).toHaveBeenCalledExactlyOnceWith();
      expect(joinRoom).toHaveBeenCalledExactlyOnceWith("ws://dispatch", {
        code: "CODE",
        password: undefined,
      });
      expect(playerIdFor).toHaveBeenCalledExactlyOnceWith("host:host");
      expect(showRoom).toHaveBeenLastCalledWith({ type: "unavailable" });
    });

    it("gives up the claim as it leaves", async () => {
      const { state } = await started(choice);

      await leaveGame(state);

      expect(guest.close).toHaveBeenCalledOnce();
      expect(transport.close).toHaveBeenCalledOnce();
    });

    it("says why it couldn't join, and gives up the claim", async () => {
      vi.mocked(joinRoom).mockResolvedValue("refused");

      const { state } = await started(choice);

      expect(screen()).toBe("error");
      expect(state.transport).toBeUndefined();
      expect(transport.close).toHaveBeenCalledOnce();
    });

    it("joins by the token of an invite", async () => {
      const token = unsafeRawToken("token");

      await started({ type: "invite", token });

      expect(joinRoom).toHaveBeenCalledExactlyOnceWith("ws://dispatch", {
        token,
      });
    });

    it("does not join while another tab has the game", async () => {
      vi.mocked(claimGame).mockResolvedValue(undefined);

      await started(choice);

      expect(joinRoom).not.toHaveBeenCalled();
      expect(screen()).toBe("error");
    });

    describe("once the connection is lost", () => {
      const retry = vi.fn();
      const abandon = vi.fn();

      beforeEach(() => {
        Object.assign(guest, { retry, abandon });
      });

      const alreadyConnected: ServerMessage = {
        type: "error",
        error: { type: "alreadyConnected" },
      };
      const said = () =>
        getElement('section[data-screen="error"] output').textContent;

      const reconnecting = async () => {
        const { state } = await started(choice);
        guest.receive(initMessage);
        guest.setStatus("reconnecting");
        return state;
      };

      it("starts the game over, and says it is reconnecting", async () => {
        const { state } = await started(choice);
        guest.receive(initMessage);
        const { world, worldId } = state;

        guest.setStatus("reconnecting");

        expect(state.world).not.toBe(world);
        expect(state.worldId).not.toBe(worldId);
        expect(state.playerId).toBeUndefined();
        expect(screen()).toBe("error");
        expect(said()).toBe("Reconnecting…");
      });

      it("joins again once it is back", async () => {
        await reconnecting();
        guest.send.mockClear();

        guest.setStatus("open");

        expect(
          guest.send.mock.calls.map(
            ([bytes]) => encClientMessage.decode(bytes)?.type
          )
        ).toEqual(["join"]);
      });

      it("tries again while the host still has the old player", async () => {
        await reconnecting();

        guest.receive(alreadyConnected);

        expect(retry).toHaveBeenCalledOnce();
        expect(abandon).not.toHaveBeenCalled();
        expect(said()).toBe("Reconnecting…");
      });

      it("takes the same to be final once back in", async () => {
        await reconnecting();
        guest.receive(initMessage);

        guest.receive(alreadyConnected);

        expect(retry).not.toHaveBeenCalled();
        expect(abandon).toHaveBeenCalledOnce();
        expect(said()).not.toBe("Reconnecting…");
      });
    });
  });

  describe("resuming", () => {
    const remembered = {
      worldId: "a",
      code: unsafeRoomCode("CODE"),
      token: unsafeRawToken("token"),
    };
    const world = { id: "a", name: "Home", seed: "seed", lastPlayed: 0 };

    it("goes back to the world, and takes back its room", async () => {
      vi.mocked(recallRoom).mockReturnValue(remembered);
      vi.mocked(listWorlds).mockReturnValue([world]);
      const state = init(createAppContext());

      await resumeHosting(state);

      expect(claimGame).toHaveBeenCalledExactlyOnceWith({
        id: "a",
        config: defaultWorldConfig,
      });
      expect(openRoom).toHaveBeenCalledExactlyOnceWith(
        state,
        undefined,
        remembered
      );
    });

    it.each([
      ["nothing was hosted", undefined, [world]],
      ["its world has gone", remembered, []],
    ])("does nothing when %s", async (_, room, worlds) => {
      vi.mocked(recallRoom).mockReturnValue(room);
      vi.mocked(listWorlds).mockReturnValue(worlds);

      await resumeHosting(init(createAppContext()));

      expect(claimGame).not.toHaveBeenCalled();
      expect(openRoom).not.toHaveBeenCalled();
    });
  });

  describe("hosting", () => {
    it("can be done from a world, and not until asked", async () => {
      const { state } = await started();

      expect(state.hosting).toEqual({
        worldId: "a",
        addGuest: transport.addGuest,
        kick: transport.kick,
        configure: transport.configure,
        rooms: [],
        isOpening: false,
        isLocked: false,
      });
      expect(showRoom).toHaveBeenLastCalledWith({ type: "closed" });
      expect(openRoom).not.toHaveBeenCalled();
    });

    it("can't be done from a dedicated server", async () => {
      vi.mocked(connectWebSocket).mockReturnValue(createTransport());

      const { state } = await started({ type: "server", host: "host.test" });

      expect(state.hosting).toBeUndefined();
    });

    it("is asked for and ended from the game", async () => {
      const { state } = await started();
      const actions = vi.mocked(setupRoom).mock.calls[0]?.[0];

      actions?.open(undefined);
      actions?.close();

      expect(openRoom).toHaveBeenCalledExactlyOnceWith(state, undefined);
      expect(closeRoom).toHaveBeenCalledExactlyOnceWith(state);
    });

    it("is run from the game, and its players removed", async () => {
      const { state } = await started();
      const actions = vi.mocked(setupRoom).mock.calls[0]?.[0];
      const room = { setPassword: vi.fn(), newInvite: vi.fn() };
      vi.mocked(getCurrentRoom).mockReturnValue(
        room as Partial<HostedRoom> as HostedRoom
      );
      const password = unsafeRawPassword("p");
      const id = unsafeEntityId(2);

      actions?.setLocked(true);
      actions?.setPassword(password);
      actions?.newInvite();
      vi.mocked(setupPlayers).mock.calls[0]?.[0](id);

      expect(lockRoom).toHaveBeenCalledExactlyOnceWith(state, true);
      expect(room.setPassword).toHaveBeenCalledExactlyOnceWith(password);
      expect(room.newInvite).toHaveBeenCalledOnce();
      expect(transport.kick).toHaveBeenCalledExactlyOnceWith(id);
    });

    it("offers the world's rules to whoever runs it", async () => {
      await started();

      expect(getElement("#world-link").hidden).toBe(false);

      vi.mocked(setupWorldMenu).mock.calls[0]?.[0](defaultWorldConfig);

      expect(transport.configure).toHaveBeenCalledExactlyOnceWith(
        defaultWorldConfig
      );
    });

    it("keeps the world's rules from a dedicated server's players", async () => {
      vi.mocked(connectWebSocket).mockReturnValue(createTransport());

      await started({ type: "server", host: "host.test" });

      expect(getElement("#world-link").hidden).toBe(true);
    });

    it("ends as the game is left", async () => {
      const { state } = await started();

      await leaveGame(state);

      expect(closeRoom).toHaveBeenCalledExactlyOnceWith(state);
      expect(state.hosting).toBeUndefined();
    });
  });

  it("keeps the reason given, when the connection then closes", async () => {
    await started();
    transport.receive({ type: "error", error: { type: "serverFull" } });
    const reason = getElement('section[data-screen="error"] output');
    const said = reason.textContent;

    transport.setStatus("closed");

    expect(reason.textContent).toBe(said);
  });

  describe("send", () => {
    it("encodes client messages onto the connection", async () => {
      const { state } = await started();
      transport.send.mockClear();
      const unload: ClientMessage = {
        type: "unload",
        ids: [regionPosToId(unsafeRegionPos([3, -4]))],
      };

      state.send(unload);

      expect(transport.send).toHaveBeenCalledExactlyOnceWith(
        encClientMessage.encode(unload)
      );
    });
  });

  describe("server messages", () => {
    it("stores the player id from an init message", async () => {
      const { state } = await started();

      transport.receive(initMessage);

      expect(state.playerId).toBe(4);
    });

    it("does not take an ordinary message as a refusal", async () => {
      await started();

      transport.receive({ type: "players", players: [] });
      transport.setStatus("closed");

      expect(screen()).toBe("error");
    });

    it("ignores binary data that is not a valid message", async () => {
      const { state } = await started();

      transport.receiveBytes(Uint8Array.of(9, 9, 9));

      expect(state.playerId).toBeUndefined();
      expect([...state.world.entities.query("position")]).toEqual([]);
    });

    it("ignores a game which has been left", async () => {
      const { state } = await started();
      await leaveGame(state);

      transport.receive(initMessage);
      transport.setStatus("closed");

      expect(state.playerId).toBeUndefined();
      expect(screen()).not.toBe("error");
    });
  });

  it("shows the error screen once the connection is lost", async () => {
    await started();

    transport.setStatus("closed");

    expect(screen()).toBe("error");
  });
});

describe("leaveGame", () => {
  it("closes the connection, clears what was on screen and shows the menu", async () => {
    const { state } = await started();
    transport.receive(initMessage);
    // Starting the game cleared them too.
    vi.mocked(dismissClickHud).mockClear();
    vi.mocked(hidePickingHud).mockClear();

    await leaveGame(state);

    expect(transport.close).toHaveBeenCalledOnce();
    expect(state.transport).toBeUndefined();
    expect(state.playerId).toBeUndefined();
    expect(dismissClickHud).toHaveBeenCalledOnce();
    expect(hidePickingHud).toHaveBeenCalledOnce();
    expect(showMenu).toHaveBeenCalledOnce();
  });

  it("only shows the menu when there is no game", async () => {
    await leaveGame(init(createAppContext()));

    expect(showMenu).toHaveBeenCalledOnce();
    expect(dismissClickHud).not.toHaveBeenCalled();
  });

  it("stays in a game which can't be saved", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { state } = await started();
    transport.close.mockRejectedValue(new Error("full"));

    await leaveGame(state);

    expect(state.transport).toBe(transport);
    expect(screen()).toBe("error");
    expect(showMenu).not.toHaveBeenCalled();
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
      playerId: world.entities.spawn({
        type: "player",
        position: playerPosition ?? [0, 0],
      }),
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
