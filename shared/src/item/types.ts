import type { ReadonlyNonEmptyArray } from "niall-utils/core";
import { mapObject } from "niall-utils/data";

import {
  encArrayOf,
  encBoolean,
  encExact,
  encMapOf,
  encNumber,
  encObjectOf,
  encOneOf,
  encOptional,
  encUndefined,
  encUnionOf,
  type BinaryEncodable,
  type EncodableType,
  type OptionalEncodable,
} from "../encoding/index.ts";

export const itemRegistry = {
  robot: encUndefined,
  iron_ore: encUndefined,
  copper_ore: encUndefined,
  iron_ingot: encUndefined,
  copper_ingot: encUndefined,
  log: encUndefined,
  cactus: encUndefined,
  mushroom: encUndefined,
  fibre: encUndefined,
  bark: encUndefined,
  resin: encUndefined,
  ice: encUndefined,
  obsidian: encUndefined,
  sulfur: encUndefined,
  bone: encUndefined,
  rock: encUndefined,
  twine: encUndefined,
  split_logs: encUndefined,
  mallet: encUndefined,
  planks: encUndefined,
  fabric: encUndefined,
  conveyor: encUndefined,
  input_port: encUndefined,
  output_port: encUndefined,
} as const satisfies Record<string, BinaryEncodable>;

type ItemRegistry = typeof itemRegistry;
export type ItemData<T extends keyof ItemRegistry> = EncodableType<
  ItemRegistry[T]
>;

type RegistryItemType = keyof typeof itemRegistry;

export const itemTypes = Object.keys(
  itemRegistry
) as unknown as ReadonlyNonEmptyArray<RegistryItemType>;

export const encItemType = encOneOf(itemTypes);
export type ItemType = EncodableType<typeof encItemType>;

const encCount = encNumber("u32");

const encItemOf = <const T extends ItemType>(type: T) =>
  encObjectOf({
    type: encExact(type),
    count: encCount,
    data: itemRegistry[type],
  });

type ItemOf<T extends ItemType> = T extends ItemType
  ? // no-named-type: nothing exported names the item of one type, which is what encItemOf gives.
    EncodableType<ReturnType<typeof encItemOf<T>>>
  : never;

export const encItem = encUnionOf<ItemOf<ItemType>[]>(
  ...itemTypes.map(encItemOf)
);
export type Item = EncodableType<typeof encItem>;

// How much can be held: either so much of each type, or so much altogether.
const encLimits = encUnionOf(
  encObjectOf({
    type: encExact("perItem"),
    // The most of each type. One not named has no limit.
    maxPerItem: encMapOf(encItemType, encCount),
    // Whether each of the types it takes is listed even while none is held.
    showEmpty: encOptional(encBoolean),
  }),
  encObjectOf({
    type: encExact("total"),
    // The most items, of all types together.
    total: encCount,
  })
);

export const encInventory = encObjectOf({
  items: encObjectOf(
    mapObject<
      ItemRegistry,
      {
        [T in ItemType]: OptionalEncodable<
          Omit<Extract<Item, { type: T }>, "type">
        >;
      }
    >(itemRegistry, ([key, encData]) => [
      key,
      encOptional(encObjectOf({ count: encCount, data: encData })),
    ])
  ),
  // The only types it can be given, if not any.
  types: encOptional(encArrayOf(encItemType)),
  limits: encOptional(encLimits),
  // Whether items can't be moved into it or out of it by anyone's say.
  readonly: encOptional(encBoolean),
});
// What is held, and the limits on it, which never change.
export type Inventory = {
  items: {
    [T in ItemType]?: Omit<Extract<Item, { type: T }>, "type"> | undefined;
  };
} & Readonly<Omit<EncodableType<typeof encInventory>, "items">>;
