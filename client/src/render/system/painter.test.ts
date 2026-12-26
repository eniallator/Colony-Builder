import {
  conduitTypes,
  defaultWorldConfig,
  facingToVec,
  type ConduitData,
  type ConduitType,
  type Facing,
  type Pos,
} from "@colony-builder/shared";
import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AtlasSprite } from "../atlas.ts";
import { CHUNK_PX, spriteFillOrder } from "../sprites/fill-order.ts";
import { variantIndex } from "../sprites/sprite.ts";
import {
  conduitSpriteName,
  type ConduitBend,
} from "../sprites/structure-sprites.ts";
import {
  GHOST_ALPHA,
  paintConduit,
  paintFilling,
  paintWithShadow,
  spriteRect,
  sqrDistToSpriteMiddle,
  type Painter,
  type PaintOptions,
} from "./painter.ts";
import {
  atlasOf,
  createFakeContext,
  drawnColumns,
  FakePattern,
  spriteOf,
  TILE_SIZE,
} from "#test/render";

// The order chunks fill in is not under test here.
vi.mock(import("../sprites/fill-order.ts"), async importOriginal => ({
  ...(await importOriginal()),
  spriteFillOrder: vi.fn(),
}));

// The geometry below is worked out for a belt going right.
const facing: Facing = "right";
const bend: ConduitBend = "clockwise";

const painterFor = (
  sprites: Record<string, AtlasSprite>,
  { textured = true, now = 0 } = {}
) => {
  const fake = createFakeContext();
  const painter: Painter = {
    ctx: fake.ctx,
    atlas: atlasOf(sprites),
    textured,
    now,
  };
  return { painter, ...fake };
};

describe("spriteRect", () => {
  const { painter } = painterFor({});

  it("centres a sprite on its foot, resting on its ground line", () => {
    const sprite = spriteOf({ ground: 12, rows: 2 });
    const size = 2 * TILE_SIZE;

    const { topLeft, dimensions } = spriteRect(painter, sprite, [50, 40], size);

    // Half its width left of the foot, and its ground line scaled up to size.
    expect(topLeft).toEqual([50 - size / 2, 40 - 12 * 2]);
    expect(dimensions).toEqual([size, size * 2]);
  });

  it("rounds the corner to a whole pixel", () => {
    const { topLeft } = spriteRect(
      painter,
      spriteOf(),
      [50.4, 40.6],
      TILE_SIZE
    );

    expect(topLeft).toEqual([42, 25]);
  });

  it("is a flat square sitting on the foot when not textured", () => {
    const flat = { atlas: painter.atlas, textured: false };
    const sprite = spriteOf({ ground: 12, rows: 2 });
    const size = 8;

    const { topLeft, dimensions } = spriteRect(flat, sprite, [50, 40], size);

    expect(topLeft).toEqual([50 - size / 2, 40 - size]);
    expect(dimensions).toEqual([size, size]);
  });

  it("is never smaller than a pixel when not textured", () => {
    const flat = { atlas: painter.atlas, textured: false };

    const { dimensions } = spriteRect(flat, spriteOf(), [50, 40], 0.3);

    expect(dimensions).toEqual([1, 1]);
  });
});

