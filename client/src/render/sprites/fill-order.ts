import { idxToPos, posToIdx, type Pos } from "@colony-builder/shared";
import alea from "alea";
import { raise } from "niall-utils/core";
import { memoize, typedRange } from "niall-utils/data";
import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import type { Atlas, AtlasSprite } from "../atlas.ts";

// How many art pixels wide and tall each chunk of fill is.
export const CHUNK_PX = 2;

const NEIGHBOURS: Pos[] = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];
// How many chunks of outline there are to each tendril, and the fewest of them.
const OUTLINE_PER_TENDRIL = 14;
const MIN_TENDRILS = 3;
// How wide a tendril is at its root and tip, and how far it sways, as shares of
// the way in.
const ROOT_WIDTH = 0.3;
const TIP_WIDTH = 0.18;
const SWAY = 0.05;
// The narrowest a tendril is, in chunks.
const MIN_WIDTH = 0.7;
// How far ahead of the rest the middle of a tendril runs, as a share.
const PULL = 0.7;
// How many stretches the curve of a tendril is followed in.
const TENDRIL_STEPS = 20;
const MAX_CACHED = 512;

/**
 * The order to fill the chunks which have anything drawn in them: from the
 * outline in, as a smooth edge with soft tendrils running ahead. Each is reached
 * from the outline through those before it.
 */
const orderOf = (
  solid: boolean[],
  across: number,
  random: () => number
): number[] => {
  const size: Pos = [across, solid.length / across];
  const around = (i: number) =>
    NEIGHBOURS.map(offset => vector.add(idxToPos(i, across), offset))
      .filter(at => vector.inBounds(at, size, 0))
      .map(at => posToIdx(at, across))
      .filter(n => solid[n] === true);

  // The angle round the middle, to go round the outline by.
  const turnOf = (i: number) => {
    const [x, y] = pipe(
      idxToPos(i, across),
      vector.add(0.5),
      vector.sub(vector.divide(size, 2))
    );
    return Math.atan2(y, x);
  };
  const outline = solid
    .flatMap((isSolid, i) => (isSolid && around(i).length < 4 ? [i] : []))
    .sort((a, b) => turnOf(a) - turnOf(b));
  if (outline.length === 0) return [];

  const depths = new Map(outline.map(i => [i, 0]));
  for (const [i, depth] of depths) {
    for (const n of around(i)) if (!depths.has(n)) depths.set(n, depth + 1);
  }
  const deepest = Math.max(1, ...depths.values());
  const shareIn = (i: number) => Number(depths.get(i)) / deepest;

  const count = Math.max(
    MIN_TENDRILS,
    Math.round(outline.length / OUTLINE_PER_TENDRIL)
  );
  const middle = vector.divide(size, 2);
  // Points along each tendril, which curve in from spread round the outline,
  // with how wide it is at each.
  const points = typedRange(count).flatMap(tendril => {
    const spot = ((tendril + random() * 0.5) / count) * outline.length;
    const start = vector.add(
      idxToPos(Number(outline[Math.floor(spot)]), across),
      0.5
    );
    const inward = vector.sub(middle, start);
    // Never on the middle, which lies between chunks.
    const ahead = vector.divide(inward, vector.getMagnitude(inward));
    const [aheadX, aheadY] = ahead;
    const sideways: Pos = [-aheadY, aheadX];
    const length = deepest * (0.7 + 0.5 * random());
    const sway = (random() < 0.5 ? -1 : 1) * SWAY * deepest;

    return typedRange(TENDRIL_STEPS + 1).map(step => {
      const along = step / TENDRIL_STEPS;
      const width = ROOT_WIDTH + (TIP_WIDTH - ROOT_WIDTH) * along;
      return {
        at: pipe(
          start,
          vector.add(vector.multiply(ahead, along * length)),
          vector.add(
            vector.multiply(sideways, Math.sin(along * Math.PI * 1.3) * sway)
          )
        ),
        width: Math.max(MIN_WIDTH, deepest * width),
      };
    });
  });
  // When each is due, soonest first: the deeper the later, though less so the
  // nearer it is to a tendril.
  const times = new Map(
    [...depths.keys()].map(i => {
      const centre = vector.add(idxToPos(i, across), 0.5);
      const near = Math.max(
        ...points.map(({ at, width }) =>
          Math.exp(-vector.sqrDistTo(centre, at) / width ** 2)
        )
      );
      return [i, shareIn(i) * (1 - PULL * near)];
    })
  );

  const front = new Set(outline);
  const filled = new Set<number>();
  while (front.size > 0) {
    const soonest = [...front].reduce((best, i) =>
      Number(times.get(i)) < Number(times.get(best)) ? i : best
    );
    front.delete(soonest);
    filled.add(soonest);
    for (const n of around(soonest)) if (!filled.has(n)) front.add(n);
  }
  return [...filled];
};

/**
 * The chunks of the first frame of `sprite` which have anything drawn in them,
 * in the order they fill. The same `seed` gives the same order.
 */
export const spriteFillOrder = memoize(
  (
    { sheet, tileSize }: Atlas,
    sprite: AtlasSprite,
    cell: Pos,
    seed: number
  ): Pos[] => {
    const [width, height] = vector.multiply(
      [sprite.cols ?? 1, sprite.rows ?? 1],
      tileSize
    );
    const ctx =
      new OffscreenCanvas(width, height).getContext("2d") ??
      raise(new Error("No 2D context"));
    ctx.drawImage(
      sheet,
      ...vector.multiply(cell, tileSize),
      width,
      height,
      0,
      0,
      width,
      height
    );
    const { data } = ctx.getImageData(0, 0, width, height);

    const across = width / CHUNK_PX;
    const solid = Array.from(
      { length: across * (height / CHUNK_PX) },
      () => false
    );
    for (let pixel = 0; pixel < width * height; pixel++) {
      if (Number(data[pixel * 4 + 3]) === 0) continue;
      const chunk = pipe(
        idxToPos(pixel, width),
        vector.divide(CHUNK_PX),
        vector.floor
      );
      solid[posToIdx(chunk, across)] = true;
    }

    return orderOf(solid, across, alea(seed)).map(i => idxToPos(i, across));
  },
  (_atlas, _sprite, cell, seed) => `${cell.join()}:${seed}`,
  MAX_CACHED
);
