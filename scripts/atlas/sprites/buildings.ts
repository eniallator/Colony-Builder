// Buildings, three tiles each way, as `<type>_<tier>`, and the ports drawn over
// them, as `port_<tier>_<kind>_<facing>`.
// The middle tile of a building is left clear, as a bay for what it is making.

import { raise } from "niall-utils/core";
import { typedRange } from "niall-utils/data";
import { vector } from "vectyped/functional";

import { turnsOf, type Facing } from "../../../shared/src/geometry/facing.ts";
import { idxToPos, type Pos } from "../../../shared/src/geometry/pos.ts";
import {
  buildingTiers,
  buildingTypes,
  type BuildingTier,
  type BuildingType,
} from "../../../shared/src/world/entity/buildings.ts";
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
  // What stands on the floor of each building.
  props: Record<BuildingType, (s: Pixels) => void>;
  // Zoomed-out colours, as each building's mean is too close to another's.
  colours: Record<BuildingType, string>;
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
  bay(s, GREY, rockDark);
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

const STEEL: Ramp = PALETTE.casing;

// A saw table between casings, with its gearing and stacked planks.
const steelCarpenter = (s: Pixels): void => {
  const { outline, robot } = PALETTE;
  slab(s, [6, 4], [36, 9], STEEL);
  disc(s, [24, 8.5], 3.6, IRON);
  rect(s, [23, 7], [2, 3], outline);
  rect(s, [9, 7], [3, 1], robot.glow);
  rect(s, [14, 7], [1, 1], robot.led);
  stamp(s, [4, 18], GEAR, METAL);
  stamp(s, [4, 28], GEAR, METAL);
  slab(s, [6, 35], [36, 7], STEEL);
  rect(s, [9, 38], [3, 1], robot.glow);
  rect(s, [14, 38], [1, 1], robot.led);
  plankStack(s, [SAWN, SAWN, SAWN]);
  bay(s, STEEL, PALETTE.bay);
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
  slab(s, [5, 4], [38, 9], STEEL);
  for (const i of typedRange(7)) warp(s, [10 + i * 4, 9], 4);
  rect(s, [8, 6], [3, 1], robot.glow);
  rect(s, [13, 6], [1, 1], robot.led);
  slab(s, [5, 35], [38, 8], STEEL);
  slab(s, [10, 36], [28, 4], LINEN);
  for (const y of [17, 25]) {
    slab(s, [5, y], [8, 6], STEEL);
    rect(s, [7, y + 2], [4, 1], twine);
  }
  stamp(s, [34, 18], GEAR, METAL);
  stamp(s, [34, 28], GEAR, METAL);
  bay(s, STEEL, PALETTE.bay);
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
  bay(s, GREY, rockDark);
};

// A lathe, with a chuck on the headstock and a carriage on the bed, and a belt
// running on the floor.
const steelMachinist = (s: Pixels): void => {
  const { outline, robot, belt } = PALETTE;
  slab(s, [4, 12], [10, 24], STEEL);
  disc(s, [9, 24], 4.2, IRON);
  rect(s, [8, 23], [2, 2], outline);
  slab(s, [14, 5], [29, 3], IRON);
  slab(s, [24, 7], [10, 6], STEEL);
  rect(s, [26, 9], [2, 1], robot.glow);
  rect(s, [30, 9], [1, 1], robot.led);
  slab(s, [6, 36], [36, 6], STEEL);
  for (const i of typedRange(5)) {
    const x = 10 + i * 6;
    rect(s, [x, 38], [1, 1], belt.arrow);
    rect(s, [x + 1, 39], [1, 1], belt.arrow);
  }
  slab(s, [36, 14], [7, 20], STEEL);
  rect(s, [38, 17], [3, 1], robot.glow);
  rect(s, [38, 21], [3, 1], robot.led);
  rect(s, [38, 25], [3, 1], robot.glow);
  bay(s, STEEL, PALETTE.bay);
};

const { future } = PALETTE;
const DECK: Ramp = future.deck;
const HULL: Ramp = future.hull;
const ALLOY: Ramp = future.alloy;
const GUNMETAL: Ramp = future.gunmetal;
const NEON: Ramp = future.neon;
const [neonDim, neon, neonHot] = NEON;

