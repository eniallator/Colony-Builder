// Buildings, two tiles each way, as `<type>` and `<type>_<tier>`, and the ports
// drawn over them, as `port_<kind>_<facing>` and `port_<tier>_<kind>_<facing>`.

import { typedRange } from "niall-utils/data";
import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

import { turnsOf, type Facing } from "../../../shared/src/geometry/facing.ts";
import { idxToPos, type Pos } from "../../../shared/src/geometry/pos.ts";
import {
  blank,
  hex,
  NEIGHBOURS,
  pixelAt,
  ROTATE,
  TILE,
  rect as tileRect,
  type Legend,
  type Pixels,
} from "../core.ts";
import { PALETTE } from "../palette.ts";
import { directional, still, type Sprite } from "./define.ts";

const SIDE = 2 * TILE;

// Dark, middle and light.
type Ramp = readonly [lo: string, fill: string, hi: string];
// Whether a shape covers a pixel.
type Mask = (pos: Pos) => boolean;

const rect = (s: Pixels, pos: Pos, size: Pos, colour: string): void => {
  const [width, height] = size;
  for (let i = 0; i < width * height; i++) {
    const at = vector.add(pos, idxToPos(i, width));
    s.set([...hex(colour), 255], pixelAt(at, SIDE));
  }
};

// Draws rows of characters, painting those found in `legend`.
const stamp = (
  s: Pixels,
  pos: Pos,
  rows: readonly string[],
  legend: Legend
): void => {
  rows.forEach((row, y) => {
    Array.from(row).forEach((ch, x) => {
      const colour = legend[ch];
      if (colour != null) rect(s, vector.add(pos, [x, y]), [1, 1], colour);
    });
  });
};

const eachPixel = (visit: (at: Pos) => void): void => {
  for (let i = 0; i < SIDE * SIDE; i++) visit(idxToPos(i, SIDE));
};

const box =
  (pos: Pos, size: Pos): Mask =>
  at =>
    vector.inBounds(at, size, pos);

// A box with its corners left out.
const rounded = (pos: Pos, size: Pos): Mask => {
  const [left, top] = pos;
  const [right, bottom] = vector.add(pos, vector.sub(size, 1));
  const inside = box(pos, size);
  return at => {
    const [x, y] = at;
    const corner = (x === left || x === right) && (y === top || y === bottom);
    return inside(at) && !corner;
  };
};

const isEdge = (inside: Mask, at: Pos): boolean =>
  inside(at) && !NEIGHBOURS.every(step => inside(vector.add(at, step)));

// An outlined shape, lit from the top left.
const shape = (s: Pixels, inside: Mask, [lo, fill, hi]: Ramp): void => {
  const edge = (at: Pos) => isEdge(inside, at);
  eachPixel(at => {
    if (!inside(at)) return;
    const colour = edge(at)
      ? PALETTE.outline
      : edge(vector.add(at, [0, 1])) || edge(vector.add(at, [1, 0]))
        ? lo
        : edge(vector.sub(at, [0, 1])) || edge(vector.sub(at, [1, 0]))
          ? hi
          : fill;
    rect(s, at, [1, 1], colour);
  });
};

// An outlined block, lit from the top left, with its corners left out.
const block = (s: Pixels, pos: Pos, size: Pos, ramp: Ramp): void => {
  shape(s, rounded(pos, size), ramp);
};

// A block with sharp corners.
const slab = (s: Pixels, pos: Pos, size: Pos, ramp: Ramp): void => {
  shape(s, box(pos, size), ramp);
};

const { barkDark, bark, barkLight, skin, ring } = PALETTE.log;
const WOOD: Ramp = [barkDark, bark, barkLight];
const SAWN: Ramp = [ring, skin, skin];
const [ironLo, iron, ironHi] = PALETTE.ore;

// A workshop's look at one level of upgrade.
interface Tier {
  // The floor every building of the tier stands on.
  floor: (s: Pixels) => void;
  // What its ports' hoods are made of.
  hood: Ramp;
  // The colour of the ties round its hoods, if they have any.
  lashing?: string;
}

