import { Vector } from "vectyped/classes";
import { describe, expect, it } from "vitest";

import { defaultDataConfig } from "../config/index.ts";
import { encDataConfig } from "../config/types.ts";
import { itemTypes } from "../item/types.ts";
import type { ProcessAction } from "../process/types.ts";
import { encTime, type Time } from "../system/time.ts";
import { unsafeTaskId, type TaskAction } from "../task/types.ts";
import {
  regionPosToId,
  tiles,
  tileToId,
  unsafeEntityId,
  unsafeRegionPos,
  type EntitySnapshot,
  type RegionTiles,
  type TileId,
  type WorldSnapshot,
} from "../world/index.ts";
import {
  encClientMessage,
  encEntitiesMessage,
  encInitMessage,
  encLoadMessage,
  encMoveMessage,
  encServerMessage,
  encUnloadMessage,
  type ClientMessage,
  type ServerMessage,
} from "./message.ts";
import { entityComponents } from "#test/entity";
import { findRecipeId } from "#test/recipe";

const playerId = unsafeEntityId(1);
const itemEntityId = unsafeEntityId(2);

const [heldItem] = itemTypes;

const player = entityComponents({
  type: "player",
  position: Vector.create(1.5, -2.25),
  facing: "left",
  destination: Vector.create(4, 8),
  speed: 3,
  inventory: { items: { [heldItem]: { count: 5 } } },
});

const item = entityComponents({
  type: "item",
  canPickup: true,
  pickupDenied: playerId,
  conveyable: true,
});

const entities: EntitySnapshot = new Map([
  [playerId, player],
  [itemEntityId, item],
]);

const REGION_TILE_COUNT = defaultDataConfig.world.regionSideLength ** 2;

const region = (tileAt: (i: number) => TileId): RegionTiles =>
  Array.from({ length: REGION_TILE_COUNT }, (_, i) => tileAt(i));

const firstTile = tileToId(tiles[0]);
const secondTile = tileToId(tiles[1]);

const uniform = region(() => firstTile);
const checkerboard = region(i => (i % 2 ? secondTile : firstTile));

const terrain: WorldSnapshot = new Map([
  [
    regionPosToId(unsafeRegionPos([0, 0])),
    { tiles: uniform, structures: new Map() },
  ],
  [
    regionPosToId(unsafeRegionPos([-3, 7])),
    { tiles: checkerboard, structures: new Map() },
  ],
]);

describe("encClientMessage", () => {
  const move: ClientMessage = { type: "move", position: Vector.create(10, 20) };
  const unload: ClientMessage = {
    type: "unload",
    ids: [
      regionPosToId(unsafeRegionPos([0, 0])),
      regionPosToId(unsafeRegionPos([1, -1])),
    ],
  };

  it("round-trips a move message", () => {
    expect(encClientMessage.decode(encClientMessage.encode(move))).toEqual(
      move
    );
  });

  it("round-trips an unload message", () => {
    expect(encClientMessage.decode(encClientMessage.encode(unload))).toEqual(
      unload
    );
  });

  it.each([
    { type: "unload", ids: [] },
    { type: "unloadEntities", ids: [] },
  ])("rejects an empty $type message", message => {
    expect(encClientMessage.guard(message)).toBe(false);
  });

  it.each([
    { type: "add", tasks: [] },
    { type: "remove", ids: [] },
  ])("rejects a task action to $type nothing", action => {
    expect(
      encClientMessage.guard({
        type: "taskAction",
        id: unsafeEntityId(3),
        action,
      })
    ).toBe(false);
  });

  it("round-trips an unload entities message", () => {
    const unloadEntities: ClientMessage = {
      type: "unloadEntities",
      ids: [unsafeEntityId(3), unsafeEntityId(8)],
    };

    expect(
      encClientMessage.decode(encClientMessage.encode(unloadEntities))
    ).toEqual(unloadEntities);
  });

  const taskActions: TaskAction[] = [
    {
      type: "add",
      tasks: [
        { type: "dropInventory", target: Vector.create(1, 2) },
        { type: "gatherEntity", id: unsafeEntityId(4), endsAt: undefined },
      ],
    },
    // Where in the list they go.
    { type: "add", tasks: [{ type: "dropInventory" }], index: 65_535 },
    { type: "remove", ids: [unsafeTaskId(0), unsafeTaskId(65_535)] },
    { type: "reorder", taskId: unsafeTaskId(7), index: 2 },
    { type: "setMode", mode: "once" },
  ];

  it.each(taskActions)("round-trips a task action to $type", action => {
    const message: ClientMessage = {
      type: "taskAction",
      id: unsafeEntityId(3),
      action,
    };

    expect(encClientMessage.decode(encClientMessage.encode(message))).toEqual(
      message
    );
  });

  const processActions: ProcessAction[] = [
    { type: "choose", recipe: findRecipeId() },
    { type: "end" },
    { type: "dismantle" },
  ];

  it.each(processActions)("round-trips a process action to $type", action => {
    const message: ClientMessage = {
      type: "taskAction",
      id: unsafeEntityId(3),
      action: {
        type: "add",
        tasks: [{ type: "workProcess", processor: unsafeEntityId(4), action }],
      },
    };

    expect(encClientMessage.decode(encClientMessage.encode(message))).toEqual(
      message
    );
  });

  it("distinguishes message kinds by their tag", () => {
    expect(encClientMessage.encode(move)[0]).not.toBe(
      encClientMessage.encode(unload)[0]
    );
  });

  it("encodes a move as a tag and two f64 coordinates", () => {
    expect(encMoveMessage.encode(move)).toHaveLength(16);
    expect(encClientMessage.encode(move)).toHaveLength(17);
  });

  it("encodes unloaded ids as a count and i32 pairs", () => {
    expect(encUnloadMessage.encode(unload)).toEqual(
      Uint8Array.of(
        ...[2, 0, 0, 0], // two ids
        ...[0, 0, 0, 0, 0, 0, 0, 0], // id 0,0
        ...[1, 0, 0, 0, 255, 255, 255, 255] // id 1,-1
      )
    );
  });

  it("rejects bytes that are not a client message", () => {
    expect(encClientMessage.decode(new Uint8Array([2]))).toBeUndefined();
    expect(encClientMessage.decode(new Uint8Array())).toBeUndefined();
  });

  it("rejects truncated messages", () => {
    expect(encClientMessage.decode(new Uint8Array([0, 1]))).toBeUndefined();
    expect(encClientMessage.decode(new Uint8Array([1, 1, 0]))).toBeUndefined();
  });
});

