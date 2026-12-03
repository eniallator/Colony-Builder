import { isOneOf } from "deep-guards";
import { tuple, type UnionToTuple } from "niall-utils/core";

import {
  encMapOf,
  encNumber,
  encObjectOf,
  encOneOf,
  encOptional,
  encVec2,
  type EncodableType,
} from "../../encoding/index.ts";
import { encFacing } from "../../facing.ts";
import { encInventory } from "../../item/types.ts";
import { encProcess } from "../../process/index.ts";
import { encTaskList } from "../../task/types.ts";
import { encEntityId } from "./id.ts";

export * from "./id.ts";

export const allEntityTypes = tuple("player", "robot", "item", "pile");
export const encEntityType = encOneOf(allEntityTypes);
export type EntityType = EncodableType<typeof encEntityType>;

export const encComponents = encObjectOf({
  // What kind of entity this is (e.g. "player"); used to pick behaviour and rendering.
  type: encEntityType,
  // World-space location of the entity.
  position: encVec2,
  // Which way an entity is looking; the server turns it the way it last moved.
  facing: encOptional(encFacing),
  // Point the entity is walking towards; selfMovementSystem removes it on arrival.
  destination: encOptional(encVec2),
  // Self-propelled movement speed towards the destination, scaled by the time step each tick.
  speed: encOptional(encNumber("f32")),
  // Marks an item entity that a nearby player can pick up into their inventory.
  canPickup: encOptional(encOneOf([true])),
  // Who dropped an item entity: they can't pick it up until they've left it.
  pickupDenied: encOptional(encEntityId),
  // Marks an entity that gets carried along by conveyor belts it stands on.
  conveyable: encOptional(encOneOf([true])),
  // Items held by the entity (a player's bag, or the contents of a pickup).
  inventory: encOptional(encInventory),
  // Tasks the entity works through in order, optionally looping; run by taskSystem.
  taskList: encOptional(encTaskList),
  // Work under way on this entity, which holds the items it uses; added to by the entities working it.
  process: encOptional(encProcess),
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
  "facing",
  "destination",
  "speed",
  "canPickup",
  "pickupDenied",
  "conveyable",
  "inventory",
  "taskList",
  "process"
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
  "process"
);
type _OptionalComponentNamesComplete = AssertTrue<
  IsCompleteTuple<typeof optionalComponentNames, OptionalComponentName>
>;
export const isOptionalComponentName = isOneOf(...optionalComponentNames);

export const encEntitySnapshot = encMapOf(encEntityId, encComponents);
export type EntitySnapshot = EncodableType<typeof encEntitySnapshot>;
