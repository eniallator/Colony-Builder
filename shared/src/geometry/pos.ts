import { simplePipeable } from "niall-utils/functional";

import {
  encNumber,
  encTupleOf,
  type EncodableType,
} from "../encoding/index.ts";

export const encPos = encTupleOf(encNumber("f64"), encNumber("f64"));
export type Pos = EncodableType<typeof encPos>;

// The position of the `idx`th cell of a grid `width` cells wide, counted along each row in turn.
export const idxToPos = simplePipeable((idx: number, width: number): Pos => [
  idx % width,
  Math.floor(idx / width),
]);

// The inverse of `idxToPos`.
export const posToIdx = simplePipeable(
  ([x, y]: Pos, width: number): number => y * width + x
);