describe("paintFilling", () => {
  const name = "item";
  const foot: Pos = [50, 40];
  const seed = 7;
  const across = TILE_SIZE / CHUNK_PX;
  // Every chunk of a tile, last first.
  const order = Array.from({ length: across ** 2 }, (_, i): Pos => [
    i % across,
    Math.floor(i / across),
  ]).reverse();

  beforeEach(() => {
    vi.mocked(spriteFillOrder).mockReset().mockReturnValue(order);
  });

  // Paints, and says what each draw covered and the alpha it was drawn at.
  const paint = (share: number, options: { textured?: boolean } = {}) => {
    const { painter, context } = painterFor(
      { [name]: spriteOf() },
      { textured: options.textured ?? true }
    );
    const alphas: number[] = [];
    context.drawImage.mockImplementation(() => {
      alphas.push(context.globalAlpha);
    });

    paintFilling(painter, name, foot, TILE_SIZE, share, seed);

    const draws = context.drawImage.mock.calls.map(
      ([, sx, sy, sw, sh, dx, dy, dw, dh], i) => ({
        sx,
        sy,
        sw,
        sh,
        dx,
        dy,
        dw,
        dh,
        alpha: alphas[i],
      })
    );
    return { painter, context, draws };
  };

  it("draws all of the sprite faintly first", () => {
    const [ghost] = paint(0).draws;

    expect(ghost).toEqual({
      sx: 0,
      sy: 0,
      sw: TILE_SIZE,
      sh: TILE_SIZE,
      dx: foot[0] - TILE_SIZE / 2,
      dy: foot[1] - TILE_SIZE,
      dw: TILE_SIZE,
      dh: TILE_SIZE,
      alpha: GHOST_ALPHA,
    });
  });

  it("fills nothing in with none of the share", () => {
    expect(paint(0).draws).toHaveLength(1);
  });

  it("fills in every chunk at full alpha with all of it", () => {
    const [, ...chunks] = paint(1).draws;

    expect(chunks).toHaveLength((TILE_SIZE / CHUNK_PX) ** 2);
    expect(chunks.every(({ alpha }) => alpha === 1)).toBe(true);
    // Each chunk is drawn where it comes from.
    for (const { sx, sy, sw, sh, dx, dy, dw, dh } of chunks) {
      expect([dx, dy, dw, dh]).toEqual([
        foot[0] - TILE_SIZE / 2 + sx,
        foot[1] - TILE_SIZE + sy,
        sw,
        sh,
      ]);
    }
  });

  it("fills in the share of the chunks it is given", () => {
    const [, ...chunks] = paint(0.5).draws;

    expect(chunks).toHaveLength((TILE_SIZE / CHUNK_PX) ** 2 / 2);
  });

  it("fills in the sprite's chunks in the order for the seed", () => {
    const {
      painter,
      draws: [, ...chunks],
    } = paint(1);

    expect(spriteFillOrder).toHaveBeenCalledExactlyOnceWith(
      painter.atlas,
      painter.atlas.sprites.get(name),
      [0, 0],
      seed
    );
    expect(chunks.map(({ sx, sy }) => [sx, sy])).toEqual(
      order.map(chunk => vector.multiply(chunk, CHUNK_PX))
    );
  });

  it("leaves the alpha as it found it", () => {
    const { painter, context } = painterFor({ [name]: spriteOf() });
    context.globalAlpha = 0.8;

    paintFilling(painter, name, foot, TILE_SIZE, 1, seed);

    expect(context.globalAlpha).toBe(0.8);
  });

  it("draws nothing when not textured", () => {
    expect(paint(1, { textured: false }).draws).toEqual([]);
  });

  it("draws nothing for a sprite which is missing", () => {
    const { painter, context } = painterFor({});

    paintFilling(painter, name, foot, TILE_SIZE, 1, seed);

    expect(context.drawImage).not.toHaveBeenCalled();
  });

  it("draws nothing for a sprite with no cells", () => {
    const { painter, context } = painterFor({
      [name]: spriteOf({ cells: [] }),
    });

    paintFilling(painter, name, foot, TILE_SIZE, 1, seed);

    expect(context.drawImage).not.toHaveBeenCalled();
  });
});

describe("sqrDistToSpriteMiddle", () => {
  const name = "sprite";
  const { painter } = painterFor({ [name]: spriteOf() });
  const foot: Pos = [50, 40];
  // A tile-sized sprite on its ground line spans x 42..58 and y 24..40.
  const middle: Pos = [50, 32];

  it("is the squared distance from a point on the sprite to its middle", () => {
    const point = vector.add(middle, [3, 4]);

    expect(sqrDistToSpriteMiddle(painter, name, foot, TILE_SIZE, point)).toBe(
      25
    );
  });

  it("is zero at the middle", () => {
    expect(sqrDistToSpriteMiddle(painter, name, foot, TILE_SIZE, middle)).toBe(
      0
    );
  });

  it("is null for a point off the sprite", () => {
    expect(
      sqrDistToSpriteMiddle(painter, name, foot, TILE_SIZE, [0, 0])
    ).toBeNull();
  });

  it("is null for a sprite that is not in the atlas", () => {
    expect(
      sqrDistToSpriteMiddle(painter, "missing", foot, TILE_SIZE, middle)
    ).toBeNull();
  });
});

