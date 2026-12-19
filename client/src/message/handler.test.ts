import {
  defaultDataConfig,
  getDataConfig,
  regionPosToId,
  tiles,
  tileToId,
  unsafeEntityId,
  unsafeRegionPos,
  World,
  type DataConfig,
  type RegionTiles,
  type ServerMessage,
  type Tile,
} from "@colony-builder/shared";
import { describe, expect, it, vi } from "vitest";

import { INITIAL_POINTER_DETAILS } from "../input/clickable.ts";
import type { Picking } from "../input/picking.ts";
import type { State } from "../state.ts";
import type { Dialog } from "../ui/dialog/dialog.ts";
import { createStateful } from "../ui/types.ts";
import { messageHandler } from "./handler.ts";

const createState = (): State => ({
  camera: { center: [0, 0], zoom: 0 },
  world: new World(),
  pointerDetails: createStateful(INITIAL_POINTER_DETAILS),
  dialog: createStateful<Dialog | null>(null),
  picking: createStateful<Picking | null>(null),
  send: vi.fn(),
});

const region = (tile: Tile): RegionTiles =>
  Array.from({ length: defaultDataConfig.world.regionSideLength ** 2 }, () =>
    tileToId(tile)
  );

const loaded = (regionTiles: RegionTiles) => ({
  tiles: regionTiles,
  structures: new Map(),
});

const [firstTile, secondTile] = tiles;

describe("messageHandler", () => {
  it("stores the player id from an init message", () => {
    const state = createState();

    messageHandler(state, {
      type: "init",
      id: unsafeEntityId(3),
      time: { start: 1, lastFrame: 2, now: 3, delta: 1 },
      config: defaultDataConfig,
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
        now: Date.now() / 1000 + ahead,
        delta: 0,
      },
      config: defaultDataConfig,
    });

    expect(state.serverOffset).toBeCloseTo(ahead, 0);
  });

  it("makes the config from an init message the one in force", () => {
    const config: DataConfig = {
      ...defaultDataConfig,
      camera: {
        ...defaultDataConfig.camera,
        initialZoom: defaultDataConfig.camera.initialZoom + 1,
      },
    };
    const state = createState();

    messageHandler(state, {
      type: "init",
      id: unsafeEntityId(3),
      time: { start: 0, lastFrame: 0, now: 0, delta: 0 },
      config,
    });

    expect(getDataConfig()).toBe(config);
    expect(state.camera.zoom).toBe(config.camera.initialZoom);
  });

  it("applies the entities from an entities message", () => {
    const server = new World();
    const first = server.entities.spawn({ position: [1, 2] });
    const second = server.entities.spawn({ position: [3, 4] });
    const state = createState();

    messageHandler(state, {
      type: "entities",
      snapshot: server.entities.takeSnapshot([first, second]),
      despawned: new Set(),
    });

    expect(state.world.entities.get(first, "position")).toEqual([1, 2]);
    expect(state.world.entities.get(second, "position")).toEqual([3, 4]);
    expect(state.playerId).toBeUndefined();
  });

  it("removes the entities an entities message despawns", () => {
    const server = new World();
    const entity = server.entities.spawn({ position: [0, 0] });
    const state = createState();
    messageHandler(state, {
      type: "entities",
      snapshot: server.entities.takeSnapshot([entity]),
      despawned: new Set(),
    });

    messageHandler(state, {
      type: "entities",
      snapshot: new Map(),
      despawned: new Set([entity]),
    });

    expect([...state.world.entities.query("position")]).toEqual([]);
  });

  it("ignores a despawned entity it does not have", () => {
    const state = createState();

    messageHandler(state, {
      type: "entities",
      snapshot: new Map(),
      despawned: new Set([unsafeEntityId(5)]),
    });

    expect([...state.world.entities.query("position")]).toEqual([]);
  });

  it("applies the regions from a terrain message", () => {
    const state = createState();
    const first = region(firstTile);

    messageHandler(state, {
      type: "load",
      snapshot: new Map([
        [regionPosToId(unsafeRegionPos([2, -3])), loaded(first)],
      ]),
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
      type: "load",
      snapshot: new Map([
        [regionPosToId(unsafeRegionPos([0, 0])), loaded(first)],
      ]),
    });

    messageHandler(state, {
      type: "load",
      snapshot: new Map([
        [regionPosToId(unsafeRegionPos([1, 0])), loaded(second)],
      ]),
    });

    expect(
      state.world.terrain.get(regionPosToId(unsafeRegionPos([0, 0])))
    ).toBe(first);
    expect(
      state.world.terrain.get(regionPosToId(unsafeRegionPos([1, 0])))
    ).toBe(second);
  });

  const messages: ServerMessage[] = [
    {
      type: "init",
      id: unsafeEntityId(3),
      time: { start: 0, lastFrame: 0, now: 0, delta: 0 },
      config: defaultDataConfig,
    },
    { type: "entities", snapshot: new Map(), despawned: new Set() },
    { type: "load", snapshot: new Map() },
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

  it("keeps its own player id when another player arrives", () => {
    const server = new World();
    const own = unsafeEntityId(3);
    const other = server.entities.spawn({ type: "player", position: [0, 0] });
    const state = createState();
    state.playerId = own;

    messageHandler(state, {
      type: "entities",
      snapshot: server.entities.takeSnapshot([other]),
      despawned: new Set(),
    });

    expect(state.playerId).toBe(own);
  });

  it("throws on a message it does not know", () => {
    expect(() => {
      // @ts-expect-error the message type is not part of the protocol
      messageHandler(createState(), { type: "unknown" });
    }).toThrow("Value not exhausted");
  });
});
