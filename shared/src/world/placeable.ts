import { checkExhausted } from "niall-utils/core";
import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import {
  getDataConfig,
  type Placeable,
  type PlacementRule,
} from "../config/index.ts";
import {
  posToCornerPos,
  TILE_BOUNDS,
  tilesCovered,
  type Bounds,
} from "../geometry/bounds/index.ts";
import type { Facing } from "../geometry/facing.ts";
import type { Pos } from "../geometry/pos.ts";
import type { ItemType } from "../item/types.ts";
import { createPile } from "./entity/create/pile.ts";
import { createRobot } from "./entity/create/robot.ts";
import { createSite } from "./entity/create/site.ts";
import type { EntityType } from "./entity/types.ts";
import type { World } from "./index.ts";
import type { StructureType } from "./structure/types.ts";
import type { Tile } from "./terrain/types.ts";

/** The kind of thing which gets placed. */
export type PlacedKind =
  | { domain: "entity"; type: Extract<Placeable, { domain: "entity" }>["type"] }
  | { domain: "structure"; type: StructureType };

/** What the player reads a kind of placed thing as. */
export const placedName = ({ domain, type }: PlacedKind): string => {
  const { localisation } = getDataConfig();
  return domain === "entity"
    ? localisation.entities[type]
    : localisation.structures[type];
};

/** The building which placing `placeable` raises a site of, if it does. */
export const buildingOf = (placeable: Placeable): EntityType | undefined =>
  placeable.domain === "entity" &&
  getDataConfig().processing.construction.has(placeable.type)
    ? placeable.type
    : undefined;

type Creator = (world: World, position: Pos, facing: Facing) => unknown;

/** What puts each kind of thing into the world. */
const creators: {
  entity: Partial<
    Record<Extract<PlacedKind, { domain: "entity" }>["type"], Creator>
  >;
  structure: Partial<Record<StructureType, Creator>>;
} = {
  entity: {
    robot: (world, position) => createRobot(world, position),
    pile: createPile,
  },
  structure: {},
};

const creatorOf = (kind: PlacedKind): Creator | undefined => {
  if (kind.domain === "structure") return creators.structure[kind.type];

  // A building starts as its site.
  const { type } = kind;
  return (
    creators.entity[type] ??
    (getDataConfig().processing.construction.has(type)
      ? (world, position, facing) =>
          createSite(world, position, { type, facing })
      : undefined)
  );
};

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

/** The types of entity which don't stop anything being placed over them. */
const passable = new Set<EntityType>(["player", "robot", "item"]);

/**
 * Where something placed at `point` goes, and the room it takes. What blocks
 * others lines up with whole tiles. Structures take a tile.
 */
export const placedAt = (
  kind: PlacedKind,
  point: Pos
): { position: Pos; bounds: Bounds } => {
  const bounds =
    kind.domain === "entity"
      ? getDataConfig().entities.bounds[kind.type]
      : TILE_BOUNDS;
  if (kind.domain === "entity" && passable.has(kind.type)) {
    return { position: point, bounds };
  }

  const half = vector.divide(bounds, 2);
  const corner = pipe(
    posToCornerPos(point, bounds),
    vector.add(0.5),
    vector.floor
  );
  return { position: vector.add(corner, half), bounds };
};

/**
 * What placing `itemType` at `position` would put there, if that's allowed:
 * overlapping no structure or blocking entity, and with every tile under it
 * within every rule of the item. A tile which isn't loaded is within none.
 */
export const placeableAt = (
  world: World,
  itemType: ItemType,
  position: Pos
): Placeable | null => {
  const placeable = getDataConfig().placing.placeables.get(itemType);
  if (placeable == null || creatorOf(placeable) == null) return null;

  const { position: centre, bounds } = placedAt(placeable, position);
  const free = world.lookup
    .overlapping(centre, bounds)
    .every(
      occupant =>
        occupant.domain === "entity" &&
        passable.has(world.entities.get(occupant.id, "type"))
    );
  const allowed = tilesCovered(centre, bounds).every(spot => {
    const tile = world.terrain.optTileAt(spot);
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
  position: Pos,
  facing: Facing
): void => {
  creatorOf(placeable)?.(world, placedAt(placeable, position).position, facing);
};