// How far a port reaches in: a belt beam's width.
const PORT_DEPTH = 4;

// Where a box of a tile facing right is as it faces `facing`.
const turnedBox = (
  facing: Facing,
  pos: Pos,
  size: Pos
): [pos: Pos, size: Pos] => {
  const turn = (point: Pos) =>
    typedRange(turnsOf(facing)).reduce<Pos>(at => ROTATE.cw(at), point);
  const from = turn(pos);
  const to = turn(vector.add(pos, vector.sub(size, 1)));
  return [
    [Math.min(from[0], to[0]), Math.min(from[1], to[1])],
    vector.add(vector.abs(vector.sub(to, from)), 1),
  ];
};

// The tile of a port facing right: a hood over the edge `x` is by, which items
// pass under, banded to tell what it is for. It is turned before it is lit, so
// the light stays top left.
const port =
  (x: number, band: string, { hood: [lo, fill, hi], lashing }: Tier) =>
  (facing: Facing): Pixels => {
    const s = blank();
    const [pos, size] = turnedBox(facing, [x, 1], [PORT_DEPTH, TILE - 2]);
    const inner = vector.add(pos, 1);
    const [width, height] = vector.sub(size, 2);

    tileRect(s, pos, size, PALETTE.outline);
    tileRect(s, inner, [width, height], fill);
    tileRect(s, inner, [width, 1], hi);
    tileRect(s, vector.add(inner, [0, height - 1]), [width, 1], lo);
    tileRect(s, ...turnedBox(facing, [x + 1, 5], [2, 6]), band);
    if (lashing != null) {
      for (const y of [3, TILE - 4])
        tileRect(s, ...turnedBox(facing, [x + 1, y], [2, 1]), lashing);
    }
    return s;
  };

const saw = (s: Pixels, pos: Pos): void => {
  const at = (x: number, y: number) => vector.add(pos, [x, y]);
  block(s, pos, [5, 6], WOOD);
  rect(s, at(4, 1), [7, 3], PALETTE.outline);
  rect(s, at(4, 2), [6, 1], ironHi);
  rect(s, at(4, 3), [6, 1], iron);
  for (const x of [5, 7, 9]) rect(s, at(x, 4), [1, 1], PALETTE.outline);
};

// The mallet which founded the workshop: its head across a handle.
const mallet = (s: Pixels, pos: Pos): void => {
  block(s, vector.add(pos, [2, 3]), [3, 7], WOOD);
  block(s, pos, [7, 5], [barkDark, barkLight, ring]);
};

// A log waiting to be cut, showing the rings of its end.
const logEnd = (s: Pixels, pos: Pos): void => {
  block(s, pos, [7, 7], WOOD);
  block(s, vector.add(pos, 1), [5, 4], SAWN);
  rect(s, vector.add(pos, [3, 2]), [1, 2], ring);
};

// Upright planks notched where they meet.
const woodFloor = (s: Pixels): void => {
  const seams = [8, 16, 24];
  const floor = box([0, 0], [SIDE, SIDE]);
  const notched = [0, ...seams, SIDE - 1];
  shape(
    s,
    at => {
      const [x, y] = at;
      return floor(at) && !((y === 0 || y === SIDE - 1) && notched.includes(x));
    },
    WOOD
  );
  for (const x of seams) rect(s, [x, 2], [1, SIDE - 4], barkDark);
};

// A lean-to of loose boards over a saw bench.
const woodCarpenter = (s: Pixels): void => {
  const loose: Ramp = [barkDark, barkLight, ring];
  block(s, [6, 4], [5, 8], SAWN);
  block(s, [10, 5], [5, 10], loose);
  block(s, [14, 4], [5, 7], loose);
  block(s, [18, 5], [5, 9], SAWN);
  block(s, [21, 4], [5, 7], loose);
  const [twineLo, twine] = PALETTE.twine;
  rect(s, [6, 7], [20, 1], twine);
  rect(s, [6, 8], [20, 1], twineLo);

  block(s, [6, 14], [20, 9], SAWN);
  block(s, [6, 21], [20, 4], [barkDark, bark, bark]);
  saw(s, [8, 15]);
  mallet(s, [20, 15]);
  block(s, [4, 24], [12, 4], SAWN);
  logEnd(s, [21, 21]);
};

