// The picture of a world: a pixel for each tile, in its flat colour.
import {
  buildingTiers,
  buildingTypes,
  encBuildingType,
  getWorldConfig,
  posToIdx,
  regionIdToPos,
  regionToWorldPos,
  tiles,
  tilesCovered,
  type Bounds,
  type EntityType,
  type FlatColours,
  type Pos,
  type RegionId,
  type World,
} from "@colony-builder/shared";
import { isOneOf } from "deep-guards";
import { mapFilter, pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import { encodePng } from "./png.ts";

// Whether entities of a type are painted.
export const isPaintedType = isOneOf(
  ...(["pile", "site", ...buildingTypes] satisfies EntityType[])
);

// What a tile with no colour to be had shows as.
const NO_COLOUR = "#000000";

/**
 * Draws the tiles of `regions`, with what is built or piled on them, as a PNG.
 * Gives nothing unless the world has every one of them.
 */
export const drawThumbnail = (
  world: World,
  regions: readonly RegionId[],
  colours: FlatColours
): Uint8Array<ArrayBuffer> | undefined => {
  const { regionSideLength } = getWorldConfig().world;
  const drawn = mapFilter(regions, id => {
    const ids = world.terrain.optGet(id);
    const corner = regionToWorldPos(regionIdToPos(id));
    return ids != null ? { id, ids, corner } : null;
  });
  if (drawn.length < regions.length) return undefined;

  const corners = drawn.map(({ corner }) => corner);
  const origin = corners.reduce<Pos>(
    (least, corner) => vector.min(least, corner),
    [Infinity, Infinity]
  );
  const size = pipe(
    corners.reduce<Pos>(
      (most, corner) => vector.max(most, corner),
      [-Infinity, -Infinity]
    ),
    vector.sub(origin),
    vector.add(regionSideLength)
  );
  const [width, height] = size;

  // A tile's ID is its place in the palette.
  const palette = tiles.map(tile => colours(tile) ?? NO_COLOUR);
  const pixels = new Uint8Array(width * height);

  // Kept to plain loops, as there is a lot of ground.
  for (const { ids, corner } of drawn) {
    const [left, top] = vector.sub(corner, origin);
    for (let y = 0; y < regionSideLength; y++) {
      const from = y * regionSideLength;
      const to = (top + y) * width + left;
      for (let x = 0; x < regionSideLength; x++) {
        pixels[to + x] = Number(ids[from + x]);
      }
    }
  }

  const spriteIndices = new Map<string, number | undefined>();
  const indexOf = (name: string): number | undefined => {
    if (!spriteIndices.has(name)) {
      // A sprite drawn by direction is coloured as any one of them.
      const colour = colours(name) ?? colours(`${name}_up`);
      spriteIndices.set(
        name,
        colour != null ? palette.push(colour) - 1 : undefined
      );
    }
    return spriteIndices.get(name);
  };
  // Colours the tiles something covers as its sprite.
  const paint = (name: string, centre: Pos, bounds: Bounds): void => {
    const index = indexOf(name);
    if (index == null) return;

    for (const tile of tilesCovered(centre, bounds)) {
      const at = vector.sub(tile, origin);
      if (vector.inBounds(at, size, 0)) pixels[posToIdx(at, width)] = index;
    }
  };
  // Once all the ground is down, as a structure may reach past its region.
  for (const { id } of drawn) {
    for (const subTileId of world.structures.optGet(id)?.keys() ?? []) {
      const structure = world.structures.optGetStructure(id, subTileId);
      if (structure == null) continue;
      paint(structure.type, structure.worldPos, structure.bounds);
    }
  }
  for (const id of world.entities.query("bounds", "type", "position")) {
    const type = world.entities.get(id, "type");
    if (!isPaintedType(type)) continue;
    // A site shows as what it will be.
    const shown = world.entities.optGet(id, "result")?.type ?? type;
    paint(
      encBuildingType.guard(shown) ? `${shown}_${buildingTiers[0]}` : shown,
      world.entities.get(id, "position"),
      world.entities.get(id, "bounds")
    );
  }

  return encodePng(size, palette, pixels);
};
