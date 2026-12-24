import { unsafeTag, type Tagged } from "niall-utils/core";

import { encTransform } from "../../encoding/index.ts";
import { encPos, type Pos } from "../pos.ts";

// How large something is, as width then height. Where it is, from its top left, is kept apart.
export type Bounds = Tagged<Pos, "Bounds">;
export const unsafeBounds = unsafeTag<Bounds>();

export const encBounds = encTransform(
  encPos,
  (value): value is Bounds => encPos.guard(value),
  unsafeBounds,
  bounds => bounds
);
