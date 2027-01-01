// The parts a player is drawn from, each split into layers by what colours it.
// Facing left mirrors facing right, but is lit from the same side.

import { tuple } from "niall-utils/core";
import { typedFromEntries, typedKeys, typedToEntries } from "niall-utils/data";

import type { LookJson } from "../../../shared/src/atlas/json.ts";
import {
  unsafeColourName,
  unsafePartName,
  unsafeSlotName,
} from "../../../shared/src/atlas/look.ts";
import { FACINGS, type Facing } from "../../../shared/src/geometry/facing.ts";
import type { Pos } from "../../../shared/src/geometry/pos.ts";
import { blank, pixelAt, rect, TILE, type Pixels } from "../core.ts";
import { PALETTE } from "../palette.ts";

// What may colour a layer, or nothing.
export type Tint = keyof typeof PALETTE.look | "fixed";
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
  // One solid shape, lit along its top and left and shaded along the rest.
  shape: (tint: Tint, spans: readonly Span[]) => void;
}

// A run of columns on one row: the row, then the first and last column.
type Span = readonly [row: number, first: number, last: number];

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

  const shape: Pen["shape"] = (tint, spans) => {
    const cells = spans.flatMap(([y, first, last]) =>
      Array.from({ length: last - first + 1 }, (_, i): Pos => [first + i, y])
    );
    const filled = new Set(cells.map(String));
    // Lit after mirroring, so the edges swap sides.
    const leftward = dir === "left" ? 1 : -1;
    for (const [x, y] of cells) {
      const has = (pos: Pos) => filled.has(String(pos));
      const shaded = !has([x, y + 1]) || !has([x - leftward, y]);
      const lit = !has([x, y - 1]) || !has([x + leftward, y]);
      const { light, mid, dark } = PALETTE.tint;
      dots(tint, shaded ? dark : lit ? light : mid, [[x, y]]);
    }
  };

  const view = dir === "down" || dir === "up" ? dir : "side";
  draw({ view, box, fill, dots, shape });
  return layers;
};

const shortHair = ({ view, box }: Pen) => {
  box("hair", [5, 3], [6, view === "up" ? 6 : 2]);
  if (view === "side") box("hair", [5, 4], [3, 4]);
};

const AFRO: Record<View, readonly Span[]> = {
  down: [
    [1, 5, 10],
    [2, 3, 12],
    [3, 2, 13],
    [4, 2, 13],
    [5, 2, 4],
    [5, 11, 13],
    [6, 2, 4],
    [6, 11, 13],
    [7, 3, 4],
    [7, 11, 12],
  ],
  side: [
    [1, 4, 9],
    [2, 3, 11],
    [3, 2, 11],
    [4, 2, 11],
    [5, 2, 6],
    [6, 2, 6],
    [7, 3, 6],
  ],
  up: [
    [1, 5, 10],
    [2, 3, 12],
    [3, 2, 13],
    [4, 2, 13],
    [5, 2, 13],
    [6, 2, 13],
    [7, 3, 12],
    [8, 5, 10],
  ],
};

// Nothing reaches above row 1, so a bob never cuts into it.
const HAIR: Record<string, (pen: Pen) => void> = {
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
  pigtails: pen => {
    const { view, box } = pen;
    shortHair(pen);
    if (view === "side") box("hair", [4, 6], [2, 5]);
    else for (const x of [3, 11]) box("hair", [x, 6], [2, 5]);
  },
  afro: ({ view, shape }) => {
    shape("hair", AFRO[view]);
  },
};

// A hat clears the hair from its brim up, wherever the hat itself is not.
const hat =
  (draw: (pen: Pen) => void) =>
  (pen: Pen): void => {
    pen.fill("fixed", [0, 0], [TILE, 5], PALETTE.cut);
    draw(pen);
  };

const HATS: Record<string, (pen: Pen) => void> = {
  none: () => {
    // Nothing to draw.
  },
  straw: hat(({ box, fill }) => {
    const { straw, strawBand } = PALETTE.player;
    box("fixed", [5, 1], [6, 3], straw);
    fill("fixed", [5, 3], [6, 1], strawBand);
    box("fixed", [3, 4], [10, 1], straw);
  }),
  hard_hat: hat(({ view, box, fill }) => {
    const { hardHat, lamp } = PALETTE.player;
    box("fixed", [5, 2], [6, 3], hardHat);
    box("fixed", [4, 4], [8, 1], hardHat);
    if (view === "down") fill("fixed", [7, 2], [2, 2], lamp);
    if (view === "side") fill("fixed", [10, 2], [1, 2], lamp);
  }),
  beanie: hat(({ box, fill }) => {
    const { scarf, bobble } = PALETTE.player;
    box("fixed", [5, 2], [6, 3], scarf);
    fill("fixed", [5, 4], [6, 1], scarf.dark);
    fill("fixed", [7, 0], [2, 2], bobble);
  }),
  cap: hat(({ view, box, fill }) => {
    const { cap, bobble } = PALETTE.player;
    box("fixed", [5, 2], [6, 3], cap);
    const trim: Record<View, [pos: Pos, width: number, colour: string]> = {
      down: [[4, 4], 8, cap.dark],
      side: [[9, 4], 4, cap.dark],
      up: [[7, 4], 2, bobble],
    };
    const [pos, width, colour] = trim[view];
    fill("fixed", pos, [width, 1], colour);
  }),
};

