// The fields for every rule of a world being played which can be changed.
import {
  applyWorldConfigUpdate,
  type Drop,
  type ItemType,
  type WorldConfig,
  type WorldConfigUpdate,
} from "@colony-builder/shared";
import { tuple } from "niall-utils/core";
import {
  checkboxParser,
  createParsers,
  groupParser,
  headingContent,
  type FieldsValue,
  type InitParser,
  type Parser,
} from "seriform";

import { getClientConfig } from "../../config/index.ts";
import {
  clampToRange,
  numTupleParser,
  roundToRange,
  ruleFields,
  rulesFrom,
} from "./form.ts";

type Range = readonly [number, number];

// The least and most each number may be, beyond those of a new world.
export const WORLD_RANGES = {
  saveSeconds: tuple(5, 600),
  spawn: tuple(-1e4, 1e4),
  snapDistance: tuple(0, 0.5),
  portRuns: tuple(1, 20),
  pickupRadius: tuple(0.1, 25),
  scatter: tuple(0, 2),
  workSeconds: tuple(0.5, 600),
  growSeconds: tuple(1, 3600),
  chance: tuple(0, 1),
  cost: tuple(0, 100),
  dropCount: tuple(0, 999),
  dropBias: tuple(0.1, 10),
};

// A number of a list whose entries come from the config.
type Row = [
  id: string,
  label: string,
  value: number,
  range: Range,
  step: number,
];

const numberGroup = (rows: Row[]) =>
  groupParser({
    children: Object.fromEntries(
      rows.map(([id, label, value, range, step]) =>
        tuple(id, numTupleParser(label, value, range, step))
      )
    ) as Record<string, InitParser<Required<Parser<number>>>>,
  });

// The numbers which give one drop, each by the name it is held under.
const dropRows = (id: string, label: string, { count }: Drop): Row[] => {
  const { dropCount, dropBias } = WORLD_RANGES;
  return count.type === "constant"
    ? [[`${id}:value`, label, count.value, dropCount, 1]]
    : [
        [`${id}:min`, `${label}, least`, count.min, dropCount, 1],
        [`${id}:max`, `${label}, most`, count.max, dropCount, 1],
        [`${id}:exponent`, `${label}, bias`, count.exponent, dropBias, 0.1],
      ];
};

const allDropRows = ({ drops }: WorldConfig): Row[] => {
  const { items, tiles, structures, entities } = getClientConfig().localisation;
  // What each kind of source is called.
  const names: Record<keyof WorldConfig["drops"], Record<string, string>> = {
    tiles,
    structures,
    entities,
    ports: { input: items.input_port, output: items.output_port },
  };

  return Object.entries(names).flatMap(([category, named]) =>
    Object.entries(drops[category as keyof typeof names]).flatMap(
      ([source, list]: [string, Drop[]]) =>
        list.flatMap((drop, index) =>
          dropRows(
            `${category}:${source}:${index}`,
            `${String(named[source])}: ${items[drop.type]}`,
            drop
          )
        )
    )
  );
};

// Every changeable rule, as `config` has it.
export const worldRuleParsers = (config: WorldConfig) => {
  const { items, tiles, structures, entities } = getClientConfig().localisation;
  const { processing, sprouting, placing } = config;
  const { workSeconds, growSeconds, chance, cost } = WORLD_RANGES;

  return createParsers({
    ...ruleFields(config),
    "world-heading": headingContent({ text: "World", level: 3 }),
    "save-seconds": numTupleParser(
      "Seconds between saves",
      config.save.interval,
      WORLD_RANGES.saveSeconds
    ),
    "save-picture": checkboxParser({
      label: "Update the world's thumbnail on save",
      default: config.save.thumbnailOnSave,
    }),
    "spawn-x": numTupleParser(
      "New players start at, across",
      config.world.spawnPos[0],
      WORLD_RANGES.spawn
    ),
    "spawn-y": numTupleParser(
      "New players start at, down",
      config.world.spawnPos[1],
      WORLD_RANGES.spawn
    ),
    "items-heading": headingContent({ text: "Belts and items", level: 3 }),
    "belt-snap": numTupleParser(
      "Belt centring distance",
      config.conveyor.centerSnapDistance,
      WORLD_RANGES.snapDistance,
      0.01
    ),
    "port-runs": numTupleParser(
      "Runs an input port holds",
      config.conveyor.portRuns,
      WORLD_RANGES.portRuns
    ),
    "pickup-radius": numTupleParser(
      "Pickup reach, squared",
      config.items.pickupSqrRadius,
      WORLD_RANGES.pickupRadius,
      0.1
    ),
    "drop-scatter": numTupleParser(
      "Drop scatter",
      config.items.dropJitterRadius,
      WORLD_RANGES.scatter,
      0.1
    ),
    "processing-heading": headingContent({
      text: "Seconds to make",
      level: 3,
    }),
    "processor-seconds": numberGroup(
      Object.entries(processing.processors).map(([type, { duration }]) => [
        type,
        entities[type as keyof typeof entities],
        duration,
        workSeconds,
        0.5,
      ])
    ),
    "construction-heading": headingContent({
      text: "Seconds to build",
      level: 3,
    }),
    "construction-seconds": numberGroup(
      Object.entries(processing.construction).map(([type, { duration }]) => [
        type,
        entities[type as keyof typeof entities],
        duration,
        workSeconds,
        0.5,
      ])
    ),
    "growth-heading": headingContent({ text: "Seconds to grow", level: 3 }),
    "growth-seconds": numberGroup(
      Object.entries(config.structures.growth).map(([type, { duration }]) => [
        type,
        structures[type as keyof typeof structures],
        duration,
        growSeconds,
        1,
      ])
    ),
    "sprout-heading": headingContent({
      text: "Chance of sprouting beside",
      level: 3,
    }),
    "sprout-chances": numberGroup(
      Object.entries(sprouting.lakeside).map(([tile, { sproutChance }]) => [
        tile,
        tiles[tile as keyof typeof tiles],
        sproutChance,
        chance,
        0.01,
      ])
    ),
    "cost-heading": headingContent({ text: "Items to place", level: 3 }),
    "place-costs": numberGroup(
      Object.entries(placing.placeables).map(([type, terms]) => [
        type,
        items[type as ItemType],
        terms.cost,
        cost,
        1,
      ])
    ),
    "drops-heading": headingContent({ text: "Drops", level: 3 }),
    drops: numberGroup(allDropRows(config)),
  });
};