describe("paintWithShadow", () => {
  const shadow = "shadow_small";
  const name = "sprite";
  const foot: Pos = [50, 40];

  it("draws the shadow, then the sprite, each on its ground line", () => {
    const { painter, context } = painterFor({
      [shadow]: spriteOf({ cells: [[3, 0]], ground: 8 }),
      [name]: spriteOf({ cells: [[1, 2]], ground: 32, rows: 2 }),
    });
    const { sheet } = painter.atlas;

    paintWithShadow(painter, shadow, name, foot, TILE_SIZE);

    expect(context.drawImage).toHaveBeenCalledTimes(2);
    expect(context.drawImage).toHaveBeenNthCalledWith(
      1,
      sheet,
      ...[3 * TILE_SIZE, 0, TILE_SIZE, TILE_SIZE],
      ...[42, 32, TILE_SIZE, TILE_SIZE]
    );
    // A tall sprite is cut as tall as its rows, and drawn as tall.
    expect(context.drawImage).toHaveBeenNthCalledWith(
      2,
      sheet,
      ...[TILE_SIZE, 2 * TILE_SIZE, TILE_SIZE, 2 * TILE_SIZE],
      ...[42, 8, TILE_SIZE, 2 * TILE_SIZE]
    );
  });

  it("paints a flat square of the sprite's colour, with no shadow, when not textured", () => {
    const colour = "#abcdef";
    const { painter, context, painted } = painterFor(
      {
        [shadow]: spriteOf({ colour: "#000000" }),
        [name]: spriteOf({ colour }),
      },
      { textured: false }
    );
    const size = 4;

    paintWithShadow(painter, shadow, name, foot, size);

    expect(context.drawImage).not.toHaveBeenCalled();
    expect(painted).toEqual([{ style: colour, shape: [48, 36, size, size] }]);
  });

  it("draws nothing for a sprite that is not in the atlas", () => {
    const { painter, context, painted } = painterFor({});

    paintWithShadow(painter, shadow, name, foot, TILE_SIZE);

    expect(context.drawImage).not.toHaveBeenCalled();
    expect(painted).toEqual([]);
  });

  it("draws nothing for a sprite with no cells", () => {
    const { painter, context } = painterFor({
      [name]: spriteOf({ cells: [] }),
    });

    paintWithShadow(painter, shadow, name, foot, TILE_SIZE);

    expect(context.drawImage).not.toHaveBeenCalled();
  });

  describe("a sprite made of variants", () => {
    const cells = [
      [0, 0],
      [1, 0],
      [2, 0],
    ] satisfies AtlasSprite["cells"];
    const sprites = { [name]: spriteOf({ mode: "variants", cells }) };

    const drawnColumn = (options?: PaintOptions) => {
      const { painter, context } = painterFor(sprites);
      paintWithShadow(painter, shadow, name, foot, TILE_SIZE, options);
      return drawnColumns(context);
    };

    it("shows the variant the tile picks", () => {
      for (const tile of [
        [4, 7],
        [-3, 12],
        [100, -5],
      ] satisfies [number, number][]) {
        expect(drawnColumn({ variantTile: tile })).toEqual([
          variantIndex(tile, cells.length),
        ]);
      }
    });

    it("shows the variant of the origin tile when none is given", () => {
      expect(drawnColumn()).toEqual([variantIndex([0, 0], cells.length)]);
    });
  });

  describe("an animated sprite", () => {
    const cells = [
      [0, 0],
      [1, 0],
    ] satisfies AtlasSprite["cells"];
    const sprites = { [name]: spriteOf({ cells, frameSec: 1 }) };

    const drawnColumn = (now: number, options?: PaintOptions) => {
      const { painter, context } = painterFor(sprites, { now });
      paintWithShadow(painter, shadow, name, foot, TILE_SIZE, options);
      return drawnColumns(context);
    };

    it("plays through its frames over time when animated", () => {
      expect(drawnColumn(0, { animate: true })).toEqual([0]);
      expect(drawnColumn(1, { animate: true })).toEqual([1]);
    });

    it("stays on its first frame when not animated", () => {
      expect(drawnColumn(1, { animate: false })).toEqual([0]);
    });

    it("stays on its first frame by default", () => {
      expect(drawnColumn(1)).toEqual([0]);
    });
  });
});

