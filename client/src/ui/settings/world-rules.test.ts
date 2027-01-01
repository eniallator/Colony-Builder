import {
  applyWorldConfigUpdate,
  defaultWorldConfig,
  type Drop,
  type WorldConfig,
} from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import { SeriForm } from "seriform";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { rulesFrom } from "./form.ts";
import {
  WORLD_RANGES,
  worldRuleParsers,
  worldRulesFrom,
  type WorldRuleSettings,
} from "./world-rules.ts";

// The rows of items ask for their icons.
vi.mock("../../render/atlas.ts", () => ({
  getAtlas: vi.fn(),
  requestAtlas: vi.fn(() => Promise.resolve()),
}));

// What the rules shared with a new world come to is not under test here.
vi.mock(import("./form.ts"), async importOriginal => ({
  ...(await importOriginal()),
  rulesFrom: vi.fn(),
}));

// As it is once it has been carried.
const config = applyWorldConfigUpdate(defaultWorldConfig, defaultWorldConfig);

const untouched = (): WorldRuleSettings =>
  new SeriForm(worldRuleParsers(config), document.createElement("div"), {
    query: "",
  }).getAllValues();

// The first of `values` whose name is one wanted.
const nameIn = (
  values: object,
  isWanted: (name: string) => boolean = () => true
): string =>
  Object.keys(values).find(isWanted) ?? raise(new Error("There is none"));

beforeEach(() => {
  vi.mocked(rulesFrom)
    .mockReset()
    .mockImplementation((_, base) => base);
});

describe("worldRuleParsers", () => {
  it("has fields which hold the config as it is", () => {
    const settings = untouched();

    expect(worldRulesFrom(settings, config)).toEqual(config);
    expect(rulesFrom).toHaveBeenCalledExactlyOnceWith(settings, config);
  });
});

describe("worldRulesFrom", () => {
  // The config with one setting, or one of a group of them, changed.
  const changed = (changes: Partial<WorldRuleSettings>): WorldConfig =>
    worldRulesFrom({ ...untouched(), ...changes }, config);

  it("takes up each rule of the world", () => {
    const applied = changed({
      "save-seconds": 100,
      "save-picture": !config.save.thumbnailOnSave,
      "spawn-x": 3,
      "spawn-y": 4,
      "belt-snap": 0.2,
      "port-runs": 7,
      "pickup-radius": 2,
      "drop-scatter": 1,
    });

    expect(applied.save).toEqual({
      interval: 100,
      thumbnailOnSave: !config.save.thumbnailOnSave,
    });
    expect(applied.world.spawnPos).toEqual([3, 4]);
    expect(applied.conveyor).toMatchObject({
      centerSnapDistance: 0.2,
      portRuns: 7,
    });
    expect(applied.items).toEqual({
      pickupSqrRadius: 2,
      dropJitterRadius: 1,
    });
  });

  it.each([
    [
      "processor-seconds",
      ({ processing }: WorldConfig, name: string) =>
        Object.entries(processing.processors).find(([key]) => key === name)?.[1]
          .duration,
    ],
    [
      "construction-seconds",
      ({ processing }: WorldConfig, name: string) =>
        Object.entries(processing.construction).find(
          ([key]) => key === name
        )?.[1].duration,
    ],
    [
      "growth-seconds",
      ({ structures }: WorldConfig, name: string) =>
        Object.entries(structures.growth).find(([key]) => key === name)?.[1]
          .duration,
    ],
    [
      "sprout-chances",
      ({ sprouting }: WorldConfig, name: string) =>
        Object.entries(sprouting.lakeside).find(([key]) => key === name)?.[1]
          .sproutChance,
    ],
    [
      "place-costs",
      ({ placing }: WorldConfig, name: string) =>
        Object.entries(placing.placeables).find(([key]) => key === name)?.[1]
          .cost,
    ],
  ] as const)("takes up a number of the %s", (group, read) => {
    const values = untouched()[group];
    const name = nameIn(values);

    const applied = changed({ [group]: { ...values, [name]: 1 } });

    expect(read(applied, name)).toBe(1);
  });

  // The drop whose numbers are held under names beginning `source`.
  const dropAt = ({ drops }: WorldConfig, source: string): Drop => {
    const [category, from, index] = source.split(":");
    const sources = Object.entries(drops).find(([key]) => key === category);
    const list = Object.entries<Drop[]>(sources?.[1] ?? {}).find(
      ([key]) => key === from
    );
    return list?.[1][Number(index)] ?? raise(new Error(`No drop at ${source}`));
  };

  it.each([
    ["constant", ["value"]],
    ["range", ["min", "max", "exponent"]],
  ])("takes up the numbers of a %s drop", (kind, fields) => {
    const values = untouched().drops;
    const [first] = fields;
    const source = nameIn(values, name => name.endsWith(`:${first}`)).slice(
      0,
      -`:${first}`.length
    );
    const typed = Object.fromEntries(
      fields.map(field => [`${source}:${field}`, 2])
    );

    const applied = changed({ drops: { ...values, ...typed } });

    expect(dropAt(applied, source).count).toEqual({
      type: kind,
      ...Object.fromEntries(fields.map(field => [field, 2])),
    });
  });

  it("keeps each number within its range", () => {
    const [least] = WORLD_RANGES.saveSeconds;
    const [, most] = WORLD_RANGES.portRuns;

    const applied = changed({ "save-seconds": -1, "port-runs": 1e5 });

    expect(applied.save.interval).toBe(least);
    expect(applied.conveyor.portRuns).toBe(most);
  });
});
