// Item icons, drawn as ASCII art. To add an item, add one `item(...)` entry
// whose id matches the ItemId in shared/src/item/types.ts - the sprite is
// named `item_<id>` automatically. Keep the art within roughly 12x12 pixels,
// centred, with a 1px outline ('O').
//
// Legend characters are per-item; '.' is always transparent.

import { fromAscii, type Legend } from "../core.ts";
import { PALETTE } from "../palette.ts";
import { compose } from "./compose.ts";
import { still, type SpriteMeta } from "./define.ts";

// Ore chunk shapes (no outline - `compose` adds it). Light comes from the top
// left. Iron: l light edge, m glint, a body, d deep shade. Stone: p/q/s =
// light/mid/shade. Rust: r bright speck, R dark stain.
// Every shape is deliberately angular: uneven stair-steps, single-pixel spikes
// and notches, never a smooth blob.
// Four chunks only: more than that gets noisy at 16x16.
const PEAK = [
  "...l....",
  "..llm...",
  ".llmaaaR",
  "lmaaRaad",
  "lmaaaadd",
  "laaRaadd",
  ".aaraddd",
  "..adddd.",
];
// Stone with veins of iron through it.
const BASE_MIXED = ["..p....", ".ppq.q.", "pqaalqs", "pqRaasq", ".qsdsq."];
const BASE_IRON = ["...l...", ".llma.a", "lmaaRad", "laaraad", ".adddd."];
const FRONT_STONE = ["..pp..", ".pqqqs", "pqaass"];

// Loose rock: bare stone broken into fewer, blunter chunks than ore. p/q/s/d =
// light/mid/shade/deep.
const ROCK_PEAK = [
  "..pp...",
  ".pppqq.",
  "pppqqqs",
  "ppqqqss",
  "pqqqsds",
  ".qssdd.",
];
const ROCK_LEFT = [".pp..", "ppqqs", "pqqsd", ".sdd."];
const ROCK_RIGHT = ["...p.", ".ppqs", "pqqsd", "qssd."];
const ROCK_FRONT = [".pp.", "pqqs", ".sd."];

// Half a log, cleft along its length: the flat pale face is on top, with rounded
// bark and a half moon of end grain below.
const HALF_LOG = [
  "ssssssssssss",
  "ssrrrssssrrs",
  "ksrskhhhhhhh",
  ".ksrkBBBBBBB",
  "..kkkbbbbbb.",
];

const item = (
  id: string,
  rows: readonly string[],
  legend: Legend,
  meta?: SpriteMeta
) =>
  still(`item_${id}`, fromAscii(rows, { O: PALETTE.outline, ...legend }), meta);

const orePile = (
  id: string,
  {
    ore: [a, m, l],
    deep,
    stain,
    stainDark,
  }: {
    ore: readonly [body: string, mid: string, light: string];
    deep: string;
    stain: string;
    stainDark: string;
  },
  meta?: SpriteMeta
) =>
  still(
    `item_${id}`,
    compose(
      // A mound seen from the game's tilted top-down camera: the tallest chunk
      // sits in the middle, two chunks form the base either side, and a small
      // chunk in front sits lowest so the footprint reads as an ellipse.
      // Mostly ore, with stone and stone-and-ore mixed in. Back to front.
      [
        [PEAK, [4, 1]],
        [BASE_MIXED, [1, 8]],
        [BASE_IRON, [8, 8]],
        [FRONT_STONE, [5, 11]],
      ],
      {
        // ore: light / mid / body / deep, plus stain
        l,
        m,
        a,
        d: deep,
        R: stainDark,
        r: stain,
        // stone: light / mid / shade
        p: PALETTE.stone[3],
        q: PALETTE.stone[2],
        s: PALETTE.stone[1],
      },
      PALETTE.outline
    ),
    meta
  );

// A cast bar, seen from a corner.
const INGOT = [
  "................",
  "................",
  "................",
  "................",
  "......OOOOOOOO..",
  ".....OhhhhhhhmO.",
  "....OhlllllllmO.",
  "...OhlllllllmdO.",
  "..OhhhhhhhhmddO.",
  "..OmmmmmmmmddO..",
  "..OmmmmmmmmdO...",
  "..OOOOOOOOOO....",
  "................",
  "................",
  "................",
  "................",
];