// A large piece of gravel, chipped off the corner `chip` points to.
interface Cobble {
  pos: Pos;
  size: Pos;
  chip: Pos;
  ramp: Ramp;
}

const [rockDark, rockLo, rock, rockHi] = PALETTE.stone;
const GREY: Ramp = [rockLo, rock, rockHi];
const { red, green, brown } = PALETTE.gravel;

// In the order they are laid, each over those before it.
const COBBLES: readonly Cobble[] = [
  { pos: [0, 0], size: [8, 8], chip: [-1, -1], ramp: green },
  { pos: [7, 0], size: [9, 8], chip: [1, 1], ramp: GREY },
  { pos: [16, 1], size: [8, 8], chip: [-1, 1], ramp: GREY },
  { pos: [24, 0], size: [8, 8], chip: [1, -1], ramp: red },
  { pos: [2, 8], size: [7, 7], chip: [-1, -1], ramp: brown },
  { pos: [10, 8], size: [8, 7], chip: [1, 1], ramp: green },
  { pos: [19, 9], size: [8, 8], chip: [-1, 1], ramp: red },
  { pos: [25, 7], size: [7, 8], chip: [1, -1], ramp: GREY },
  { pos: [0, 15], size: [9, 8], chip: [-1, -1], ramp: green },
  { pos: [8, 16], size: [9, 8], chip: [1, 1], ramp: GREY },
  { pos: [17, 17], size: [9, 7], chip: [-1, 1], ramp: green },
  { pos: [23, 17], size: [8, 7], chip: [1, -1], ramp: GREY },
  { pos: [1, 24], size: [8, 8], chip: [-1, -1], ramp: red },
  { pos: [10, 23], size: [9, 7], chip: [1, 1], ramp: brown },
  { pos: [19, 24], size: [8, 8], chip: [-1, 1], ramp: red },
  { pos: [24, 24], size: [8, 8], chip: [1, -1], ramp: GREY },
];

const cobble = ({ pos, size, chip }: Cobble): Mask => {
  const radius = vector.divide(size, 2);
  const centre = vector.add(pos, radius);
  return at => {
    const offset = vector.divide(
      vector.sub(vector.add(at, 0.5), centre),
      radius
    );
    const [x, y] = offset;
    return (
      Math.abs(x) ** 2.8 + Math.abs(y) ** 2.8 <= 1 &&
      vector.dot(offset, chip) < 1.35
    );
  };
};

// The bed of grout, a little in from the edge with its corners eased.
const inBed: Mask = ([x, y]) => {
  const margin = 1;
  const far = SIDE - 1 - margin;
  const dx = Math.min(x - margin, far - x);
  const dy = Math.min(y - margin, far - y);
  const insets = [3, 1, 1];
  return dx >= 0 && dy >= 0 && dx >= (insets[dy] ?? 0);
};

// Cobbles set in grout, which keeps the floor whole between them.
const stoneFloor = (s: Pixels): void => {
  const masks = COBBLES.map(cobble);
  const floor: Mask = at => inBed(at) || masks.some(inside => inside(at));
  eachPixel(at => {
    if (floor(at)) rect(s, at, [1, 1], rockDark);
  });

  for (const piece of COBBLES) {
    const inside = cobble(piece);
    const [lo, fill, hi] = piece.ramp;
    eachPixel(at => {
      if (inside(at)) {
        const colour =
          !inside(vector.add(at, [0, 1])) || !inside(vector.add(at, [1, 0]))
            ? lo
            : !inside(vector.sub(at, [0, 1])) || !inside(vector.sub(at, [1, 0]))
              ? hi
              : fill;
        rect(s, at, [1, 1], colour);
      } else if (
        floor(at) &&
        NEIGHBOURS.some(step => inside(vector.add(at, step)))
      ) {
        rect(s, at, [1, 1], rockDark);
      }
    });
  }
  eachPixel(at => {
    if (isEdge(floor, at)) rect(s, at, [1, 1], PALETTE.outline);
  });
};

