import {
  buildingTypes,
  defaultWorldConfig,
  encPlayerName,
  faceStyles,
  hairStyles,
  hatStyles,
  itemTypes,
  legStyles,
  MAX_NAME_LENGTH,
  topStyles,
  type Biome,
  type Character,
  type ColouredPart,
  type WorldConfig,
} from "@colony-builder/shared";
import { isOneOf } from "deep-guards";
import { tuple } from "niall-utils/core";
import { typedFromEntries } from "niall-utils/data";
import { clamp } from "niall-utils/math";
import {
  checkboxParser,
  colorParser,
  createParsers,
  groupParser,
  headingContent,
  listParser,
  numberParser,
  selectParser,
  textParser,
  type FieldsValue,
  type InitParser,
  type Parser,
} from "seriform";

import {
  controlNames,
  editableControlNames,
  fixedControlNames,
  fixedControls,
  getClientConfig,
  type ClientConfig,
  type ControlName,
  type KeyBinding,
} from "../../config/index.ts";
import { itemCountParser } from "./item-count.ts";
import { keyBindingParser } from "./key-binding.ts";

const world = defaultWorldConfig;
const { stone } = world.generation;

// The least and most each number may be.
export const RANGES = {
  zoom: tuple(1, 7),
  moveSpeed: tuple(1, 30),
  beltSpeed: tuple(0.5, 10),
  gatherSeconds: tuple(0.5, 60),
  dismantleSeconds: tuple(0.5, 120),
  sproutSeconds: tuple(5, 600),
  workRadius: tuple(0.5, 5),
  placeRadius: tuple(1, 20),
  farmReach: tuple(1, 6),
  capacity: tuple(1, 1e3),
  maxTasks: tuple(1, 255),
  biomeSize: tuple(50, 600),
  water: tuple(-1, 0),
  stoneRarity: tuple(0.4, 0.9),
  oreRarity: tuple(0.3, 0.95),
  startingCount: tuple(0, 999),
};

export const numTupleParser = (
  label: string,
  initial: number,
  [min, max]: readonly [number, number],
  step: number = 1
) => numberParser({ label, default: initial, attrs: { min, max, step } });

const biome = (label: string) => checkboxParser({ label, default: true });

const biomeFields: Record<Biome, InitParser<Required<Parser<boolean>>>> = {
  plains: biome("Plains"),
  desert: biome("Desert"),
  swamp: biome("Swamp"),
  jungle: biome("Jungle"),
  tundra: biome("Tundra"),
  ember_basin: biome("Ember basin"),
  red_mesa: biome("Red mesa"),
};

const isFixedControl = isOneOf(...fixedControlNames);

const controlFields = (): Record<
  ControlName,
  InitParser<Required<Parser<KeyBinding>>>
> => {
  const { controls, localisation } = getClientConfig();
  const bindings = { ...controls, ...fixedControls };
  return typedFromEntries(
    controlNames.map(name =>
      tuple(
        name,
        keyBindingParser(
          localisation.controls[name],
          bindings[name],
          isFixedControl(name)
        )
      )
    )
  );
};

// Each colour is held without its `#`.
const colourParser = (part: ColouredPart) => {
  const { character, localisation } = getClientConfig();
  return colorParser({
    label: localisation.colouredParts[part],
    default: character.appearance.colours[part].slice(1),
  });
};

// A style is followed by its colour.
const characterFields = () => {
  const { name, appearance } = getClientConfig().character;

  return {
    name: textParser({
      label: "Name",
      default: name,
      attrs: { maxlength: MAX_NAME_LENGTH, autocomplete: "off" },
    }),
    skin: colourParser("skin"),
    eyes: colourParser("eyes"),
    hair: selectParser({
      label: "Hair",
      options: hairStyles,
      default: appearance.hair,
    }),
    "hair-colour": colourParser("hair"),
    face: selectParser({
      label: "Face",
      options: faceStyles,
      default: appearance.face,
    }),
    hat: selectParser({
      label: "Hat",
      options: hatStyles,
      default: appearance.hat,
    }),
    top: selectParser({
      label: "Top",
      options: topStyles,
      default: appearance.top,
    }),
    "top-colour": colourParser("top"),
    legs: selectParser({
      label: "Legs",
      options: legStyles,
      default: appearance.legs,
    }),
    "legs-colour": colourParser("legs"),
  };
};

