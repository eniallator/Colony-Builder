import {
  defaultWorldConfig,
  setWorldConfig,
  unsafeEntityId,
  World,
  type Pos,
} from "@little-foundry/shared";
import {
  entityComponents,
  flatGenerator,
} from "@little-foundry/shared/testing";
import { beforeAll, describe, expect, it } from "vitest";

import { bundlePosToId, bundleRegionIds, unsafeBundlePos } from "./bundle.ts";
import {
  applyBundle,
  regionOfPos,
  takeBundle,
  type Offline,
} from "./contents.ts";

beforeAll(() => {
  setWorldConfig(defaultWorldConfig);
});

const bundle = bundlePosToId(unsafeBundlePos([0, 0]));
const [home, empty] = bundleRegionIds(bundle);
const pos: Pos = [1, 1];
const live = unsafeEntityId(1);
const away = unsafeEntityId(2);

const source = () => {
  const world = new World();
  world.loadRegions([home ?? regionOfPos(pos)], flatGenerator);
  world.entities.apply(live, {
    type: "create",
    components: entityComponents({ position: pos }),
  });
  world.indexEntities([live]);
  const offline: Offline = new Map([
    [away, entityComponents({ position: pos })],
  ]);
  return { world, offline };
};

describe("takeBundle", () => {
  it("takes the generated regions, leaving the rest undefined", () => {
    const { world, offline } = source();

    const [first, second] = takeBundle(world, offline, bundle);

    expect(first?.tiles).toBeDefined();
    expect([...(first?.entities.keys() ?? [])]).toEqual([live, away]);
    expect(second).toBeUndefined();
    expect(world.terrain.optGet(empty ?? regionOfPos(pos))).toBeUndefined();
  });

  it("takes a region which no one offline is in", () => {
    const { world } = source();

    const [first] = takeBundle(world, new Map(), bundle);

    expect([...(first?.entities.keys() ?? [])]).toEqual([live]);
  });
});

describe("applyBundle", () => {
  const saved = () => {
    const { world, offline } = source();
    return takeBundle(world, offline, bundle);
  };

  it("adds the regions and entities without marking them as changed", () => {
    const world = new World();
    const offline: Offline = new Map();

    applyBundle(world, offline, new Set(), bundle, saved());

    expect(world.terrain.optGet(regionOfPos(pos))).toBeDefined();
    expect(new Set(world.entitiesIn(regionOfPos(pos)))).toEqual(
      new Set([live, away])
    );
    expect(world.terrain.flushDirtyRegions()).toEqual([]);
    expect(world.entities.peekDirtyEntities()).toEqual([]);
    expect(offline.size).toBe(0);
  });

  it("holds the players aside", () => {
    const world = new World();
    const offline: Offline = new Map();

    applyBundle(world, offline, new Set([away]), bundle, saved());

    expect([...offline.keys()]).toEqual([away]);
    expect(world.entities.optGet(away, "position")).toBeUndefined();
  });

  it("leaves alone an entity which is already here", () => {
    const world = new World();
    world.entities.add(live, "position", [5, 5]);
    const offline: Offline = new Map([
      [away, entityComponents({ position: [6, 6] })],
    ]);

    applyBundle(world, offline, new Set(), bundle, saved());

    expect(world.entities.get(live, "position")).toEqual([5, 5]);
    expect(offline.get(away)?.position).toEqual([6, 6]);
    expect(world.entities.optGet(away, "position")).toBeUndefined();
  });
});
