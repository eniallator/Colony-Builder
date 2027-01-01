import {
  defaultWorldConfig,
  getWorldConfig,
  regionPosToId,
  tiles,
  tileToId,
  unsafeEntityId,
  unsafeRegionPos,
  World,
  type RegionTiles,
  type ServerMessage,
  type Tile,
  type WorldConfig,
} from "@little-foundry/shared";
import { testCharacter } from "@little-foundry/shared/testing";
import { describe, expect, it, vi } from "vitest";

import { INITIAL_POINTER_DETAILS } from "../input/clickable.ts";
import type { Picking } from "../input/picking.ts";
import type { State } from "../state.ts";
import type { Dialog } from "../ui/dialog/dialog.ts";
import { showError, showPlayers } from "../ui/index.ts";
import { createStateful } from "../ui/types.ts";
import { messageHandler } from "./handler.ts";

vi.mock(import("../ui/index.ts"), async importOriginal => ({
  ...(await importOriginal()),
  showError: vi.fn(),
  showPlayers: vi.fn(),
}));

const createState = (): State => ({
  camera: { center: [0, 0], zoom: 0 },
  world: new World(),
  pointerDetails: createStateful(INITIAL_POINTER_DETAILS),
  dialog: createStateful<Dialog | null>(null),
  picking: createStateful<Picking | null>(null),
  send: vi.fn(),
});

const region = (tile: Tile): RegionTiles =>
  Array.from({ length: defaultWorldConfig.world.regionSideLength ** 2 }, () =>
    tileToId(tile)
  );

const loaded = (regionTiles: RegionTiles) => ({ tiles: regionTiles });

const [firstTile, secondTile] = tiles;

