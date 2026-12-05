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
    { [Id in ItemId]: OptionalEncodable<Omit<Extract<Item, { id: Id }>, "id">> }
  >(itemRegistry, ([key, encData]) => [
    key,
    encOptional(encObjectOf({ count: encCount, data: encData })),
  ])
);