// The player's own view, controls and character, as the active config has them.
export const createViewParsers = () => {
  const { camera } = getClientConfig();

  return createParsers({
    character: groupParser({ children: characterFields() }),
    "initial-zoom": numTupleParser(
      "Starting zoom",
      camera.initialZoom,
      RANGES.zoom
    ),
    "min-zoom": numTupleParser("Furthest zoom", camera.minZoom, RANGES.zoom),
    "max-zoom": numTupleParser("Closest zoom", camera.maxZoom, RANGES.zoom),
    "controls-heading": headingContent({ text: "Controls", level: 3 }),
    controls: groupParser({ children: controlFields() }),
  });
};

// The rules which can be set both for a new world and one being played.
export const ruleFields = (config: WorldConfig) => ({
  "speeds-heading": headingContent({ text: "Speeds", level: 3 }),
  "player-speed": numTupleParser(
    "Player speed",
    config.entities.speeds.player,
    RANGES.moveSpeed,
    0.5
  ),
  "robot-speed": numTupleParser(
    "Robot speed",
    config.entities.speeds.robot,
    RANGES.moveSpeed,
    0.5
  ),
  "belt-speed": numTupleParser(
    "Belt speed",
    config.conveyor.speed,
    RANGES.beltSpeed,
    0.5
  ),
  "times-heading": headingContent({ text: "Work and growth", level: 3 }),
  "gather-seconds": numTupleParser(
    "Seconds to gather",
    config.tasks.duration,
    RANGES.gatherSeconds,
    0.5
  ),
  "dismantle-seconds": numTupleParser(
    "Seconds to dismantle",
    config.tasks.dismantleDuration,
    RANGES.dismantleSeconds,
    0.5
  ),
  "sprout-seconds": numTupleParser(
    "Seconds between sprouting",
    config.sprouting.interval,
    RANGES.sproutSeconds,
    5
  ),
  "reach-heading": headingContent({ text: "Reach and capacity", level: 3 }),
  "work-radius": numTupleParser(
    "Work reach",
    config.tasks.radius,
    RANGES.workRadius,
    0.5
  ),
  "place-radius": numTupleParser(
    "Placing reach",
    config.placing.radius,
    RANGES.placeRadius
  ),
  "farm-reach": numTupleParser(
    "Farm field reach",
    config.farming.reach,
    RANGES.farmReach
  ),
  capacity: numTupleParser(
    "Building storage",
    // The one setting is what every building holds.
    Math.max(...Object.values(config.entities.capacities)),
    RANGES.capacity
  ),
  "max-tasks": numTupleParser(
    "Task queue length",
    config.tasks.maxTasks,
    RANGES.maxTasks
  ),
  starting: listParser({
    label: "Starting inventory",
    initialCollapsed: true,
    default: itemTypes.map(type => ({
      type,
      count: config.player.startingInventory[type] ?? 0,
    })),
    field: itemCountParser(RANGES.startingCount[1]),
  }),
});

// The starting inventory goes last on a new world's form.
const { starting, ...newRuleFields } = ruleFields(world);

// The rules of a new world.
export const worldParsers = createParsers({
  // Sends the form which names the world, so it can be entered from here.
  "new-seed": textParser({
    label: "Seed",
    attrs: {
      form: "create-world",
      placeholder: "Random if empty",
      maxlength: 60,
      autocomplete: "off",
    },
  }),
  ...newRuleFields,
  "generation-heading": headingContent({ text: "Generation", level: 3 }),
  "biome-size": numTupleParser(
    "Biome size",
    world.generation.biomes.cellSize,
    RANGES.biomeSize,
    10
  ),
  water: numTupleParser(
    "Water level",
    world.generation.lake.level,
    RANGES.water,
    0.05
  ),
  "stone-rarity": numTupleParser(
    "Stone rarity",
    stone.presenceStart,
    RANGES.stoneRarity,
    0.01
  ),
  "ore-rarity": numTupleParser(
    "Ore rarity",
    stone.oreHeight,
    RANGES.oreRarity,
    0.05
  ),
  "biomes-heading": headingContent({ text: "Biomes", level: 3 }),
  biomes: groupParser({ children: biomeFields }),
  starting,
});

// no-named-type: seriform and this repo name no type for what these parsers hold
export type ViewSettings = FieldsValue<ReturnType<typeof createViewParsers>>;
export type WorldSettings = FieldsValue<typeof worldParsers>;

// What the shared rules' fields hold.
export type RuleSettings = FieldsValue<
  // no-named-type: seriform and this repo name no type for what these parsers hold
  ReturnType<typeof ruleFields>
>;

