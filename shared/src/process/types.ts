import { tuple } from "niall-utils/core";

import {
  encArrayOf,
  encExact,
  encNumber,
  encObjectOf,
  encOneOf,
  encOptional,
  encSetOf,
  encTupleOf,
  encUnionOf,
  type EncodableType,
} from "../encoding/index.ts";
import { encFacing } from "../geometry/facing.ts";
import { encEntityId } from "../world/entity/id.ts";
import { encRecipeId } from "./recipes.ts";

const encIdleProcess = encObjectOf({ type: encExact("idle") });

// The process of a processor with nothing to make.
export const IDLE_PROCESS: Process = { type: "idle" };

const encQueuedProcess = encObjectOf({
  type: encExact("queued"),
  recipe: encRecipeId,
});
export type QueuedProcess = EncodableType<typeof encQueuedProcess>;

/**
 * How work is going while it is done, in server time. It is sent only when the
 * workers change, and the client works out the progress in between.
 */
const encPace = encObjectOf({
  // When the progress was worked out.
  at: encNumber("f64"),
  endsAt: encNumber("f64"),
  workers: encSetOf(encEntityId, "u8"),
});
export type Pace = EncodableType<typeof encPace>;

const encActiveProcess = encObjectOf({
  type: encExact("active"),
  recipe: encRecipeId,
  // How much of the work was done, from 0 to 1, when the pace was set.
  progress: encNumber("f32"),
  // Absent while no one works it.
  pace: encOptional(encPace),
});
export type ActiveProcess = EncodableType<typeof encActiveProcess>;

// What a processor was doing before it was put to being taken apart.
const encInterruptedProcess = encUnionOf(
  encIdleProcess,
  encQueuedProcess,
  encActiveProcess
);

const encDismantlingProcess = encObjectOf({
  type: encExact("dismantling"),
  // How much of the work was done, from 0 to 1, when the pace was set.
  progress: encNumber("f32"),
  // Absent while no one works it.
  pace: encOptional(encPace),
  // What is put back if the dismantling is called off.
  previous: encInterruptedProcess,
});
export type DismantlingProcess = EncodableType<typeof encDismantlingProcess>;

/**
 * What a processor is doing: nothing, a recipe waiting for its materials, some
 * work, or being taken apart, with everything else on hold.
 */
export const encProcess = encUnionOf(
  encIdleProcess,
  encQueuedProcess,
  encActiveProcess,
  encDismantlingProcess
);
export type Process = EncodableType<typeof encProcess>;

// Whether a port takes items in, or puts them out.
export const encPortKind = encOneOf(tuple("input", "output"));
export type PortKind = EncodableType<typeof encPortKind>;

// Where a port is on a building.
export const encPortSpot = encObjectOf({
  // The tile of the building it is on, counted from its top left tile.
  tile: encTupleOf(encNumber("u8"), encNumber("u8")),
  // The edge of that tile it is at, which items pass through.
  side: encFacing,
});
export type PortSpot = EncodableType<typeof encPortSpot>;

// The ports of a building: any number to take items in, and one to put them out.
export const encBuildingPorts = encObjectOf({
  inputs: encArrayOf(encPortSpot, "u8"),
  output: encOptional(encPortSpot),
});
export type BuildingPorts = EncodableType<typeof encBuildingPorts>;

// Something a player can do to the process of a processor.
export const encProcessAction = encUnionOf(
  // Sets what the processor makes, once it holds the materials.
  encObjectOf({ type: encExact("choose"), recipe: encRecipeId }),
  // Ends the work on it, or its choice of recipe. For one being taken apart,
  // it calls that off.
  encObjectOf({ type: encExact("end") }),
  // Puts a site or building to being taken apart, for players to work.
  encObjectOf({ type: encExact("dismantle") })
);
export type ProcessAction = EncodableType<typeof encProcessAction>;