// Drawn over the hair, and nothing of it shows from behind.
const FACES: Record<string, (pen: Pen) => void> = {
  none: () => {
    // Nothing to draw.
  },
  glasses: ({ view, dots }) => {
    const frames: Record<View, Pos[]> = {
      down: [
        [5, 6],
        [7, 6],
        [8, 6],
        [10, 6],
        [6, 7],
        [9, 7],
      ],
      side: [
        [7, 6],
        [8, 6],
        [10, 6],
        [9, 7],
      ],
      up: [],
    };
    dots("fixed", PALETTE.outline, frames[view]);
  },
  goggles: ({ view, box, fill }) => {
    if (view === "up") return;
    const { leather, lens } = PALETTE.player;
    fill("fixed", [5, 4], [6, 1], leather.dark);
    for (const x of view === "side" ? [9] : [5, 9])
      box("fixed", [x, 4], [2, 2], lens);
  },
  beard: ({ view, box, fill }) => {
    if (view === "side") box("face", [8, 7], [3, 3]);
    if (view !== "down") return;
    box("face", [5, 7], [6, 3]);
    // The mouth.
    fill("face", [7, 8], [2, 1], PALETTE.tint.dark);
  },
  moustache: ({ view, fill, dots }) => {
    if (view === "side") fill("face", [9, 7], [2, 1]);
    if (view !== "down") return;
    fill("face", [6, 7], [4, 1]);
    dots("face", PALETTE.tint.mid, [
      [5, 8],
      [10, 8],
    ]);
  },
};

// Tops cover rows 9 to 11, over the legs.
const TOPS: Record<string, (pen: Pen) => void> = {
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
  hi_vis: ({ view, box, fill }) => {
    const { hiVis, reflective } = PALETTE.player;
    box("top", [4, 9], [8, 4]);
    box("fixed", [5, 9], [6, 4], hiVis);
    fill("fixed", [5, 11], [6, 1], reflective);
    // Open down the front.
    if (view === "down") fill("top", [7, 9], [2, 4]);
  },
  scarf: ({ view, box }) => {
    const { scarf } = PALETTE.player;
    box("top", [4, 9], [8, 4]);
    box("fixed", [4, 9], [8, 1], scarf);
    // The end which hangs down.
    const tail: Record<View, Pos> = {
      down: [9, 10],
      side: [3, 9],
      up: [6, 10],
    };
    box("fixed", tail[view], [2, 3], scarf);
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

const LEGS: Record<string, (pen: Pen) => void> = {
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

// How far the body above the boots bobs.
const bob = (frame: number): number => (frame === 1 ? -1 : 0);

// A part facing `dir`, on walk frame `frame`.
type Draw = (dir: Facing, frame: number) => Layers;

const worn =
  (draw: (pen: Pen) => void): Draw =>
  (dir, frame) =>
    piece(dir, bob(frame), draw);

/**
 * The legs, with the boots planted on the bottom row whether or not the body
 * above bobs. Boots narrow on the second step. Boots which are `covered` are
 * hung over by the legs.
 */
const onBoots =
  (draw: (pen: Pen) => void, covered: boolean): Draw =>
  (dir, frame) => {
    const boots = piece(dir, 0, ({ fill }) => {
      for (const x of [5, 9])
        fill("fixed", [x, 14], [frame === 1 ? 1 : 2, 1], PALETTE.player.boot);
    });
    const legs = worn(draw)(dir, frame);
    return covered ? stackPieces(boots, legs) : stackPieces(legs, boots);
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

const wornAll = (
  draws: Record<string, (pen: Pen) => void>
): Record<string, Draw> =>
  typedFromEntries(
    typedToEntries(draws).map(([name, draw]) => [name, worn(draw)])
  );

interface Slot {
  name: string;
  default: string;
  // The default of each colour the slot's parts own.
  colours: Partial<Record<Tint, string>>;
  parts: Record<string, Draw>;
}

const { skin, eyes, hair, face, top, legs } = PALETTE.look;

// In drawing order, bottom first.
const SLOTS: readonly Slot[] = [
  {
    name: "legs",
    default: "trousers",
    colours: { legs },
    parts: typedFromEntries(
      typedToEntries(LEGS).map(([name, draw]) => [
        name,
        // A long skirt hangs over the boots; everything else ends above them.
        onBoots(draw, name === "long_skirt"),
      ])
    ),
  },
  { name: "top", default: "overalls", colours: { top }, parts: wornAll(TOPS) },
  {
    name: "head",
    default: "head",
    colours: { skin, eyes },
    parts: { head: worn(head) },
  },
  { name: "hair", default: "short", colours: { hair }, parts: wornAll(HAIR) },
  { name: "face", default: "none", colours: { face }, parts: wornAll(FACES) },
  { name: "hat", default: "none", colours: {}, parts: wornAll(HATS) },
];

/**
 * Every part of a player facing `dir`, on walk frame `frame`, by its slot and
 * name. The second frame bobs up a pixel.
 */
export const characterPieces = (
  dir: Facing,
  frame: number
): Record<string, Layers> =>
  typedFromEntries(
    SLOTS.flatMap(({ name: slot, parts }) =>
      typedToEntries(parts).map(([part, draw]) =>
        tuple(`${slot}_${part}`, draw(dir, frame))
      )
    )
  );

// What there is to choose, and the colours each part owns.
export const playerLook = (): LookJson => ({
  slots: SLOTS.map(({ name, default: fallback, colours, parts }) => ({
    name: unsafeSlotName(name),
    default: unsafePartName(fallback),
    parts: Object.fromEntries(
      typedToEntries(parts).map(([part, draw]) => {
        const used = new Set<string>(
          FACINGS.flatMap(dir => typedKeys(draw(dir, 0)))
        );
        const owned = Object.fromEntries(
          typedToEntries(colours).flatMap(([tint, colour]) =>
            used.has(tint) && colour != null
              ? [tuple(unsafeColourName(tint), colour)]
              : []
          )
        );
        return tuple(
          unsafePartName(part),
          Object.keys(owned).length > 0 ? { colours: owned } : {}
        );
      })
    ),
  })),
});
