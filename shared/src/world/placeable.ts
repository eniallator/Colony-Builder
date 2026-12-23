import { checkExhausted } from "niall-utils/core";
import { typedToEntries } from "niall-utils/data";
import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import { getDataConfig, type PlacementRule } from "../config/index.ts";
import {
  posToCornerPos,
  TILE_BOUNDS,
  tilesCovered,
  type Bounds,
} from "../geometry/bounds/index.ts";
import type { Facing } from "../geometry/facing.ts";
import type { Pos } from "../geometry/pos.ts";
import { takeFromInventory } from "../item/inventory.ts";
import type { Inventory, Item } from "../item/types.ts";
import { isSameSpot, portSpotNear, portSpotsOf } from "../process/ports.ts";
import { getRecipe } from "../process/recipes.ts";
import type { BuildingPorts, PortSpot } from "../process/types.ts";
import { runRoutes } from "./conduit-route.ts";
import { encBuildingType } from "./entity/buildings.ts";
import { createPile } from "./entity/create/pile.ts";
import { createRobot } from "./entity/create/robot.ts";
import { createSite } from "./entity/create/site.ts";
import type { EntityId, EntityType } from "./entity/types.ts";
import type { StructureRef } from "./game-ref.ts";
import type { World } from "./index.ts";
import type {
  PlacedEntity,
  PlacedKind,
  PlacedPort,
  PlacedPump,
  PlacedStructure,
} from "./placed-kind.ts";
import { encPlantType } from "./structure/growing.ts";
import {
  conduitLegsBetween,
  conduitLengthToTiles,
  structureBoundsOf,
  type ConduitLeg,
  type RunFacings,
} from "./structure/helpers.ts";
import type { Tile } from "./terrain/types.ts";

// What the player reads a kind of placed thing as.
export const placedName = (kind: PlacedKind): string => {
  const { localisation } = getDataConfig();
  switch (kind.domain) {
    case "entity":
      return localisation.entities[kind.type];

    case "structure":
    case "pump":
      return localisation.structures[kind.type];

    case "port":
      return localisation.items[`${kind.type}_port`];

    default:
      return checkExhausted(kind);
  }
};

// What placing a kind of thing takes.
export interface PlacingTerms {
  /**
   * What has to be held, and how much of it is used up. A need of none is a
   * tool: one must still be held, but it isn't used up. For a belt, the count
   * is for each tile of it.
   */
  needs: readonly Item[];
  // All of these must allow the spot, as well as it being free.
  rules: readonly PlacementRule[];
}

/**
 * What placing `kind` takes, or nothing if it can't be placed. A building is
 * raised from its materials with a tool; the rest are made of an item.
 */
export const termsOf = (kind: PlacedKind): PlacingTerms | undefined => {
  const { placing, processing } = getDataConfig();
  const construction =
    kind.domain === "entity" ? processing.construction[kind.type] : undefined;
  if (construction != null) {
    return {
      needs: [
        ...getRecipe(construction.recipe).inputs,
        { type: placing.tool, count: 0 },
      ],
      rules: construction.rules,
    };
  }

  // A key which is there has a value.
  const made = typedToEntries(
    placing.placeables as Required<typeof placing.placeables>
  ).find(
    ([, placeable]) =>
      placeable.kind.domain === kind.domain && placeable.kind.type === kind.type
  );
  return made != null
    ? { needs: [{ type: made[0], count: made[1].cost }], rules: made[1].rules }
    : undefined;
};

const ruleAllows = (rule: PlacementRule, tile: Tile): boolean => {
  switch (rule.type) {
    case "allowedTiles":
      return rule.tiles.includes(tile);

    case "deniedTiles":
      return !rule.tiles.includes(tile);

    default:
      return checkExhausted(rule);
  }
};

// The types of entity which don't stop anything being placed over them.
const passable = new Set<EntityType>(["player", "robot", "item"]);

/**
 * Where something placed at `point` goes, and the room it takes. What blocks
 * others lines up with whole tiles. Structures take a tile.
 */
export const placedAt = (
  kind: PlacedEntity | PlacedStructure | PlacedPump,
  point: Pos
): { position: Pos; bounds: Bounds } => {
  const bounds =
    kind.domain === "entity"
      ? getDataConfig().entities.bounds[kind.type]
      : TILE_BOUNDS;
  if (kind.domain === "entity" && passable.has(kind.type)) {
    return { position: point, bounds };
  }

  return {
    position: pipe(
      posToCornerPos(point, bounds),
      vector.add(0.5),
      vector.floor,
      vector.add(vector.divide(bounds, 2))
    ),
    bounds,
  };
};

const holdsPlant = (
  world: World,
  { regionId, subTileId }: StructureRef
): boolean =>
  encPlantType.guard(
    world.structures.optGetStructure(regionId, subTileId)?.type
  );

/**
 * Whether something of `bounds` at `centre` overlaps no structure or blocking
 * entity, and has every tile under it within every one of `rules`. A tile
 * which isn't loaded is within none. Plants may be overlapped if they are to
 * be cleared.
 */
export const isClearAt = (
  world: World,
  centre: Pos,
  bounds: Bounds,
  rules: readonly PlacementRule[],
  clearsPlants: boolean = false
): boolean => {
  const free = world.lookup
    .overlapping(centre, bounds)
    .every(occupant =>
      occupant.domain === "entity"
        ? passable.has(world.entities.get(occupant.id, "type"))
        : clearsPlants && holdsPlant(world, occupant)
    );
  const allowed = tilesCovered(centre, bounds).every(spot => {
    const tile = world.terrain.optTileAt(spot);
    return tile != null && rules.every(rule => ruleAllows(rule, tile));
  });
  return free && allowed;
};

