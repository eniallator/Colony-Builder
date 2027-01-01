import { tuple } from "niall-utils/core";
import { typedFromEntries } from "niall-utils/data";

import {
  encArrayOf,
  encBoolean,
  encCount,
  encMapOf,
  encObjectOf,
  encOneOf,
  encOptional,
  type EncodableType,
  type OptionalEncodable,
} from "../encoding/index.ts";

export const itemTypes = tuple(
  "robot",
  "iron_ore",
  "copper_ore",
  "iron_ingot",
  "copper_ingot",
  "copper_sheet",
  "copper_pipe",
  "log",
  "cactus",
  "mushroom",
  "fibre",
  "bark",
  "resin",
  "ice",
  "obsidian",
  "sulfur",
  "bone",
  "rock",
  "twine",
  "split_logs",
  "mallet",
  "planks",
  "fabric",
  "conveyor",
  "input_port",
  "output_port",
  "pump"
);

export const encItemType = encOneOf(itemTypes);
export type ItemType = EncodableType<typeof encItemType>;

export const encItem = encObjectOf({ type: encItemType, count: encCount });
export type Item = EncodableType<typeof encItem>;

// How much of one type is held.
const encHeld = encObjectOf({ count: encCount });
type Held = EncodableType<typeof encHeld>;

// Limits of an inventory's own, which take the place of any its owner has.
const encLimits = encObjectOf({
  // The most of each type. One not named has no limit.
  maxPerItem: encMapOf(encItemType, encCount),
  // Whether each of the types it takes is listed even while none is held.
  showEmpty: encOptional(encBoolean),
});

export const encInventory = encObjectOf({
  items: encObjectOf(
    typedFromEntries<Record<ItemType, OptionalEncodable<Held>>>(
      itemTypes.map(type => tuple(type, encOptional(encHeld)))
    )
  ),
  // The only types it can be given, if not any.
  types: encOptional(encArrayOf(encItemType)),
  limits: encOptional(encLimits),
  // Whether items can't be moved into it or out of it by anyone's say.
  readonly: encOptional(encBoolean),
});
// What is held, and the limits on it, which never change.
export type Inventory = {
  items: { [T in ItemType]?: Held | undefined };
} & Readonly<Omit<EncodableType<typeof encInventory>, "items">>;