export type WorldRuleSettings = FieldsValue<
  // no-named-type: seriform and this repo name no type for what these parsers hold
  ReturnType<typeof worldRuleParsers>
>;

// Each of a group's numbers, as the `key` of an entry of its own.
const entriesOf = <K extends string>(
  values: Record<string, number>,
  key: K,
  fit: (value: number) => number
) =>
  Object.fromEntries(
    Object.entries(values).map(([id, value]) => [id, { [key]: fit(value) }])
  ) as Record<string, Record<K, number>>;

// Each drop of `base` with the numbers the settings have for it.
const dropsFrom = (
  values: Record<string, number>,
  { drops }: WorldConfig
): WorldConfig["drops"] => {
  const { dropCount, dropBias } = WORLD_RANGES;

  return Object.fromEntries(
    Object.entries(drops).map(([category, sources]) => [
      category,
      Object.fromEntries(
        Object.entries(sources as Record<string, Drop[]>).map(
          ([source, list]) => [
            source,
            list.map(({ type, count }, index): Drop => {
              const read = (field: string, range: Range) =>
                clampToRange(
                  Number(values[`${category}:${source}:${index}:${field}`]),
                  range
                );
              const counted = (field: string) =>
                Math.round(read(field, dropCount));

              return {
                type,
                count:
                  count.type === "constant"
                    ? { type: "constant", value: counted("value") }
                    : {
                        type: "range",
                        min: counted("min"),
                        max: counted("max"),
                        exponent: read("exponent", dropBias),
                      },
              };
            }),
          ]
        )
      ),
    ])
  ) as WorldConfig["drops"];
};

// `base` with every changeable rule as the settings have it.
export const worldRulesFrom = (
  settings: WorldRuleSettings,
  base: WorldConfig
): WorldConfig => {
  const rules = rulesFrom(settings, base);
  const { workSeconds, growSeconds, chance, cost } = WORLD_RANGES;
  const seconds = (values: Record<string, number>) =>
    entriesOf(values, "duration", value => clampToRange(value, workSeconds));

  return applyWorldConfigUpdate(rules, {
    ...rules,
    save: {
      interval: clampToRange(
        settings["save-seconds"],
        WORLD_RANGES.saveSeconds
      ),
      thumbnailOnSave: settings["save-picture"],
    },
    world: {
      spawnPos: [
        clampToRange(settings["spawn-x"], WORLD_RANGES.spawn),
        clampToRange(settings["spawn-y"], WORLD_RANGES.spawn),
      ],
    },
    conveyor: {
      ...rules.conveyor,
      centerSnapDistance: clampToRange(
        settings["belt-snap"],
        WORLD_RANGES.snapDistance
      ),
      portRuns: roundToRange(settings["port-runs"], WORLD_RANGES.portRuns),
    },
    items: {
      pickupSqrRadius: clampToRange(
        settings["pickup-radius"],
        WORLD_RANGES.pickupRadius
      ),
      dropJitterRadius: clampToRange(
        settings["drop-scatter"],
        WORLD_RANGES.scatter
      ),
    },
    processing: {
      processors: seconds(settings["processor-seconds"]),
      construction: seconds(settings["construction-seconds"]),
    },
    structures: {
      growth: entriesOf(settings["growth-seconds"], "duration", value =>
        clampToRange(value, growSeconds)
      ) as WorldConfigUpdate["structures"]["growth"],
    },
    sprouting: {
      ...rules.sprouting,
      lakeside: entriesOf(settings["sprout-chances"], "sproutChance", value =>
        clampToRange(value, chance)
      ),
    },
    placing: {
      ...rules.placing,
      placeables: entriesOf(settings["place-costs"], "cost", value =>
        roundToRange(value, cost)
      ),
    },
    drops: dropsFrom(settings.drops, base),
  });
};
