import { describe, expect, it } from "vitest";

import { defaultWorldConfig } from "../config/index.ts";
import { FACINGS } from "../geometry/facing.ts";
import { unsafeEntityId } from "./entity/id.ts";
import { regionPosToId, unsafeRegionPos } from "./space/region.ts";
import { subTilePosToId, unsafeSubTilePos } from "./space/sub-tile.ts";
import { tiles, tileToId, type RegionTiles } from "./terrain/types.ts";
import { encWorldSnapshot, type WorldSnapshot } from "./types.ts";

describe("encWorldSnapshot", () => {
  const [tile] = tiles;
  const [facing] = FACINGS;
  const regionTiles: RegionTiles = Array.from(
    { length: defaultWorldConfig.world.regionSideLength ** 2 },
    () => tileToId(tile)
  );

  it("round-trips the tiles and structures of several regions", () => {
    const snapshot: WorldSnapshot = new Map([
      [
        regionPosToId(unsafeRegionPos([0, 0])),
        {
          tiles: regionTiles,
          structures: {
            type: "create",
            structures: new Map([
              [subTilePosToId(unsafeSubTilePos([1, 2])), { type: "tree" }],
            ]),
          },
        },
      ],
      [
        regionPosToId(unsafeRegionPos([-1, 3])),
        {
          tiles: regionTiles,
          structures: {
            type: "create",
            structures: new Map([
              [
                subTilePosToId(unsafeSubTilePos([4, 5])),
                { type: "conveyor", data: { facing, length: 2 } },
              ],
            ]),
          },
        },
      ],
    ]);

    expect(encWorldSnapshot.decode(encWorldSnapshot.encode(snapshot))).toEqual(
      snapshot
    );
  });

  it("round-trips regions which leave layers out", () => {
    const snapshot: WorldSnapshot = new Map([
      [regionPosToId(unsafeRegionPos([0, 0])), {}],
      [
        regionPosToId(unsafeRegionPos([1, 0])),
        {
          entities: new Map([
            [
              unsafeEntityId(1),
              { type: "update", set: {}, unset: new Set(["facing"]) },
            ],
          ]),
        },
      ],
    ]);

    expect(encWorldSnapshot.decode(encWorldSnapshot.encode(snapshot))).toEqual(
      snapshot
    );
  });

  it("round-trips an empty snapshot", () => {
    expect(encWorldSnapshot.decode(encWorldSnapshot.encode(new Map()))).toEqual(
      new Map()
    );
  });
});
