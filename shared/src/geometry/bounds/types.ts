import {
  encNumber,
  encObjectOf,
  type EncodableType,
} from "../../encoding/index.ts";

/** How large something is. Where it is, from its top left, is kept apart. */
export const encBounds = encObjectOf({
  width: encNumber("f64"),
  height: encNumber("f64"),
});
export type Bounds = EncodableType<typeof encBounds>;