// A raised deck with a gutter of light all round, and rivets along it.
const futureFloor = (s: Pixels): void => {
  slab(s, [0, 0], [SIDE, SIDE], DECK);
  rect(s, [2, 2], [SIDE - 4, SIDE - 4], neon);
  rect(s, [3, 3], [SIDE - 6, SIDE - 6], neonDim);
  slab(s, [4, 4], [SIDE - 8, SIDE - 8], HULL);
  for (const i of typedRange(8)) {
    for (const y of [7, 39]) rect(s, [8 + i * 4, y], [2, 2], DECK[1]);
  }
};

// The item's bay, in a black rim ringed with light.
const neonBay = (s: Pixels): void => {
  rect(s, [13, 13], [22, 22], PALETTE.outline);
  rect(s, [14, 14], [20, 20], neonDim);
  rect(s, [15, 15], [18, 18], PALETTE.outline);
  rect(s, [TILE, TILE], [TILE, TILE], PALETTE.bay);
  for (const x of [14, 32]) {
    for (const y of [14, 32]) rect(s, [x, y], [2, 2], neonHot);
  }
};

// A round-ended bar, outlined and lit from the top left. From a point to itself
// it is a disc.
const limb = (
  s: Pixels,
  from: Pos,
  to: Pos,
  radius: number,
  [lo, fill, hi]: Ramp
): void => {
  const along = vector.sub(to, from);
  const length = vector.dot(along, along);
  eachPixel(at => {
    const offset = vector.sub(vector.add(at, 0.5), from);
    const share =
      length === 0
        ? 0
        : Math.max(0, Math.min(1, vector.dot(offset, along) / length));
    const across = vector.sub(offset, vector.multiply(along, share));
    const dist = vector.getMagnitude(across);
    if (dist > radius) return;
    const lit = vector.dot(across, [1, 1]);
    rect(
      s,
      at,
      [1, 1],
      dist > radius - 1
        ? PALETTE.outline
        : lit < -0.6
          ? hi
          : lit > 0.9
            ? lo
            : fill
    );
  });
};

// What an arm holds, drawn at its tip.
type Tool = (s: Pixels, tip: Pos, ramp: Ramp) => void;

const claw: Tool = (s, tip, [, , hi]) => {
  const at = (x: number, y: number) => vector.add(tip, [x, y]);
  rect(s, at(-3, -1), [7, 3], PALETTE.outline);
  rect(s, at(-2, 0), [5, 1], hi);
  for (const x of [-3, 2]) rect(s, at(x, 2), [2, 3], PALETTE.outline);
};

const blade: Tool = (s, tip) => {
  limb(s, tip, tip, 3.8, DECK);
  limb(s, tip, tip, 2.6, NEON);
  rect(s, tip, [1, 1], PALETTE.outline);
};

const welder: Tool = (s, tip) => {
  limb(s, tip, tip, 2.2, HULL);
  rect(s, tip, [1, 1], neonHot);
  for (const spark of [
    [2, 1],
    [-2, 1],
    [1, 3],
    [-1, -2],
  ] as const) {
    rect(s, vector.add(tip, spark), [1, 1], neon);
  }
};

// A jointed arm on a bolted base, with a tool on its end.
const arm = (
  s: Pixels,
  [base, elbow, tip]: readonly [base: Pos, elbow: Pos, tip: Pos],
  ramp: Ramp,
  tool: Tool
): void => {
  limb(s, base, base, 4.5, HULL);
  limb(s, base, elbow, 3, ramp);
  limb(s, elbow, tip, 2.4, ramp);
  limb(s, base, base, 2.4, ramp);
  limb(s, elbow, elbow, 2.6, HULL);
  for (const joint of [base, elbow]) rect(s, joint, [1, 1], neon);
  tool(s, tip, ramp);
};

