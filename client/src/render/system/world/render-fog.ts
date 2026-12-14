import {
  getDataConfig,
  idxToPos,
  regionIdToPos,
  regionPosToId,
  type Pos,
  type RegionId,
  type RegionPos,
  type World,
} from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import { typedRange } from "niall-utils/data";
import { mapFilter, pipe } from "niall-utils/functional";
import { positiveMod } from "niall-utils/math";
import { getElement } from "niall-utils/ui";
import { vector } from "vectyped/functional";

import type { ClientSystem } from "../../../system.ts";
import { artPxOf } from "../../../ui/ui-textures.ts";
import { getAtlas, type Atlas, type AtlasSprite } from "../../atlas.ts";
import { pxPerTileOf, screenOrigin } from "../../camera.ts";
import { patternFor, usesTextures } from "../../sprites/sprite.ts";

const FOG = "fog";

/** The veils are `fog_veil_1` (the thickest) up to the thinnest. */
const veilsFrom = (atlas: Atlas, step = 1): AtlasSprite[] => {
  const veil = atlas.sprites.get(`${FOG}_veil_${step}`);
  return veil == null ? [] : [veil, ...veilsFrom(atlas, step + 1)];
};

/** The tiles a Chebyshev distance of `radius` away, as `[dx, dy]` steps. */
const ringOf = (radius: number): Pos[] => {
  const steps = typedRange(2 * radius + 1).map(i => i - radius);
  return steps.flatMap(dx =>
    mapFilter(steps, (dy): Pos | null =>
      Math.max(Math.abs(dx), Math.abs(dy)) === radius ? [dx, dy] : null
    )
  );
};

/** What the atlas has of the fog, found once for each atlas. */
interface Kit {
  fog: AtlasSprite | undefined;
  /** The veils, from the thinnest to the thickest. */
  veils: AtlasSprite[];
  /** The tiles to look at to see how near unloaded ground is: by distance. */
  rings: Pos[][];
}

const kits = new WeakMap<Atlas, Kit>();

const kitOf = (atlas: Atlas): Kit => {
  const known = kits.get(atlas);
  if (known != null) return known;

  const veils = veilsFrom(atlas);
  const created: Kit = {
    fog: atlas.sprites.get(FOG),
    veils: veils.toReversed(),
    rings: veils.map((_, i) => ringOf(i + 1)),
  };
  kits.set(atlas, created);
  return created;
};

/** A sprite's texture, repeating, `scale` times its size and anchored at the origin. */
const textureOf = (
  ctx: CanvasRenderingContext2D,
  sprite: AtlasSprite,
  scale: number
): CanvasPattern => {
  const img = sprite.frames[0] ?? raise(new Error("Fog has no frames"));
  const pattern = patternFor(ctx, img);
  pattern.setTransform({ a: scale, d: scale, e: 0, f: 0 });
  return pattern;
};

/**
 * Where the fog behind the canvas is, which is what shows wherever there is no
 * ground. It is an element of its own, so the browser moves and repeats its
 * texture without the canvas redrawing the whole view each frame. The page's
 * CSS lays it out from what is set here.
 */
export const renderFogBackdrop: ClientSystem = ({ canvas, camera }) => {
  const atlas = getAtlas();
  const fog = atlas?.sprites.get(FOG);
  if (fog == null) return;

  const pxPerTile = pxPerTileOf(camera);
  const [originX, originY] = screenOrigin(canvas, camera);
  const isTextured = usesTextures(pxPerTile);
  // Zoomed out too far for textures, the fog is a map of cloud a pixel a tile.
  const repeatPx = isTextured
    ? pxPerTile
    : pxPerTile * getDataConfig().fog.cloudTiles;
  const { style } = getElement("#fog");
  // The element is a repeat larger each way than the view, and slid by how far
  // into a repeat the origin is, so it never has to be bigger than that.
  style.setProperty("--fog-px", `${repeatPx}px`);
  style.setProperty("--fog-x", `${positiveMod(originX, repeatPx)}px`);
  style.setProperty("--fog-y", `${positiveMod(originY, repeatPx)}px`);
  // The flat colour shows until the image has loaded.
  style.setProperty("--fog-colour", fog.colour);
  style.setProperty(
    "--fog-image",
    isTextured ? "var(--fog-tile)" : "var(--fog-clouds)"
  );
};

