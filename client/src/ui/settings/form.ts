import {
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
const RANGES = {
  zoom: tuple(1, 7),
  moveSpeed: tuple(1, 30),
  beltSpeed: tuple(0.5, 10),
  gatherSeconds: tuple(0.5, 60),
  dismantleSeconds: tuple(0.5, 120),
  sproutSeconds: tuple(5, 600),
  workRadius: tuple(0.5, 5),
  placeRadius: tuple(1, 20),
  farmReach: tuple(1, 6),
  capacity: tuple(1, 1000),
  maxTasks: tuple(1, 255),
  biomeSize: tuple(50, 600),
  water: tuple(-1, 0),
  stoneRarity: tuple(0.4, 0.9),
  oreRarity: tuple(0.3, 0.95),
  startingCount: tuple(0, 999),
};

const numTupleParser = (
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

const controlFields = (): Record<
  ControlName,
  InitParser<Required<Parser<KeyBinding>>>
> => {
  const { controls, localisation } = getClientConfig();
  return typedFromEntries(
    controlNames.map(name =>
      tuple(name, keyBindingParser(localisation.controls[name], controls[name]))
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
  "speeds-heading": headingContent({ text: "Speeds", level: 3 }),
  "player-speed": numTupleParser(
    "Player speed",
    world.player.speed,
    RANGES.moveSpeed,
    0.5
  ),
  "robot-speed": numTupleParser(
    "Robot speed",
    world.robot.speed,
    RANGES.moveSpeed,
    0.5
  ),
  "belt-speed": numTupleParser(
    "Belt speed",
    world.conveyor.speed,
    RANGES.beltSpeed,
    0.5
  ),
  "times-heading": headingContent({ text: "Work and growth", level: 3 }),
  "gather-seconds": numTupleParser(
    "Seconds to gather",
    world.tasks.duration,
    RANGES.gatherSeconds,
    0.5
  ),
  "dismantle-seconds": numTupleParser(
    "Seconds to dismantle",
    world.tasks.dismantleDuration,
    RANGES.dismantleSeconds,
    0.5
  ),
  "sprout-seconds": numTupleParser(
    "Seconds between sprouting",
    world.sprouting.interval,
    RANGES.sproutSeconds,
    5
  ),
  "reach-heading": headingContent({ text: "Reach and capacity", level: 3 }),
  "work-radius": numTupleParser(
    "Work reach",
    world.tasks.radius,
    RANGES.workRadius,
    0.5
  ),
  "place-radius": numTupleParser(
    "Placing reach",
    world.placing.radius,
    RANGES.placeRadius
  ),
  "farm-reach": numTupleParser(
    "Farm field reach",
    world.farming.reach,
    RANGES.farmReach
  ),
  capacity: numTupleParser(
    "Building storage",
    world.items.buildingCapacity,
    RANGES.capacity
  ),
  "max-tasks": numTupleParser(
    "Task queue length",
    world.tasks.maxTasks,
    RANGES.maxTasks
  ),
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
  starting: listParser({
    label: "Starting inventory",
    initialCollapsed: true,
    default: itemTypes.map(type => ({
      type,
      count: world.player.startingInventory[type] ?? 0,
    })),
    field: itemCountParser(RANGES.startingCount[1]),
  }),
});

// no-named-type: seriform and this repo name no type for what these parsers hold
export type ViewSettings = FieldsValue<ReturnType<typeof createViewParsers>>;
export type WorldSettings = FieldsValue<typeof worldParsers>;

// What a typed number comes to, kept within its range.
const within = (value: number, [min, max]: readonly [number, number]) =>
  clamp(value, min, max);
const whole = (value: number, range: readonly [number, number]) =>
  Math.round(within(value, range));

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
    whole(zoom, RANGES.zoom)
  );
  const minZoom = Math.min(...zooms);
  const maxZoom = Math.max(...zooms);

  return {
    ...getClientConfig(),
    controls: settings.controls,
    character: characterFrom(settings.character),
    camera: {
      initialZoom: clamp(
        whole(settings["initial-zoom"], RANGES.zoom),
        minZoom,
        maxZoom
      ),
      minZoom,
      maxZoom,
    },
  };
};

// The config of a new world with `seed`.
export const worldConfigFrom = (
  settings: WorldSettings,
  seed: string
): WorldConfig => {
  const enabled = world.generation.biomes.enabled.filter(
    name => settings.biomes[name]
  );
  const presenceStart = within(settings["stone-rarity"], RANGES.stoneRarity);

  return {
    ...world,
    player: {
      speed: within(settings["player-speed"], RANGES.moveSpeed),
      startingInventory: typedFromEntries(
        settings.starting
          .map(({ type, count }) =>
            tuple(type, whole(count, RANGES.startingCount))
          )
          .filter(([, count]) => count > 0)
      ),
    },
    robot: { speed: within(settings["robot-speed"], RANGES.moveSpeed) },
    conveyor: {
      ...world.conveyor,
      speed: within(settings["belt-speed"], RANGES.beltSpeed),
    },
    items: {
      ...world.items,
      buildingCapacity: whole(settings.capacity, RANGES.capacity),
    },
    tasks: {
      duration: within(settings["gather-seconds"], RANGES.gatherSeconds),
      dismantleDuration: within(
        settings["dismantle-seconds"],
        RANGES.dismantleSeconds
      ),
      radius: within(settings["work-radius"], RANGES.workRadius),
      maxTasks: whole(settings["max-tasks"], RANGES.maxTasks),
    },
    sprouting: {
      ...world.sprouting,
      interval: within(settings["sprout-seconds"], RANGES.sproutSeconds),
    },
    farming: { reach: whole(settings["farm-reach"], RANGES.farmReach) },
    placing: {
      ...world.placing,
      radius: within(settings["place-radius"], RANGES.placeRadius),
    },
    generation: {
      ...world.generation,
      seed,
      lake: {
        ...world.generation.lake,
        level: within(settings.water, RANGES.water),
      },
      biomes: {
        ...world.generation.biomes,
        cellSize: within(settings["biome-size"], RANGES.biomeSize),
        // A world has to be made of something.
        enabled: enabled.length > 0 ? enabled : world.generation.biomes.enabled,
      },
      stone: {
        ...stone,
        presenceStart,
        presenceFull: presenceStart + stone.presenceFull - stone.presenceStart,
        oreHeight: within(settings["ore-rarity"], RANGES.oreRarity),
      },
    },
  };
};
