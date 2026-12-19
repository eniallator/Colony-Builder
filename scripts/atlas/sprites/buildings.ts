// Buildings, three tiles each way, as `<type>` and `<type>_<tier>`, and the ports
// drawn over them, as `port_<kind>_<facing>` and `port_<tier>_<kind>_<facing>`.
// The middle tile of a building is left clear, as a bay for what it is making.

import { raise } from "niall-utils/core";
import { typedRange } from "niall-utils/data";
import { vector } from "vectyped/functional";

import { turnsOf, type Facing } from "../../../shared/src/geometry/facing.ts";
import { idxToPos, type Pos } from "../../../shared/src/geometry/pos.ts";
import {
  blank,
  hex,
  mulberry32,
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

const SIDE = 3 * TILE;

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
// Boards of a paler, rougher cut.
const LOOSE: Ramp = [barkDark, barkLight, ring];
const [ironLo, iron, ironHi] = PALETTE.ore;
const IRON: Ramp = [ironLo, iron, ironHi];
const [rockDark, rockLo, rock, rockHi] = PALETTE.stone;
const GREY: Ramp = [rockLo, rock, rockHi];
const { rail, railHi, base } = PALETTE.belt;
const CASING: Ramp = [rail, base, railHi];
const METAL = { o: PALETTE.outline, h: ironHi, f: iron, l: ironLo };
const TWINE: Ramp = PALETTE.twine;
const [twineLo, twine, twineHi] = TWINE;
const { linen: LINEN, linenDark: LINEN_DARK } = PALETTE;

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

// A log waiting to be cut, showing the rings of its end.
const logEnd = (s: Pixels, pos: Pos): void => {
  block(s, pos, [7, 7], WOOD);
  block(s, vector.add(pos, 1), [5, 4], SAWN);
  rect(s, vector.add(pos, [3, 2]), [1, 2], ring);
};

/**
 * Upright planks notched where they meet. Each column is two of them end to end,
 * meeting two thirds of the way down, or one third in the columns between, so
 * the joints stagger.
 */
const woodFloor = (s: Pixels): void => {
  const columns = SIDE / 8;
  const seams = typedRange(columns - 1).map(i => (i + 1) * 8);
  const splitOf = (column: number) => (column % 2 === 0 ? 2 : 1) * (SIDE / 3);
  const leftJoint = splitOf(0);
  const rightJoint = splitOf(columns - 1);
  const floor = box([0, 0], [SIDE, SIDE]);
  const notched = new Set([0, ...seams, SIDE - 1]);
  shape(
    s,
    at => {
      const [x, y] = at;
      return (
        floor(at) &&
        !((y === 0 || y === SIDE - 1) && notched.has(x)) &&
        !(x === 0 && y === leftJoint) &&
        !(x === SIDE - 1 && y === rightJoint)
      );
    },
    WOOD
  );
  for (const x of seams) rect(s, [x, 2], [1, SIDE - 4], barkDark);

  for (const column of typedRange(columns)) {
    const split = splitOf(column);
    const left = column * 8 + 1;
    const width = column === columns - 1 ? 6 : 7;
    rect(s, [left, split], [width, 1], barkDark);
    rect(s, [left, split + 1], [width, 1], barkLight);
  }
  // The pixel beyond each inset is part of the border.
  rect(s, [1, leftJoint], [1, 1], PALETTE.outline);
  rect(s, [SIDE - 2, rightJoint], [1, 1], PALETTE.outline);
};

// A large piece of gravel, chipped off the corner `chip` points to.
interface Cobble {
  pos: Pos;
  size: Pos;
  chip: Pos;
  ramp: Ramp;
}

const { red, green, brown } = PALETTE.gravel;
const TINTS: readonly Ramp[] = [green, red, brown, GREY, GREY];
const CORNERS: readonly Pos[] = [
  [-1, -1],
  [1, 1],
  [-1, 1],
  [1, -1],
];

/**
 * One whole stone to each cell of a grid, set anywhere inside its own cell, so
 * none overlaps another or runs off the edge. A stone never shares its tint with
 * the one to its left or above.
 */
const layCobbles = (): Cobble[] => {
  const random = mulberry32(20240611);
  const below = (n: number) => Math.floor(random() * n);
  const cells = SIDE / 8;
  const cobbles: Cobble[] = [];
  for (const i of typedRange(cells * cells)) {
    const cell = idxToPos(i, cells);
    const size: Pos = [6 + below(3), 6 + below(3)];
    const beside = [cobbles[i - 1]?.ramp, cobbles[i - cells]?.ramp];
    const tints = TINTS.filter(tint => !beside.includes(tint));
    cobbles.push({
      pos: vector.add(vector.multiply(cell, 8), [
        below(9 - size[0]),
        below(9 - size[1]),
      ]),
      size,
      chip: CORNERS[below(CORNERS.length)] ?? raise(new Error("No corner")),
      ramp: tints[below(tints.length)] ?? raise(new Error("No tint")),
    });
  }
  return cobbles;
};

const COBBLES: readonly Cobble[] = layCobbles();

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

// A colour part of the way from one to another.
const mix = (from: string, to: string, share: number): string => {
  const channels = vector.round(vector.lerp(hex(from), share, hex(to)));
  return `#${channels.map(channel => channel.toString(16).padStart(2, "0")).join("")}`;
};

// Grout fills only the inside, so along the edge the stones' own curves show.
const inGrout = box([2, 2], [SIDE - 4, SIDE - 4]);

// A stone, lit from the top left, with a speckle on its face.
const drawCobble = (s: Pixels, piece: Cobble, floor: Mask): void => {
  const inside = cobble(piece);
  const [lo, fill, hi] = piece.ramp;
  const [left, top] = piece.pos;
  const speckle = vector.add(piece.pos, [
    2 + ((left * 7) % 3),
    2 + ((top * 5) % 3),
  ]);
  // Whether the stone ends within `steps` towards `direction` either way.
  const near = (at: Pos, direction: 1 | -1, steps: number) =>
    !inside(vector.add(at, [0, direction * steps])) ||
    !inside(vector.add(at, [direction * steps, 0]));

  eachPixel(at => {
    if (inside(at)) {
      const colour = near(at, 1, 1)
        ? lo
        : near(at, -1, 1)
          ? hi
          : vector.equals(at, speckle)
            ? mix(fill, lo, 0.6)
            : near(at, 1, 2)
              ? mix(fill, lo, 0.5)
              : near(at, -1, 2)
                ? mix(fill, hi, 0.6)
                : fill;
      rect(s, at, [1, 1], colour);
    } else if (
      floor(at) &&
      NEIGHBOURS.some(step => inside(vector.add(at, step)))
    ) {
      rect(s, at, [1, 1], rockDark);
    }
  });
};

// Cobbles set in grout, which keeps the floor whole between them.
const stoneFloor = (s: Pixels): void => {
  const masks = COBBLES.map(cobble);
  const floor: Mask = at => inGrout(at) || masks.some(inside => inside(at));
  eachPixel(at => {
    if (floor(at)) rect(s, at, [1, 1], rockDark);
  });
  for (const piece of COBBLES) drawCobble(s, piece, floor);
  eachPixel(at => {
    if (isEdge(floor, at)) rect(s, at, [1, 1], PALETTE.outline);
  });
};

// A raised cement floor, jointed.
const steelFloor = (s: Pixels): void => {
  const { cement, cementJoint, outline } = PALETTE;
  slab(s, [0, 0], [SIDE, SIDE], cement);
  rect(s, [1, SIDE - 4], [SIDE - 2, 1], outline);
  rect(s, [1, SIDE - 3], [SIDE - 2, 2], cement[0]);
  for (const x of [15, 31]) rect(s, [x, 1], [1, SIDE - 5], cementJoint);
  for (const y of [15, 31]) rect(s, [1, y], [SIDE - 2, 1], cementJoint);
};

// The middle tile is the item's bay: its floor, set in a rim with an outline.
const bay = (s: Pixels, rim: Ramp, floor: string): void => {
  const [lo, fill, hi] = rim;
  rect(s, [14, 14], [20, 20], PALETTE.outline);
  rect(s, [15, 15], [18, 18], fill);
  rect(s, [15, 15], [18, 1], hi);
  rect(s, [15, 15], [1, 18], hi);
  rect(s, [15, 32], [18, 1], lo);
  rect(s, [32, 15], [1, 18], lo);
  rect(s, [TILE, TILE], [TILE, TILE], floor);
};

// Planks stacked at a building's right side.
const plankStack = (s: Pixels, ramps: readonly Ramp[]): void => {
  ramps.forEach((ramp, i) => {
    block(s, [35, 17 + i * 6], [8, 5], ramp);
  });
};

// Boards racked over a saw bench, with logs to cut and planks cut.
const woodCarpenter = (s: Pixels): void => {
  for (const i of typedRange(7))
    block(s, [5 + i * 5, 5], [5, 8], i % 2 === 0 ? SAWN : LOOSE);
  rect(s, [5, 8], [35, 1], twine);
  rect(s, [5, 9], [35, 1], twineLo);
  logEnd(s, [5, 17]);
  logEnd(s, [5, 25]);
  block(s, [5, 36], [38, 6], SAWN);
  saw(s, [8, 35]);
  block(s, [24, 37], [10, 3], WOOD);
  block(s, [32, 36], [6, 5], LOOSE);
  plankStack(s, [SAWN, LOOSE, SAWN]);
  bay(s, WOOD, barkDark);
};

// The same work on timber, under a beam.
const stoneCarpenter = (s: Pixels): void => {
  block(s, [6, 5], [36, 8], WOOD);
  for (const x of [9, 19, 29]) block(s, [x, 6], [8, 5], SAWN);
  logEnd(s, [5, 17]);
  logEnd(s, [5, 25]);
  block(s, [6, 36], [36, 6], WOOD);
  saw(s, [9, 35]);
  block(s, [26, 37], [12, 4], SAWN);
  plankStack(s, [SAWN, SAWN, SAWN]);
  bay(s, WOOD, rockDark);
};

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

// A saw table between casings, with its gearing and stacked planks.
const steelCarpenter = (s: Pixels): void => {
  const { outline, robot } = PALETTE;
  slab(s, [6, 4], [36, 9], CASING);
  disc(s, [24, 8.5], 3.6, IRON);
  rect(s, [23, 7], [2, 3], outline);
  rect(s, [9, 7], [3, 1], robot.glow);
  rect(s, [14, 7], [1, 1], robot.led);
  stamp(s, [4, 18], GEAR, METAL);
  stamp(s, [4, 28], GEAR, METAL);
  slab(s, [6, 35], [36, 7], CASING);
  rect(s, [9, 38], [3, 1], robot.glow);
  rect(s, [14, 38], [1, 1], robot.led);
  plankStack(s, [SAWN, SAWN, SAWN]);
  bay(s, CASING, PALETTE.bay);
};

// A warp thread, two pixels wide with a light edge.
const warp = (s: Pixels, pos: Pos, height: number): void => {
  rect(s, pos, [1, height], twine);
  rect(s, vector.add(pos, [1, 0]), [1, height], twineHi);
};

// Warp threads off a beam, between spools and bolts of cloth.
const woodLoom = (s: Pixels): void => {
  block(s, [5, 5], [38, 3], WOOD);
  for (const i of typedRange(8)) warp(s, [9 + i * 4, 8], 6);
  block(s, [6, 35], [36, 7], LINEN);
  for (const y of [17, 29]) {
    block(s, [5, y], [7, 10], WOOD);
    rect(s, [6, y + 2], [5, 6], twine);
  }
  block(s, [36, 17], [8, 6], LINEN);
  block(s, [36, 24], [8, 6], LINEN_DARK);
  block(s, [36, 31], [8, 3], LINEN);
  bay(s, WOOD, barkDark);
};

// One timber frame, with the cloth gathering at its foot.
const stoneLoom = (s: Pixels): void => {
  block(s, [5, 5], [38, 4], WOOD);
  block(s, [5, 37], [38, 6], WOOD);
  for (const i of typedRange(6)) warp(s, [13 + i * 4, 9], 5);
  block(s, [12, 38], [24, 4], LINEN);
  block(s, [5, 5], [6, 38], WOOD);
  block(s, [37, 5], [6, 38], WOOD);
  bay(s, GREY, rockDark);
};

// Threads drawn from a casing into cloth, with bobbins and gearing.
const steelLoom = (s: Pixels): void => {
  const { robot } = PALETTE;
  slab(s, [5, 4], [38, 9], CASING);
  for (const i of typedRange(7)) warp(s, [10 + i * 4, 9], 4);
  rect(s, [8, 6], [3, 1], robot.glow);
  rect(s, [13, 6], [1, 1], robot.led);
  slab(s, [5, 35], [38, 8], CASING);
  slab(s, [10, 36], [28, 4], LINEN);
  for (const y of [17, 25]) {
    slab(s, [5, y], [8, 6], CASING);
    rect(s, [7, y + 2], [4, 1], twine);
  }
  stamp(s, [34, 18], GEAR, METAL);
  stamp(s, [34, 28], GEAR, METAL);
  bay(s, CASING, PALETTE.bay);
};

// A bench with a vice, a hammer and a block for beating metal, over a mat with
// parts lying about.
const woodMachinist = (s: Pixels): void => {
  block(s, [5, 5], [38, 8], SAWN);
  block(s, [8, 5], [7, 7], IRON);
  rect(s, [10, 8], [3, 1], PALETTE.outline);
  block(s, [19, 7], [9, 3], WOOD);
  block(s, [26, 6], [5, 5], IRON);
  block(s, [34, 5], [8, 8], IRON);
  block(s, [6, 35], [36, 8], TWINE);
  for (const y of [37, 39, 41]) rect(s, [7, y], [34, 1], twineLo);
  for (const x of [14, 34]) {
    disc(s, [x, 39], 3, CASING);
    disc(s, [x, 39], 1, IRON);
  }
  block(s, [5, 17], [7, 8], IRON);
  block(s, [5, 27], [7, 6], WOOD);
  block(s, [36, 17], [7, 6], IRON);
  block(s, [36, 25], [7, 8], WOOD);
  bay(s, WOOD, barkDark);
};

// A bench on timber, with a vice and an anvil, and a belt coiled on the floor.
const stoneMachinist = (s: Pixels): void => {
  block(s, [5, 5], [38, 8], WOOD);
  block(s, [8, 5], [7, 7], IRON);
  rect(s, [10, 8], [3, 1], PALETTE.outline);
  block(s, [19, 7], [9, 3], SAWN);
  block(s, [26, 6], [5, 5], IRON);
  block(s, [34, 5], [8, 8], IRON);
  disc(s, [12, 39], 4.5, CASING);
  disc(s, [12, 39], 1.6, IRON);
  stamp(s, [30, 34], GEAR, METAL);
  block(s, [5, 17], [7, 16], WOOD);
  block(s, [36, 17], [7, 16], WOOD);
  bay(s, WOOD, rockDark);
};

// A lathe, with a chuck on the headstock and a carriage on the bed, and a belt
// running on the floor.
const steelMachinist = (s: Pixels): void => {
  const { outline, robot, belt } = PALETTE;
  slab(s, [4, 12], [10, 24], CASING);
  disc(s, [9, 24], 4.2, IRON);
  rect(s, [8, 23], [2, 2], outline);
  slab(s, [14, 5], [29, 3], IRON);
  slab(s, [24, 7], [10, 6], CASING);
  rect(s, [26, 9], [2, 1], robot.glow);
  rect(s, [30, 9], [1, 1], robot.led);
  slab(s, [6, 36], [36, 6], CASING);
  for (const i of typedRange(5)) {
    const x = 10 + i * 6;
    rect(s, [x, 38], [1, 1], belt.arrow);
    rect(s, [x + 1, 39], [1, 1], belt.arrow);
  }
  slab(s, [36, 14], [7, 20], CASING);
  rect(s, [38, 17], [3, 1], robot.glow);
  rect(s, [38, 21], [3, 1], robot.led);
  rect(s, [38, 25], [3, 1], robot.glow);
  bay(s, CASING, PALETTE.bay);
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
const STEEL_TIER: Tier = { floor: steelFloor, hood: IRON };

// The art fills its tiles, so it rests on their bottom edge.
const META = { cols: 3, ground: SIDE };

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
