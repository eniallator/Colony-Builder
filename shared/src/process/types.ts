import {
  encArrayOf,
  encNumber,
  encObjectOf,
  type EncodableType,
} from "../encoding/index.ts";
import { encItem } from "../item/types.ts";

/**
 * The work under way on a processor. The items it will use are held here, out
 * of the processor's inventory, until it is done.
 */
export const encProcess = encObjectOf({
  inputs: encArrayOf(encItem),
  // What the work produces, put into the world once it is done.
  outputs: encArrayOf(encItem),
  // How much of the work is done, from 0 to 1.
  progress: encNumber("f32"),
});
export type Process = EncodableType<typeof encProcess>;
