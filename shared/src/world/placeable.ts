import { checkExhausted } from "niall-utils/core";
import { Vector } from "vectyped";

import {
  posToCornerPos,
  TILE_BOUNDS,
  tilesCovered,
  type Bounds,
} from "../bounds/index.ts";
import {
  getDataConfig,
  type Placeable,
  type PlacementRule,
} from "../config/index.ts";
import type { Facing } from "../facing.ts";
import type { ItemType } from "../item/types.ts";
import { createPile } from "./entity/pile.ts";
import { createRobot } from "./entity/robot.ts";
import { createSite } from "./entity/site.ts";
import type { EntityType } from "./entity/types.ts";
import type { World } from "./index.ts";
import type { StructureType } from "./structure/types.ts";
import type { Tile } from "./terrain/types.ts";

/** The kind of thing which gets placed. */
export type PlacedKind =
  | { domain: "entity"; type: Extract<Placeable, { domain: "entity" }>["type"] }
  | { domain: "structure"; type: StructureType };

type Creator = (world: World, position: Vector<2>, facing: Facing) => unknown;

/** What puts each kind of thing into the world. */
const creators: {
  entity: Record<Extract<PlacedKind, { domain: "entity" }>["type"], Creator>;
  structure: Partial<Record<StructureType, Creator>>;
} = {
  entity: {
    robot: (world, position) => createRobot(world, position),
    pile: createPile,
    // A building starts as its site.
    carpenter: (world, position, facing) =>
      createSite(world, position, { type: "carpenter", facing }),
  },
  structure: {},
};

const creatorOf = (kind: PlacedKind): Creator | undefined =>
  kind.domain === "entity"
    ? creators.entity[kind.type]
    : creators.structure[kind.type];

const ruleAllows = (rule: PlacementRule, tile: Tile): boolean => {
  switch (rule.type) {
    case "allowedTiles":
      return rule.tiles.has(tile);

    case "deniedTiles":
      return !rule.tiles.has(tile);

    default:
      return checkExhausted(rule);
  }
};

/** Whether each type of entity stops anything being placed over it. */
const blocksPlacing: Record<EntityType, boolean> = {
  player: false,
  robot: false,
  item: false,
  pile: true,
  carpenter: true,
  site: true,
};

/**
 * Where something placed at `point` goes, and the room it takes. What blocks
 * others lines up with whole tiles. Structures take a tile.
 */
export const placedAt = (
  kind: PlacedKind,
  point: Vector<2>
): { position: Vector<2>; bounds: Bounds } => {
  const bounds =
    kind.domain === "entity"
      ? getDataConfig().entities.bounds[kind.type]
      : TILE_BOUNDS;
  if (kind.domain === "entity" && !blocksPlacing[kind.type]) {
    return { position: point.copy(), bounds };
  }

  const half = Vector.create(bounds.width, bounds.height).divide(2);
  const corner = posToCornerPos(point, bounds).add(0.5).floor();
  return { position: corner.add(half), bounds };
};

/**
 * What placing `itemType` at `position` would put there, if that's allowed:
 * overlapping no structure or blocking entity, and with every tile under it
 * within every rule of the item. A tile which isn't loaded is within none.
 */
export const placeableAt = (
  world: World,
  itemType: ItemType,
  position: Vector<2>
): Placeable | null => {
  const placeable = getDataConfig().placing.placeables.get(itemType);
  if (placeable == null || creatorOf(placeable) == null) return null;

  const { position: centre, bounds } = placedAt(placeable, position);
  const free = world.lookup
    .overlapping(centre, bounds)
    .every(
      occupant =>
        occupant.domain === "entity" &&
        !blocksPlacing[world.entities.get(occupant.id, "type")]
    );
  const allowed = tilesCovered(centre, bounds).every(spot => {
    const tile = world.terrain.optTileAt(...spot);
    return placeable.rules.every(
      rule => tile != null && ruleAllows(rule, tile)
    );
  });
  return free && allowed ? placeable : null;
};

/** Puts what `placeable` places into the world at `position`, turned to `facing`. */
export const place = (
  world: World,
  placeable: Placeable,
  position: Vector<2>,
  facing: Facing
): void => {
  creatorOf(placeable)?.(world, placedAt(placeable, position).position, facing);
};