// Two arms, holding a log and a blade to it, over planks coming off.
const futureCarpenter = (s: Pixels): void => {
  slab(s, [14, 6], [20, 5], WOOD);
  rect(s, [31, 7], [2, 3], skin);
  slab(s, [14, 37], [20, 6], HULL);
  slab(s, [17, 38], [14, 4], SAWN);
  arm(
    s,
    [
      [8, 39],
      [7, 20],
      [14, 9],
    ],
    ALLOY,
    claw
  );
  arm(
    s,
    [
      [40, 39],
      [41, 20],
      [34, 9],
    ],
    ALLOY,
    blade
  );
  neonBay(s);
};

// Threads of light off an emitter and into cloth, tended by two arms.
const futureLoom = (s: Pixels): void => {
  slab(s, [8, 5], [32, 4], HULL);
  for (const i of typedRange(9)) {
    const thread = i % 2 === 0 ? neon : neonHot;
    rect(s, [12 + i * 3, 9], [1, 4], thread);
    rect(s, [12 + i * 3, 35], [1, 3], thread);
  }
  slab(s, [9, 37], [30, 6], LINEN);
  arm(
    s,
    [
      [8, 39],
      [6, 26],
      [9, 14],
    ],
    ALLOY,
    claw
  );
  arm(
    s,
    [
      [40, 39],
      [42, 26],
      [39, 14],
    ],
    ALLOY,
    claw
  );
  neonBay(s);
};

// A lathe along the top and a cog below it, tended by two heavy arms.
const futureMachinist = (s: Pixels): void => {
  slab(s, [6, 5], [36, 7], HULL);
  for (const x of [8, 34]) slab(s, [x, 4], [6, 9], ALLOY);
  rect(s, [15, 7], [18, 3], neonDim);
  rect(s, [15, 8], [18, 1], neon);
  const cog: Pos = [24, 38];
  for (const tooth of [
    [0, -4],
    [0, 4],
    [-4, 0],
    [4, 0],
  ] as const) {
    rect(s, vector.add(cog, vector.sub(tooth, 1)), [3, 3], ALLOY[0]);
  }
  limb(s, vector.add(cog, 0.5), vector.add(cog, 0.5), 4, ALLOY);
  rect(s, cog, [1, 1], PALETTE.outline);
  arm(
    s,
    [
      [8, 39],
      [7, 27],
      [11, 17],
    ],
    GUNMETAL,
    welder
  );
  arm(
    s,
    [
      [40, 39],
      [41, 27],
      [37, 17],
    ],
    GUNMETAL,
    claw
  );
  neonBay(s);
};

const { water, fern, cactus, mushroom, redClay } = PALETTE;
const WATER: Ramp = [water[0], water[2], water[3]];

const sack = (s: Pixels, pos: Pos): void => {
  block(s, pos, [7, 8], LINEN);
  rect(s, vector.add(pos, [2, 0]), [3, 2], twineLo);
};

// A crate of what has been picked, in the colour of it.
const crate = (s: Pixels, pos: Pos, fill: string, glint: string): void => {
  slab(s, pos, [9, 8], WOOD);
  for (const at of [
    [2, 2],
    [5, 2],
    [3, 4],
    [6, 4],
  ] as const) {
    rect(s, vector.add(pos, at), [2, 2], fill);
    rect(s, vector.add(pos, at), [1, 1], glint);
  }
};

// A round tub of water.
const tub = (s: Pixels, centre: Pos, radius: number, rim: Ramp): void => {
  disc(s, centre, radius, rim);
  disc(s, centre, radius - 1.6, WATER);
};

// A raised bed of seedlings.
const bed = (s: Pixels, pos: Pos, size: Pos, edge: Ramp): void => {
  const [left, top] = pos;
  const [width, height] = size;
  const middle = top + Math.floor(height / 2);
  slab(s, pos, size, edge);
  rect(s, vector.add(pos, 2), vector.sub(size, 4), PALETTE.soil);
  for (let x = left + 3; x < left + width - 4; x += 4) {
    rect(s, [x, middle - 1], [1, 2], fern[2]);
    rect(s, [x + 1, middle], [1, 2], fern[1]);
  }
};

