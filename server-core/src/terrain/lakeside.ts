import {
  FACINGS,
  facingToVec,
  getWorldConfig,
  type Pos,
  type Tile,
} from "@colony-builder/shared";
import { typedToEntries } from "niall-utils/data";
import { vector } from "vectyped/functional";

// The positions a tile's length away along each axis.
export const besideOf = (pos: Pos): Pos[] =>
  FACINGS.map(facing => vector.add(pos, facingToVec[facing]));

// What can grow at a position by the lakes it is beside.
export const lakesideGrowths = (
  pos: Pos,
  tileAt: (pos: Pos) => Tile | undefined
) => {
  const {
    sprouting: { lakeside },
    structures: { placeableOn },
  } = getWorldConfig();
  const ground = tileAt(pos);
  if (ground == null) return [];

  const suited = typedToEntries(lakeside as Required<typeof lakeside>).filter(
    ([, { type }]) => placeableOn[type]?.includes(ground) === true
  );
  // The neighbours are only looked up where something could grow.
  if (suited.length === 0) return [];

  const beside = new Set(besideOf(pos).map(tileAt));
  return suited
    .filter(([lake]) => beside.has(lake))
    .map(([, growth]) => growth);
};
