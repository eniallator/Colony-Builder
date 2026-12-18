import { isOneOf } from "deep-guards";
import { tuple, type UnionToTuple } from "niall-utils/core";

import {
  encMapOf,
  encNumber,
  encObjectOf,
  encOneOf,
  encOptional,
  encTupleOf,
  type EncodableType,
} from "../../encoding/index.ts";
import { encBounds } from "../../geometry/bounds/types.ts";
import { encFacing } from "../../geometry/facing.ts";
import { encInventory } from "../../item/types.ts";
import { encBuildingPorts, encProcess } from "../../process/index.ts";
import { encTaskList } from "../../task/types.ts";
import { buildingTypes } from "./buildings.ts";
import { encEntityId } from "./id.ts";

export * from "./buildings.ts";
export * from "./id.ts";

export const allEntityTypes = tuple(
  "player",
  "robot",
  "item",
  "pile",
  ...buildingTypes,
  // Something not yet built.
  "site"
);
// The types of entity which have a fixed size.
export const sizedEntityTypes = allEntityTypes.filter(type => type !== "site");
export const encEntityType = encOneOf(allEntityTypes);
export type EntityType = EncodableType<typeof encEntityType>;

export const encComponents = encObjectOf({
  // What kind of entity this is.
  type: encEntityType,
  // World-space location of the entity's centre.
  position: encTupleOf(encNumber("f64"), encNumber("f64")),
  // How much room the entity takes up.
  bounds: encBounds,
  // Which way an entity is looking.
  facing: encOptional(encFacing),
  // Point the entity is walking towards.
  destination: encOptional(encTupleOf(encNumber("f64"), encNumber("f64"))),
  // Movement speed towards the destination.
  speed: encOptional(encNumber("f32")),
  // Marks an item entity that a nearby player can pick up.
  canPickup: encOptional(encOneOf([true])),
  // Who dropped an item entity: they can't pick it up until they've left it.
  pickupDenied: encOptional(encEntityId),
  // Marks an entity that gets carried along by conveyor belts it stands on.
  conveyable: encOptional(encOneOf([true])),
  // Items held by the entity.
  inventory: encOptional(encInventory),
  // Tasks the entity works through in order, optionally looping.
  taskList: encOptional(encTaskList),
  // Work under way on this entity, which holds the items it uses.
  process: encOptional(encProcess),
  // What a site becomes once its work is done.
  result: encOptional(encObjectOf({ type: encOneOf(sizedEntityTypes) })),
  // Where a building takes items in and puts them out.
  ports: encOptional(encBuildingPorts),
});
export type Components = EncodableType<typeof encComponents>;

export type StoreComponents = {
  [K in keyof Components]-?: Exclude<Components[K], undefined>;
};

export type OptionalComponentName = {
  [C in keyof Components]-?: undefined extends Components[C] ? C : never;
}[keyof Components];

type IsCompleteTuple<
  T extends readonly PropertyKey[],
  U extends PropertyKey,
> = [U] extends [T[number]]
  ? [T[number]] extends [U]
    ? T["length"] extends UnionToTuple<U>["length"]
      ? true
      : false
    : false
  : false;

type AssertTrue<_T extends true> = never;

export type ComponentName = keyof Components;

export const componentNames = tuple(
  "type",
  "position",
  "bounds",
  "facing",
  "destination",
  "speed",
  "canPickup",
  "pickupDenied",
  "conveyable",
  "inventory",
  "taskList",
  "process",
  "result",
  "ports"
);
type _ComponentNamesComplete = AssertTrue<
  IsCompleteTuple<typeof componentNames, ComponentName>
>;

export const optionalComponentNames = tuple(
  "facing",
  "destination",
  "speed",
  "canPickup",
  "pickupDenied",
  "conveyable",
  "inventory",
  "taskList",
  "process",
  "result",
  "ports"
);
type _OptionalComponentNamesComplete = AssertTrue<
  IsCompleteTuple<typeof optionalComponentNames, OptionalComponentName>
>;
export const isOptionalComponentName = isOneOf(...optionalComponentNames);

export const encEntitySnapshot = encMapOf(encEntityId, encComponents);
export type EntitySnapshot = EncodableType<typeof encEntitySnapshot>;