// Sacks and tools, crates of the harvest and a water barrel.
const woodFarm = (s: Pixels): void => {
  for (const x of [6, 14]) sack(s, [x, 5]);
  tub(s, [36, 10], 6, WOOD);
  // A hoe and a rake lying down.
  slab(s, [6, 38], [16, 3], WOOD);
  slab(s, [19, 36], [4, 5], IRON);
  slab(s, [25, 39], [13, 3], WOOD);
  slab(s, [35, 37], [4, 7], IRON);
  for (const y of [37, 39, 41]) rect(s, [39, y], [2, 1], PALETTE.outline);
  crate(s, [5, 18], mushroom.cap[1], mushroom.cap[2]);
  crate(s, [5, 27], cactus[2], cactus[3]);
  sack(s, [36, 19]);
  sack(s, [36, 28]);
  bay(s, WOOD, barkDark);
};

// Herbs drying on a rack, a tub, sacks and crates.
const stoneFarm = (s: Pixels): void => {
  slab(s, [5, 5], [38, 7], WOOD);
  for (let x = 8; x < 40; x += 5) {
    rect(s, [x, 6], [1, 3], twine);
    rect(s, [x - 1, 9], [3, 4], x % 2 === 0 ? fern[1] : fern[2]);
  }
  tub(s, [10, 24], 6, GREY);
  sack(s, [6, 33]);
  crate(s, [36, 18], mushroom.cap[1], mushroom.cap[2]);
  crate(s, [36, 27], fern[2], fern[3]);
  slab(s, [16, 36], [26, 7], WOOD);
  for (const x of [19, 27, 35]) sack(s, [x, 35]);
  bay(s, GREY, rockDark);
};

// Beds under sprinkler booms, with their pumps at the sides.
const steelFarm = (s: Pixels): void => {
  const { robot } = PALETTE;
  bed(s, [5, 5], [38, 9], STEEL);
  slab(s, [5, 8], [38, 3], IRON);
  for (const x of [12, 24, 36]) disc(s, [x, 9.5], 2.6, IRON);
  bed(s, [5, 35], [38, 8], STEEL);
  for (const x of [5, 35]) {
    slab(s, [x, 17], [8, 16], STEEL);
    disc(s, [x + 4, 22], 2.6, WATER);
    rect(s, [x + 1, 29], [3, 1], robot.glow);
    rect(s, [x + 6, 29], [1, 1], robot.led);
  }
  bay(s, STEEL, PALETTE.bay);
};

// Beds under strips of light, tended by two cutting arms.
const futureFarm = (s: Pixels): void => {
  for (const [top, height, strip] of [
    [5, 9, 7],
    [35, 8, 37],
  ] as const) {
    bed(s, [6, top], [36, height], HULL);
    rect(s, [8, strip - 1], [32, 3], neonDim);
    rect(s, [9, strip], [30, 1], neon);
  }
  arm(
    s,
    [
      [8, 24],
      [6, 16],
      [12, 10],
    ],
    GUNMETAL,
    blade
  );
  arm(
    s,
    [
      [40, 24],
      [42, 16],
      [36, 10],
    ],
    GUNMETAL,
    blade
  );
  neonBay(s);
};

const [ember, molten, moltenHot] = PALETTE.lava.molten;
const [coalFill, coalHi] = PALETTE.coal;
const COAL: Ramp = [PALETTE.outline, coalFill, coalHi];
const COPPER: Ramp = PALETTE.copper;
const BRICK: Ramp = [redClay[1], redClay[2], redClay[3]];
const SOOT: Ramp = [PALETTE.outline, PALETTE.outline, PALETTE.outline];

// An arched furnace mouth with a fire in it.
const mouth = (s: Pixels): void => {
  block(s, [17, 7], [14, 6], SOOT);
  rect(s, [18, 10], [12, 2], ember);
  rect(s, [19, 10], [10, 2], molten);
  rect(s, [21, 11], [6, 1], moltenHot);
};