/** The fog over the ground beside what isn't loaded, for each such region. */
interface EdgeFog {
  /** The region's tile at its top left, and how many tiles along its side. */
  corner: Pos;
  side: number;
  /** One path of tiles, in tile units, for each veil: the thinnest first. */
  paths: Path2D[];
}

interface FogState {
  /** The regions that were loaded last frame, to tell what has changed. */
  regions: Set<RegionId>;
  edges: Map<RegionId, EdgeFog>;
  /** The fog the view starts under, which clears from its middle outwards. */
  intro: { startedAt?: number; isDone: boolean };
}

const states = new WeakMap<World, FogState>();

const stateOf = (world: World): FogState => {
  const known = states.get(world);
  if (known != null) return known;

  const created: FogState = {
    regions: new Set(),
    edges: new Map(),
    intro: { isDone: false },
  };
  states.set(world, created);
  return created;
};

/**
 * Brings the fog at the edges up to date with the regions that have loaded
 * and unloaded since last frame. Only regions near a change are looked at, as
 * the fog of the rest cannot have changed.
 */
const syncEdges = (world: World, state: FogState, kit: Kit): void => {
  const { regionSideLength: side } = getDataConfig().world;
  const reach = kit.veils.length;
  const loaded = new Set<RegionId>(world.terrain.ids);

  const changed = loaded.symmetricDifference(state.regions);
  state.regions = loaded;
  if (changed.size === 0) return;

  // Unloaded ground can only be near regions within reach of a change.
  const regionReach = Math.ceil(reach / side);
  const steps = Array.from(
    { length: 2 * regionReach + 1 },
    (_, i) => i - regionReach
  );
  const nearby = steps.flatMap(dx => steps.map((dy): Pos => [dx, dy]));
  const affected = new Map<RegionId, RegionPos>();
  for (const id of changed) {
    const pos = regionIdToPos(id);
    for (const offset of nearby) {
      const near = vector.add(pos, offset);
      affected.set(regionPosToId(near), near);
    }
  }

  // Which veil a tile gets, thinnest first: the one for how near unloaded
  // ground is.
  const veilAt = (pos: Pos): number | undefined => {
    const index = kit.rings.findIndex(ring =>
      ring.some(
        offset => world.terrain.optTileAt(vector.add(pos, offset)) == null
      )
    );
    return index < 0 ? undefined : reach - 1 - index;
  };

  for (const [id, pos] of affected) {
    state.edges.delete(id);
    if (!loaded.has(id)) continue;
    // Only a region beside one which isn't loaded has any fog.
    const isNearUnloaded = nearby.some(
      offset =>
        world.terrain.optGet(regionPosToId(vector.add(pos, offset))) == null
    );
    if (!isNearUnloaded) continue;

    const corner: Pos = vector.multiply(pos, side);
    const paths = kit.veils.map(() => new Path2D());
    for (let i = 0; i < side ** 2; i++) {
      const inRegion = idxToPos(i, side);
      // Further in than the veils reach, no neighbouring region is near.
      const inset = Math.min(
        ...inRegion,
        ...pipe(inRegion, vector.multiply(-1), vector.add(side - 1))
      );
      const tile = vector.add(corner, inRegion);
      const veil = inset < reach ? veilAt(tile) : undefined;
      if (veil != null) paths[veil]?.rect(...tile, 1, 1);
    }
    state.edges.set(id, { corner, side, paths });
  }
};

/**
 * Lays veils of fog over the ground beside what isn't loaded, thinner the
 * further it is, so the world fades out instead of being cut off. What is
 * veiled only changes as regions load and unload, so each region's veils are
 * made once, and drawing them is scaling and placing them.
 */
