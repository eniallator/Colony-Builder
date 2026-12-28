// The pieces a player is drawn from, each split into layers by what colours it.
// Facing left mirrors facing right, but is lit from the same side.

import { typedFromEntries, typedKeys } from "niall-utils/data";

import type { Facing } from "../../../shared/src/geometry/facing.ts";
import type { Pos } from "../../../shared/src/geometry/pos.ts";
import {
  hairStyles,
  legStyles,
  topStyles,
  type ColouredPart,
  type HairStyle,
  type LegStyle,
  type TopStyle,
} from "../../../shared/src/world/entity/character.ts";
import { blank, pixelAt, rect, TILE, type Pixels } from "../core.ts";
import { PALETTE } from "../palette.ts";

export type Tint = ColouredPart | "fixed";
export type Layers = Partial<Record<Tint, Pixels>>;

interface Shades {
  light: string;
  mid: string;
  dark: string;
}

// Which way a piece is seen from.
type View = "down" | "up" | "side";

// Draws into the layers of one piece, facing one way.
interface Pen {
  view: View;
  // A box lit from the top left.
  box: (tint: Tint, pos: Pos, size: Pos, shades?: Shades) => void;
  // A flat rectangle.
  fill: (tint: Tint, pos: Pos, size: Pos, colour?: string) => void;
  // Single pixels.
  dots: (tint: Tint, colour: string, at: readonly Pos[]) => void;
}

/**
 * The layers which `draw` paints, facing `dir`, `dy` pixels down. A pixel is
 * only ever in the layer which painted it last.
 */
const piece = (dir: Facing, dy: number, draw: (pen: Pen) => void): Layers => {
  const layers: Layers = {};

  const fill: Pen["fill"] = (
    tint,
    [x, y],
    [width, height],
    colour = PALETTE.tint.mid
  ) => {
    const at: Pos = [dir === "left" ? TILE - x - width : x, y + dy];
    for (const layer of typedKeys(layers)) {
      if (layer === tint) continue;
      for (let i = 0; i < width * height; i++) {
        const [cx, cy] = [at[0] + (i % width), at[1] + Math.floor(i / width)];
        if (cy >= 0 && cy < TILE) {
          layers[layer]?.fill(0, pixelAt([cx, cy]), pixelAt([cx, cy]) + 4);
        }
      }
    }
    rect((layers[tint] ??= blank()), at, [width, height], colour);
  };

  const box: Pen["box"] = (tint, [x, y], [w, h], shades = PALETTE.tint) => {
    // Lit after mirroring, so the edges swap sides.
    const [left, right] = dir === "left" ? [x + w - 1, x] : [x, x + w - 1];
    fill(tint, [x, y], [w, h], shades.mid);
    fill(tint, [x, y], [w, 1], shades.light);
    fill(tint, [left, y], [1, h], shades.light);
    if (h > 1) fill(tint, [x, y + h - 1], [w, 1], shades.dark);
    if (h > 1) fill(tint, [right, y + 1], [1, h - 1], shades.dark);
  };

  const dots: Pen["dots"] = (tint, colour, at) => {
    for (const pos of at) fill(tint, pos, [1, 1], colour);
  };

  const view = dir === "down" || dir === "up" ? dir : "side";
  draw({ view, box, fill, dots });
  return layers;
};

const shortHair = ({ view, box }: Pen) => {
  box("hair", [5, 3], [6, view === "up" ? 6 : 2]);
  if (view === "side") box("hair", [5, 4], [3, 4]);
};

// Nothing reaches above row 2, so a bob never cuts into it.
const HAIR: Record<HairStyle, (pen: Pen) => void> = {
  short: shortHair,
  bald: () => {
    // Nothing to draw.
  },
  ponytail: pen => {
    const { view, box } = pen;
    shortHair(pen);
    if (view === "side") box("hair", [2, 5], [3, 6]);
    else if (view === "up") box("hair", [7, 8], [3, 5]);
    else box("hair", [11, 5], [2, 5]);
  },
  bun: pen => {
    const { view, box, fill } = pen;
    shortHair(pen);
    if (view === "side") box("hair", [3, 3], [3, 3]);
    else if (view === "up") {
      fill("hair", [5, 3], [6, 5], PALETTE.tint.dark);
      box("hair", [6, 4], [4, 3]);
    } else box("hair", [6, 2], [4, 1]);
  },
  mohawk: ({ view, box }) => {
    if (view === "side") {
      box("hair", [4, 2], [7, 2]);
      box("hair", [4, 3], [2, 4]);
    } else box("hair", [7, 2], [2, view === "up" ? 7 : 3]);
  },
};