// Molten metal in a trough.
const trough = (s: Pixels, pos: Pos, size: Pos): void => {
  const [width, height] = size;
  rect(s, pos, size, PALETTE.outline);
  rect(s, vector.add(pos, 1), vector.sub(size, 2), molten);
  for (let x = 2; x < width - 3; x += 5)
    rect(s, vector.add(pos, [x, 1]), [2, 1], moltenHot);
  rect(s, vector.add(pos, [1, height - 2]), [width - 2, 1], ember);
};

// A casting mould, which may hold a pour.
const mould = (s: Pixels, pos: Pos, edge: Ramp, full: boolean): void => {
  slab(s, pos, [8, 7], edge);
  rect(s, vector.add(pos, 2), [4, 3], full ? molten : PALETTE.outline);
  if (full) rect(s, vector.add(pos, 2), [2, 1], moltenHot);
};

// Three lumps heaped together.
const heap = (s: Pixels, pos: Pos, ramp: Ramp): void => {
  disc(s, vector.add(pos, [4, 3]), 3.4, ramp);
  disc(s, vector.add(pos, [2.5, 6.5]), 2.8, ramp);
  disc(s, vector.add(pos, [6, 6.5]), 2.8, ramp);
};

const bellows = (s: Pixels, pos: Pos): void => {
  block(s, pos, [8, 10], WOOD);
  for (const y of [3, 6]) rect(s, vector.add(pos, [1, y]), [6, 1], barkDark);
  slab(s, vector.add(pos, [2, -3]), [4, 4], IRON);
};

// A clay furnace with bellows, fed with coal and ore, over moulds.
const woodSmeltery = (s: Pixels): void => {
  block(s, [8, 4], [32, 10], BRICK);
  mouth(s);
  bellows(s, [4, 19]);
  heap(s, [4, 31], COAL);
  heap(s, [36, 16], COPPER);
  heap(s, [36, 26], IRON);
  for (const x of [8, 20, 32]) mould(s, [x, 36], WOOD, x === 20);
  bay(s, WOOD, barkDark);
};

// A furnace of coursed stone, with its ore on a timber rack.
const stoneSmeltery = (s: Pixels): void => {
  slab(s, [8, 4], [32, 10], GREY);
  for (const y of [7, 10]) rect(s, [9, y], [30, 1], rockLo);
  for (const x of [12, 19, 26, 33]) {
    for (const y of [5, 11]) rect(s, [x, y], [1, 2], rockLo);
    rect(s, [x + 3, 8], [1, 2], rockLo);
  }
  mouth(s);
  bellows(s, [5, 19]);
  heap(s, [4, 32], COAL);
  block(s, [36, 16], [8, 18], WOOD);
  heap(s, [36, 16], COPPER);
  heap(s, [36, 25], IRON);
  for (const x of [14, 24, 34]) mould(s, [x, 36], WOOD, x === 24);
  bay(s, GREY, rockDark);
};

// A cased furnace with its gearing, feeding troughs and a row of moulds.
const steelSmeltery = (s: Pixels): void => {
  const { robot } = PALETTE;
  slab(s, [8, 4], [32, 10], STEEL);
  mouth(s);
  rect(s, [10, 7], [3, 1], robot.glow);
  rect(s, [15, 7], [1, 1], robot.led);
  for (const y of [17, 25]) {
    slab(s, [4, y], [9, 7], STEEL);
    trough(s, [6, y + 2], [6, 3]);
  }
  stamp(s, [34, 18], GEAR, METAL);
  stamp(s, [34, 28], GEAR, METAL);
  slab(s, [6, 35], [36, 8], STEEL);
  for (const x of [9, 20, 31]) mould(s, [x, 36], IRON, x !== 31);
  bay(s, STEEL, PALETTE.bay);
};

// A sealed furnace between pillars, stoked and welded by two arms.
const futureSmeltery = (s: Pixels): void => {
  slab(s, [8, 4], [32, 10], HULL);
  mouth(s);
  for (const x of [8, 34]) slab(s, [x, 4], [6, 10], ALLOY);
  slab(s, [14, 37], [20, 6], HULL);
  for (const x of [16, 26]) trough(s, [x, 38], [7, 4]);
  arm(
    s,
    [
      [8, 39],
      [6, 26],
      [10, 16],
    ],
    GUNMETAL,
    claw
  );
  arm(
    s,
    [
      [40, 39],
      [42, 26],
      [38, 16],
    ],
    GUNMETAL,
    welder
  );
  neonBay(s);
};