// A saw bench on timber, with its mallet and a log.
const stoneCarpenter = (s: Pixels): void => {
  block(s, [6, 7], [20, 11], SAWN);
  block(s, [6, 16], [20, 4], WOOD);
  saw(s, [8, 10]);
  mallet(s, [19, 8]);
  block(s, [6, 23], [10, 4], SAWN);
  logEnd(s, [19, 21]);
};

// A circular saw blade.
const BLADE = [
  "....oo.o....",
  "..o.ohohoo..",
  "..ohhhhhhfo.",
  ".ohhhhhfffoo",
  "oohhhffffflo",
  "ohhhfoofffo.",
  ".ohffoofflfo",
  "olffffffllo.",
  "ooffffflllo.",
  ".ofllllllo..",
  "..oolololo..",
  "....o.oo....",
];

// A cog.
const GEAR = [
  "....oo....",
  ".oo.ohoooo",
  ".ohohhhoho",
  "..ohhffflo",
  "oohhfoofoo",
  "ohhffooflo",
  ".ohfffflo.",
  ".olofflolo",
  ".oo.olo.oo",
  "....oo....",
];

const { rail, railHi, base } = PALETTE.belt;
const CASING: Ramp = [rail, base, railHi];
const METAL = { o: PALETTE.outline, h: ironHi, f: iron, l: ironLo };

// A flat cement floor, jointed.
const steelFloor = (s: Pixels): void => {
  const { cement, cementJoint, outline } = PALETTE;
  slab(s, [0, 0], [SIDE, SIDE], cement);
  rect(s, [1, SIDE - 4], [SIDE - 2, 1], outline);
  rect(s, [1, SIDE - 3], [SIDE - 2, 2], cement[0]);
  rect(s, [15, 1], [1, SIDE - 5], cementJoint);
  rect(s, [1, 20], [SIDE - 2, 1], cementJoint);
};

// A saw table and its gearing.
const steelCarpenter = (s: Pixels): void => {
  slab(s, [8, 4], [16, 14], CASING);
  stamp(s, [10, 5], BLADE, METAL);
  slab(s, [8, 17], [16, 5], CASING);
  rect(s, [16, 19], [2, 1], PALETTE.robot.glow);
  rect(s, [21, 19], [1, 1], PALETTE.robot.led);
  stamp(s, [4, 18], GEAR, METAL);
  slab(s, [17, 23], [10, 4], SAWN);
};

const TWINE: Ramp = PALETTE.twine;
const { linen: LINEN, linenDark: LINEN_DARK } = PALETTE;

// Cloth, woven in a checker, with a darker edge along its top.
const weave = (s: Pixels, pos: Pos, size: Pos, [lo, fill, hi]: Ramp): void => {
  const [width, height] = size;
  rect(s, pos, size, fill);
  for (let i = 0; i < width * height; i++) {
    const at = idxToPos(i, width);
    if ((at[0] + at[1]) % 2 === 0) rect(s, vector.add(pos, at), [1, 1], hi);
  }
  rect(s, pos, [width, 1], lo);
};

// Thread runs from a spool to a roll of cloth, over a bench and stacked bolts.
const woodLoom = (s: Pixels): void => {
  block(s, [5, 5], [7, 9], WOOD);
  rect(s, [6, 7], [5, 5], TWINE[1]);
  rect(s, [6, 7], [5, 1], TWINE[2]);
  for (const y of [6, 8, 10, 12]) rect(s, [12, y], [12, 1], TWINE[1]);
  block(s, [15, 4], [3, 11], WOOD);
  weave(s, [19, 5], [6, 8], LINEN);
  block(s, [24, 4], [4, 10], LINEN);
  block(s, [6, 17], [16, 4], SAWN);
  block(s, [6, 22], [10, 5], LINEN_DARK);
  block(s, [17, 22], [10, 5], LINEN);
};

