import { getDataConfig } from "#src/config/holder";
import { tiles, tileToId } from "#src/world/terrain/types";
import type { WorldGenerator } from "#src/world/types";

/** Every region the same single tile and no structures, which is quick to make. */
export const flatGenerator: WorldGenerator = () => ({
  tiles: Array.from(
    { length: getDataConfig().world.regionSideLength ** 2 },
    () => tileToId(tiles[0])
  ),
  structures: new Map(),
});