const ANVIL = [
  "..ooooooooooooo.",
  "oohhhhhhhhhhhhfo",
  ".oofffffffffffoo",
  "....oollllllo...",
  ".....offfflo....",
  "....offffffo....",
  "...ohhfffflloo..",
  "...oooooooooooo.",
];

// An anvil with a hot bar on it, to stand on whatever is under it.
const anvil = (s: Pixels): void => {
  stamp(s, [23, 34], ANVIL, METAL);
  rect(s, [28, 34], [6, 1], molten);
  rect(s, [30, 34], [2, 1], moltenHot);
};

const hammer = (s: Pixels, pos: Pos): void => {
  slab(s, vector.add(pos, [2, 3]), [3, 8], WOOD);
  slab(s, pos, [7, 4], IRON);
};

// A small forge, its coals glowing.
const forge = (s: Pixels, wall: Ramp): void => {
  block(s, [4, 33], [12, 11], wall);
  rect(s, [6, 35], [8, 7], PALETTE.outline);
  rect(s, [7, 36], [6, 5], ember);
  for (const at of [
    [8, 37],
    [11, 37],
    [9, 39],
  ] as const)
    rect(s, at, [2, 1], molten);
  rect(s, [10, 38], [2, 1], moltenHot);
};

// Flat copper plates, stacked.
const plates = (s: Pixels): void => {
  for (const y of [25, 22, 19]) {
    slab(s, [3, y], [10, 4], COPPER);
    rect(s, [5, y + 1], [3, 1], COPPER[2]);
  }
};

// Two short copper pipes, a collar at each end.
const pipes = (s: Pixels): void => {
  for (const y of [18, 25]) {
    slab(s, [35, y + 1], [10, 4], COPPER);
    for (const x of [35, 42]) slab(s, [x, y], [3, 6], COPPER);
  }
};

// Two rollers drawing a copper sheet between them.
const rollers = (s: Pixels, ramp: Ramp): void => {
  slab(s, [12, 6], [24, 7], COPPER);
  for (const y of [4, 11]) {
    block(s, [11, y], [26, 4], ramp);
    for (const x of [8, 36]) slab(s, [x, y - 1], [4, 6], IRON);
  }
};

// Timber rollers, with a clay forge and an anvil on a stump.
const woodBlacksmith = (s: Pixels): void => {
  rollers(s, WOOD);
  plates(s);
  pipes(s);
  forge(s, BRICK);
  block(s, [26, 40], [11, 5], WOOD);
  anvil(s);
  hammer(s, [36, 30]);
  bay(s, WOOD, barkDark);
};

// Stone rollers and forge, with the anvil on a plinth.
const stoneBlacksmith = (s: Pixels): void => {
  rollers(s, GREY);
  plates(s);
  pipes(s);
  forge(s, GREY);
  slab(s, [25, 40], [13, 4], GREY);
  anvil(s);
  hammer(s, [36, 30]);
  bay(s, GREY, rockDark);
};

// Steel rollers under a pair of lamps.
const steelBlacksmith = (s: Pixels): void => {
  const { robot } = PALETTE;
  rollers(s, STEEL);
  plates(s);
  pipes(s);
  forge(s, STEEL);
  slab(s, [25, 40], [13, 4], STEEL);
  anvil(s);
  hammer(s, [36, 30]);
  rect(s, [4, 30], [3, 1], robot.glow);
  rect(s, [9, 30], [1, 1], robot.led);
  bay(s, STEEL, PALETTE.bay);
};

// Alloy rollers, with a welding arm over the anvil.
const futureBlacksmith = (s: Pixels): void => {
  rollers(s, ALLOY);
  plates(s);
  pipes(s);
  forge(s, HULL);
  slab(s, [25, 40], [13, 4], ALLOY);
  anvil(s);
  arm(
    s,
    [
      [40, 30],
      [43, 22],
      [39, 13],
    ],
    GUNMETAL,
    welder
  );
  neonBay(s);
};