// One timber frame, the cloth growing up inside it.
const stoneLoom = (s: Pixels): void => {
  block(s, [7, 4], [4, 22], WOOD);
  block(s, [21, 4], [4, 22], WOOD);
  block(s, [7, 4], [18, 4], WOOD);
  block(s, [7, 22], [18, 4], WOOD);
  for (const x of [12, 14, 16, 18]) rect(s, [x, 8], [1, 14], TWINE[1]);
  weave(s, [12, 14], [8, 8], LINEN);
};

// A casing whose window shows fine threads drawn through a comb into cloth.
const steelLoom = (s: Pixels): void => {
  const { outline, robot, cementJoint } = PALETTE;
  slab(s, [6, 4], [20, 15], CASING);
  slab(s, [8, 6], [16, 11], [outline, robot.visor, robot.visor]);
  for (const y of [7, 9, 11, 13, 15]) rect(s, [9, y], [7, 1], TWINE[1]);
  slab(s, [16, 6], [2, 11], CASING);
  weave(s, [18, 7], [5, 9], LINEN);
  rect(s, [8, 20], [16, 1], cementJoint);
  rect(s, [9, 21], [2, 1], robot.glow);
  rect(s, [13, 21], [1, 1], robot.led);
  stamp(s, [18, 19], GEAR, METAL);
  slab(s, [5, 23], [10, 4], LINEN);
};

const IRON: Ramp = [ironLo, iron, ironHi];

// A round shape, outlined and lit from the top left.
const disc = (s: Pixels, centre: Pos, radius: number, ramp: Ramp): void => {
  const [lo, fill, hi] = ramp;
  eachPixel(at => {
    const offset = vector.sub(vector.add(at, 0.5), centre);
    const dist = vector.getMagnitude(offset);
    if (dist > radius) return;
    const lit = vector.dot(offset, [1, 1]);
    rect(
      s,
      at,
      [1, 1],
      dist > radius - 1
        ? PALETTE.outline
        : lit < -radius * 0.5
          ? hi
          : lit > radius * 0.5
            ? lo
            : fill
    );
  });
};

// A wooden cog: pegs round a disc.
const cog = (s: Pixels, centre: Pos, radius: number): void => {
  for (const turn of typedRange(8)) {
    const angle = (turn * Math.PI) / 4;
    const peg = pipe(
      [Math.cos(angle), Math.sin(angle)] satisfies Pos,
      vector.multiply(radius + 0.5),
      vector.add(centre),
      vector.round()
    );
    rect(s, vector.sub(peg, 1), [3, 3], PALETTE.outline);
    rect(s, peg, [1, 1], barkLight);
  }
  disc(s, centre, radius, WOOD);
  rect(s, vector.sub(vector.round(centre), 1), [2, 2], PALETTE.outline);
};

// A bench with a vice, a block for beating metal and a hammer, and a mat to
// stand on, with parts lying about.
const woodMachinist = (s: Pixels): void => {
  block(s, [3, 3], [26, 9], SAWN);
  block(s, [3, 11], [26, 3], WOOD);
  block(s, [7, 5], [5, 6], IRON);
  rect(s, [8, 7], [3, 1], PALETTE.outline);
  block(s, [5, 7], [3, 2], WOOD);
  block(s, [21, 4], [7, 6], IRON);
  block(s, [27, 5], [3, 3], IRON);
  block(s, [12, 7], [7, 2], WOOD);
  block(s, [17, 6], [4, 4], IRON);
  block(s, [6, 18], [20, 9], TWINE);
  for (const y of [19, 21, 23, 25]) rect(s, [7, y], [18, 1], TWINE[0]);
  cog(s, [11, 22], 3);
  disc(s, [22, 23], 3, CASING);
  disc(s, [22, 23], 1, IRON);
};

// A bench on timber legs, with a vice, an anvil and a hammer, and a belt
// coiled on the floor.
const stoneMachinist = (s: Pixels): void => {
  block(s, [4, 13], [24, 8], WOOD);
  block(s, [5, 21], [3, 5], WOOD);
  block(s, [24, 21], [3, 5], WOOD);
  block(s, [6, 6], [7, 8], IRON);
  rect(s, [8, 8], [3, 2], PALETTE.outline);
  block(s, [16, 8], [9, 6], IRON);
  block(s, [24, 9], [5, 3], IRON);
  block(s, [12, 16], [8, 2], SAWN);
  block(s, [19, 15], [4, 4], IRON);
  disc(s, [15, 25], 3.5, CASING);
  disc(s, [15, 25], 1, IRON);
  stamp(s, [20, 22], GEAR, METAL);
};

