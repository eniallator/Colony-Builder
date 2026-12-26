import { describe, expect, it } from "vitest";

import { defaultWorldConfig } from "../config/index.ts";
import { encWorldConfig } from "../config/types.ts";
import type { ProcessAction } from "../process/types.ts";
import { encTime, type Time } from "../system/time.ts";
import { unsafeTaskId, type TaskAction } from "../task/types.ts";
import {
  regionPosToId,
  tiles,
  tileToId,
  unsafeEntityId,
  unsafeRegionPos,
  type RegionTiles,
  type TileId,
  type WorldSnapshot,
} from "../world/index.ts";
import {
  encClientMessage,
  encInitMessage,
  encMoveMessage,
  encRegionsMessage,
  encServerMessage,
  encUnloadMessage,
  type ClientMessage,
  type ServerMessage,
} from "./message.ts";
import { findRecipeId } from "#test/recipe";

const REGION_TILE_COUNT = defaultWorldConfig.world.regionSideLength ** 2;

const region = (tileAt: (i: number) => TileId): RegionTiles =>
  Array.from({ length: REGION_TILE_COUNT }, (_, i) => tileAt(i));

const firstTile = tileToId(tiles[0]);
const secondTile = tileToId(tiles[1]);

const uniform = region(() => firstTile);
const checkerboard = region(i => (i % 2 ? secondTile : firstTile));

const terrain: WorldSnapshot = new Map([
  [regionPosToId(unsafeRegionPos([0, 0])), { tiles: uniform }],
  [regionPosToId(unsafeRegionPos([-3, 7])), { tiles: checkerboard }],
]);

describe("encClientMessage", () => {
  const move: ClientMessage = { type: "move", position: [10, 20] };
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

  it("rejects an empty unload message", () => {
    expect(encClientMessage.guard({ type: "unload", ids: [] })).toBe(false);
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

  const taskActions: TaskAction[] = [
    {
      type: "add",
      tasks: [
        { type: "dropInventory", target: [1, 2] },
        {
          type: "gather",
          target: { domain: "entity", id: unsafeEntityId(4) },
          endsAt: undefined,
        },
      ],
    },
    // Where in the list they go.
    { type: "add", tasks: [{ type: "dropInventory" }], index: 2 ** 16 - 1 },
    {
      type: "remove",
      ids: [unsafeTaskId(0), unsafeTaskId(2 ** 16 - 1)],
    },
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
  const config = defaultWorldConfig;
  const init: ServerMessage = {
    type: "init",
    id: unsafeEntityId(7),
    time,
    config,
  };
  const terrainMessage: ServerMessage = {
    type: "regions",
    snapshot: terrain,
    removed: new Set([unsafeEntityId(4)]),
  };

  it("round-trips an init message", () => {
    expect(encServerMessage.decode(encServerMessage.encode(init))).toEqual(
      init
    );
  });

  it("round-trips a terrain message", () => {
    expect(
      encServerMessage.decode(encServerMessage.encode(terrainMessage))
    ).toEqual(terrainMessage);
  });

  const errorMessage: ServerMessage = {
    type: "error",
    error: { type: "alreadyConnected" },
  };

  it("round-trips an error message", () => {
    expect(
      encServerMessage.decode(encServerMessage.encode(errorMessage))
    ).toEqual(errorMessage);
  });

  it("distinguishes message kinds by their tag", () => {
    const tags = [init, terrainMessage, errorMessage].map(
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
        ...encWorldConfig.encode(config)
      )
    );
    expect(encInitMessage.guard(init)).toBe(true);
  });

  it("round-trips a regions message that removes nothing", () => {
    const nothingRemoved: ServerMessage = {
      type: "regions",
      snapshot: terrain,
      removed: new Set(),
    };

    expect(
      encServerMessage.decode(encServerMessage.encode(nothingRemoved))
    ).toEqual(nothingRemoved);
  });

  it("has a guard per message kind", () => {
    expect(encRegionsMessage.guard(terrainMessage)).toBe(true);
    expect(encRegionsMessage.guard(init)).toBe(false);
  });

  it("rejects an unknown tag and truncated messages", () => {
    expect(encServerMessage.decode(new Uint8Array([9]))).toBeUndefined();
    expect(encServerMessage.decode(new Uint8Array([0, 1]))).toBeUndefined();
  });
});
