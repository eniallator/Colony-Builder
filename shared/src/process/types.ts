import {
  encExact,
  encNumber,
  encObjectOf,
  encUnionOf,
  type EncodableType,
} from "../encoding/index.ts";
import { encRecipeId } from "./recipes.ts";

const encIdleProcess = encObjectOf({ type: encExact("idle") });

/** The process of a processor with nothing to make. */
export const IDLE_PROCESS: Process = { type: "idle" };

const encQueuedProcess = encObjectOf({
  type: encExact("queued"),
  recipe: encRecipeId,
});
export type QueuedProcess = EncodableType<typeof encQueuedProcess>;

const encActiveProcess = encObjectOf({
  type: encExact("active"),
  recipe: encRecipeId,
  // How much of the work is done, from 0 to 1.
  progress: encNumber("f32"),
});
export type ActiveProcess = EncodableType<typeof encActiveProcess>;

/** What a processor was doing before it was put to being taken apart. */
const encInterruptedProcess = encUnionOf(
  encIdleProcess,
  encQueuedProcess,
  encActiveProcess
);

const encDismantlingProcess = encObjectOf({
  type: encExact("dismantling"),
  // How much of the work is done, from 0 to 1.
  progress: encNumber("f32"),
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

/** Something a player can do to the process of a processor. */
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
