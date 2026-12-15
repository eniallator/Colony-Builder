import { unsafeTag, type Tagged } from "niall-utils/core";

import { encNumber, encTransform, encTupleOf } from "../../encoding/index.ts";
import { isPos, type Pos } from "../pos.ts";

/** How large something is, as width then height. Where it is, from its top left, is kept apart. */
export type Bounds = Tagged<Pos, "Bounds">;
export const unsafeBounds = unsafeTag<Bounds>();

export const encBounds = encTransform(
  encTupleOf(encNumber("f64"), encNumber("f64")),
  (value): value is Bounds => isPos(value),
  unsafeBounds,
  bounds => bounds
);
