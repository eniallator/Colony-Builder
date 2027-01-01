// The single source of truth for every colour in the game's art.
// Edit a value here and re-run `pnpm atlas` to restyle everything at once.
//
// Conventions (see art/STYLE_GUIDE.md):
//  - Ramps run dark -> light, 3-4 steps each.
//  - Terrain is muted and mid-value; machines, entities and items are warmer
//    and more saturated so they pop against it.
//  - Nothing uses pure black or pure white; outlines are a soft near-black.

export const PALETTE = {
  outline: "#1b1a22",

  // --- Terrain ramps (dark -> light) ---
  grass: ["#35693a", "#4a8340", "#629c48", "#86b95c"],
  sand: ["#b39656", "#cdb374", "#e0cc92", "#efe1b0"],
  stone: ["#4f5560", "#6b727c", "#868d96", "#a6adb4"],
  marsh: ["#44391f", "#63532d", "#7b6a3e", "#a0905c"],
  moss: ["#08241b", "#103a2c", "#1b543d", "#317a54"],
  water: ["#2a4f8a", "#3a68a8", "#4d82bf", "#9cc8e6"],
  snow: ["#a3b6cc", "#bfcfe0", "#d8e4f0", "#f1f7fc"],
  ice: ["#4b8db6", "#6fb0d2", "#9bd0e8", "#d4f0fa"],
  basalt: ["#2b1c24", "#553b44", "#6d4f55", "#8d6c69"],
  redClay: ["#4e2028", "#83393a", "#9a4842", "#b8705c"],
  // A lava lake: plates of crust over the molten rock in the seams between.
  lava: {
    crust: ["#4a2026", "#6e2a22"],
    molten: ["#d9481a", "#f7861f", "#ffd65c"],
  },
  sulfurPool: ["#808e27", "#8f9e2c", "#c4d142", "#f4ffa0"],
  // Oil: near-black, with a faint ripple and a rainbow sheen.
  oil: { base: "#141424", ripple: "#2e3452", sheen: ["#4f8a86", "#80548c"] },
  // Broad patches that break up a terrain's base: [darker, lighter], each only
  // a hair from the base so they read as ground rather than detail.
  patch: {
    grass: ["#457c3e", "#508a42"],
    sand: ["#c6ac6e", "#d3ba7b"],
    water: ["#3662a1", "#3f6fb0"],
    stone: ["#656c76", "#727984"],
    marsh: ["#5d4e2a", "#695931"],
    moss: ["#0e3427", "#134031"],
    snow: ["#b2c4d8", "#cad9e8"],
    ice: ["#5f9fc4", "#7cb9d9"],
    basalt: ["#4b343d", "#5d424a"],
    redClay: ["#783436", "#8e3f3e"],
  },

  // --- Fog (where the world isn't known) ---
  // Neutral greys, dim and clear of every ground's hue, so it reads as beyond
  // the world. Deep to light: the fog tile uses the ends and the middle, and
  // the clouds it shows zoomed far out step through all five.
  fog: ["#2a2a2c", "#303032", "#363638", "#3d3d3f", "#444446"],

  // --- Resources ---
  ore: ["#6c7f93", "#9fb4c8", "#cbd9e5"],
  oreDark: "#46556a", // deep shade for the underside of ore chunks
  rust: "#a8654a",
  rustDark: "#6e3f2e",
  copper: ["#8e4a3c", "#c8704f", "#ec9f7c"],
  copperDark: "#5c2f2c", // deep shade for the underside of copper chunks
  verdigris: "#4fae94",
  verdigrisDark: "#2f6f62",
  log: {
    barkDark: "#5e3b20",
    bark: "#8a5a32",
    barkLight: "#a87644",
    skin: "#d9b27c",
    ring: "#b58a55",
  },
  // Resin: a honey amber, a little yellower than the robots' orange.
  resin: ["#8a5a14", "#c88a22", "#e8b43e", "#fbe39a"],
  // Ice crystals and chunks: a deep edge, then dark to pale facets.
  crystal: ["#20507a", "#3d86b8", "#6fc0e6", "#aee6f6", "#effcff"],
  // Dried fern fibre: an olive straw, clear of the logistics amber.
  twine: ["#6e6a38", "#a29a56", "#d2ca86"],
  // Woven cloth: a pale linen, and a duskier one for what lies in its shade.
  linen: ["#a89b7c", "#cfc3a1", "#e9e0c4"],
  linenDark: ["#9a8c6c", "#bfb08c", "#d9cdaa"],

  // Ramps here begin with the outline.
  obsidian: ["#140f22", "#2c2145", "#4b3a7a", "#7763b8", "#cdbcff"],
  sulfur: ["#5c5410", "#9a8a14", "#cdbd1f", "#eee23c", "#fdf9ae"],
  bone: ["#4a3a30", "#2a1a18", "#cdbf9f", "#f3ead2"],
  scrub: ["#5a4420", "#8f7030", "#d0a94e"],

  // --- Structures (grown on the terrain) ---
  // Foliage is much deeper and bluer than grass, so trees stand out on it, even
  // as the single flat colour they draw as when zoomed far out.
  leaf: ["#10332b", "#1b4d38", "#286640", "#448a4c"],
  // Dark blue-green boughs, so spruces stand out on pale snow, and the snow
  // that lies on them (a duller and a brighter tone).
  spruce: ["#0a2226", "#17454a", "#236058", "#348068"],
  snowCap: ["#bfcfe0", "#e4eef7"],
  // Bright, fresh fronds, so ferns show up against the dark moss.
  fern: ["#173f1a", "#3d8030", "#68ae42", "#a9da66"],
  // Cooler and bluer than grass, so cacti read as desert plants on sand.
  cactus: ["#2f5f45", "#437c52", "#5f9c62", "#8fc281"],
  // Rose caps on pale stalks: lighter than the marsh's ground, and clear of the
  // robot orange and the red LED.
  mushroom: {
    cap: ["#9a4a66", "#d4728a", "#f2a0a8", "#ffd0c8"],
    stalk: ["#9c8672", "#c9b497", "#ebdcc0"],
  },

  // Turned earth in a farm's beds.
  soil: "#6e4a2c",

  // --- Building floors ---
  cement: ["#77756f", "#97958d", "#aeaca3"],
  cementJoint: "#86847d",
  // Stone greys leaning a little towards red, green and brown.
  gravel: {
    red: ["#6f6166", "#8c7e82", "#a8999d"],
    green: ["#5e6c67", "#7b8a84", "#97a69f"],
    brown: ["#6d6861", "#8b857c", "#a7a197"],
  },

  // The floor of a steel building's bay, darker than any casing.
  bay: "#2b2a2e",
  // A steel building's casings, soft enough to sit on its floor.
  casing: ["#4a4d54", "#5d616a", "#7f848f"],
  // A futuristic building: black deck, dark hull, pale and gunmetal arms, and
  // the light of its energy.
  future: {
    deck: ["#0c0e15", "#151824", "#242a3b"],
    hull: ["#20242f", "#303646", "#4a5266"],
    alloy: ["#8791a3", "#b4bfce", "#e2ebf5"],
    gunmetal: ["#4d566a", "#727d93", "#a9b4c8"],
    neon: ["#1d5f9e", "#3fc4f5", "#c9f6ff"],
  },

  // --- Machines ---
  // Dark steel, much darker than stone so belts show up when zoomed out, with
  // amber arrows.
  belt: {
    rail: "#202228",
    railHi: "#666b78",
    base: "#363a44",
    arrow: "#d9b45c",
    arrowHi: "#eed38a",
  },
  // Conveyor belts: dark timber edges with a lit top round a canvas bed, and
  // amber arrows, which stay the colour of logistics.
  conveyor: {
    rail: "#5e3b20",
    railHi: "#b58a55",
    base: "#8a8068",
    baseLo: "#6e6652",
    baseHi: "#a39a80",
    arrow: "#d9b45c",
    arrowHi: "#eed38a",
  },
  robot: {
    dark: "#8a4e22",
    base: "#d98a3a",
    light: "#f0b866",
    visor: "#24303d",
    code: "#a9da66", // program text on the back panel; never the eyes' glow
    glow: "#7fe3ff",
    glowHot: "#e8fcff", // the brightest flash of its energy
    led: "#e0505a",
  },

  // --- Characters ---
  // What a player chooses the colour of is drawn in these greys: the mid one
  // becomes the colour itself.
  tint: { light: "#9c9c9c", mid: "#808080", dark: "#5a5a5a" },
  // Never seen: a pixel of it clears whatever is drawn under it.
  cut: "#ff00ff",
  // The colours a player starts in, where they haven't chosen their own.
  look: {
    skin: "#f0c8a0",
    eyes: "#24406a",
    hair: "#5a3a22",
    face: "#5a3a22",
    top: "#2f8f86",
    legs: "#5a5f8a",
  },
  // The parts of a player which keep their colour.
  player: {
    boot: "#5a3a22",
    leather: { light: "#bb8f6a", mid: "#a87040", dark: "#764e2d" },
    sleeve: { light: "#ede7d7", mid: "#e8e0cc", dark: "#a29d8f" },
    hiVis: { light: "#f5a04c", mid: "#f0801e", dark: "#a85a14" },
    reflective: "#e6e6e0",
    scarf: { light: "#c8706c", mid: "#b5433f", dark: "#7a2a2a" },
    lens: { light: "#c4ecf6", mid: "#8fd4e8", dark: "#5c96a6" },
    straw: { light: "#ecd08a", mid: "#d9b45a", dark: "#a8863c" },
    strawBand: "#8a3b2a",
    hardHat: { light: "#f6d35a", mid: "#e8b620", dark: "#a87f14" },
    lamp: "#fff6c8",
    bobble: "#f4ecd8",
    cap: { light: "#7089c0", mid: "#3f64a8", dark: "#2a4478" },
  },

  // --- UI (panels and buttons, drawn as 9-slice boxes) ---
  // Each box is fill / hi (top-left bevel) / lo (bottom-right bevel). Panels
  // are a deep indigo and buttons leafy greens, so UI is as colourful as
  // the world but stays clear of the colour roles below (orange = robots, teal =
  // player, amber = logistics).
  ui: {
    panel: { fill: "#3a2f5e", hi: "#564a86", lo: "#251e42" },
    button: { fill: "#2e7344", hi: "#4a9552", lo: "#173f27" },
    buttonHover: { fill: "#4a9552", hi: "#6fb468", lo: "#22583a" },
    buttonDisabled: { fill: "#5e5d66", hi: "#7a7984", lo: "#42414a" },
    buttonDanger: { fill: "#963438", hi: "#b84c4c", lo: "#5c2026" },
    buttonDangerHover: { fill: "#b84c4c", hi: "#d06a62", lo: "#72282e" },
    text: "#f4ecd8",
  },

  // Coal, heaped to fire a furnace.
  coal: ["#2f2d38", "#57545f"],

  // --- Accents ---
  flower: "#e8d870",

  // --- Zoomed-out colours ---
  // Set by hand where a sprite's mean colour is too close to a neighbour's, and
  // kept near that mean (see "Contrast when zoomed out" in the style guide).
  flat: {
    robot: "#7e5c3c",
    player: "#4f5148",
    conveyor: "#9c8265",
    pipe: "#98472a",
    pump: "#9c6c5c",
    pumpItem: "#9c5c5c",
    mushroom: "#7f595f",
    fern: "#609a3c",
    spruce: "#1a4a38",
    iceCrystal: "#4a7da8",
    pile: "#889090",
    bones: "#a48379",
    obsidian: "#7763b8",
    dryScrub: "#8b733b",
    sulfurCrystal: "#8d8329",
    basalt: "#513740",
    lava: "#74311f",
    oil: "#161a2b",
    carpenterWood: "#8c4a36",
    carpenterStone: "#887e75",
    carpenterSteel: "#a9a8a8",
    loomWood: "#744723",
    loomStone: "#647f7a",
    loomSteel: "#5f7e7b",
    machinistWood: "#4a3215",
    machinistStone: "#314e58",
    machinistSteel: "#8a7181",
    carpenterFuturistic: "#2c4a86",
    loomFuturistic: "#2b7c96",
    machinistFuturistic: "#2a2440",
    farmWood: "#a0703c",
    farmStone: "#6f8a5a",
    farmSteel: "#7c9a72",
    farmFuturistic: "#3c8470",
    smelteryWood: "#673927",
    smelteryStone: "#67515f",
    smelterySteel: "#654e5b",
    smelteryFuturistic: "#353e4e",
    blacksmithWood: "#5b3732",
    blacksmithStone: "#363e3d",
    blacksmithSteel: "#353e3d",
    blacksmithFuturistic: "#324e68",
    item: {
      robot: "#765d4c",
      bone: "#a49784",
      log: "#604631",
      bark: "#2b1d12",
      ironOre: "#535762",
      ironIngot: "#64738e",
      copperIngot: "#835245",
      copperSheet: "#a85f42",
      copperPipe: "#c87a58",
      cactus: "#4f6d51",
      rock: "#4e6363",
      mallet: "#69695d",
      splitLogs: "#7b6c4b",
      planks: "#5d5d42",
      twine: "#45452a",
      fabric: "#7c856f",
      conveyor: "#473a2f",
      inputPort: "#534010",
      outputPort: "#765923",
    },
  },
} as const;