const COPPER_LEGEND = {
  d: PALETTE.copperDark,
  m: PALETTE.copper[0],
  l: PALETTE.copper[1],
  h: PALETTE.copper[2],
};

export const items = [
  item(
    "copper_sheet",
    [
      "................",
      "................",
      "...OOOOOOOOOO...",
      "..OhhhhhhhhhhOO.",
      ".OhllllllOOOOlhO",
      ".OlllllllOhhhOlO",
      ".OllllllOhOOOhOO",
      ".OmmmmmmOhOhOhOO",
      ".OmmmmmmOhOOlhOO",
      ".OmmmmmmmOhhhOmO",
      ".OddddddddOOOdO.",
      "..OddddddddddOO.",
      "...OOOOOOOOOO...",
      "................",
      "................",
      "................",
    ],
    COPPER_LEGEND,
    { colour: PALETTE.flat.item.copperSheet }
  ),
  item(
    "copper_pipe",
    [
      "................",
      "OOO.........OOO.",
      "OhOOOOOOOOOOOhO.",
      "OhOhhhhhhhhhOhO.",
      "OlOlllllllllOlO.",
      "OmOmmmmmmmmmOmO.",
      "OdOOOOOOOOOOOdO.",
      "OOO.........OOO.",
      ".OOO.........OOO",
      ".OhOOOOOOOOOOOhO",
      ".OhOhhhhhhhhhOhO",
      ".OlOlllllllllOlO",
      ".OmOmmmmmmmmmOmO",
      ".OdOOOOOOOOOOOdO",
      ".OOO.........OOO",
      "................",
    ],
    COPPER_LEGEND,
    { colour: PALETTE.flat.item.copperPipe }
  ),
  item(
    "iron_ingot",
    INGOT,
    {
      d: PALETTE.oreDark,
      m: PALETTE.ore[0],
      l: PALETTE.ore[1],
      h: PALETTE.ore[2],
    },
    { colour: PALETTE.flat.item.ironIngot }
  ),
  item("copper_ingot", INGOT, COPPER_LEGEND, {
    colour: PALETTE.flat.item.copperIngot,
  }),
  item(
    "obsidian",
    [
      "................",
      "................",
      "................",
      "............OO..",
      "..........OOhO..",
      "........OOhhlO..",
      "......OOhhllmO..",
      ".....OhhllmmdO..",
      "....OhhllmmdO...",
      "...OhllmmddO....",
      "..OllmmddOO.....",
      "..OmmddOO.......",
      "..OOOOO.........",
      "................",
      "................",
      "................",
    ],
    {
      O: PALETTE.obsidian[0],
      d: PALETTE.obsidian[1],
      m: PALETTE.obsidian[2],
      l: PALETTE.obsidian[3],
      h: PALETTE.obsidian[4],
    }
  ),
  item(
    "sulfur",
    [
      "................",
      "................",
      "................",
      "......OOOO......",
      ".....OhhllO.....",
      "....OhhllmmO....",
      "...OOhllmmdOOO..",
      "..OhlOlmmddOhlO.",
      ".OhllmOOOOOhlmmO",
      ".OllmmdOhlOllmdO",
      "..OmddO.OO.OmdO.",
      "...OOO......OO..",
      "................",
      "................",
      "................",
      "................",
    ],
    {
      O: PALETTE.sulfur[0],
      d: PALETTE.sulfur[1],
      m: PALETTE.sulfur[2],
      l: PALETTE.sulfur[3],
      h: PALETTE.sulfur[4],
    }
  ),
  item(
    "bone",
    [
      "................",
      "................",
      "..........OO....",
      ".........OhhO...",
      ".........OhhhOO.",
      "........OhhhhhhO",
      ".......OhhlOllO.",
      "......OhhlO.OO..",
      "..OO.OhhlO......",
      ".OhhOhhlO.......",
      ".OhhhhhO........",
      "..OOhhlO........",
      "....OllO........",
      ".....OO.........",
      "................",
      "................",
    ],
    {
      O: PALETTE.bone[0],
      l: PALETTE.bone[2],
      h: PALETTE.bone[3],
    },
    { colour: PALETTE.flat.item.bone }
  ),
  orePile(
    "iron_ore",
    {
      ore: PALETTE.ore,
      deep: PALETTE.oreDark,
      stain: PALETTE.rust,
      stainDark: PALETTE.rustDark,
    },
    { colour: PALETTE.flat.item.ironOre }
  ),
  orePile("copper_ore", {
    ore: PALETTE.copper,
    deep: PALETTE.copperDark,
    stain: PALETTE.verdigris,
    stainDark: PALETTE.verdigrisDark,
  }),
  item(
    "log",
    [
      "................",
      "................",
      "................",
      "................",
      "...OOOOOOOOOOO..",
      "..OsssOhhhhhhhO.",
      ".OsSSssOBBBBBBbO",
      ".OsSssSOBBBBBBbO",
      ".OsSSssOBBBBBBbO",
      "..OsssObbbbbbbO.",
      "...OOOOOOOOOOO..",
      "................",
      "................",
      "................",
      "................",
      "................",
    ],
    {
      s: PALETTE.log.skin,
      S: PALETTE.log.ring,
      h: PALETTE.log.barkLight,
      B: PALETTE.log.bark,
      b: PALETTE.log.barkDark,
    },
    { colour: PALETTE.flat.item.log }
  ),
  // A cut cactus segment lying on its side: pale cut face on the left, ribs
  // running along the body with a groove between them, and a few spines.
  item(
    "cactus",
    [
      "................",
      "................",
      "................",
      "................",
      "...OOOOOOOOOOO..",
      "..OsssOhhhhhhhO.",
      ".OsSSssOBpBBpBbO",
      ".OsSssSOgggggggO",
      ".OsSSssOBBpBBpbO",
      "..OsssObbbbbbbO.",
      "...OOOOOOOOOOO..",
      "................",
      "................",
      "................",
      "................",
      "................",
    ],
    {
      s: PALETTE.cactus[3],
      S: PALETTE.cactus[2],
      h: PALETTE.cactus[3],
      B: PALETTE.cactus[2],
      b: PALETTE.cactus[1],
      g: PALETTE.cactus[0],
      p: PALETTE.sand[3],
    },
    { colour: PALETTE.flat.item.cactus }
  ),
  // A picked toadstool, the same rose cap and pale stalk as the plant it came
  // from: a domed cap lit from the top left with a few cream spots, a dark
  // underside, and a short stalk.
  item(
    "mushroom",
    [
      "................",
      "................",
      "................",
      ".....OOOOOO.....",
      "...OllsaaaabO...",
      "..OllasaaaaabO..",
      "..OlaaaaasabbO..",
      "..OaasaaaabbbO..",
      "..OddddddddddO..",
      ".....OsTTuO.....",
      ".....OsTTuO.....",
      ".....OsTTuO.....",
      ".....OOOOOO.....",
      "................",
      "................",
      "................",
    ],
    {
      // cap: light / body / shade / underside
      l: PALETTE.mushroom.cap[3],
      a: PALETTE.mushroom.cap[2],
      b: PALETTE.mushroom.cap[1],
      d: PALETTE.mushroom.cap[0],
      // stalk, and the spots on the cap: lit / body / shade
      s: PALETTE.mushroom.stalk[2],
      T: PALETTE.mushroom.stalk[1],
      u: PALETTE.mushroom.stalk[0],
    }
  ),
  // A bundle of fibres stripped from a fern: strands fanning out above and
  // below a bark tie, lit from the left.
  item(
    "fibre",
    [
      "................",
      "..OO..OOO..OO...",
      "..OlOOlllOOaO...",
      "...OlOlaaOaO....",
      "...OllaaaaaO....",
      "....OllaaaO.....",
      "....OllaaaO.....",
      "...OHHhhhhbO....",
      "...OhhbbbbbO....",
      "....OllaaaO.....",
      "...OllaaaaaO....",
      "..OllOaaaOaaO...",
      "..OlO.OaO.OaO...",
      "...O...O...O....",
      "................",
      "................",
    ],
    {
      // strands: lit / body
      l: PALETTE.fern[3],
      a: PALETTE.fern[2],
      // tie: lit / body / shade
      H: PALETTE.log.skin,
      h: PALETTE.log.barkLight,
      b: PALETTE.log.bark,
    }
  ),
  // A packed-up robot: the walking one's orange box, visor and treads, with a
  // carry handle on top. It is switched off, so its eyes are grey and unlit.
  item(
    "robot",
    [
      "................",
      "................",
      "....OOOOOOOO....",
      "....OqqqqqqO....",
      "....OqO..OsO....",
      "...OOqOOOOsOO...",
      "..OllllllllllO..",
      "..OlaaaaaaaabO..",
      "..OlavvvvvvabO..",
      "..OlavevvevabO..",
      "..OlaaaaaaaabO..",
      "..ObbbbbbbbbbO..",
      "...OOOOOOOOOO...",
      "...OO......OO...",
      "................",
      "................",
    ],
    {
      // body: light / body / shade, then the visor and its unlit eyes
      l: PALETTE.robot.light,
      a: PALETTE.robot.base,
      b: PALETTE.robot.dark,
      v: PALETTE.robot.visor,
      e: PALETTE.stone[2],
      // handle: lit / shaded metal
      q: PALETTE.stone[3],
      s: PALETTE.stone[2],
    },
    { colour: PALETTE.flat.item.robot }
  ),
  still(
    "item_rock",
    compose(
      [
        [ROCK_PEAK, [5, 3]],
        [ROCK_LEFT, [1, 7]],
        [ROCK_RIGHT, [10, 7]],
        [ROCK_FRONT, [5, 10]],
      ],
      {
        p: PALETTE.stone[3],
        q: PALETTE.stone[2],
        s: PALETTE.stone[1],
        d: PALETTE.stone[0],
      },
      PALETTE.outline
    ),
    { colour: PALETTE.flat.item.rock }
  ),
  // A coil of cord, its windings catching the light, with one end left loose.
  item(
    "twine",
    [
      "................",
      "................",
      "................",
      ".....OOOOOO.....",
      "...OOllblllOO...",
      "..OlblaaabaaaO..",
      ".OllaOOOOOOabaO.",
      ".OlbO......OaaO.",
      ".OlaaOOOOOOabbO.",
      "..ObaaabaaabbO..",
      "...OObbbbbbOOaO.",
      ".....OOOOOO.OaO.",
      "..............O.",
      "................",
      "................",
      "................",
    ],
    {
      // cord: light / body / shade
      l: PALETTE.twine[2],
      a: PALETTE.twine[1],
      b: PALETTE.twine[0],
    },
    { colour: PALETTE.flat.item.twine }
  ),
  // A bolt of cloth, rolled on a pole whose ends show either side.
  item(
    "fabric",
    [
      "................",
      "................",
      "................",
      "..O..........O..",
      ".OeOOOOOOOOOOeO.",
      ".OeOhhhhhhhhOeO.",
      ".OeOaddddddaOeO.",
      ".OeOaaaaaaaaOeO.",
      ".OeOaaaaaaaaOeO.",
      ".OeOaaaaaaaaOeO.",
      ".OeOddddddddOeO.",
      ".OeOOOOOOOOOOeO.",
      "..O..........O..",
      "................",
      "................",
      "................",
    ],
    {
      // cloth: light / body / shade
      h: PALETTE.linen[2],
      a: PALETTE.linen[1],
      d: PALETTE.linen[0],
      // the ends of the pole
      e: PALETTE.linenDark[0],
    },
    { colour: PALETTE.flat.item.fabric }
  ),
  // A roll of belt: its canvas wound round, timber edge showing, with the loose
  // end lying out in front.
  item(
    "conveyor",
    [
      "................",
      "................",
      ".....OOO........",
      "...OOhhhOO......",
      "..OhhHHHhhO.....",
      ".OhhHlllHrrO....",
      ".OhHlHHHlbrO....",
      "OhHlHHHbblbrO...",
      "OhHlHHOOblbrO...",
      "OhHlHbbbblOOOOO.",
      ".OhHlbbblbOhhhO.",
      ".OhrblllbrObabO.",
      "..OrrbbbrrObbaO.",
      "...OOrrrOOOOOOO.",
      ".....OOO........",
      "................",
    ],
    {
      // the timber edge: lit / shaded
      h: PALETTE.conveyor.railHi,
      r: PALETTE.conveyor.rail,
      // the canvas: light / body / shade
      H: PALETTE.conveyor.baseHi,
      b: PALETTE.conveyor.base,
      l: PALETTE.conveyor.baseLo,
      // the arrow on the loose end
      a: PALETTE.conveyor.arrow,
    },
    { colour: PALETTE.flat.item.conveyor }
  ),
  // A timber hood lashed with twine, banded green at the edge items come in at,
  // with a chevron showing the way they pass.
  item(
    "input_port",
    [
      "................",
      "................",
      "................",
      "..OOOOOOOOOOOO..",
      ".OhhhhhhhhhhhhO.",
      ".OtggffffffffsO.",
      ".OhggffcfffffsO.",
      ".OhggfffcffffsO.",
      ".OhggffcfffffsO.",
      ".OtggffffffffsO.",
      ".OsssssssssssdO.",
      "..OOOOOOOOOOOO..",
      "................",
      "................",
      "................",
      "................",
    ],
    {
      // the timber: lit / body / shade, and the twine lashings
      h: PALETTE.log.barkLight,
      f: PALETTE.log.bark,
      s: PALETTE.log.barkDark,
      d: PALETTE.log.barkDark,
      t: PALETTE.twine[1],
      // the band, and the chevron on the hood
      g: PALETTE.fern[2],
      c: PALETTE.fern[3],
    },
    { colour: PALETTE.flat.item.inputPort }
  ),
  // The same hood, banded amber at the edge items go out at.
  item(
    "output_port",
    [
      "................",
      "................",
      "................",
      "..OOOOOOOOOOOO..",
      ".OhhhhhhhhhhhhO.",
      ".OtfffffffggfsO.",
      ".OhffffcffggfsO.",
      ".OhfffffcfggfsO.",
      ".OhffffcffggfsO.",
      ".OtfffffffggfsO.",
      ".OsssssssssssdO.",
      "..OOOOOOOOOOOO..",
      "................",
      "................",
      "................",
      "................",
    ],
    {
      h: PALETTE.log.barkLight,
      f: PALETTE.log.bark,
      s: PALETTE.log.barkDark,
      d: PALETTE.log.barkDark,
      t: PALETTE.twine[1],
      g: PALETTE.belt.arrow,
      c: PALETTE.belt.arrowHi,
    },
    { colour: PALETTE.flat.item.outputPort }
  ),
  // Two halves of a cleft log, stacked askew.
  still(
    "item_split_logs",
    compose(
      [
        [HALF_LOG, [3, 3]],
        [HALF_LOG, [1, 8]],
      ],
      {
        // split face and end grain: wood / grain
        s: PALETTE.log.skin,
        r: PALETTE.log.ring,
        // bark: light / body / shade, and the edge of the end grain
        h: PALETTE.log.barkLight,
        B: PALETTE.log.bark,
        b: PALETTE.log.barkDark,
        k: PALETTE.outline,
      },
      PALETTE.outline
    ),
    { colour: PALETTE.flat.item.splitLogs }
  ),
  // Three sawn boards, stacked a little askew, with their end grain showing.
  item(
    "planks",
    [
      "................",
      "................",
      "................",
      "..OOOOOOOOOOOOO.",
      "..OeesssssssssO.",
      "..OeerrrrrrrrrO.",
      ".OOOOOOOOOOOOOO.",
      ".OeesssssssssO..",
      ".OeerrrrrrrrrO..",
      ".OOOOOOOOOOOOOO.",
      "..OeesssssssssO.",
      "..OeerrrrrrrrrO.",
      "..OOOOOOOOOOOOO.",
      "................",
      "................",
      "................",
    ],
    {
      // board: top / front edge, then the end grain
      s: PALETTE.log.skin,
      r: PALETTE.log.ring,
      e: PALETTE.log.barkLight,
    },
    { colour: PALETTE.flat.item.planks }
  ),
  // A rock for a head, lashed to a log handle with twine.
  item(
    "mallet",
    [
      "................",
      "................",
      "..OOOOOOOOOOO...",
      ".OlllTlllTmmmO..",
      ".OllmmTmTmmmsO..",
      ".OlmmmmTmmmssO..",
      ".OmmmmtmtmsssO..",
      ".OsssTsssTsddO..",
      "..OOOOOhbOOOO...",
      "......OhbO......",
      "......OTtO......",
      "......OTtO......",
      "......OhbO......",
      "......OOOO......",
      "................",
      "................",
    ],
    {
      // head: light / mid / shade / deep
      l: PALETTE.stone[3],
      m: PALETTE.stone[2],
      s: PALETTE.stone[1],
      d: PALETTE.stone[0],
      // twine, crossed over the head and wound round the grip: lit / shaded
      T: PALETTE.twine[2],
      t: PALETTE.twine[1],
      // handle: lit / shaded
      h: PALETTE.log.barkLight,
      b: PALETTE.log.barkDark,
    },
    { colour: PALETTE.flat.item.mallet }
  ),
  // A sheet of bark curled into a scroll: grooves along it, and the open end on
  // the left showing the pale wood.
  item(
    "bark",
    [
      "................",
      "................",
      "................",
      "....OOOOOOOOO...",
      "...OhhhhhhhhhO..",
      "..OkkkhhbhhhbhO.",
      "..OkssBBbBBBbBO.",
      "..OkssBBbBBBbBO.",
      "..OkkkbbbbbbbbO.",
      "...ObbbbbbbbbO..",
      "....ObbbbbbbO...",
      ".....OOOOOOO....",
      "................",
      "................",
      "................",
      "................",
    ],
    {
      // the bark: lit / body / shade, and the grain showing at the open end
      h: PALETTE.log.barkLight,
      B: PALETTE.log.bark,
      b: PALETTE.log.barkDark,
      k: PALETTE.log.ring,
      s: PALETTE.log.skin,
    },
    { colour: PALETTE.flat.item.bark }
  ),
  // A faceted nugget of resin, lit from the top left.
  item(
    "resin",
    [
      "................",
      "................",
      "......OOOO......",
      ".....OhhhaO.....",
      "....OhhhaaaO....",
      "...OhhhaaaaaO...",
      "..OhhhaaaaabO...",
      "..OhhaaababbbO..",
      "...OaaaaabbbbO..",
      "...OaaaabbbbO...",
      "....OaabbbbO....",
      ".....ObbbbO.....",
      "......OOOO......",
      "................",
      "................",
      "................",
    ],
    {
      // light / body / shade
      h: PALETTE.resin[3],
      a: PALETTE.resin[2],
      b: PALETTE.resin[1],
    }
  ),
  // A broken-off chunk of ice, faceted and lit from the top left, like the
  // crystals it comes from.
  item(
    "ice",
    [
      "................",
      "................",
      ".....OOOOO......",
      "....OhhlllO.....",
      "...OhhlllllmO...",
      "..OhhlllllmmmO..",
      "..OhlllllmmmmO..",
      "..OlllhlmmmmdO..",
      "..OlllhmmmmddO..",
      "..OlllmmmddddO..",
      "...OllmmmmDddO..",
      "...OlmmmmdddO...",
      "....OmmmdddO....",
      ".....OOOOOO.....",
      "................",
      "................",
    ],
    {
      // facets: lightest to darkest, and a crack
      h: PALETTE.crystal[4],
      l: PALETTE.crystal[3],
      m: PALETTE.crystal[2],
      d: PALETTE.crystal[1],
      D: PALETTE.crystal[0],
    }
  ),
];
