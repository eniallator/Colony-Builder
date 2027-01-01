import { isOneOf } from "deep-guards";
import { tuple } from "niall-utils/core";
import { mapObject, typedKeys } from "niall-utils/data";

import { encLook } from "../../atlas/look.ts";
import {
  encExact,
  encObjectOf,
  encOneOf,
  encOptional,
  encSetOf,
  encUnionOf,
  type BinaryEncodable,
  type EncodableType,
  type OptionalEncodable,
} from "../../encoding/index.ts";
import { encBounds } from "../../geometry/bounds/types.ts";
import { encFacing } from "../../geometry/facing.ts";
import { encPos } from "../../geometry/pos.ts";
import { encInventory } from "../../item/types.ts";
import { encBuildingPorts, encProcess } from "../../process/index.ts";
import { encTaskList } from "../../task/types.ts";
import { buildingTypes } from "./buildings.ts";
import { encPlayerName } from "./character.ts";
import { encEntityId } from "./id.ts";

export * from "./buildings.ts";
export * from "./character.ts";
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
// The types of entity which walk about by themselves.
export const movingEntityTypes = tuple(
  "player",
  "robot"
) satisfies EntityType[];
export const encMovingEntityType = encOneOf(movingEntityTypes);

const componentEncs = {
  // What kind of entity this is.
  type: encEntityType,
  // World-space location of the entity's centre.
  position: encPos,
  // How much room the entity takes up.
  bounds: encBounds,
  // What a player is called.
  name: encOptional(encPlayerName),
  // The parts and colours chosen for a composed sprite.
  look: encOptional(encLook),
  // Which way an entity is looking.
  facing: encOptional(encFacing),
  // Point the entity is walking towards.
  destination: encOptional(encPos),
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
};

export const encComponents = encObjectOf(componentEncs);
export type Components = EncodableType<typeof encComponents>;

export type StoreComponents = {
  [K in keyof Components]-?: Exclude<Components[K], undefined>;
};

export type ComponentName = keyof Components;
export const componentNames = typedKeys(componentEncs);

export type RequiredComponentName = {
  [C in keyof Components]-?: undefined extends Components[C] ? never : C;
}[keyof Components];
export const requiredComponentNames = componentNames.filter(
  (name): name is RequiredComponentName => !("optional" in componentEncs[name])
);
export const isRequiredComponentName = isOneOf(...requiredComponentNames);

type ComponentEncs = typeof componentEncs;
// Every component, any of which may be left out.
const encPartialComponents = encObjectOf(
  mapObject<
    ComponentEncs,
    { [C in ComponentName]: OptionalEncodable<EncodableType<ComponentEncs[C]>> }
  >(componentEncs, ([name, enc]) => [
    name,
    "optional" in enc ? enc : encOptional(enc as BinaryEncodable),
  ])
);

export const encEntityCreate = encObjectOf({
  type: encExact("create"),
  components: encComponents,
});
export type EntityCreate = EncodableType<typeof encEntityCreate>;

const encEntityUpdate = encObjectOf({
  type: encExact("update"),
  set: encPartialComponents,
  unset: encSetOf(encOneOf(componentNames), "u8"),
});
export type EntityUpdate = EncodableType<typeof encEntityUpdate>;

// An entity as a whole, or only what changed on it.
export const encEntityOp = encUnionOf(encEntityCreate, encEntityUpdate);
export type EntityOp = EncodableType<typeof encEntityOp>;