const TIERS: Record<BuildingTier, Tier> = {
  wood: {
    floor: woodFloor,
    hood: WOOD,
    lashing: PALETTE.twine[1],
    props: {
      carpenter: woodCarpenter,
      loom: woodLoom,
      machinist: woodMachinist,
      smeltery: woodSmeltery,
      blacksmith: woodBlacksmith,
      farm: woodFarm,
    },
    colours: {
      carpenter: PALETTE.flat.carpenterWood,
      loom: PALETTE.flat.loomWood,
      machinist: PALETTE.flat.machinistWood,
      smeltery: PALETTE.flat.smelteryWood,
      blacksmith: PALETTE.flat.blacksmithWood,
      farm: PALETTE.flat.farmWood,
    },
  },
  stone: {
    floor: stoneFloor,
    hood: GREY,
    props: {
      carpenter: stoneCarpenter,
      loom: stoneLoom,
      machinist: stoneMachinist,
      smeltery: stoneSmeltery,
      blacksmith: stoneBlacksmith,
      farm: stoneFarm,
    },
    colours: {
      carpenter: PALETTE.flat.carpenterStone,
      loom: PALETTE.flat.loomStone,
      machinist: PALETTE.flat.machinistStone,
      smeltery: PALETTE.flat.smelteryStone,
      blacksmith: PALETTE.flat.blacksmithStone,
      farm: PALETTE.flat.farmStone,
    },
  },
  steel: {
    floor: steelFloor,
    hood: IRON,
    props: {
      carpenter: steelCarpenter,
      loom: steelLoom,
      machinist: steelMachinist,
      smeltery: steelSmeltery,
      blacksmith: steelBlacksmith,
      farm: steelFarm,
    },
    colours: {
      carpenter: PALETTE.flat.carpenterSteel,
      loom: PALETTE.flat.loomSteel,
      machinist: PALETTE.flat.machinistSteel,
      smeltery: PALETTE.flat.smelterySteel,
      blacksmith: PALETTE.flat.blacksmithSteel,
      farm: PALETTE.flat.farmSteel,
    },
  },
  futuristic: {
    floor: futureFloor,
    hood: HULL,
    lashing: neon,
    props: {
      carpenter: futureCarpenter,
      loom: futureLoom,
      machinist: futureMachinist,
      smeltery: futureSmeltery,
      blacksmith: futureBlacksmith,
      farm: futureFarm,
    },
    colours: {
      carpenter: PALETTE.flat.carpenterFuturistic,
      loom: PALETTE.flat.loomFuturistic,
      machinist: PALETTE.flat.machinistFuturistic,
      smeltery: PALETTE.flat.smelteryFuturistic,
      blacksmith: PALETTE.flat.blacksmithFuturistic,
      farm: PALETTE.flat.farmFuturistic,
    },
  },
};

// The art fills its tiles, so it rests on their bottom edge.
const META = { cols: 3, ground: SIDE };

// A building on its tier's floor, with its props standing on it.
const workshop = (tier: BuildingTier, type: BuildingType): Sprite => {
  const { floor, props, colours } = TIERS[tier];
  const s = new Uint8Array(SIDE * SIDE * 4);
  floor(s);
  props[type](s);
  return still(`${type}_${tier}`, s, { ...META, colour: colours[type] });
};

// A tier's ports in and out.
const ports = (tier: BuildingTier): Sprite[] => {
  // Each stands on the bottom edge of its tile.
  const meta = { ground: TILE };
  const look = TIERS[tier];
  return [
    ...directional(
      `port_${tier}_input`,
      1,
      port(0, PALETTE.fern[2], look),
      meta
    ),
    ...directional(
      `port_${tier}_output`,
      1,
      port(TILE - PORT_DEPTH, PALETTE.belt.arrow, look),
      meta
    ),
  ];
};

export const buildings: Sprite[] = buildingTiers.flatMap(tier => [
  ...buildingTypes.map(type => workshop(tier, type)),
  ...ports(tier),
]);