export const renderFogEdge: ClientSystem = ({ canvas, ctx, camera, world }) => {
  const atlas = getAtlas();
  if (atlas == null) return;

  const kit = kitOf(atlas);
  const state = stateOf(world);
  if (kit.veils.length === 0) return;

  syncEdges(world, state, kit);

  const pxPerTile = pxPerTileOf(camera);
  const origin = screenOrigin(canvas, camera);
  // The tiles on the canvas, which are the only ones drawn.
  const first = pipe(origin, vector.divide(-pxPerTile), vector.floor);
  const last = pipe(
    [canvas.width, canvas.height],
    vector.sub(origin),
    vector.divide(pxPerTile),
    vector.floor
  );
  // A region is in view if any of its tiles is, so its corner is within a side
  // of the first tile on view, up to the last.
  const inView = [...state.edges.values()].filter(({ corner, side }) =>
    vector.inBounds(
      corner,
      vector.add(vector.sub(last, first), side),
      vector.sub(first, side - 1)
    )
  );
  if (inView.length === 0) return;

  // The paths in view, for each veil.
  const byVeil = kit.veils.map((): Path2D[] => []);
  for (const { paths } of inView) {
    paths.forEach((path, index) => byVeil[index]?.push(path));
  }

  const isTextured = usesTextures(pxPerTile);
  ctx.save();
  ctx.translate(...origin);
  ctx.scale(pxPerTile, pxPerTile);
  ctx.imageSmoothingEnabled = pxPerTile < atlas.tileSize;
  kit.veils.forEach((veil, index) => {
    ctx.fillStyle = isTextured
      ? textureOf(ctx, veil, 1 / atlas.tileSize)
      : veil.colour;
    // A flat colour has no dither to thin it, so it is faded to the same share.
    if (!isTextured) ctx.globalAlpha = (index + 1) / (kit.veils.length + 1);

    byVeil[index]?.forEach(path => {
      ctx.fill(path);
    });
    ctx.globalAlpha = 1;
  });
  ctx.restore();
};

/**
 * The fog the loading screen is made of, laid over the view as the game is
 * first shown, then cleared from the middle outwards. It is fixed to the screen
 * at the interface's own pixel size, as the loading screen is, so the texture
 * doesn't jump when the game replaces it.
 */
export const renderFogIntro: ClientSystem = ({ canvas, ctx, world, time }) => {
  const { intro } = stateOf(world);
  if (intro.isDone) return;

  const atlas = getAtlas();
  if (atlas == null) return;

  // Without the art there is no intro to play.
  const { fog, veils } = kitOf(atlas);
  if (fog == null || veils.length === 0) {
    intro.isDone = true;
    return;
  }

  const startedAt = intro.startedAt ?? time.now;
  intro.startedAt = startedAt;
  const { fadeStepSeconds, introCellsPerStep } = getDataConfig().fog;
  // Each level is a look: the thinnest veil first, the fog itself last.
  const looks = [...veils, fog];
  const unit = artPxOf();
  const cell = atlas.tileSize * unit;
  const [columns, rows] = [
    Math.ceil(canvas.width / cell),
    Math.ceil(canvas.height / cell),
  ];
  const stepsPassed = (time.now - startedAt) / fadeStepSeconds;

  // A cell further from the middle starts clearing later.
  const paths: (Path2D | undefined)[] = looks.map(() => undefined);
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const distance = Math.hypot(
        column + 0.5 - columns / 2,
        row + 0.5 - rows / 2
      );
      const level = looks.length + distance / introCellsPerStep - stepsPassed;
      const look = Math.min(Math.round(level), looks.length) - 1;
      if (look >= 0) {
        const path = paths[look] ?? new Path2D();
        path.rect(column * cell, row * cell, cell, cell);
        paths[look] = path;
      }
    }
  }
  intro.isDone = paths.every(path => path == null);

  ctx.imageSmoothingEnabled = unit < 1;
  looks.forEach((look, index) => {
    const path = paths[index];
    if (path == null) return;

    ctx.fillStyle = textureOf(ctx, look, unit);
    ctx.fill(path);
  });
};