describe("encServerMessage", () => {
  const time: Time = { start: 1, lastFrame: 2, now: 3.5, delta: 1.5 };
  const config = defaultDataConfig;
  const init: ServerMessage = {
    type: "init",
    id: unsafeEntityId(7),
    time,
    config,
  };
  const entitiesMessage: ServerMessage = {
    type: "entities",
    snapshot: entities,
    despawned: new Set([unsafeEntityId(9)]),
  };
  const terrainMessage: ServerMessage = { type: "load", snapshot: terrain };

  it("round-trips an init message", () => {
    expect(encServerMessage.decode(encServerMessage.encode(init))).toEqual(
      init
    );
  });

  it("round-trips an entities message", () => {
    expect(
      encServerMessage.decode(encServerMessage.encode(entitiesMessage))
    ).toEqual(entitiesMessage);
  });

  it("round-trips a terrain message", () => {
    expect(
      encServerMessage.decode(encServerMessage.encode(terrainMessage))
    ).toEqual(terrainMessage);
  });

  it("distinguishes message kinds by their tag", () => {
    const tags = [init, entitiesMessage, terrainMessage].map(
      message => encServerMessage.encode(message)[0]
    );

    expect(new Set(tags).size).toBe(tags.length);
  });

  it("encodes an init message as a tag, a u32 id, the time and the config", () => {
    expect(encServerMessage.encode(init).slice(1)).toEqual(
      Uint8Array.of(
        7,
        0,
        0,
        0,
        ...encTime.encode(time),
        ...encDataConfig.encode(config)
      )
    );
    expect(encInitMessage.guard(init)).toBe(true);
  });

  it("round-trips an entities message that despawns nothing", () => {
    const nothingDespawned: ServerMessage = {
      type: "entities",
      snapshot: entities,
      despawned: new Set(),
    };

    expect(
      encServerMessage.decode(encServerMessage.encode(nothingDespawned))
    ).toEqual(nothingDespawned);
  });

  it("has a guard per message kind", () => {
    expect(encEntitiesMessage.guard(entitiesMessage)).toBe(true);
    expect(encLoadMessage.guard(terrainMessage)).toBe(true);
    expect(encEntitiesMessage.guard(terrainMessage)).toBe(false);
    expect(encLoadMessage.guard(init)).toBe(false);
  });

  it("rejects an unknown tag and truncated messages", () => {
    expect(encServerMessage.decode(new Uint8Array([9]))).toBeUndefined();
    expect(encServerMessage.decode(new Uint8Array([0, 1]))).toBeUndefined();
  });
});