// What a typed number comes to, kept within its range.
export const clampToRange = (
  value: number,
  [min, max]: readonly [number, number]
) => clamp(value, min, max);
export const roundToRange = (value: number, range: readonly [number, number]) =>
  Math.round(clampToRange(value, range));

const characterFrom = (chosen: ViewSettings["character"]): Character => {
  const { name, hair, face, hat, top, legs } = chosen;
  const spaced = name.trim().replace(/\s+/g, " ");

  return {
    // A name which can't be used gives way to the one in force.
    name: encPlayerName.guard(spaced)
      ? spaced
      : getClientConfig().character.name,
    appearance: {
      hair,
      face,
      hat,
      top,
      legs,
      colours: {
        skin: `#${chosen.skin}`,
        eyes: `#${chosen.eyes}`,
        hair: `#${chosen["hair-colour"]}`,
        top: `#${chosen["top-colour"]}`,
        legs: `#${chosen["legs-colour"]}`,
      },
    },
  };
};

export const clientConfigFrom = (settings: ViewSettings): ClientConfig => {
  const zooms = [settings["min-zoom"], settings["max-zoom"]].map(zoom =>
    roundToRange(zoom, RANGES.zoom)
  );
  const minZoom = Math.min(...zooms);
  const maxZoom = Math.max(...zooms);

  return {
    ...getClientConfig(),
    controls: typedFromEntries(
      editableControlNames.map(name => tuple(name, settings.controls[name]))
    ),
    character: characterFrom(settings.character),
    camera: {
      initialZoom: clamp(
        roundToRange(settings["initial-zoom"], RANGES.zoom),
        minZoom,
        maxZoom
      ),
      minZoom,
      maxZoom,
    },
  };
};

// `base` with the shared rules as the settings have them.
export const rulesFrom = (
  settings: RuleSettings,
  base: WorldConfig
): WorldConfig => ({
  ...base,
  player: {
    startingInventory: typedFromEntries(
      settings.starting
        .map(({ type, count }) =>
          tuple(type, roundToRange(count, RANGES.startingCount))
        )
        .filter(([, count]) => count > 0)
    ),
  },
  entities: {
    ...base.entities,
    speeds: {
      player: clampToRange(settings["player-speed"], RANGES.moveSpeed),
      robot: clampToRange(settings["robot-speed"], RANGES.moveSpeed),
    },
    capacities: typedFromEntries(
      buildingTypes.map(type =>
        tuple(type, roundToRange(settings.capacity, RANGES.capacity))
      )
    ),
  },
  conveyor: {
    ...base.conveyor,
    speed: clampToRange(settings["belt-speed"], RANGES.beltSpeed),
  },
  tasks: {
    duration: clampToRange(settings["gather-seconds"], RANGES.gatherSeconds),
    dismantleDuration: clampToRange(
      settings["dismantle-seconds"],
      RANGES.dismantleSeconds
    ),
    radius: clampToRange(settings["work-radius"], RANGES.workRadius),
    maxTasks: roundToRange(settings["max-tasks"], RANGES.maxTasks),
  },
  sprouting: {
    ...base.sprouting,
    interval: clampToRange(settings["sprout-seconds"], RANGES.sproutSeconds),
  },
  farming: { reach: roundToRange(settings["farm-reach"], RANGES.farmReach) },
  placing: {
    ...base.placing,
    radius: clampToRange(settings["place-radius"], RANGES.placeRadius),
  },
});

// The config of a new world with `seed`.
export const worldConfigFrom = (
  settings: WorldSettings,
  seed: string
): WorldConfig => {
  const enabled = world.generation.biomes.enabled.filter(
    name => settings.biomes[name]
  );
  const presenceStart = clampToRange(
    settings["stone-rarity"],
    RANGES.stoneRarity
  );

  return {
    ...rulesFrom(settings, world),
    generation: {
      ...world.generation,
      seed,
      lake: {
        ...world.generation.lake,
        level: clampToRange(settings.water, RANGES.water),
      },
      biomes: {
        ...world.generation.biomes,
        cellSize: clampToRange(settings["biome-size"], RANGES.biomeSize),
        // A world has to be made of something.
        enabled: enabled.length > 0 ? enabled : world.generation.biomes.enabled,
      },
      stone: {
        ...stone,
        presenceStart,
        presenceFull: presenceStart + stone.presenceFull - stone.presenceStart,
        oreHeight: clampToRange(settings["ore-rarity"], RANGES.oreRarity),
      },
    },
  };
};
