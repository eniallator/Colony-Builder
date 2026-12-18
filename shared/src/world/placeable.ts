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
import type { Inventory, ItemType } from "../item/types.ts";
import { getRecipe } from "../process/recipes.ts";
import type { BuildingType } from "./entity/buildings.ts";
import { createPile } from "./entity/create/pile.ts";
import { createRobot } from "./entity/create/robot.ts";
import { createSite } from "./entity/create/site.ts";
import type { EntityType } from "./entity/types.ts";
import type { World } from "./index.ts";
import type { StructureType } from "./structure/types.ts";
import type { Tile } from "./terrain/types.ts";

/** The kind of thing which gets placed: what an item places, or a building. */
export type PlacedKind =
  | {
      domain: "entity";
      type: Extract<Placeable, { domain: "entity" }>["type"] | BuildingType;
    }
  | { domain: "structure"; type: StructureType };

/** What the player reads a kind of placed thing as. */
export const placedName = ({ domain, type }: PlacedKind): string => {
  const { localisation } = getDataConfig();
  return domain === "entity"
    ? localisation.entities[type]
    : localisation.structures[type];
};

/** What the site of `building` takes to be built, or nothing if it can't be. */
export const materialsOf = (building: BuildingType) => {
  const construction = getDataConfig().processing.construction.get(building);
  return construction != null ? getRecipe(construction.recipe).inputs : [];
};

type Creator = (world: World, position: Pos, facing: Facing) => unknown;

/** What puts each kind of thing into the world. */
const creators: {
  entity: Partial<
    Record<Extract<Placeable, { domain: "entity" }>["type"], Creator>
  >;
  structure: Partial<Record<StructureType, Creator>>;
} = {
  entity: {
    robot: (world, position) => createRobot(world, position),
    pile: (world, position) => createPile(world, position),
  },
  structure: {},
};

const creatorOf = (kind: Placeable): Creator | undefined =>
  kind.domain === "structure"
    ? creators.structure[kind.type]
    : creators.entity[kind.type];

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
 * Whether `kind` can be placed at `position`: overlapping no structure or
 * blocking entity, and with every tile under it within every one of `rules`. A
 * tile which isn't loaded is within none.
 */
const isFreeAt = (
  world: World,
  kind: PlacedKind,
  rules: readonly PlacementRule[],
  position: Pos
): boolean => {
  const { position: centre, bounds } = placedAt(kind, position);
  const free = world.lookup
    .overlapping(centre, bounds)
    .every(
      occupant =>
        occupant.domain === "entity" &&
        passable.has(world.entities.get(occupant.id, "type"))
    );
  const allowed = tilesCovered(centre, bounds).every(spot => {
    const tile = world.terrain.optTileAt(spot);
    return rules.every(rule => tile != null && ruleAllows(rule, tile));
  });
  return free && allowed;
};

/**
 * What placing `itemType` at `position` would put there, if that's allowed.
 */
export const placeableAt = (
  world: World,
  itemType: ItemType,
  position: Pos
): Placeable | null => {
  const placeable = getDataConfig().placing.placeables.get(itemType);
  if (placeable == null || creatorOf(placeable) == null) return null;

  return isFreeAt(world, placeable, placeable.rules, position)
    ? placeable
    : null;
};

/** Whether a site of `building` can be put at `position`. */
export const buildableAt = (
  world: World,
  building: BuildingType,
  position: Pos
): boolean => {
  const construction = getDataConfig().processing.construction.get(building);
  return (
    construction != null &&
    isFreeAt(
      world,
      { domain: "entity", type: building },
      construction.rules,
      position
    )
  );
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

/**
 * Puts a site of `building` into the world at `position`, turned to `facing`.
 * The site is given what it takes out of `materials`.
 */
export const placeBuilding = (
  world: World,
  building: BuildingType,
  position: Pos,
  facing: Facing,
  materials: Inventory
): void => {
  createSite(
    world,
    placedAt({ domain: "entity", type: building }, position).position,
    { type: building, facing },
    materials
  );
};