// A lathe, with a chuck on the headstock and a carriage on the bed, and a
// belt running on the floor.
const steelMachinist = (s: Pixels): void => {
  const { outline, robot, belt } = PALETTE;
  slab(s, [4, 6], [9, 11], CASING);
  disc(s, [8.5, 11], 3.5, IRON);
  disc(s, [8.5, 11], 1, [outline, outline, outline]);
  slab(s, [13, 9], [14, 3], IRON);
  slab(s, [17, 13], [5, 4], CASING);
  slab(s, [4, 17], [24, 4], CASING);
  rect(s, [6, 19], [2, 1], robot.glow);
  rect(s, [10, 19], [1, 1], robot.led);
  slab(s, [5, 24], [22, 4], CASING);
  for (const x of [8, 13, 18]) {
    rect(s, [x, 25], [1, 1], belt.arrow);
    rect(s, [x + 1, 26], [1, 1], belt.arrow);
  }
};

// A building on `tier`'s floor, with `props` standing on it.
const workshop = (tier: Tier, props: (s: Pixels) => void): Pixels => {
  const s = new Uint8Array(SIDE * SIDE * 4);
  tier.floor(s);
  props(s);
  return s;
};

// A tier's ports in and out, named with `prefix`.
const ports = (prefix: string, tier: Tier): Sprite[] => {
  // Each stands on the bottom edge of its tile.
  const meta = { ground: TILE };
  return [
    ...directional(`${prefix}_input`, 1, port(0, PALETTE.fern[2], tier), meta),
    ...directional(
      `${prefix}_output`,
      1,
      port(TILE - PORT_DEPTH, PALETTE.belt.arrow, tier),
      meta
    ),
  ];
};

const WOOD_TIER: Tier = {
  floor: woodFloor,
  hood: WOOD,
  lashing: PALETTE.twine[1],
};
const STONE_TIER: Tier = { floor: stoneFloor, hood: GREY };
const STEEL_TIER: Tier = { floor: steelFloor, hood: [ironLo, iron, ironHi] };

// The art fills its tiles, so it rests on their bottom edge.
const META = { cols: 2, ground: SIDE };

export const buildings: Sprite[] = [
  still("carpenter", workshop(WOOD_TIER, woodCarpenter), {
    ...META,
    colour: PALETTE.flat.carpenter,
  }),
  still("carpenter_stone", workshop(STONE_TIER, stoneCarpenter), {
    ...META,
    colour: PALETTE.flat.carpenterStone,
  }),
  still("carpenter_steel", workshop(STEEL_TIER, steelCarpenter), {
    ...META,
    colour: PALETTE.flat.carpenterSteel,
  }),
  still("loom", workshop(WOOD_TIER, woodLoom), {
    ...META,
    colour: PALETTE.flat.loom,
  }),
  still("loom_stone", workshop(STONE_TIER, stoneLoom), {
    ...META,
    colour: PALETTE.flat.loomStone,
  }),
  still("loom_steel", workshop(STEEL_TIER, steelLoom), {
    ...META,
    colour: PALETTE.flat.loomSteel,
  }),
  still("machinist", workshop(WOOD_TIER, woodMachinist), {
    ...META,
    colour: PALETTE.flat.machinist,
  }),
  still("machinist_stone", workshop(STONE_TIER, stoneMachinist), {
    ...META,
    colour: PALETTE.flat.machinistStone,
  }),
  still("machinist_steel", workshop(STEEL_TIER, steelMachinist), {
    ...META,
    colour: PALETTE.flat.machinistSteel,
  }),
  ...ports("port", WOOD_TIER),
  ...ports("port_stone", STONE_TIER),
  ...ports("port_steel", STEEL_TIER),
];