// What placing something would do, and what it takes.
export type Placement = Pick<PlacingTerms, "needs"> &
  (
    | { type: "entity"; kind: PlacedEntity; position: Pos }
    | {
        type: "run";
        kind: PlacedStructure;
        legs: ConduitLeg[];
        facings: RunFacings;
      }
    | { type: "pump"; position: Pos; facing: Facing }
    | { type: "port"; kind: PlacedPort; building: EntityId; spot: PortSpot }
  );

/**
 * What placing `kind` would do, if that's allowed. Something placed at a point
 * goes there; a conduit runs from the tile at `start` to the tile at `end`, and
 * takes what it needs for every tile of it. It faces as `facings` says, if
 * that is one of its routes, or else the most natural way. A pump goes on the
 * tile at `start`, facing `from` of `facings` if given. A port goes on the edge
 * of the building at `start`, nearest to it.
 */
export const placementAt = (
  world: World,
  kind: PlacedKind,
  start: Pos,
  end: Pos = start,
  facings?: RunFacings
): Placement | null => {
  const terms = termsOf(kind);
  if (terms == null) return null;

  const { needs, rules } = terms;
  if (kind.domain === "port") {
    const building = world.lookup
      .overlapping(start, TILE_BOUNDS)
      .flatMap(occupant =>
        occupant.domain === "entity" &&
        encBuildingType.guard(world.entities.get(occupant.id, "type"))
          ? [occupant.id]
          : []
      )[0];
    if (building == null) return null;

    const spot = portSpotNear(
      world.entities.get(building, "position"),
      world.entities.get(building, "bounds"),
      start
    );
    const ports: BuildingPorts = world.entities.optGet(building, "ports") ?? {
      inputs: [],
    };
    // A spot holds one port, and a building has a single output.
    return spot == null ||
      portSpotsOf(ports).some(taken => isSameSpot(taken.spot, spot)) ||
      (kind.type === "output" && ports.output != null)
      ? null
      : { type: "port", kind, building, spot, needs };
  }

  if (kind.domain === "entity") {
    const { position, bounds } = placedAt(kind, start);
    return isClearAt(world, position, bounds, rules)
      ? { type: "entity", kind, position, needs }
      : null;
  }

  if (kind.domain === "pump") {
    const { position, bounds } = placedAt(kind, start);
    return isClearAt(world, position, bounds, rules)
      ? { type: "pump", position, facing: facings?.from ?? "up", needs }
      : null;
  }

  const { type } = kind;
  const routes = runRoutes(world, type, start, end);
  const route =
    facings == null
      ? routes[0]
      : routes.find(
          ({ from, to }) => from === facings.from && to === facings.to
        );
  const legs =
    route != null ? conduitLegsBetween(start, end, route) : undefined;
  if (route == null || legs == null) return null;

  const pieces = legs.flatMap(leg => leg.pieces);
  const tiles = pieces.reduce(
    (total, { data }) => total + conduitLengthToTiles(data.length),
    0
  );
  return pieces.every(({ worldPos, data }) =>
    isClearAt(world, worldPos, structureBoundsOf(type, data), rules, true)
  )
    ? {
        type: "run",
        kind,
        legs,
        facings: route,
        needs: needs.map(({ type, count }) => ({
          type,
          count: count * tiles,
        })),
      }
    : null;
};

// Whether `items` hold what is needed: at least one, where none is used up.
export const canAfford = (
  items: Inventory["items"],
  needs: readonly Item[]
): boolean =>
  needs.every(
    ({ type, count }) => (items[type]?.count ?? 0) >= Math.max(count, 1)
  );

/**
 * Puts what `placement` is of into the world, out of what `inventory` holds.
 * The site of a building is given its materials.
 */
export const place = (
  world: World,
  placement: Placement,
  inventory: Inventory
): void => {
  const pay = () => {
    for (const { type, count } of placement.needs) {
      takeFromInventory(inventory, type, count);
    }
  };

  switch (placement.type) {
    case "run": {
      pay();
      const { type } = placement.kind;
      for (const { worldPos, data } of placement.legs.flatMap(
        leg => leg.pieces
      )) {
        const bounds = structureBoundsOf(type, data);
        for (const occupant of world.lookup.overlapping(worldPos, bounds)) {
          if (occupant.domain === "structure" && holdsPlant(world, occupant)) {
            world.structures.deleteStructure(
              occupant.regionId,
              occupant.subTileId
            );
          }
        }
        world.structures.addStructureAt(worldPos, { type, data });
      }
      return;
    }

    case "pump": {
      pay();
      const { position, facing } = placement;
      world.structures.addStructureAt(position, {
        type: "pump",
        data: { facing },
      });
      return;
    }

    case "port": {
      pay();
      const { building, spot, kind } = placement;
      const ports: BuildingPorts = world.entities.optGet(building, "ports") ?? {
        inputs: [],
      };
      world.entities.add(
        building,
        "ports",
        kind.type === "input"
          ? { ...ports, inputs: [...ports.inputs, spot] }
          : { ...ports, output: spot }
      );
      return;
    }

    case "entity": {
      const { kind, position } = placement;
      if (kind.type === "robot" || kind.type === "pile") {
        pay();
        (kind.type === "robot" ? createRobot : createPile)(world, position);
        return;
      }

      createSite(world, position, { type: kind.type }, inventory);
      return;
    }

    default:
      return checkExhausted(placement);
  }
};
