import type { ReadonlyNonEmptyArray } from "niall-utils/core";
import { mapObject } from "niall-utils/data";

import {
  encExact,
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
  log: encUndefined,
  cactus: encUndefined,
  mushroom: encUndefined,
  fibre: encUndefined,
  rock: encUndefined,
  twine: encUndefined,
  split_logs: encUndefined,
  mallet: encUndefined,
  planks: encUndefined,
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

const encItemOf = <const T extends ItemType>(tpe: T) =>
  encObjectOf({
    type: encExact(tpe),
    count: encCount,
    data: itemRegistry[tpe],
  });

type ItemOf<T extends ItemType> = T extends ItemType
  ? // no-named-type: nothing exported names the item of one type, which is what encItemOf gives.
    EncodableType<ReturnType<typeof encItemOf<T>>>
  : never;

export const encItem = encUnionOf<ItemOf<ItemType>[]>(
  ...itemTypes.map(encItemOf)
);
export type Item = EncodableType<typeof encItem>;

export type Inventory = {
  [T in ItemType]?: Omit<Extract<Item, { type: T }>, "type"> | undefined;
};
export const encInventory = encObjectOf(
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
);