// Tops cover rows 9 to 11, over the legs.
const TOPS: Record<TopStyle, (pen: Pen) => void> = {
  apron: ({ view, box, fill }) => {
    const { leather } = PALETTE.player;
    box("top", [4, 9], [8, 3]);
    if (view === "down") box("fixed", [6, 9], [4, 4], leather);
    else if (view === "side") box("fixed", [9, 9], [3, 4], leather);
    else fill("fixed", [5, 10], [6, 1], leather.mid);
  },
  // The bib and straps are the colour of the legs.
  overalls: ({ view, box, dots }) => {
    box("top", [4, 9], [8, 3]);
    box("legs", [5, 11], [6, 2]);
    const straps: Record<View, Pos[]> = {
      down: [
        [5, 9],
        [5, 10],
        [10, 9],
        [10, 10],
      ],
      up: [
        [6, 9],
        [7, 10],
        [8, 10],
        [9, 9],
      ],
      side: [
        [8, 9],
        [8, 10],
      ],
    };
    dots("legs", PALETTE.tint.mid, straps[view]);
  },
  coat: ({ view, box, fill, dots }) => {
    box("top", [4, 9], [8, 5]);
    if (view !== "down") return;
    fill("top", [7, 10], [2, 4], PALETTE.tint.dark);
    dots("fixed", PALETTE.player.leather.light, [
      [7, 10],
      [7, 12],
    ]);
  },
  waistcoat: ({ view, box, fill }) => {
    const { sleeve } = PALETTE.player;
    box("fixed", [4, 9], [8, 4], sleeve);
    if (view === "side") box("top", [6, 9], [4, 4]);
    else box("top", [5, 9], [6, 4]);
    if (view === "down") fill("fixed", [7, 9], [2, 2], sleeve.mid);
  },
};

const HEAD_SHADES: Shades = {
  light: PALETTE.tint.mid,
  mid: PALETTE.tint.mid,
  dark: PALETTE.tint.mid,
};

const head = ({ view, box, fill, dots }: Pen) => {
  box("skin", [5, 3], [6, 6], HEAD_SHADES);
  fill("skin", [5, 9], [6, 1], PALETTE.tint.dark);
  const eyes: Record<View, Pos[]> = {
    down: [
      [6, 6],
      [9, 6],
    ],
    side: [[9, 6]],
    up: [],
  };
  dots("eyes", PALETTE.tint.mid, eyes[view]);
};

/**
 * The legs, with the boots planted on the bottom row whether or not the body
 * above bobs. Boots narrow on the second step.
 */
const legPieces = (style: LegStyle, dir: Facing, frame: number): Layers => {
  const dy = frame === 1 ? -1 : 0;
  const boots = piece(dir, 0, ({ fill }) => {
    for (const x of [5, 9])
      fill("fixed", [x, 14], [frame === 1 ? 1 : 2, 1], PALETTE.player.boot);
  });
  const draw: Record<LegStyle, (pen: Pen) => void> = {
    trousers: ({ box }) => {
      box("legs", [5, 12], [3, 3]);
      box("legs", [8, 12], [3, 3]);
    },
    shorts: ({ box, fill }) => {
      box("legs", [5, 12], [6, 1]);
      fill("skin", [5, 13], [2, 1]);
      fill("skin", [9, 13], [2, 1]);
    },
    skirt: ({ box }) => {
      box("legs", [5, 12], [6, 1]);
      box("legs", [3, 13], [10, 1]);
    },
    long_skirt: ({ box, dots }) => {
      box("legs", [5, 12], [6, 1]);
      box("legs", [4, 13], [8, 1]);
      box("legs", [3, 14], [10, 1]);
      dots("legs", PALETTE.tint.dark, [
        [6, 13],
        [9, 13],
        [5, 14],
        [8, 14],
        [11, 14],
      ]);
    },
  };
  const legs = piece(dir, dy, draw[style]);
  // A long skirt hangs over the boots; everything else ends above them.
  return style === "long_skirt"
    ? stackPieces(boots, legs)
    : stackPieces(legs, boots);
};

// `over` on top of `under`, as one set of layers.
const stackPieces = (under: Layers, over: Layers): Layers => {
  const covered = new Set(
    Object.values(over).flatMap(layer =>
      Array.from({ length: TILE * TILE }, (_, i) => i).filter(
        i => (layer[i * 4 + 3] ?? 0) > 0
      )
    )
  );
  const tints = new Set([...typedKeys(under), ...typedKeys(over)]);
  return typedFromEntries<Layers>(
    [...tints].map(tint => {
      const layer = under[tint]?.slice() ?? blank();
      for (const i of covered) layer.fill(0, i * 4, i * 4 + 4);
      over[tint]?.forEach((value, at) => {
        if (value > 0) layer[at] = value;
      });
      return [tint, layer];
    })
  );
};

export type PieceName =
  "head" | `hair_${HairStyle}` | `top_${TopStyle}` | `legs_${LegStyle}`;

/**
 * Every piece of a player facing `dir`, on walk frame `frame`. The second
 * frame bobs up a pixel.
 */
export const characterPieces = (
  dir: Facing,
  frame: number
): Record<PieceName, Layers> => {
  const dy = frame === 1 ? -1 : 0;
  return Object.fromEntries([
    ["head", piece(dir, dy, head)],
    ...hairStyles.map(style => [`hair_${style}`, piece(dir, dy, HAIR[style])]),
    ...topStyles.map(style => [`top_${style}`, piece(dir, dy, TOPS[style])]),
    ...legStyles.map(style => [`legs_${style}`, legPieces(style, dir, frame)]),
  ]) as Record<PieceName, Layers>;
};
