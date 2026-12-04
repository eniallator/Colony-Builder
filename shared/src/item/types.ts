import { mapObject } from "niall-utils";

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

const encNoData = encOptional(encUndefined);

export const itemRegistry = {
  robot: encNoData,
  iron_ore: encNoData,
  copper_ore: encNoData,
  log: encNoData,
  cactus: encNoData,
  mushroom: encNoData,
  fibre: encNoData,
  rock: encNoData,
  twine: encNoData,
  split_logs: encNoData,
  mallet: encNoData,
  planks: encNoData,
} as const satisfies Record<string, BinaryEncodable>;

type ItemRegistry = typeof itemRegistry;
export type ItemData<Id extends keyof ItemRegistry> = EncodableType<
  ItemRegistry[Id]
>;

type RegistryItemId = keyof typeof itemRegistry;

export const itemIds = Object.keys(itemRegistry) as unknown as readonly [
  RegistryItemId,
  RegistryItemId,
  ...RegistryItemId[],
];

export const encItemId = encOneOf(itemIds);
export type ItemId = EncodableType<typeof encItemId>;

const encCount = encNumber("u32");

const encItemOf = <const Id extends ItemId>(id: Id) =>
  encObjectOf({ id: encExact(id), count: encCount, data: itemRegistry[id] });

type ItemOf<Id extends ItemId> = Id extends ItemId
  ? // no-named-type: nothing exported names the item of one id, which is what encItemOf gives.
    EncodableType<ReturnType<typeof encItemOf<Id>>>
  : never;

export const encItem = encUnionOf<ItemOf<ItemId>[]>(...itemIds.map(encItemOf));
export type Item = EncodableType<typeof encItem>;

export type Inventory = {
  [Id in ItemId]?: Omit<Extract<Item, { id: Id }>, "id"> | undefined;
};
export const encInventory = encObjectOf(
  mapObject<
    ItemRegistry,
    {
      [Id in ItemId]: OptionalEncodable<Omit<Extract<Item, { id: Id }>, "id">>;
    }
  >(itemRegistry, ([key, encData]) => [
    key,
    encOptional(encObjectOf({ count: encCount, data: encData })),
  ])
);