describe("messageHandler", () => {
  it.each([true, false])("lists the players, to a host: %o", isHost => {
    const state = createState();
    state.playerId = unsafeEntityId(3);
    if (isHost) state.hosting = {} as NonNullable<State["hosting"]>; // as-never-needed: only that it is there is read
    const players = [{ id: unsafeEntityId(3), character: testCharacter }];

    messageHandler(state, { type: "players", players });

    expect(showPlayers).toHaveBeenLastCalledWith(
      players,
      state.playerId,
      isHost
    );
  });

  it("takes up a change to the world config", () => {
    const state = createState();
    const { tasks } = getWorldConfig();

    messageHandler(state, {
      type: "worldConfigUpdate",
      update: {
        ...getWorldConfig(),
        tasks: { ...tasks, maxTasks: tasks.maxTasks - 1 },
      },
    });

    expect(getWorldConfig().tasks.maxTasks).toBe(tasks.maxTasks - 1);
  });

  it("stores the player id from an init message", () => {
    const state = createState();

    messageHandler(state, {
      type: "init",
      id: unsafeEntityId(3),
      time: { start: 1, lastFrame: 2, now: 3, delta: 1 },
      config: defaultWorldConfig,
    });

    expect(state.playerId).toBe(3);
  });

  it("works out how far the server's clock is ahead from an init message", () => {
    const state = createState();
    const ahead = 100;

    messageHandler(state, {
      type: "init",
      id: unsafeEntityId(3),
      time: {
        start: 0,
        lastFrame: 0,
        now: Date.now() / 1e3 + ahead,
        delta: 0,
      },
      config: defaultWorldConfig,
    });

    expect(state.serverOffset).toBeCloseTo(ahead, 0);
  });

  it("makes the config from an init message the one in force", () => {
    const config: WorldConfig = { ...defaultWorldConfig };
    const state = createState();

    messageHandler(state, {
      type: "init",
      id: unsafeEntityId(3),
      time: { start: 0, lastFrame: 0, now: 0, delta: 0 },
      config,
    });

    expect(getWorldConfig()).toBe(config);
  });

  it("ignores a removed entity it does not have", () => {
    const state = createState();

    messageHandler(state, {
      type: "regions",
      snapshot: new Map(),
      removed: new Set([unsafeEntityId(5)]),
    });

    expect([...state.world.entities.query("position")]).toEqual([]);
  });

  it("applies the regions from a terrain message", () => {
    const state = createState();
    const first = region(firstTile);

    messageHandler(state, {
      type: "regions",
      snapshot: new Map([
        [regionPosToId(unsafeRegionPos([2, -3])), loaded(first)],
      ]),
      removed: new Set(),
    });

    expect(
      state.world.terrain.get(regionPosToId(unsafeRegionPos([2, -3])))
    ).toBe(first);
  });

  it("keeps regions that an earlier terrain message delivered", () => {
    const state = createState();
    const first = region(firstTile);
    const second = region(secondTile);
    messageHandler(state, {
      type: "regions",
      snapshot: new Map([
        [regionPosToId(unsafeRegionPos([0, 0])), loaded(first)],
      ]),
      removed: new Set(),
    });

    messageHandler(state, {
      type: "regions",
      snapshot: new Map([
        [regionPosToId(unsafeRegionPos([1, 0])), loaded(second)],
      ]),
      removed: new Set(),
    });

    expect(
      state.world.terrain.get(regionPosToId(unsafeRegionPos([0, 0])))
    ).toBe(first);
    expect(
      state.world.terrain.get(regionPosToId(unsafeRegionPos([1, 0])))
    ).toBe(second);
  });

  it("forgets the entities a regions message removes", () => {
    const state = createState();
    const gone = state.world.entities.spawn({ position: [0, 0] });
    const kept = state.world.entities.spawn({ position: [1, 1] });

    messageHandler(state, {
      type: "regions",
      snapshot: new Map(),
      removed: new Set([gone]),
    });

    expect([...state.world.entities.query("position")]).toEqual([kept]);
  });

  it("drops and asks again for regions which couldn't be applied in full", () => {
    const state = createState();
    const id = regionPosToId(unsafeRegionPos([0, 0]));
    vi.spyOn(state.world, "applySnapshot").mockReturnValue([id]);
    const unload = vi.spyOn(state.world, "unloadRegions");

    messageHandler(state, {
      type: "regions",
      snapshot: new Map(),
      removed: new Set(),
    });

    expect(unload).toHaveBeenCalledExactlyOnceWith(new Set([id]));
    expect(state.send).toHaveBeenCalledExactlyOnceWith({
      type: "unload",
      ids: [id],
    });
  });

  it("asks for nothing when a regions message applies in full", () => {
    const state = createState();

    messageHandler(state, {
      type: "regions",
      snapshot: new Map(),
      removed: new Set(),
    });

    expect(state.send).not.toHaveBeenCalled();
  });

  it("shows the error an error message carries", () => {
    messageHandler(createState(), {
      type: "error",
      error: { type: "alreadyConnected" },
    });

    expect(showError).toHaveBeenCalledExactlyOnceWith("alreadyConnected");
  });

  const messages: ServerMessage[] = [
    {
      type: "init",
      id: unsafeEntityId(3),
      time: { start: 0, lastFrame: 0, now: 0, delta: 0 },
      config: defaultWorldConfig,
    },
    { type: "regions", snapshot: new Map(), removed: new Set() },
  ];

  it.each(messages)(
    "neither opens nor closes a dialog, or picks, on a $type message",
    message => {
      const state = createState();
      const setDialog = vi.spyOn(state.dialog, "setValue");
      const setPicking = vi.spyOn(state.picking, "setValue");

      messageHandler(state, message);

      expect(setDialog).not.toHaveBeenCalled();
      expect(setPicking).not.toHaveBeenCalled();
    }
  );

  it("throws on a message it does not know", () => {
    expect(() => {
      // @ts-expect-error the message type is not part of the protocol
      messageHandler(createState(), { type: "unknown" });
    }).toThrow("Value not exhausted");
  });
});
