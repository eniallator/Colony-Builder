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

/**
 * What a processor is doing: nothing, a recipe waiting for its materials, or
 * some work.
 */
export const encProcess = encUnionOf(
  encIdleProcess,
  encQueuedProcess,
  encActiveProcess
);
export type Process = EncodableType<typeof encProcess>;