describe("paintConduit", () => {
  const [colour, bendColour] = ["#111111", "#222222"];
  const [conduit] = conduitTypes;
  const straight = conduitSpriteName(conduit, facing);
  const straightSprite = spriteOf({ colour });
  const sprites = {
    [straight]: straightSprite,
    [conduitSpriteName(conduit, facing, bend)]: spriteOf({
      colour: bendColour,
    }),
  };
  const belt = (
    tiles: number
  ): { type: ConduitType; worldPos: Pos; data: ConduitData } => ({
    type: conduit,
    // Its centre, so its first tile is centred on (10, 5).
    worldPos: pipe(
      facingToVec[facing],
      vector.multiply((tiles - 1) / 2),
      vector.add([10, 5])
    ),
    data: { facing, length: tiles * defaultWorldConfig.world.regionSideLength },
  });
  const origin: Pos = [0, 0];
  const pxPerTile = 4;

  it("paints its head, then the rest of it straight", () => {
    const { painter, painted } = painterFor(sprites, { textured: false });

    paintConduit(painter, belt(3), null, origin, pxPerTile);

    // Facing right, the head is the one tile centred on the anchor, and the
    // rest runs on from its far edge.
    expect(painted).toEqual([
      { style: colour, shape: [38, 18, 4, 4] },
      { style: colour, shape: [42, 18, 8, 4] },
    ]);
  });

  it("draws a bend in the head only", () => {
    const { painter, painted } = painterFor(sprites, { textured: false });

    paintConduit(painter, belt(3), bend, origin, pxPerTile);

    expect(painted.map(({ style }) => style)).toEqual([bendColour, colour]);
  });

  it("is only a head when it is one tile long", () => {
    const { painter, painted } = painterFor(sprites, { textured: false });

    paintConduit(painter, belt(1), null, origin, pxPerTile);

    expect(painted).toHaveLength(1);
  });

  it("skips a piece whose sprite is not in the atlas", () => {
    const { painter, painted } = painterFor(
      { [straight]: straightSprite },
      { textured: false }
    );

    paintConduit(painter, belt(3), bend, origin, pxPerTile);

    expect(painted.map(({ style }) => style)).toEqual([colour]);
  });

  it("is anchored by its head's corner and scaled to the tile size when textured", () => {
    const { painter, painted } = painterFor(sprites);
    const size = TILE_SIZE;

    paintConduit(painter, belt(3), null, origin, size);

    expect(painted).toHaveLength(2);
    for (const { style } of painted) {
      expect(style).toBeInstanceOf(FakePattern);
      // The first tile's corner is half a tile before the anchor, so the
      // pattern lines up with it.
      expect((style as FakePattern).setTransform).toHaveBeenCalledWith({
        a: 1,
        d: 1,
        e: (10 - 0.5) * size,
        f: (5 - 0.5) * size,
      });
    }
  });

  it("scales its texture to the zoom", () => {
    const { painter, painted } = painterFor(sprites);

    paintConduit(painter, belt(1), null, origin, 2 * TILE_SIZE);

    const pattern = painted[0]?.style;
    expect(pattern).toBeInstanceOf(FakePattern);
    expect((pattern as FakePattern).setTransform).toHaveBeenCalledWith(
      expect.objectContaining({ a: 2, d: 2 })
    );
  });

  it("skips a piece with no frame to draw when textured", () => {
    const { painter, painted } = painterFor({
      [straight]: spriteOf({ frames: [] }),
    });

    paintConduit(painter, belt(3), null, origin, TILE_SIZE);

    expect(painted).toEqual([]);
  });
});
